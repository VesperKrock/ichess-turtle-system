import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import { execFileSync } from "node:child_process";
import { START_FEN, TwinKings } from "../twin-kings/engine.mjs";
import { HISTORY_PREFIX, SESSION_KEY } from "../twin-kings/offline-session.mjs";
import { decodeReview, NOTES_PREFIX } from "../twin-kings/manual-review.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const siteRoot = process.env.ICHESS_V3_DEPLOY_ROOT ?? ROOT;
const mount = process.env.ICHESS_QA_MOUNT ?? "/";
const EVIDENCE = process.env.ICHESS_QA_ARTIFACTS;
const STANDARD_SAVE = "ichessMainGame.v1";
const STANDARD_HISTORY = "ichessGameHistory.v1";
const MIMES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".mp3": "audio/mpeg" };
const BASELINE = "759b21da04cb4071e08af554201f6829944255e1";
const SHELL_FILES = ["index.html", "script.js", "style.css"];
let browser;
let server;
let origin;

before(async () => {
  const modulePath = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
  browser = await chromium.launch({ channel: process.env.ICHESS_CHROME_CHANNEL || "chrome", headless: true });
  const baseline = new Map();
  for (const file of SHELL_FILES) {
    if (process.env.ICHESS_QA_HEAD_BASELINE !== "1") break;
    baseline.set(file, execFileSync("git", ["show", BASELINE + ":" + file], { cwd: ROOT, windowsHide: true }));
  }
  server = createServer(async (request, response) => {
    const route = new URL(request.url, "http://localhost").pathname;
    const isBaseline = route.startsWith("/baseline/");
    const prefix = isBaseline ? "/baseline/" : mount;
    if (!route.startsWith(prefix)) { response.writeHead(404).end(); return; }
    let name = decodeURIComponent(route.slice(prefix.length));
    if (!name || name.endsWith("/")) name += "index.html";
    try {
      const ext = path.extname(name);
      const permitted = /^[\w/.-]+$/.test(name) && !name.split("/").includes("..") &&
        (/^[\w.-]+$/.test(name) || /^(?:assets|bots|replay|variants\/(?:twin-kings|extra-check|four-player))\//.test(name));
      if (!permitted || !MIMES[ext]) throw new Error("Unavailable asset");
      let bytes;
      if (name === "supabase-config.public.js") bytes = 'window.IChessOnlineBackendMode = "mock";';
      else if (name === "supabase-config.js") bytes = "// Browser QA runs without credentials.";
      else bytes = (isBaseline && baseline.get(name)) || await readFile(path.join(siteRoot, name));
      response.writeHead(200, { "Content-Type": MIMES[ext], "Cache-Control": "no-store" });
      response.end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = "http://127.0.0.1:" + server.address().port;
  if (EVIDENCE) await mkdir(EVIDENCE, { recursive: true });
});

after(async () => {
  await browser?.close();
  await new Promise(resolve => server?.close(resolve) ?? resolve());
});

function scenario(title, run, options = {}) {
  test(title, { timeout: 60_000 }, async t => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    t.after(() => context.close());
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await context.route("**/*", route => {
      const url = route.request().url();
      return url.startsWith(origin + "/") || url.startsWith("data:") ? route.continue() : route.abort();
    });
    await page.goto(origin + mount);
    await visible(page, "#board .square");
    await run(page, context, t);
    assert.deepEqual(errors, [], "Uncaught JavaScript errors");
  });
}

async function visible(page, selector) {
  await page.locator(selector).first().waitFor({ state: "visible", timeout: 5000 });
}

async function hidden(page, selector) {
  await page.locator(selector).first().waitFor({ state: "hidden", timeout: 5000 });
}

async function statusMatches(page, pattern) {
  await page.waitForFunction(([pattern, flags]) => new RegExp(pattern, flags).test(document.querySelector("#status").textContent),
    [pattern.source, pattern.flags], { timeout: 7000 });
}

function sq(page, square, variant = true) {
  return page.locator((variant ? "#twinKingsBoard" : "#board") + ' [data-square="' + square + '"]');
}

async function piece(page, square, char) {
  await page.waitForFunction(([square, char]) => document.querySelector(
    '#twinKingsBoard [data-square="' + square + '"]')?.getAttribute("data-piece") === char, [square, char], { timeout: 5000 });
}

async function play(page, from, to, variant = true) {
  await sq(page, from, variant).click();
  await sq(page, to, variant).click();
}

async function setting(page, id) {
  if (!await page.locator(id).isVisible()) await page.locator("#settingsPopoverButton").click();
  await page.locator(id).click();
  if (await page.locator("#settingsPopoverButton").getAttribute("aria-expanded") === "true") {
    await page.locator("#settingsPopoverButton").click();
  }
}

async function startTwin(page) {
  await page.selectOption("#chessTypeSelect", "variants");
  await visible(page, "#variantSelect");
  await page.locator("#applySettingsButton").click();
  await visible(page, "#twinKingsBoard [data-square]");
}

async function setItem(page, key, value) {
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [key, value]);
}

async function getItem(page, key) {
  return page.evaluate(key => localStorage.getItem(key), key);
}

function seed(game, settings = null) {
  return JSON.stringify({
    schemaVersion: 1, variantId: "twin-kings", rulesVersion: 1, gameId: crypto.randomUUID(),
    phase: "playing", flipped: false, finishedAt: null, settings, engine: game.exportState()
  });
}

async function loadTwin(page, game, settings) {
  await setItem(page, SESSION_KEY, seed(game, settings));
  await page.reload();
  await visible(page, "#twinKingsBoard [data-square]");
}

async function snapshot(page) {
  return JSON.parse(await getItem(page, SESSION_KEY));
}

async function screenshot(page, name) {
  if (EVIDENCE) await page.screenshot({ path: path.join(EVIDENCE, name), fullPage: true, animations: "disabled" });
}

async function openReview(page, selector = "#reviewToolLink") {
  const popup = page.waitForEvent("popup");
  await page.locator(selector).click();
  const review = await popup;
  await visible(review, "#replayBoard .square");
  await review.locator("#replayStatus").getByText(/Song Vương|Twin Kings/).waitFor();
  return review;
}

function reviewSquare(page, square, pieceFile) {
  const cell = page.locator('#replayBoard [data-square="' + square + '"]');
  return pieceFile ? cell.locator('img[src$="' + pieceFile + '.png"]') : cell.locator("img");
}

async function verifyLayout(page, mobile = false) {
  const layout = await page.evaluate(() => {
    const board = document.querySelector("#twinKingsBoard").getBoundingClientRect();
    const left = document.querySelector(".left-panel").getBoundingClientRect();
    const right = document.querySelector(".side-panel").getBoundingClientRect();
    return { x: board.x, y: board.y, side: right.x, left: left.x, sideY: right.y,
      width: board.width, height: board.height, rightEdge: board.right, viewport: innerWidth,
      bodyWidth: document.documentElement.scrollWidth,
      historyButtonHeight: document.querySelector("#twinKingsHistoryButton").getBoundingClientRect().height };
  });
  assert.ok(layout.width > 0);
  assert.ok(Math.abs(layout.width - layout.height) <= 1);
  assert.ok(layout.x >= 0 && layout.rightEdge <= layout.viewport + 1, JSON.stringify(layout));
  assert.ok(layout.bodyWidth <= layout.viewport + 1, JSON.stringify(layout));
  assert.equal(layout.historyButtonHeight, mobile ? 82 : 96, JSON.stringify(layout));
  if (mobile) assert.ok(layout.y < layout.sideY);
  else assert.ok(layout.left < layout.x && layout.x < layout.side, JSON.stringify(layout));
}

scenario("draft and Bắt đầu preserve the running game and support repeated switches", async page => {
  const expected = ["local", "online", "turtle-newborn", "turtle-standard", "turtle-2", "turtle-3", "bee-1", "bee-2"];
  assert.deepEqual(await page.locator("#modeSelect option").evaluateAll(nodes => nodes.map(node => node.value)), expected);
  await play(page, "e2", "e4", false);
  await page.selectOption("#chessTypeSelect", "variants");
  assert.match(await page.locator("#applySettingsButton").getAttribute("class"), /apply-pending/);
  assert.deepEqual(await page.locator("#twinKingsModeSelect option").evaluateAll(nodes => nodes.map(node => node.value)), ["local", "bot"]);
  assert.equal(await page.locator("#twinKingsModeSelect").inputValue(), "local");
  await hidden(page, "#twinKingsColorSelect");
  assert.equal(await page.locator("#twinKingsPlayersField").count(), 0);
  await hidden(page, "#modeSelect");
  await play(page, "e7", "e5", false);
  assert.equal(await sq(page, "e5", false).locator("img").count(), 1);
  const legacy = await page.locator("#moveHistory").innerText();
  assert.match(legacy, /e4/);
  assert.match(legacy, /e5/);
  await page.locator("#applySettingsButton").click();
  await visible(page, "#twinKingsBoard [data-square]");
  assert.equal((await snapshot(page)).engine.fen, START_FEN);
  await play(page, "e2", "e4");
  await page.selectOption("#chessTypeSelect", "standard");
  await page.selectOption("#modeSelect", "turtle-2");
  await page.selectOption("#playerColorSelect", "b");
  await play(page, "e7", "e5");
  assert.equal((await snapshot(page)).engine.moves.length, 2);
  await page.selectOption("#modeSelect", "local");
  for (let i = 0; i < 3; i++) {
    await page.locator("#applySettingsButton").click();
    await visible(page, "#board .square");
    await hidden(page, "#twinKingsBoard");
    await startTwin(page);
    await play(page, "e2", "e4");
    assert.equal((await snapshot(page)).engine.moves.length, 1);
    if (i < 2) await page.selectOption("#chessTypeSelect", "standard");
  }
});

scenario("click, drag, highlights, flip, undo, redo, replay and Chơi lại", async page => {
  await startTwin(page);
  for (const [square, king] of [["a1", "K"], ["h1", "K"], ["a8", "k"], ["h8", "k"]]) await piece(page, square, king);
  assert.equal(await page.locator('#twinKingsBoard [data-piece="q"], #twinKingsBoard [data-piece="Q"]').count(), 0);
  await verifyLayout(page);
  await sq(page, "e2").click();
  assert.match(await sq(page, "e2").getAttribute("class"), /selected/);
  assert.match(await sq(page, "e4").getAttribute("class"), /legal-move/);
  await setting(page, "#legalMovesButton");
  assert.doesNotMatch(await sq(page, "e4").getAttribute("class"), /legal-move/);
  await setting(page, "#legalMovesButton");
  await sq(page, "e4").click();
  await play(page, "e7", "e5");
  const from = await sq(page, "c1").boundingBox();
  const to = await sq(page, "d3").boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await piece(page, "d3", "N");
  assert.match(await sq(page, "d3").getAttribute("class"), /last-move/);
  await page.locator("#undoButton").click();
  await piece(page, "c1", "N");
  await page.locator("#redoButton").click();
  await piece(page, "d3", "N");
  await setting(page, "#flipButton");
  assert.equal(await page.locator("#twinKingsBoard .square").first().getAttribute("data-square"), "h1");
  await setting(page, "#themeButton");
  await screenshot(page, "desktop-1440-dark-vi.png");
  const rows = page.locator("#twinKingsMoves .history-row");
  assert.equal(await rows.count(), 2);
  assert.deepEqual(await rows.first().locator("[data-ply]").evaluateAll(nodes => nodes.map(node => node.dataset.color)), ["w", "b"]);
  assert.equal(await rows.last().locator("[aria-current=step]").getAttribute("data-ply"), "3");
  assert.equal(await page.locator("#twinKingsManualReview, #twinKingsReplayControls, #twinKingsComment").count(), 0);
  const review = await openReview(page);
  assert.match(await review.inputValue("#notationInput"), /^TK\n1\. e4 e5\n2\. Md3$/);
  assert.ok(await reviewSquare(review, "e2", "white-pawn").isVisible());
  await review.click("#lastMoveButton");
  assert.ok(await reviewSquare(review, "d3", "white-knight").isVisible());
  await review.click("#firstMoveButton");
  assert.ok(await reviewSquare(review, "c1", "white-knight").isVisible());
  await review.close();
  await piece(page, "d3", "N");
  await page.locator("#resetButton").click();
  await piece(page, "c1", "N");
  assert.equal((await snapshot(page)).engine.fen, START_FEN);
});

scenario("Twin Kings shares Standard material and copy UI, with capture, undo, F5 and new game", async (page, context) => {
  const material = page.locator("#twinKingsMaterialValue");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await startTwin(page);
  assert.equal(await page.locator("#twinKingsMovesTitle").innerText(), await page.locator("#movesTitle").textContent());
  assert.equal(await page.locator("#twinKingsHistoryPanel button:visible").count(), 1);
  assert.equal(await material.innerText(), "Cân bằng");
  await play(page, "e2", "e4");
  await play(page, "d7", "d5");
  await play(page, "e4", "d5");
  assert.match(await material.innerText(), /Trắng\s*\+1/);
  await page.click("#undoButton");
  assert.equal(await material.innerText(), "Cân bằng");
  await page.click("#redoButton");
  await page.reload();
  await visible(page, "#twinKingsBoard .square");
  assert.match(await material.innerText(), /Trắng\s*\+1/);
  await page.click("#twinKingsCopyHistoryButton");
  await page.locator("#twinKingsCopyHistoryButton").getByText("✓").waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /^TK\r?\n1\. e4 d5\r?\n2\. exd5$/);
  assert.equal(decodeReview(copied).moves.length, 3);
  await screenshot(page, "material-after-desktop.png");
  await page.click("#resetButton");
  assert.equal(await material.innerText(), "Cân bằng");
  await loadTwin(page, new TwinKings("k6k/8/8/8/8/3n4/2K5/5R1K w - - 0 1"));
  await setting(page, "#languageButton");
  assert.equal(await page.locator("#twinKingsMovesTitle").innerText(), "Moves");
  assert.match(await material.innerText(), /White\s*\+2/);
});

scenario("module failure preserves the active standard board", async page => {
  await play(page, "e2", "e4", false);
  await page.route("**/offline-controller.mjs*", route => route.abort());
  await page.selectOption("#chessTypeSelect", "variants");
  await page.locator("#applySettingsButton").click();
  await visible(page, "#variantNotice");
  assert.match(await page.locator("#variantNotice").innerText(), /tải được Song Vương/);
  await play(page, "e7", "e5", false);
  assert.match(await page.locator("#moveHistory").innerText(), /e5/);
  assert.equal(await getItem(page, SESSION_KEY), null);
});

scenario("cancel a slow module request by changing the draft", async page => {
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  await page.route("**/offline-controller.mjs*", async route => {
    await blocked;
    await route.continue();
  });
  await play(page, "e2", "e4", false);
  await page.selectOption("#chessTypeSelect", "variants");
  const start = page.waitForRequest("**/offline-controller.mjs*");
  await page.locator("#applySettingsButton").click();
  await start;
  await page.selectOption("#chessTypeSelect", "standard");
  const end = page.waitForResponse("**/offline-controller.mjs*");
  release();
  await end;
  await play(page, "e7", "e5", false);
  assert.equal(await getItem(page, SESSION_KEY), null);
});

scenario("F5 and context restart retain en passant, counters, redo and preferences", async (page, context) => {
  const fen = "k6k/8/8/4KPp1/8/8/8/K7 w - g6 0 2";
  const game = new TwinKings(fen);
  game.makeMove({ from: "f5", to: "g6" });
  game.undoMove();
  await loadTwin(page, game);
  assert.equal((await snapshot(page)).engine.fen, fen);
  await setting(page, "#soundButton");
  await setting(page, "#legalMovesButton");
  await setting(page, "#flipButton");
  await setting(page, "#languageButton");
  const previous = await snapshot(page);
  const profile = await context.storageState();
  await page.reload();
  await visible(page, "#twinKingsBoard [data-square]");
  assert.deepEqual(await snapshot(page), previous);
  assert.equal(await page.locator('#twinKingsBoard [data-square]').first().getAttribute("data-square"), "h1");
  assert.match(await page.locator("#chessTypeLabel").innerText(), /Chess Type/);
  assert.match(await page.locator("#soundButton").getAttribute("aria-label"), /off/i);
  assert.match(await page.locator("#legalMovesButton").getAttribute("aria-label"), /off/i);
  await page.locator("#redoButton").click();
  await piece(page, "g6", "P");
  await piece(page, "g5", null);
  assert.match(await page.locator("#twinKingsMoves [data-ply]").last().getAttribute("title"), /en passant/);
  const restarted = await browser.newContext({ storageState: profile });
  try {
    await restarted.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
    const other = await restarted.newPage();
    await other.goto(origin + mount);
    await visible(other, "#twinKingsBoard [data-square]");
    assert.deepEqual(await snapshot(other), previous);
  } finally {
    await restarted.close();
  }
});

scenario("corrupt or unsupported variant save preserves the standard save and retains recoverable data", async page => {
  await play(page, "e2", "e4", false);
  await page.waitForFunction(key => Boolean(JSON.parse(localStorage.getItem(key))?.history?.length), STANDARD_SAVE);
  const standard = await getItem(page, STANDARD_SAVE);
  const unsupported = JSON.stringify({ ...JSON.parse(seed(new TwinKings())), rulesVersion: 999 });
  await setItem(page, SESSION_KEY, unsupported);
  await page.reload();
  await visible(page, "#variantNotice");
  assert.match(await page.locator("#variantNotice").innerText(), /khôi phục/);
  assert.equal(await getItem(page, SESSION_KEY), unsupported);
  assert.equal(JSON.parse(await getItem(page, STANDARD_SAVE)).fen, JSON.parse(standard).fen);
  await startTwin(page);
  const backups = await page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith("ichessVariants.twin-kings.recovery.v1:")).map(key => localStorage.getItem(key)));
  assert.deepEqual(backups, [unsupported]);
});

