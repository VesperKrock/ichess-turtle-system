import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { POLYGONS } from "../geometry.mjs";
import { PLAYTESTS } from "../playtest-positions.mjs";
import { serveOnline } from "./serve-online.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
let codeIndex = 42;
let now = Date.now();
const openings = new Map();
const { origin, close, store } = await serveOnline(0, {
  admission: true, bots: true, now: () => now,
  newCode: () => String(codeIndex++).padStart(6, "0"),
  fixture: (code, mode) => openings.has(code) ? { ...openings.get(code)(), rulesetId: mode } : null
});
const url = origin + "/?3pc=1&online=1";
const browser = await chromium.launch({ channel: "chrome" });
const output = process.env.THREE_PLAYER_ONLINE_EVIDENCE ?? join(tmpdir(), "ichess-3pc-r3", "screens");
await mkdir(output, { recursive: true });
const errors = [];
const issues = [];
const seats = ["white", "red", "black"];

async function contexts() {
  return Promise.all(seats.map(async (_, i) => {
    const context = await browser.newContext(i === 2 ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } :
      { viewport: { width: 1366, height: 768 } });
    await context.addInitScript(() => {
      window.sounds = [];
      HTMLMediaElement.prototype.play = function () {
        window.sounds.push(new URL(this.src).pathname);
        return Promise.resolve();
      };
    });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.status() >= 400 && !response.url().endsWith("/api/three-player")) issues.push(response.url());
    });
    return { context, page, touch: i === 2 };
  }));
}
const panel = page => page.locator(".three-player-online");
const button = (page, id) => page.locator('[data-command="' + id + '"]');
const cell = (page, id) => page.locator('[data-cell="' + id + '"]');
const waitState = (page, phase) => page.locator('.three-player-online[data-phase="' + phase + '"]').waitFor({ state:"attached" });
const waitSeat = (page, seat) => page.locator('.three-player-online[data-you="' + seat + '"]').waitFor({ state:"attached" });
const waitTurn = (page, seat) => page.locator('.three-player-seats [data-seat="' + seat + '"][aria-current=true]').waitFor();
async function point(board, id) {
  return cell(board.page, id).evaluate((node, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(node.getScreenCTM());
    return [p.x, p.y];
  }, POLYGONS[id].center);
}
async function click(board, id) {
  await board.page.locator(".three-player-viewport").scrollIntoViewIfNeeded();
  const coords = await point(board, id);
  await (board.touch ? board.page.touchscreen.tap(...coords) : board.page.mouse.click(...coords));
}
async function roomInfo(page) {
  if (!await page.locator(".three-player-online-dialog").evaluate(dialog => dialog.open)) {
    await page.click("#threePlayerRoom");
  }
}
async function move(board, from, to) {
  await click(board, from);
  await board.page.locator('[data-cell="' + from + '"][aria-pressed=true]').waitFor();
  await board.page.locator('[data-cell="' + to + '"].is-target').waitFor();
  await click(board, to);
}

async function lobby(controllers, mode, { bots = [], fixture } = {}) {
  const code = String(codeIndex).padStart(6, "0");
  if (fixture) openings.set(code, fixture);
  const [white] = controllers;
  await white.page.goto(url);
  await white.page.locator("#threePlayerRuleset").selectOption(mode);
  for (const bot of bots) await white.page.locator('input[name="bot"][value="' + bot + '"]').check();
  await white.page.locator('[data-form="host"] button').click();
  await waitSeat(white.page, "white");
  assert.ok(white.page.url().endsWith("room=" + code));
  for (let i = 0; i < controllers.length; i++) {
    const { page } = controllers[i];
    const seat = seats[i];
    if (i) {
      await page.goto(white.page.url());
      await waitState(page, "lobby");
      await page.locator('[data-form="join"] select').selectOption(seat);
      await page.locator('[data-form="join"] button').click();
      await waitSeat(page, seat);
    }
    await button(page, "ready").click();
    await page.locator('[data-command="ready"]').filter({ hasText: /Hủy sẵn sàng|Unready/ }).waitFor();
  }
  await button(white.page, "start").click();
  await Promise.all(controllers.map(({ page }) => waitState(page, "playing")));
  return code;
}

