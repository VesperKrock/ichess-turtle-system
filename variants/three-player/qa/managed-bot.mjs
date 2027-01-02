import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { legalMoves, playMove } from "../engine.mjs";
import { POLYGONS } from "../geometry.mjs";
import { managedAPI, prepareQAState, readRoom } from "./managed-room.mjs";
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
const turnOrder = ["white", "red", "black"];
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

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
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === new URL(site).origin && response.status() >= 400 &&
        !["/favicon.ico", "/supabase-config.js", "/ichess-turtle-system/supabase-config.js"].includes(url.pathname)) {
      errors.push(url.pathname + " " + response.status());
    }
  });
  return { page, context: browserContext };
}

const command = (page, action) => page.locator('[data-command="' + action + '"]');
const phase = (page, value) => page.locator('.three-player-online[data-phase="' + value + '"]').waitFor();
const seated = (page, seat) => page.locator('.three-player-online[data-you="' + seat + '"]').waitFor();

async function waitView(key, code, check) {
  const deadline = Date.now() + 24000;
  do {
    const view = await readRoom(key, code);
    if (check(view)) return view;
    await wait(450);
  } while (Date.now() < deadline);
  throw new Error("Managed room did not reach the expected state: " + code);
}

function humanIntent(view) {
  const seat = view.match.position.turn;
  const prefix = seat === "white" ? "W-" : "R-";
  const moves = legalMoves(view.match.position);
  const move = ["e", "d", "c", "f"].map(file => moves.find(intent =>
    intent.from === prefix + file + "2" && intent.to === prefix + file + "4")).find(Boolean) ??
    moves.find(intent => !intent.promotion);
  assert.ok(move, "Expected a playable human opening move");
  return { type: "move", from: move.from, to: move.to };
}

async function playOnBoard(page, view, intent) {
  const cell = id => page.locator('[data-cell="' + id + '"]');
  const tap = async id => {
    const [x, y] = await cell(id).evaluate((node, [x, y]) => {
      const point = new DOMPoint(x, y).matrixTransform(node.getScreenCTM());
      return [point.x, point.y];
    }, POLYGONS[id].center);
    await page.mouse.click(x, y);
  };
  await page.waitForFunction(revision =>
    +document.querySelector(".three-player-online").dataset.revision === revision, view.revision);
  await page.locator(".three-player-viewport").scrollIntoViewIfNeeded();
  await tap(intent.from);
  await cell(intent.to).and(page.locator(".is-target")).waitFor();
  await tap(intent.to);
}

async function action(key, view, credential, body) {
  const response = await managedAPI(key, { code: view.code, revision: view.revision, matchId: view.match.id,
    actionId: randomUUID(), ...body }, credential);
  assert.equal(response.status, 200, response.body.error ?? "Expected game action");
  return response.body;
}