for (const [promotion, expected] of [["r", "R"], ["b", "B"], ["n", "N"]]) {
  scenario("promotion " + promotion + " is offered without Queen", async page => {
    const game = new TwinKings("k6k/4P3/8/8/8/8/8/K6K w - - 0 1");
    await loadTwin(page, game);
    if (promotion === "n") await setting(page, "#languageButton");
    await verifyLayout(page);
    await play(page, "e7", "e8");
    await visible(page, "#twinKingsPromotion[open]");
    const options = page.locator("#twinKingsPromotionChoices [data-promotion]");
    assert.deepEqual(await options.evaluateAll(nodes => nodes.map(node => node.dataset.promotion).sort()), ["b", "n", "r"]);
    if (promotion === "n") await screenshot(page, "desktop-1280-light-en-promotion.png");
    await page.locator('[data-promotion="' + promotion + '"]').click();
    await piece(page, "e8", expected);
    await hidden(page, "#twinKingsPromotion");
    assert.match(await page.locator("#twinKingsMoves").innerText(), /=[RXBNTM]/);
  }, { viewport: { width: 1280, height: 720 } });
}

scenario("no castling, pinned en passant stays illegal, and both checks must be resolved", async page => {
  await loadTwin(page, new TwinKings("k5k1/8/8/8/8/8/8/K3K2R w - - 0 1"));
  await play(page, "e1", "g1");
  await piece(page, "e1", "K");
  assert.equal((await snapshot(page)).engine.moves.length, 0);
  await loadTwin(page, new TwinKings("k6k/8/8/4KPpr/8/8/8/K7 w - g6 0 2"));
  await play(page, "f5", "g6");
  await piece(page, "f5", "P");
  await piece(page, "g5", "p");
  await loadTwin(page, new TwinKings("k6k/8/8/8/K2r4/8/5B2/3K4 w - - 0 1"));
  await statusMatches(page, /Cả hai Vua đang bị chiếu/);
  const checks = () => page.locator("#twinKingsBoard .checked-king").evaluateAll(nodes => nodes.map(node => node.dataset.square));
  assert.deepEqual(await checks(), ["a4", "d1"]);
  await play(page, "a4", "a3");
  assert.deepEqual(await checks(), ["a4", "d1"]);
  await play(page, "f2", "d4");
  await piece(page, "d4", "B");
  assert.deepEqual(await checks(), ["h8"]);
  assert.equal((await snapshot(page)).phase, "playing");
});