try {
  let players = await contexts();
  let [white, red, black] = players;
  const code = await lobby(players, "first-checkmate");
  assert.equal(code, "000042");
  assert.equal(await white.page.locator(".three-player-cell").count(), 96);
  assert.equal(await white.page.locator(".three-player-artwork image").count(), 48);
  await white.page.screenshot({ path: join(output, "desktop-three-seats.png"), fullPage: true });
  await black.page.screenshot({ path: join(output, "mobile-three-seats.png"), fullPage: true });
  const board = await black.page.locator(".three-player-viewport").evaluate(node => ({
    overflow: getComputedStyle(node).overflow, bottom: node.getBoundingClientRect().bottom,
    fit: node.clientHeight === node.scrollHeight && node.clientWidth === node.scrollWidth
  }));
  assert.ok(board.fit && board.bottom <= 844 && board.overflow === "clip");
  await black.page.click("#threePlayerFocus");
  assert.equal(await black.page.locator('.three-player-focus-seats time:visible').count(),3);
  await black.page.click("#threePlayerFocus");
  await click(red, "W-e2");
  assert.equal(await cell(red.page, "W-e2").getAttribute("aria-pressed"), "false");
  await white.page.mouse.click(...await point(white, "W-e4"), { button: "right" });
  assert.equal(await white.page.locator(".three-player-notes circle").count(), 1);
  await white.page.mouse.move(...await point(white, "W-e2"));
  await white.page.mouse.down({ button: "right" });
  await white.page.mouse.move(...await point(white, "W-e4"), { steps: 5 });
  await white.page.mouse.up({ button: "right" });
  assert.equal(await white.page.locator(".three-player-notes line").count(), 1);
  assert.equal(await red.page.locator(".three-player-notes circle,.three-player-notes line").count(), 0);
  await black.page.locator("#threePlayerAnnotate").check();
  await black.page.locator(".three-player-viewport").scrollIntoViewIfNeeded();
  await click(black, "W-e4");
  assert.equal(await black.page.locator(".three-player-notes circle").count(), 1);
  await black.page.locator("#threePlayerClearNotes").click();
  await black.page.locator("#threePlayerAnnotate").uncheck();
  await black.page.locator(".three-player-viewport").scrollIntoViewIfNeeded();
  assert.equal(await black.page.locator(".three-player-notes circle").count(), 0);
  const retryIds = [];
  let dropped = false;
  await white.page.route("**/api/three-player", async route => {
    const body = route.request().postDataJSON();
    if (body.type !== "move") return route.continue();
    retryIds.push(body.actionId);
    if (dropped) return route.continue();
    dropped = true;
    const acknowledged = await route.fetch();
    assert.ok(acknowledged.ok());
    return route.abort("connectionreset");
  });
  await red.page.evaluate(() => { window.sounds.length = 0; });
  await white.page.mouse.move(...await point(white, "W-e2"));
  await white.page.mouse.down();
  await white.page.mouse.move(...await point(white, "W-e4"), { steps: 6 });
  await white.page.mouse.up();
  await waitTurn(red.page, "red");
  assert.equal(await red.page.evaluate(() => window.sounds.length), 1);
  await waitTurn(white.page, "red");
  assert.equal(retryIds.length, 2);
  assert.equal(retryIds[0], retryIds[1]);
  now += 1600;
  const redClock = red.page.locator('.three-player-seats [data-seat="red"] time');
  await red.page.waitForFunction(() => document.querySelector('.three-player-seats [data-seat="red"] time').textContent !== "5:00");
  await red.page.reload();
  await waitSeat(red.page, "red");
  assert.notEqual(await redClock.textContent(), "5:00");
  assert.deepEqual(await red.page.evaluate(() => window.sounds), []);
  await move(red, "R-e2", "R-e4");
  await waitTurn(black.page, "black");
  await black.page.locator("[data-mute]").uncheck();
  await black.page.evaluate(() => { window.sounds.length = 0; });
  await move(black, "B-e2", "B-e4");
  await waitTurn(white.page, "white");
  await waitTurn(black.page, "white");
  assert.deepEqual(await black.page.evaluate(() => window.sounds), []);
  await black.page.reload();
  await waitSeat(black.page, "black");
  assert.equal(await black.page.locator("[data-mute]").isChecked(), false);
  assert.deepEqual(await black.page.evaluate(() => window.sounds), []);
  if (!(await white.page.locator(".three-player-history").evaluate(node => node.open))) {
    await white.page.locator(".three-player-history summary").click();
  }
  await white.page.locator("#threePlayerReplay").click();
  assert.equal(await cell(white.page, "W-e2").getAttribute("aria-pressed"), "false");
  await white.page.locator("#threePlayerNext").click();
  await white.page.locator("#threePlayerLive").click();
  await red.context.setOffline(true);
  now += 310000;
  await waitState(white.page, "finished");
  await red.context.setOffline(false);
  await waitState(red.page, "finished");
  assert.match(await white.page.locator(".three-player-inspection p").textContent(), /Thua: Thục.*Hòa kỹ thuật: Ngô, Ngụy/);
  assert.equal((await store.read(code)).match.actions.length, 4);
  for (const { page } of players) {
    await roomInfo(page);
    await button(page, "rematch").click();
  }
  await waitState(white.page, "playing");
  assert.equal(await white.page.locator(".three-player-artwork image").count(), 48);
  await roomInfo(white.page);
  await button(white.page, "past").click();
  await white.page.locator("#threePlayerLive").waitFor();
  await white.page.locator("#threePlayerLive").click();
  for (const player of players) await player.context.close();
  console.log("PASS three independent Chrome seats, mobile fit, strict turn, lost ACK/retry, clock/F5, replay, mute, reconnect, timeout and rematch");

  for (const [fixture, steps] of [
    ["castling", [[0, "W-e1", "W-g1"]]],
    ["en-passant", [[0, "W-b2", "W-b4"], [1, "W-a4", "W-b3"]]],
    ["promotion", [[0, "R-b2", "R-a1"]]],
    ["elimination", [[1, "W-a2", "W-c3"]]]
  ]) {
    players = await contexts();
    [white, red, black] = players;
    const roomCode = await lobby(players, "last-survivor", { fixture: PLAYTESTS[fixture].opening });
    for (const [actor, from, to] of steps) {
      const board = players[actor];
      await waitTurn(board.page, seats[actor]);
      await move(board, from, to);
      if (fixture === "promotion") {
        await white.page.locator('[data-promotion="n"]').click();
      }
    }
    const next = fixture === "elimination" || fixture === "en-passant" ? "black" : "red";
    await waitTurn(black.page, next);
    const database = await store.read(roomCode);
    if (fixture === "castling") assert.equal(database.match.position.lastMove.kind, "castle");
    if (fixture === "en-passant") assert.equal(database.match.position.lastMove.kind, "en-passant");
    if (fixture === "promotion") assert.equal(database.match.position.lastMove.promotion, "n");
    if (fixture === "elimination") {
      assert.deepEqual(database.match.position.activeSeats, ["red", "black"]);
      assert.equal(await black.page.locator('[data-piece="white"].is-frozen').count(), 1);
      await black.page.screenshot({ path: join(output, "mobile-elimination.png"), fullPage: true });
      await roomInfo(black.page);
      black.page.once("dialog", dialog => dialog.accept());
      await button(black.page, "forfeit").click();
      await waitState(red.page, "finished");
      assert.equal((await store.read(roomCode)).match.position.result.winner, "red");
    }
    for (const player of players) await player.context.close();
    console.log("PASS Online " + fixture);
  }

  players = await contexts();
  [white, red, black] = players;
  const botCode = await lobby([white], "last-survivor", { bots: ["red", "black"] });
  await move(white, "W-e2", "W-e4");
  await waitTurn(white.page, "red");
  for (const player of players) await player.context.close();
  assert.equal(browser.contexts().length, 0);
  assert.equal((await store.read(botCode)).match.actions.length, 1);
  now += 600;
  for (let i = 0; i < 40 && (await store.read(botCode)).match.actions.length < 2; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal((await store.read(botCode)).match.actions.length, 2);
  now += 600;
  for (let i = 0; i < 40 && (await store.read(botCode)).match.actions.length < 3; i++) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const after = (await store.read(botCode)).match;
  assert.equal(after.actions.length, 3);
  assert.equal(after.position.turn, "white");
  assert.deepEqual(errors, []);
  assert.deepEqual(issues, []);
  console.log("PASS two server Bot turns wrote to PostgreSQL after every Chrome context closed");
} finally {
  await browser.close();
  await close();
}
