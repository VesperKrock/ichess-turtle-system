import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { POLYGONS } from "../geometry.mjs";
import { initialPosition, RULE_VERSION } from "../engine.mjs";
import { LEGACY_LOCAL_KEY, LOCAL_KEY } from "../local-session.mjs";
import { servePreview } from "./serve.mjs";

const modulePath = process.env.PLAYWRIGHT_MODULE;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const out = process.env.THREE_PLAYER_EVIDENCE ?? join(tmpdir(), "ichess-3pc-r01", "r1");
await mkdir(out, { recursive: true });
const { server, origin } = await servePreview();
const browser = await chromium.launch({ channel: "chrome" });
const path = origin + "/?3pc=1&play=1";
const failures = [];
const SEAT = { W: "white", R: "red", B: "black" };
const kings = { "W-e1": "Wk", "R-e1": "Rk", "B-e1": "Bk" };
const cell = (page, id) => page.locator(`[data-cell="${id}"]`);
const heading = page => page.locator("#status").textContent();

async function open(options = {}) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...options });
  page.setDefaultTimeout(6000);
  page.on("pageerror", error => failures.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") failures.push(message.text());
  });
  page.on("response", response => {
    if (response.status() >= 400) failures.push(response.status() + " " + response.url());
  });
  await page.goto(path);
  await cell(page, "W-e1").waitFor();
  return page;
}

async function center(page, id) {
  const polygon = cell(page, id);
  await polygon.scrollIntoViewIfNeeded();
  return polygon.evaluate((element, [x, y]) => {
    const point = new DOMPoint(x, y).matrixTransform(element.getScreenCTM());
    return [point.x, point.y];
  }, POLYGONS[id].center);
}

async function click(page, id, touch = false) {
  const point = await center(page, id);
  if (touch) await page.touchscreen.tap(...point);
  else await page.mouse.click(...point);
}

async function move(page, from, to, touch = false) {
  await click(page, from, touch);
  await click(page, to, touch);
}

async function load(page, pieces, { turn = "white", rulesetId = "first-checkmate", activeSeats = ["white", "red", "black"],
  eliminations = [], castling = {} } = {}) {
  const opening = {
    ...initialPosition(rulesetId), turn, activeSeats, eliminations,
    pieces: Object.fromEntries(Object.entries(pieces).map(([id, code]) => [id, {
      id, seat: SEAT[code[0]], type: code[1], moved: false
    }])),
    castling: Object.fromEntries(Object.values(SEAT).map(seat => [seat, castling[seat] ?? { kingSide: false, queenSide: false }]))
  };
  await page.evaluate(([key, state]) => localStorage.setItem(key, JSON.stringify(state)), [
    LOCAL_KEY, { schemaVersion: 1, ruleVersion: RULE_VERSION, rulesetId, opening, actions: [], cursor: 0, review: null }
  ]);
  await page.reload();
  await cell(page, "W-e1").waitFor();
}

async function saved(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), LOCAL_KEY);
}