const terminalCases = [
  ["single mate", "k6k/8/8/8/8/8/1R6/2R1K2K w - - 99 1", [], "c1a1", /Chiếu bí!/, /Checkmate!/],
  ["double mate", "r1k4k/8/8/8/n7/8/8/K2K4 b - - 99 1", [], "a4c3", /Cả hai Vua đều bị chiếu bí/, /Both kings are checkmated/],
  ["stalemate", "1rk2kr1/8/8/8/8/2r5/8/K6K b - - 0 1", [], "c3c2", /hết nước đi hợp lệ/, /Stalemate/],
  ["four kings", "k6k/8/8/8/8/3b4/2K5/7K w - - 0 1", [], "c2d3", /chỉ còn bốn Vua/, /only the four kings/i],
  ["threefold", START_FEN, ["c1b3", "c8b6", "b3c1", "b6c8", "c1b3", "c8b6", "b3c1"], "b6c8", /lặp lại ba lần/, /three times/],
  ["fifty moves", START_FEN.replace(" 0 1", " 99 1"), [], "c1b3", /50 nước/, /50-move/]
];
for (const [reason, fen, preparation, last, vi, en] of terminalCases) {
  scenario("terminal result and lockout in VI and EN: " + reason, async page => {
    const game = new TwinKings(fen);
    for (const move of preparation) assert.ok(game.makeMove({ from: move.slice(0, 2), to: move.slice(2) }));
    await loadTwin(page, game);
    await play(page, last.slice(0, 2), last.slice(2));
    await statusMatches(page, vi);
    const finished = await snapshot(page);
    assert.equal(finished.phase, "finished");
    assert.equal(await page.locator("#twinKingsBoard").getAttribute("aria-disabled"), "true");
    await sq(page, last.slice(2)).dispatchEvent("click", { detail: 0 });
    await sq(page, last.slice(0, 2)).dispatchEvent("click", { detail: 0 });
    assert.deepEqual(await snapshot(page), finished);
    await setting(page, "#languageButton");
    await statusMatches(page, en);
    if (reason === "double mate") await screenshot(page, "desktop-1440-light-en-double-mate.png");
  });
}

