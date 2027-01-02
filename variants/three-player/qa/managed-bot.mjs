import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { playMove } from "../engine.mjs";
import { managedAPI, readRoom } from "./managed-room.mjs";
import { serveManagedPreview } from "./serve-managed.mjs";

const pages = process.argv.includes("--pages");
const { origin, server } = pages ? { origin: "https://vesperkrock.github.io/ichess-turtle-system" } :
  process.argv.includes("--running") ? { origin: "http://127.0.0.1:8795" } : await serveManagedPreview();
const site = origin + "/?3pc=1&online=1";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const browser = await chromium.launch({ channel: "chrome" });
const output = process.env.THREE_PLAYER_ONLINE_EVIDENCE ?? join(tmpdir(), "ichess-3pc-production-r3c", "bot-qa");
await mkdir(output, { recursive: true });
const results = [];
const errors = [];

async function context(saved) {
  const browserContext = await browser.newContext({ viewport: { width: 1366, height: 768 }, storageState: saved });
  // Test the candidate's Bot controls with the real server flag. Never modify a production secret here.
  if (!pages) await browserContext.route(/\/supabase-config(?:\.public)?\.js(?:\?|$)/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + "\nif (window.IChessThreePlayerOnline) window.IChessThreePlayerOnline.bots = true;" });
  });
  const page = await browserContext.newPage();
  page.setDefaultTimeout(16000);
  page.on("pageerror", error => errors.push(error.message));
  return { page, context: browserContext };
}

const command = (page, action) => page.locator('[data-command="' + action + '"]');
const phase = (page, value) => page.locator('.three-player-online[data-phase="' + value + '"]').waitFor();
const seated = (page, seat) => page.locator('.three-player-online[data-you="' + seat + '"]').waitFor();

async function action(key, view, credential, body) {
  const response = await managedAPI(key, { code: view.code, revision: view.revision, matchId: view.match.id,
    actionId: randomUUID(), ...body }, credential);
  assert.equal(response.status, 200, response.body.error ?? "Expected game action");
  return response.body;
}

async function canary(rules, bots) {
  const humans = bots.length === 1 ? ["white", "red"] : ["white"];
  const controllers = await Promise.all(humans.map(() => context()));
  const { page: host } = controllers[0];
  await host.goto(site);
  const { key, endpoint } = await host.evaluate(() => window.IChessThreePlayerOnline);
  await host.locator("#threePlayerRuleset").selectOption(rules);
  for (const seat of bots) await host.locator('input[name="bot"][value="' + seat + '"]').check();
  const created = host.waitForResponse(response => response.url() === endpoint && response.request().method() === "POST" &&
    response.request().postDataJSON().type === "create");
  await host.locator('[data-form="host"] button').click();
  const response = await created;
  assert.equal(response.status(), 200, (await response.json()).error ?? "Bot room creation");
  await seated(host, "white");
  const code = await host.locator("[data-room-code]").textContent();
  assert.match(code, /^\d{6}$/);

  if (humans.includes("red")) {
    const { page } = controllers[1];
    await page.goto(host.url());
    await phase(page, "lobby");
    await page.locator('[data-form="join"] select').selectOption("red");
    await page.locator('[data-form="join"] button').click();
    await seated(page, "red");
  }
  await Promise.all(controllers.map(({ page }) => command(page, "ready").click()));
  await command(host, "start").click();
  await Promise.all(controllers.map(({ page }) => phase(page, "playing")));
  const credentials = await Promise.all(controllers.map(({ page }) =>
    page.evaluate(code => JSON.parse(localStorage.getItem("iChess.3pc.online.v1." + code)), code)));
  const original = await readRoom(key, code, credentials[0]);
  const saved = await controllers[0].context.storageState();
  assert.deepEqual(Object.keys(original.seats).filter(seat => original.seats[seat].kind === "bot").sort(), [...bots].sort());
  assert.equal(original.match.position.ply, 0);

  for (const { context } of controllers) await context.close();
  assert.equal(browser.contexts().length, 0);
  // These are human moves from their existing seat credentials. The read loop cannot schedule a Bot.
  let view = await action(key, original, credentials[0], { type: "move", from: "W-e2", to: "W-e4" });
  if (humans.includes("red")) view = await action(key, view, credentials[1], { type: "move", from: "R-e2", to: "R-e4" });
  const humanAck = view.revision;
  const deadline = Date.now() + 22000;
  while (view.match.actions.length < 3) {
    assert.equal(browser.contexts().length, 0);
    if (Date.now() > deadline) throw new Error("Cron did not finish the Bot turns in " + code);
    await new Promise(resolve => setTimeout(resolve, 550));
    view = await readRoom(key, code);
  }
  assert.equal(view.revision, humanAck + bots.length);
  assert.equal(view.match.actions.length, 3);
  assert.equal(view.match.position.turn, "white");
  let position = original.match.opening;
  for (const [i, intent] of view.match.actions.entries()) {
    position = playMove(position, intent);
    assert.ok(position, "Managed Bot intent must be legal for its turn");
    assert.equal(position.lastMove.seat, ["white", "red", "black"][i]);
  }
  assert.deepEqual(position, view.match.position);
  const closedBrowserRevision = view.revision;

  const reconnected = await context(saved);
  await reconnected.page.goto(site + "&room=" + code);
  await seated(reconnected.page, "white");
  await reconnected.page.reload();
  await seated(reconnected.page, "white");
  await reconnected.page.locator(".three-player-history summary").click();
  await reconnected.page.locator("#threePlayerReplay").click();
  await reconnected.page.locator("#threePlayerLive").click();
  await reconnected.context.close();

  if (humans.includes("red")) view = await action(key, view, credentials[1], { type: "forfeit" });
  view = await action(key, view, credentials[0], { type: "forfeit" });
  assert.equal(view.phase, "finished");
  if (rules === "last-survivor") assert.equal(view.match.position.result.winner, "black");
  const finalRevision = view.revision;
  assert.equal(browser.contexts().length, 0);
  await new Promise(resolve => setTimeout(resolve, 5000));
  const terminal = await readRoom(key, code);
  assert.equal(terminal.revision, finalRevision);
  assert.deepEqual(terminal.match.actions, view.match.actions);
  const row = { code, rules, bots, humans, humanAck, closedBrowserRevision, finalRevision,
    contextsWhileBotsMoved: 0, legal: true, f5: true, terminalStable: true };
  results.push(row);
  console.log(JSON.stringify(row));
}

try {
  await canary("first-checkmate", ["red", "black"]);
  await canary("last-survivor", ["black"]);
  assert.deepEqual(errors, []);
} finally {
  await writeFile(join(output, "managed-bots.json"), JSON.stringify({ results, errors }, null, 2) + "\n");
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