try {
  const desktop = await open();
  const legacy = JSON.stringify({ schemaVersion: 1, ruleVersion: "green-3pc-local-v1", cursor: 1,
    actions: [{ kind: "move", from: "W-a2", to: "W-a4" }] });
  await desktop.evaluate(([key, save]) => localStorage.setItem(key, save), [LEGACY_LOCAL_KEY, legacy]);
  await desktop.reload();
  await desktop.locator("#threePlayerLegacy").waitFor();
  await desktop.locator(".three-player-setup summary").click();
  await desktop.locator('[data-controller-seat="red"]').selectOption("human");
  await desktop.locator('[data-controller-seat="black"]').selectOption("human");
  assert.equal(await desktop.locator(".three-player-cell").count(), 96);
  assert.equal(await desktop.locator(".three-player-artwork image").count(), 48);
  assert.match(await heading(desktop), /Thục/);
  await move(desktop, "W-e2", "W-e4");
  assert.match(await heading(desktop), /Ngô/);
  await click(desktop, "B-e2");
  assert.equal(await desktop.locator(".three-player-cell.is-target").count(), 0);
  await move(desktop, "R-e2", "R-e4");
  assert.match(await heading(desktop), /Ngụy/);
  await desktop.mouse.move(...await center(desktop, "B-e2"));
  await desktop.mouse.down();
  const [x, y] = await center(desktop, "B-e4");
  await desktop.mouse.move(x, y, { steps: 8 });
  await desktop.mouse.up();
  assert.match(await heading(desktop), /Thục/);
  assert.equal((await saved(desktop)).actions.length, 3);
  assert.equal(await desktop.evaluate(key => localStorage.getItem(key), LEGACY_LOCAL_KEY), legacy);
  await desktop.locator("#threePlayerUndo").click();
  assert.match(await heading(desktop), /Ngụy/);
  await desktop.locator("#threePlayerRedo").click();
  assert.match(await heading(desktop), /Thục/);
  if (!(await desktop.locator(".three-player-history").evaluate(node => node.open))) {
    await desktop.locator(".three-player-history summary").click();
  }
  await desktop.locator("#threePlayerReplay").click();
  assert.match(await heading(desktop), /0\/3/);
  await desktop.locator("#threePlayerNext").click();
  assert.match(await heading(desktop), /1\/3/);
  await desktop.reload();
  await desktop.locator(".three-player-cell").first().waitFor();
  assert.match(await heading(desktop), /1\/3/);
  if (!(await desktop.locator(".three-player-history").evaluate(node => node.open))) {
    await desktop.locator(".three-player-history summary").click();
  }
  await desktop.locator("#threePlayerLive").click();
  assert.match(await heading(desktop), /Thục/);
  assert.equal(await desktop.locator("#threePlayerMoves li").count(), 3);
  await desktop.screenshot({ path: join(out, "game-history-desktop.png"), fullPage: true });
  console.log("PASS opening, seat order, mouse drag, historical review, Undo/Redo and F5");

  for (const [destination, rookTo] of [["W-g1","W-f1"],["W-c1","W-d1"]]) {
    await load(desktop, { ...kings, "W-a1": "Wr", "W-h1": "Wr" },
      { castling: { white: { kingSide: true, queenSide: true } } });
    await move(desktop, "W-e1", destination);
    assert.equal((await saved(desktop)).actions.at(-1).to, destination);
    assert.match(await cell(desktop, destination).getAttribute("aria-label"), /Vua/);
    assert.match(await cell(desktop, rookTo).getAttribute("aria-label"), /Xe/);
  }
  await load(desktop, { ...kings, "W-b2": "Wp", "W-a4": "Rp", "W-c4": "Bp" });
  await move(desktop, "W-b2", "W-b4");
  await click(desktop, "W-a4");
  assert.ok(await cell(desktop, "W-b3").evaluate(node => node.classList.contains("is-target")));
  assert.equal(await desktop.locator(".three-player-marks .is-capture").count(), 1);
  await click(desktop, "W-b3");
  assert.doesNotMatch(await cell(desktop, "W-b4").getAttribute("aria-label"), /Tốt/);
  assert.match(await cell(desktop, "W-b3").getAttribute("aria-label"), /Tốt Ngô/);
  await desktop.reload();
  await cell(desktop, "W-b3").waitFor();
  assert.match(await cell(desktop, "W-b3").getAttribute("aria-label"), /Tốt Ngô/);
  console.log("PASS two castling sides and en passant via board and F5");

  for (const promotion of ["q", "r", "b", "n"]) {
    await load(desktop, { ...kings, "R-b2": "Wp", "R-a1": "Rn" });
    await move(desktop, "R-b2", "R-a1");
    const dialog = desktop.locator(".three-player-promotion");
    await dialog.waitFor();
    assert.equal(await dialog.locator("[data-promotion]").count(), 4);
    await dialog.locator(`[data-promotion="${promotion}"]`).click();
    assert.equal((await saved(desktop)).actions.at(-1).promotion, promotion);
    assert.equal(await desktop.locator(`.three-player-artwork [data-type="${promotion}"]`).count(), 1);
  }
  console.log("PASS all four promotion choices in dialog");

  const mate = { "W-e1": "Wk", "R-a1": "Rk", "B-e1": "Bk", "R-b3": "Wq", "R-c2": "Wr",
    "R-d3": "Rp", "B-b1": "Bn" };
  await load(desktop, mate);
  await move(desktop, "R-c2", "R-a2");
  assert.match(await heading(desktop), /Thục thắng.*Chiếu hết/);
  assert.match(await desktop.locator(".three-player-inspection").textContent(), /Thua: Ngô. Hạng giữa: Ngụy/);
  await desktop.screenshot({ path: join(out, "first-checkmate-desktop.png"), fullPage: true });
  await load(desktop, mate, { rulesetId: "last-survivor" });
  await move(desktop, "R-c2", "R-a2");
  assert.match(await heading(desktop), /Ngụy/);
  assert.equal(await desktop.locator(".three-player-artwork [data-piece=red].is-frozen").count(), 2);
  await move(desktop, "B-b1", "B-c3");
  assert.match(await heading(desktop), /Thục/);
  await move(desktop, "R-a2", "R-a1");
  assert.equal(await desktop.locator(".three-player-artwork [data-piece=red][data-type=k]").count(), 0);
  await load(desktop, { "W-e1": "Wk", "B-a1": "Bk", "R-a1": "Rk", "B-b3": "Wq", "B-c2": "Wr" }, {
    rulesetId: "last-survivor", activeSeats: ["white", "black"], eliminations: [{ seat: "red", creditedTo: "white", ply: 0 }]
  });
  await move(desktop, "B-c2", "B-a2");
  assert.match(await heading(desktop), /Thục thắng.*Sinh tồn/);
  console.log("PASS both win modes, frozen pieces, capture, skip eliminated seat and final survivor");

  await load(desktop, { "W-a1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-a4": "Br", "W-a2": "Rn" },
    { turn: "red", rulesetId: "last-survivor" });
  await move(desktop, "W-a2", "W-c3");
  assert.match(await heading(desktop), /Ngụy/);
  assert.match(await desktop.locator(".three-player-elimination").textContent(), /Thục bị loại.*Ngụy.*Vua có thể bị bắt/);
  await desktop.locator("#threePlayerUndo").click();
  assert.equal(await desktop.locator(".three-player-elimination").count(), 0);
  await desktop.locator("#threePlayerRedo").click();
  await desktop.reload();
  await cell(desktop, "W-e1").waitFor();
  assert.match(await heading(desktop), /Ngụy/);
  assert.equal(await desktop.locator(".three-player-elimination").count(), 1);
  if (!(await desktop.locator(".three-player-history").evaluate(node => node.open))) {
    await desktop.locator(".three-player-history summary").click();
  }
  await desktop.locator(".three-player-elimination button").click();
  assert.match(await heading(desktop), /Xem lại/);
  assert.equal(await desktop.locator(".three-player-artwork [data-piece=white].is-frozen").count(), 1);
  console.log("PASS automatic elimination history, immediate continuation, Undo/Redo, Replay, F5 and legacy save isolation");

  await desktop.locator("#threePlayerRuleset").selectOption("first-checkmate");
  await desktop.locator("#threePlayerReset").click();
  assert.equal(await desktop.locator(".three-player-artwork image").count(), 48);
  assert.equal((await saved(desktop)).rulesetId, "first-checkmate");
  await desktop.close();

  const mobile = await open({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  await mobile.locator(".three-player-setup summary").click();
  await mobile.locator('[data-controller-seat="red"]').selectOption("human");
  await mobile.locator('[data-controller-seat="black"]').selectOption("human");
  await move(mobile, "W-e2", "W-e4", true);
  assert.match(await heading(mobile), /Ngô/);
  await move(mobile, "R-e2", "R-e4", true);
  await mobile.reload();
  await cell(mobile, "R-e4").waitFor();
  assert.match(await heading(mobile), /Ngụy/);
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 320);
  await mobile.screenshot({ path: join(out, "mobile-320-local.png"), fullPage: true });
  await mobile.close();
  assert.deepEqual(failures, []);
  console.log("PASS 320px touch, F5, no errors or missing assets");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