scenario("terminal F5 defaults to Standard and completed games replay without duplicate history", async page => {
  await setItem(page, STANDARD_HISTORY, "[]");
  await loadTwin(page, new TwinKings("k6k/8/8/8/8/3b4/2K5/7K w - - 0 1"));
  await play(page, "c2", "d3");
  await statusMatches(page, /chỉ còn bốn Vua/);
  const done = await snapshot(page);
  await page.reload();
  await visible(page, "#board .square");
  assert.equal(await page.locator("#chessTypeSelect").inputValue(), "standard");
  assert.equal(await getItem(page, SESSION_KEY), null);
  assert.equal(await getItem(page, STANDARD_HISTORY), "[]");
  await startTwin(page);
  await page.locator("#twinKingsHistoryButton").click();
  const review = await openReview(page, "#twinKingsSavedGames button");
  assert.ok(await reviewSquare(review, "d3", "black-bishop").isVisible());
  await review.click("#lastMoveButton");
  assert.ok(await reviewSquare(review, "d3", "white-king").isVisible());
  assert.match(await review.locator("#replayStatus").innerText(), /chỉ còn bốn Vua/);
  await review.close();
  await page.locator("#resetButton").click();
  assert.equal((await snapshot(page)).engine.fen, START_FEN);
  assert.deepEqual(await page.evaluate(prefix => Object.keys(localStorage).filter(key => key.startsWith(prefix)), HISTORY_PREFIX),
    [HISTORY_PREFIX + done.gameId]);
});