async function canary(rules, bots) {
  const humans = bots.length === 1 ? ["white", "red"] : ["white"];
  let controllers = await Promise.all(humans.map(() => context()));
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
  console.log(JSON.stringify({ createdRoom: code, rules, humans, bots, status: response.status() }));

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
  const saves = await Promise.all(controllers.map(({ context }) => context.storageState()));
  assert.deepEqual(Object.keys(original.seats).filter(seat => original.seats[seat].kind === "bot").sort(), [...bots].sort());
  assert.equal(original.match.position.ply, 0);

  assert.equal(original.match.clock.left.white, original.minutes * 60000);
  assert.ok(turnOrder.every(seat => original.match.clock.left[seat] === original.minutes * 60000));
  let view = original;
  for (let round = 1; round <= 2; round++) {
    for (const [index, seat] of humans.entries()) {
      assert.equal(view.match.position.turn, seat);
      const ply = view.match.position.ply + 1;
      await playOnBoard(controllers[index].page, view, humanIntent(view));
      view = await waitView(key, code, v => v.match.position.ply >= ply);
    }
    view = await waitView(key, code, v => v.match.position.ply === round * 3);
    assert.equal(view.revision, original.revision + round * 3);
  }
  let closedPending;
  let humanAck;
  for (let attempt = 0; attempt < 3; attempt++) {
    const target = view.match.position.ply + 3;
    for (const [index, seat] of humans.entries()) {
      assert.equal(view.match.position.turn, seat);
      view = await action(key, view, credentials[index], humanIntent(view));
    }
    humanAck = view.revision;
    assert.ok(bots.includes(view.match.position.turn));
    await Promise.all(controllers.map(({ context }) => context.close()));
    assert.equal(browser.contexts().length, 0);
    // Anonymous reads observe production revisions. They do not run Bot jobs.
    const observed = await readRoom(key, code);
    view = await waitView(key, code, v => v.match.position.ply >= target);
    assert.equal(browser.contexts().length, 0);
    assert.equal(view.match.position.ply, target);
    assert.equal(view.revision, humanAck + bots.length);
    if (bots.includes(observed.match.position.turn) && observed.revision < view.revision) {
      closedPending = { revision: observed.revision, seat: observed.match.position.turn };
      break;
    }
    if (attempt < 2) {
      controllers = await Promise.all(saves.map(saved => context(saved)));
      await Promise.all(controllers.map(async ({ page }, i) => {
        await page.goto(site + "&room=" + code);
        await seated(page, humans[i]);
      }));
    }
  }
  assert.ok(closedPending, "A Bot turn must still be pending in the first read after all contexts close");
  assert.equal(view.revision, original.revision + view.match.actions.length);
  assert.ok(view.match.actions.length >= 9);
  assert.ok(view.serverNow > original.serverNow && view.match.clock.since > original.match.clock.since);
  assert.equal(view.match.position.turn, "white");
  let position = original.match.opening;
  for (const [i, intent] of view.match.actions.entries()) {
    position = playMove(position, intent);
    assert.ok(position, "Managed Bot intent must be legal for its turn");
    assert.equal(position.lastMove.seat, turnOrder[i % 3]);
  }
  assert.deepEqual(position, view.match.position);
  const closedBrowserRevision = view.revision;

  for (const [i, saved] of saves.entries()) {
    const reconnected = await context(saved);
    await reconnected.page.goto(site + "&room=" + code);
    await seated(reconnected.page, humans[i]);
    await reconnected.page.reload();
    await seated(reconnected.page, humans[i]);
    await reconnected.page.locator(".three-player-history summary").click();
    await reconnected.page.locator("#threePlayerReplay").click();
    await reconnected.page.locator("#threePlayerLive").click();
    await reconnected.context.close();
  }

  if (rules === "last-survivor" && bots.length === 2) {
    const owned = await readRoom(key, code, credentials[0]);
    prepareQAState(output, owned, credentials[0], { timeoutMs: 4500, expireWaitingSeats: true });
    view = await waitView(key, code, v => v.phase === "finished");
    assert.deepEqual(view.match.actions.slice(-2), [
      { kind: "forfeit", seat: "white", reason: "timeout" }, { kind: "forfeit", seat: "red", reason: "timeout" }
    ]);
  } else {
    if (humans.includes("red")) view = await action(key, view, credentials[1], { type: "forfeit" });
    view = await action(key, view, credentials[0], { type: "forfeit" });
  }
  assert.equal(view.phase, "finished");
  if (rules === "last-survivor") assert.equal(view.match.position.result.winner, "black");
  const finalRevision = view.revision;
  assert.equal(browser.contexts().length, 0);
  await wait(5000);
  const terminal = await readRoom(key, code);
  assert.equal(terminal.revision, finalRevision);
  assert.deepEqual(terminal.match.actions, view.match.actions);
  const row = { code, rules, bots, humans, plies: position.ply, humanAck, closedPending, closedBrowserRevision, finalRevision,
    contextsWhileBotsMoved: 0, legal: true, f5: true, terminalStable: true };
  results.push(row);
  console.log(JSON.stringify(row));
}

try {
  await canary("first-checkmate", ["red", "black"]);
  await canary("last-survivor", ["red", "black"]);
  await canary("last-survivor", ["black"]);
  assert.deepEqual(errors, []);
} finally {
  await writeFile(join(output, "managed-bots.json"), JSON.stringify({ results, errors }, null, 2) + "\n");
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