scenario("390px touch, dark VI and light EN fit, including the promotion dialog", async page => {
  await startTwin(page);
  await sq(page, "e2").tap();
  await sq(page, "e4").tap();
  await piece(page, "e4", "P");
  await verifyLayout(page, true);
  await setting(page, "#themeButton");
  await screenshot(page, "mobile-390-dark-vi.png");
  await setting(page, "#languageButton");
  await setting(page, "#themeButton");
  await loadTwin(page, new TwinKings("k6k/4P3/8/8/8/8/8/K6K w - - 0 1"));
  await sq(page, "e7").tap();
  await sq(page, "e8").tap();
  const dialog = page.locator("#twinKingsPromotion[open]");
  assert.match(await dialog.innerText(), /Choose a promotion/);
  const box = await dialog.boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 391);
  await screenshot(page, "mobile-390-light-en-promotion.png");
  await page.locator('[data-promotion="b"]').tap();
  await piece(page, "e8", "B");
}, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

scenario("legacy castling, queen promotion, undo/redo and reset", async page => {
  const version = { version: 1, mode: "local", history: [], language: "vi", theme: "light", boardTheme: "classic" };
  await setItem(page, STANDARD_SAVE, JSON.stringify({
    ...version, fen: "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"
  }));
  await page.reload();
  await visible(page, '#board [data-square="h1"] img[src*="rook"]');
  await hidden(page, '#board [data-square="f1"] img');
  await hidden(page, '#board [data-square="g1"] img');
  await play(page, "e1", "g1", false);
  await visible(page, '#board [data-square="g1"] img[src*="king"]');
  assert.match(await page.locator("#moveHistory").innerText(), /O-O|0-0/);
  await page.locator("#undoButton").click();
  assert.equal(await sq(page, "e1", false).locator("img").count(), 1);
  await page.locator("#redoButton").click();
  assert.equal(await sq(page, "g1", false).locator("img").count(), 1);
  await page.locator("#resetButton").click();
  assert.match(await sq(page, "d1", false).locator("img").getAttribute("src"), /queen/);
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.fen ===
    "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", STANDARD_SAVE);
  await setItem(page, STANDARD_SAVE, JSON.stringify({
    ...version, fen: "k7/4P3/8/8/8/8/8/7K w - - 0 1"
  }));
  await page.reload();
  await visible(page, '#board [data-square="e7"].white-piece img[src*="pawn"]');
  await play(page, "e7", "e8", false);
  await visible(page, "#promotionPicker button");
  await page.locator('#promotionPicker button').filter({ has: page.locator('img[src*="queen"]') }).click();
  assert.match(await sq(page, "e8", false).locator("img").getAttribute("src"), /queen/);
});

scenario("legacy mock Online room retains its Start guard when variant selection is drafted", async page => {
  await page.selectOption("#modeSelect", "online");
  await page.locator("#applySettingsButton").click();
  await page.locator("#onlineCreateRoomButton").click();
  await visible(page, "#onlineRoomCloseButton");
  await page.locator("#onlineRoomCloseButton").click();
  assert.ok(await page.locator("#modeSelect").isDisabled());
  await page.selectOption("#chessTypeSelect", "variants");
  assert.ok(await page.locator("#applySettingsButton").isDisabled());
  assert.match(await page.locator("#variantNotice").innerText(), /rời phòng Online/);
  await hidden(page, "#twinKingsBoard");
  assert.equal(await getItem(page, SESSION_KEY), null);
});

scenario("legacy history and replay remain available", async page => {
  await page.route("**/manual-review.mjs*", route => route.abort());
  await play(page, "f2", "f3", false);
  await play(page, "e7", "e5", false);
  await play(page, "g2", "g4", false);
  await play(page, "d8", "h4", false);
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key) || "[]").length === 1, STANDARD_HISTORY);
  const old = await getItem(page, STANDARD_HISTORY);
  await page.reload();
  await page.locator("#gameHistoryButton").click();
  await visible(page, "#gameHistoryList button");
  const actions = await page.locator("#gameHistoryList button").allTextContents();
  assert.ok(actions.some(text => /phân tích|xem lại/i.test(text)), actions.join(" / "));
  await page.locator("#gameHistoryList button").filter({ hasText: /phân tích|xem lại/i }).first().click();
  await page.waitForURL("**/replay/**");
  await page.locator("#moveList").getByText(/Qh4|Hh4|h4/i).waitFor();
  assert.equal(await getItem(page, STANDARD_HISTORY), old);
});

for (const mode of ["turtle-newborn", "turtle-standard", "turtle-2", "turtle-3", "bee-1", "bee-2"]) {
  scenario("legacy public Bot responds: " + mode, async page => {
    await page.selectOption("#modeSelect", mode);
    await page.selectOption("#playerColorSelect", "w");
    await page.locator("#applySettingsButton").click();
    await play(page, "e2", "e4", false);
    if (mode === "bee-2") await page.selectOption("#chessTypeSelect", "variants");
    await visible(page, "#board .square.last-move.black-piece");
    await hidden(page, "#twinKingsBoard");
  });
}

scenario("legacy Bee 3 Worker still returns a legal standard move", async page => {
  const result = await page.evaluate(() => new Promise((resolve, reject) => {
    const worker = new Worker("bots/bee3-worker.js");
    const fail = setTimeout(() => { worker.terminate(); reject(new Error("Bee 3 timed out")); }, 15000);
    worker.onerror = error => { clearTimeout(fail); worker.terminate(); reject(new Error(error.message)); };
    worker.onmessage = ({ data }) => {
      if (data.type === "bee3WorkerLoaded") {
        worker.postMessage({ type: "chooseBee3Move", requestId: 1, fen: new window.Chess().fen(), botColor: "w" });
      } else if (data.type === "bee3MoveResult") {
        clearTimeout(fail);
        worker.terminate();
        resolve(Boolean(!data.error && data.move && new window.Chess().move(data.move)));
      }
    };
  }));
  assert.equal(result, true);
});

if (process.env.ICHESS_QA_HEAD_BASELINE === "1") {
  scenario("baseline and current expose identical standard mode choices", async page => {
    const readModes = () => page.locator("#modeSelect option").evaluateAll(nodes => nodes.map(node => [node.value, node.textContent]));
    const actual = await readModes();
    await page.goto(origin + "/baseline/");
    await visible(page, "#board .square");
    assert.deepEqual(await readModes(), actual);
  });
}

async function chooseBotMode(page, color) {
  await page.selectOption("#chessTypeSelect", "variants");
  await page.selectOption("#twinKingsModeSelect", "bot");
  await page.selectOption("#twinKingsColorSelect", color);
}

async function awaitPlies(page, plies) {
  await page.waitForFunction(([key, count]) => JSON.parse(localStorage.getItem(key))?.engine.moves.length === count,
    [SESSION_KEY, plies], { timeout: 5500 });
}

function interceptWorkers() {
  window.qaBotWorkers = [];
  window.Worker = class {
    constructor(url) {
      this.url = String(url);
      window.qaBotWorkers.push(this);
    }
    postMessage(request) { this.request = request; }
    terminate() { this.terminated = true; }
  };
}

async function finishWorker(page, index, from, to) {
  await page.evaluate(([n, from, to]) => {
    const worker = window.qaBotWorkers[n];
    const { id, gameId } = worker.request;
    worker.onmessage({ data: { id, gameId, type: "result", move: { from, to }, depth: 3 } });
  }, [index, from, to]);
}

const workers = page => page.evaluate(() => window.qaBotWorkers.map(worker => Boolean(worker.terminated)));

scenario("real Worker opens for Black, keeps UI responsive and respects a changed draft", async (page, context, t) => {
  await chooseBotMode(page, "b");
  const started = Date.now();
  const firstWorker = page.waitForEvent("worker");
  await page.locator("#applySettingsButton").click();
  await firstWorker;
  assert.equal(await page.locator("#twinKingsBoard").getAttribute("aria-disabled"), "true");
  await sq(page, "e2").dispatchEvent("click", { detail: 0 });
  await sq(page, "e4").dispatchEvent("click", { detail: 0 });
  await setting(page, "#themeButton");
  await page.selectOption("#twinKingsModeSelect", "local");
  assert.match(await page.locator("#applySettingsButton").getAttribute("class"), /apply-pending/);
  await awaitPlies(page, 1);
  const first = await snapshot(page);
  const openingLatency = Date.now() - started;
  t.diagnostic("Chrome first move with module/Worker start and UI actions: " + openingLatency + " ms");
  assert.equal(first.mode, "bot");
  assert.equal(first.playerColor, "b");
  assert.equal(first.botColor, "w");
  assert.equal(first.engine.moves[0].color, "w");
  assert.equal(first.flipped, true);
  assert.equal(await page.locator("#twinKingsBoard").getAttribute("aria-disabled"), "false");
  await page.selectOption("#twinKingsModeSelect", "bot");
  await screenshot(page, "bot-dark-vi-1440.png");
  await page.selectOption("#twinKingsColorSelect", "w");
  assert.match(await page.locator("#applySettingsButton").getAttribute("class"), /apply-pending/);
  assert.equal((await snapshot(page)).playerColor, "b");
  await page.selectOption("#twinKingsModeSelect", "local");
  await page.locator("#applySettingsButton").click();
  await awaitPlies(page, 0);
  assert.equal((await snapshot(page)).mode, "local");
  assert.equal((await snapshot(page)).engine.fen, START_FEN);
});

scenario("a failed Worker module leaves a single legal fallback move", async page => {
  let blocked = 0;
  await page.route("**/bot-worker.mjs", route => {
    blocked++;
    return route.abort();
  });
  await chooseBotMode(page, "b");
  await page.locator("#applySettingsButton").click();
  await awaitPlies(page, 1);
  assert.equal(blocked, 1);
  const saved = await snapshot(page);
  assert.equal(saved.engine.moves[0].color, "w");
  assert.deepEqual(TwinKings.fromState(saved.engine).exportState(), saved.engine);
  assert.equal(await page.locator("#twinKingsBoard").getAttribute("aria-disabled"), "false");
});

scenario("restart, undo and redo while thinking cancel the correct request", async page => {
  await page.evaluate(interceptWorkers);
  await chooseBotMode(page, "b");
  await page.locator("#applySettingsButton").click();
  await visible(page, "#twinKingsBoard .square");
  assert.deepEqual(await workers(page), [false]);
  await page.locator("#resetButton").click();
  const reset = await snapshot(page);
  assert.equal(reset.mode, "bot");
  assert.equal(reset.playerColor, "b");
  assert.deepEqual(await workers(page), [true, false]);
  await finishWorker(page, 0, "e2", "e4");
  assert.equal((await snapshot(page)).engine.moves.length, 0);
  await finishWorker(page, 1, "e2", "e4");
  await awaitPlies(page, 1);
  await play(page, "e7", "e5");
  assert.deepEqual(await workers(page), [true, true, false]);
  await page.locator("#undoButton").click();
  assert.deepEqual(await workers(page), [true, true, true]);
  await finishWorker(page, 2, "c1", "d3");
  await awaitPlies(page, 1);
  await page.locator("#redoButton").click();
  assert.deepEqual(await workers(page), [true, true, true, false]);
  await finishWorker(page, 3, "c1", "d3");
  await awaitPlies(page, 3);
  await page.locator("#undoButton").click();
  await awaitPlies(page, 1);
  await page.locator("#redoButton").click();
  await awaitPlies(page, 3);
  assert.equal((await workers(page)).length, 4);
});

scenario("random resolves once and F5 on the Bot turn schedules one request", async page => {
  await page.addInitScript(interceptWorkers);
  await page.evaluate(interceptWorkers);
  await chooseBotMode(page, "random");
  assert.equal(await getItem(page, SESSION_KEY), null);
  await page.locator("#applySettingsButton").click();
  await visible(page, "#twinKingsBoard .square");
  const initial = await snapshot(page);
  assert.ok(["w", "b"].includes(initial.playerColor));
  if (initial.playerColor === "w") await play(page, "e2", "e4");
  const before = await snapshot(page);
  assert.deepEqual(await workers(page), [false]);
  await page.reload();
  await visible(page, "#twinKingsBoard .square");
  assert.deepEqual(await workers(page), [false]);
  assert.equal((await snapshot(page)).playerColor, initial.playerColor);
  assert.deepEqual((await snapshot(page)).engine, before.engine);
  const white = initial.botColor === "w";
  await finishWorker(page, 0, white ? "e2" : "e7", white ? "e4" : "e5");
  await awaitPlies(page, before.engine.moves.length + 1);
  assert.deepEqual(await workers(page), [true]);
});

scenario("replay grading uses the standard page without running or interrupting the match Bot", async (page, context) => {
  await context.addInitScript(interceptWorkers);
  await page.evaluate(interceptWorkers);
  await chooseBotMode(page, "w");
  await page.click("#applySettingsButton");
  await visible(page, "#twinKingsBoard .square");
  await play(page, "e2", "e4");
  assert.deepEqual(await workers(page), [false]);
  const before = await snapshot(page);
  const review = await openReview(page);
  assert.deepEqual(await workers(page), [false]);
  assert.deepEqual(await workers(review), []);
  await review.click("#nextMoveButton");
  for (const grade of ["!!", "!", "!?", "?!", "?", "??"]) {
    const button = review.locator('[data-annotation="' + grade + '"]');
    await button.click();
    assert.ok(await button.evaluate(node => node.classList.contains("active")));
    assert.ok((await review.locator(".move-chip.active").innerText()).includes(grade));
  }
  await review.click('[data-annotation=""]');
  await review.fill("#moveCommentInput", "Control the centre.");
  await review.click("#firstMoveButton");
  assert.ok(await review.locator("#moveCommentInput").isDisabled());
  await review.click("#nextMoveButton");
  assert.equal(await review.inputValue("#moveCommentInput"), "Control the centre.");
  await review.fill("#moveCommentInput", "");
  await review.click("#prevMoveButton");
  await review.click("#lastMoveButton");
  assert.equal(await review.inputValue("#moveCommentInput"), "");
  assert.deepEqual(await snapshot(page), before);
  await finishWorker(page, 0, "e7", "e5");
  await awaitPlies(page, 2);
  assert.equal(await review.locator(".move-chip.active").count(), 1);
  assert.equal(await reviewSquare(review, "e5").count(), 0);
  assert.deepEqual(await workers(review), []);
  await review.close();
});

scenario("legacy notes and Standard review survive terminal F5 and Twin Kings import/export", async (page, context) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const standardKey = "ichessReplayReview.v1";
  const standard = await context.newPage();
  await standard.goto(origin + mount + "replay/");
  await visible(standard, "#replayBoard .square");
  await standard.fill("#notationInput", "1. e4 e5 2. Nf3 Nc6");
  await standard.click("#loadGameButton");
  await standard.click("#lastMoveButton");
  await standard.click('[data-annotation="!"]');
  await standard.fill("#moveCommentInput", "Standard note");
  assert.ok(await standard.locator("#copyTwinJsonButton").isHidden());
  await standard.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.parsedMoves?.[3]?.comment === "Standard note", standardKey);
  const standardSaved = await getItem(standard, standardKey);
  await screenshot(standard, "r2-replay-standard-1280.png");
  await standard.close();

  const game = new TwinKings("k6k/8/8/8/8/3b4/2K5/7K w - - 0 1");
  await loadTwin(page, game);
  await play(page, "c2", "d3");
  const done = await snapshot(page);
  const archive = await getItem(page, HISTORY_PREFIX + done.gameId);
  const noteKey = "1|" + game.fen() + "|c2d3";
  const old = { [noteKey]: { grade: "!?", comment: "Ghi chú từ V3." }, ["9|other-branch"]: { grade: "!", comment: "Keep" } };
  await setItem(page, NOTES_PREFIX + done.gameId, JSON.stringify(old));
  let review = await openReview(page);
  await review.click("#lastMoveButton");
  assert.equal(await review.inputValue("#moveCommentInput"), old[noteKey].comment);
  assert.ok(await review.locator('[data-annotation="!?"]').evaluate(node => node.classList.contains("active")));
  const comment = 'Nhận xét có {ngoặc} và "trích dẫn".\nDòng thứ hai.';
  await review.fill("#moveCommentInput", comment);
  assert.equal(await getItem(page, HISTORY_PREFIX + done.gameId), archive);
  await review.reload();
  await review.locator("#replayStatus").getByText(/Song Vương/).waitFor();
  assert.equal(await review.inputValue("#moveCommentInput"), comment);
  await review.close();
  await page.reload();
  await visible(page, "#board .square");
  await startTwin(page);
  await page.click("#twinKingsHistoryButton");
  review = await openReview(page, "#twinKingsSavedGames button");
  await review.click("#lastMoveButton");
  assert.equal(await review.inputValue("#moveCommentInput"), comment);
  await review.click("#replayLanguageButton");
  await review.selectOption("#outputNotationSelect", "EN");
  assert.match(await review.locator("#moveList .move-chip.active").innerText(), /Kxd3/);
  assert.match(await review.inputValue("#notationInput"), /1\. Kxd3!\?/);
  await review.click("#loadGameButton");
  await review.locator("#parseStatus").getByText(/game loaded/).waitFor();
  await review.click("#lastMoveButton");
  assert.equal(await review.inputValue("#moveCommentInput"), comment);
  await review.click("#copyWithCommentsButton");
  await review.locator("#parseStatus").getByText(/Copied/).waitFor();
  const copied = await review.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /^TK\r?\n/);
  assert.match(copied, /1\. Kxd3!\?/);
  assert.ok(!copied.includes(done.gameId));
  await screenshot(review, "r2-replay-twin-en-1280.png");
  await review.click("#copyTwinJsonButton");
  await review.waitForFunction(async () => (await navigator.clipboard.readText()).includes('"initialFen"'));
  const json = await review.evaluate(() => navigator.clipboard.readText());
  assert.deepEqual(decodeReview(copied), decodeReview(json));
  assert.equal(decodeReview(json).data.initialFen, game.fen());
  await review.fill("#notationInput", json.replace('"rulesVersion": 1', '"rulesVersion": 9'));
  await review.click("#loadGameButton");
  await review.locator("#parseStatus").getByText(/unsupported/).waitFor();
  assert.ok(await reviewSquare(review, "d3", "white-king").isVisible());
  await review.fill("#notationInput", copied.replace(/^TK/, "SV"));
  await review.click("#loadGameButton");
  await review.locator("#parseStatus").getByText(/game loaded/).waitFor();
  await review.click("#lastMoveButton");
  assert.equal(await review.inputValue("#moveCommentInput"), comment);
  await review.fill("#notationInput", json);
  await review.click("#loadGameButton");
  await review.waitForFunction(() => !document.getElementById("nextMoveButton").disabled);
  await review.click("#lastMoveButton");
  assert.equal(await review.inputValue("#moveCommentInput"), comment);
  assert.deepEqual(JSON.parse(await getItem(page, NOTES_PREFIX + done.gameId))["9|other-branch"], old["9|other-branch"]);
  assert.equal(await getItem(page, standardKey), standardSaved);

  await review.fill("#notationInput", '[Variant "Twin Kings"]\n[FEN "' + game.fen() +
    '"]\n\n1. Vua c2 × d3 (bắt Tượng) !? {"V3 copy"}');
  await review.click("#loadGameButton");
  await review.waitForFunction(() => !document.getElementById("nextMoveButton").disabled);
  await review.click("#lastMoveButton");
  assert.equal(await review.inputValue("#moveCommentInput"), "V3 copy");
  await review.close();
  const standardAgain = await context.newPage();
  await standardAgain.goto(origin + mount + "replay/");
  await standardAgain.locator("#replayStatus").getByText(/Nc6|Mc6/).waitFor();
  assert.equal(await standardAgain.inputValue("#moveCommentInput"), "Standard note");
  assert.ok(await reviewSquare(standardAgain, "d1", "white-queen").isVisible());
}, { viewport: { width: 1280, height: 720 } });

scenario("mobile replay reconstructs en passant and promotion without changing the live game", async page => {
  const game = new TwinKings("k6k/4P3/8/4KPp1/8/8/8/K7 w - g6 0 2");
  for (const [from, to, promotion] of [["f5", "g6"], ["a8", "b8"], ["e7", "e8", "n"]]) {
    assert.ok(game.makeMove({ from, to, promotion }));
  }
  await loadTwin(page, game);
  const before = await snapshot(page);
  const review = await openReview(page);
  const readable = await review.inputValue("#notationInput");
  assert.match(readable, /2\. fxg6 Vb8\n3\. e8=M/);
  const decoded = decodeReview(readable);
  assert.equal(decoded.data.initialFen, game.exportState().initialFen);
  assert.deepEqual(decoded.frames.at(-1).board, game.board());
  await review.tap("#nextMoveButton");
  assert.equal(await reviewSquare(review, "g5").count(), 0);
  assert.ok(await reviewSquare(review, "g6", "white-pawn").isVisible());
  await review.tap("#firstMoveButton");
  assert.ok(await reviewSquare(review, "g5", "black-pawn").isVisible());
  await review.tap("#lastMoveButton");
  assert.ok(await reviewSquare(review, "e8", "white-knight").isVisible());
  await review.tap('[data-annotation="!"]');
  assert.ok(await review.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await verifyLayout(page, true);
  await screenshot(review, "r2-replay-twin-vi-390.png");
  assert.deepEqual(await snapshot(page), before);
}, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

scenario("a long Twin Kings scoresheet scrolls inside its card on a 360px mobile viewport", async page => {
  const game = new TwinKings();
  let state = 2026;
  for (let ply = 0; ply < 70; ply++) {
    const moves = game.legalMoves();
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    assert.ok(game.makeMove(moves[state % moves.length]));
  }
  await loadTwin(page, game);
  const scoresheet = page.locator("#twinKingsMoves");
  assert.equal(await scoresheet.locator(".history-row").count(), 35);
  assert.ok(await scoresheet.evaluate(node => node.scrollHeight > node.clientHeight && node.scrollTop > 0));
  assert.equal(await scoresheet.locator(".active").getAttribute("data-ply"), "70");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await screenshot(page, "r2-scoresheet-twin-360.png");
}, { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });
