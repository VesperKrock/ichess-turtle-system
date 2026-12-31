import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveDuckReview } from "./duck-preview.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const production = process.env.ICHESS_DUCK_LIVE_QA === "1";
const local = production ? null : await serveDuckReview();
const url = (production ? "https://vesperkrock.github.io" : local.origin) + "/ichess-turtle-system/";
const onlinePath = production ? "/functions/v1/extra-8x8-online" : "/extra-8x8-qa";
const browser = await chromium.launch({ channel: "chrome" });
const evidence = resolve(process.env.ICHESS_CAPTURE_QA ?? "variants/_handoff/turtle-duck-evidence");
await mkdir(evidence, { recursive: true });
const errors = [];
const session = "ichessVariants.duck-chess.session.v1";
const history = "ichessGameHistory.v1";
const square = (page, name) => page.locator(`#board [data-square="${name}"]`);
const token = (page, name) => square(page, name).locator(".duck-piece");
const marker = (page, name) => page.locator(`#board [data-square="${name}"].duck-placement-target`);
const ply = (page, n) => page.waitForFunction(n => document.querySelectorAll("#moveHistory [data-ply]").length === n, n);
const picture = (page, name) => page.screenshot({ path: resolve(evidence, name + ".png") });
const modal = page => page.locator("#onlineRoomModal");

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1370, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"], ...options });
  await context.addInitScript(() => {
    const fixture = sessionStorage.getItem("duck-qa-fixture");
    if (fixture) {
      sessionStorage.removeItem("duck-qa-fixture");
      localStorage.setItem("ichessVariants.active-8x8.v1", "duck-chess");
      localStorage.setItem("ichessVariants.duck-chess.session.v1", JSON.stringify({ variant: "duck-chess", version: 1,
        duckInitialFen: fixture, fen: fixture, history: [], mode: "local", language: "en", soundEnabled: false }));
    }
    const WorkerClass = window.Worker;
    window.duckQa = { requests: [], replies: [], workers: 0 };
    window.Worker = class extends WorkerClass {
      constructor(url, options) {
        super(url, options);
        this.observed = String(url).endsWith("bot-worker.js?v=duck");
        if (this.observed) {
          duckQa.workers++;
          this.addEventListener("message", ({ data }) => duckQa.replies.push({ at: performance.now(), ...data }));
        }
      }
      postMessage(data, ...args) {
        if (this.observed) duckQa.requests.push({ at: performance.now(), ...data });
        return super.postMessage(data, ...args);
      }
    };
  });
  const page = await context.newPage();
  page.setDefaultTimeout(11000);
  page.on("pageerror", error => errors.push(error.stack || error.message));
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource:")) errors.push(message.text());
  });
  page.on("response", async response => {
    if (response.status() < 400 || response.url().endsWith("favicon.ico")) return;
    if (production && response.status() === 404 && response.url() === new URL("supabase-config.js", url).href) return;
    if (response.url().endsWith(onlinePath)) {
      const request = response.request().postDataJSON();
      const body = await response.json().catch(() => ({}));
      errors.push(`${response.status()} ${request.op}/${request.kind ?? ""} ${body.reason ?? ""}`);
    } else errors.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(url);
  await square(page, "e2").waitFor();
  return { page, context };
}

async function choose(page, mode) {
  await page.selectOption("#chessTypeSelect", "variants");
  await page.selectOption("#variantSelect", "duck-chess");
  await page.selectOption("#twinKingsModeSelect", mode);
  await page.click("#applySettingsButton");
}

async function pieceMove(page, from, to) {
  await square(page, from).click();
  await square(page, to).click();
}

async function drag(page, from, to) {
  const a = await square(page, from).boundingBox();
  const b = await square(page, to).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
}

async function restore(page, fen) {
  await page.evaluate(fen => sessionStorage.setItem("duck-qa-fixture", fen), fen);
  await page.reload();
  await square(page, "e2").waitFor();
}

async function replay(context, record, endSquare, final = /Duck Chess/) {
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url + "replay/");
  await page.fill("#notationInput", record);
  await page.selectOption("#inputNotationSelect", "EN");
  await page.click("#loadGameButton");
  await page.click("#nextMoveButton");
  await page.locator('#replayBoard [data-square="e4"] img[src*="white-pawn"]').waitFor();
  assert.equal(await page.locator("#replayBoard .replay-duck").count(), 0);
  await page.locator("#replayBoard .replay-duck").waitFor();
  await page.click("#lastMoveButton");
  await page.locator(`#replayBoard [data-square="${endSquare}"] .replay-duck`).waitFor();
  assert.match(await page.locator("#replayStatus").textContent(), final);
  await picture(page, "duck-replay-" + endSquare);
  await page.close();
}

async function offline() {
  const { page, context } = await open();
  await choose(page, "local");
  await pieceMove(page, "e2", "e4");
  await marker(page, "e2").waitFor();
  assert.match(await page.locator("#status").textContent(), /Hãy đặt Vịt|Place the duck/i);
  assert.equal(await page.locator(".duck-piece").count(), 0);
  await ply(page, 0);
  await picture(page, "duck-local-draft-desktop");
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.duckDraft?.from === "e2", session);
  await page.reload();
  await marker(page, "e2").waitFor();
  await square(page, "c4").click({ button: "right" });
  assert.equal(await page.locator("#board .annotation-layer circle").count(), 1);
  await square(page, "e4").click();
  await ply(page, 0);
  const button = page.locator('#board .duck-placement-target[tabindex="0"]');
  const first = await button.getAttribute("data-square");
  await button.focus();
  await page.keyboard.press("ArrowRight");
  const target = await page.locator("#board .duck-placement-target:focus").getAttribute("data-square");
  assert.notEqual(target, first);
  assert.match(await page.locator("#board .duck-placement-target:focus").getAttribute("aria-label"), new RegExp(target));
  await page.keyboard.press("Enter");
  await ply(page, 1);
  await token(page, target).waitFor();
  await pieceMove(page, "d7", "d5");
  await square(page, target).click();
  await ply(page, 1);
  await page.keyboard.press("Escape");
  await square(page, "d7").locator("img").waitFor();
  await pieceMove(page, "d7", "d5");
  await drag(page, target, "g6");
  await ply(page, 2);
  await token(page, "g6").waitFor();
  await page.click("#undoButton");
  await ply(page, 1);
  await token(page, target).waitFor();
  await page.click("#redoButton");
  await ply(page, 2);
  await token(page, "g6").waitFor();
  await page.click("#copyHistoryButton");
  const record = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(record, /\[Variant "duck-chess"\]/);
  assert.match(record, /d5@g6/);
  await replay(context, record, "g6", /Cờ Vịt|Duck Chess/i);
  await page.click("#resetButton");
  await ply(page, 0);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), history);
  assert.ok(saved.some(item => item.variant === "duck-chess" && item.reason === "unfinished" && item.turns[1].duckAfter === "g6"));
  await restore(page, "4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1");
  await pieceMove(page, "e1", "g1");
  await marker(page, "h1").click();
  await ply(page, 1);
  await square(page, "f1").locator('img[src*="white-rook"]').waitFor();
  await restore(page, "1r5k/P7/8/8/8/8/8/4K3 w - - 0 1");
  await pieceMove(page, "a7", "b8");
  await page.locator('#promotionPicker button:has(img[src*="white-knight"])').click();
  await marker(page, "a7").click();
  await ply(page, 1);
  await square(page, "b8").locator('img[src*="white-knight"]').waitFor();
  await restore(page, "7k/7Q/4*3/8/8/8/8/K7 w - - 0 1");
  await pieceMove(page, "h7", "h8");
  await ply(page, 1);
  await token(page, "e6").waitFor();
  await page.locator("#gameOverOverlay").waitFor();
  assert.match(await page.locator("#gameOverReason").textContent(), /King captured/);
  await restore(page, "K7/PP6/8/8/8/8/8/7k b - - 0 1");
  await pieceMove(page, "h1", "h2");
  assert.equal(await page.locator("#gameOverOverlay").isVisible(), false);
  await marker(page, "b8").click();
  await page.locator("#gameOverOverlay").waitFor();
  assert.match(await page.locator("#gameOverReason").textContent(), /fowling/);
  await picture(page, "duck-fowling");
  await context.close();
  console.log("PASS Local click, drag, keyboard, annotation, stage F5, undo/redo, Copy, Replay, History Safety, castle, promotion and both wins");
}

async function bot(options, tag) {
  const { page, context } = await open(options);
  await choose(page, "bot");
  await pieceMove(page, "e2", "e4");
  await marker(page, "d5").click();
  await page.waitForFunction(() => duckQa.requests.length === 1);
  await square(page, "c4").click({ button: "right" });
  await ply(page, 2);
  const state = await page.evaluate(() => duckQa);
  assert.equal(state.workers, 1);
  assert.equal(state.replies.length, 1);
  assert.equal(state.requests[0].variant, "duck-chess");
  await token(page, state.replies[0].move.duck).waitFor();
  assert.equal(await page.locator("#board .annotation-layer circle").count(), 1);
  await picture(page, "duck-bot-" + tag);
  console.log(JSON.stringify({ pass: tag, botMs: Math.round(state.replies[0].at - state.requests[0].at),
    requestedMs: state.requests[0].time, ...state.replies[0].report }));
  if (tag === "desktop") {
    await page.click("#undoButton");
    await ply(page, 0);
    await page.click("#redoButton");
    await ply(page, 2);
    const knight = state.replies[0].move.duck === "f3" ? "h3" : "f3";
    await pieceMove(page, "g1", knight);
    const placement = page.locator("#board .duck-placement-target").first();
    await placement.click();
    await page.waitForFunction(() => duckQa.requests.length === 2);
    await page.click("#resetButton");
    await ply(page, 0);
    await page.waitForTimeout(1800);
    assert.equal(await page.locator("#moveHistory [data-ply]").count(), 0);
    assert.equal(await page.locator("#board .duck-piece").count(), 0);
    assert.equal(await page.evaluate(() => duckQa.replies.length), 1);
    console.log("PASS Bot Undo/Redo preserves complete turns and restart cancels a live Worker");
  }
  await context.close();
}

async function themes() {
  for (const [tag, viewport] of [["phone", { width: 393, height: 852 }], ["tablet", { width: 1024, height: 768 }]]) {
    const { page, context } = await open({ viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await choose(page, "local");
    await square(page, "e2").tap();
    await square(page, "e4").tap();
    await marker(page, "d5").tap();
    await ply(page, 1);
    await square(page, "e7").tap();
    await square(page, "e5").tap();
    const select = page.locator("#boardThemeSelect");
    const options = await select.locator("option").evaluateAll(rows => rows.map(option => option.value));
    assert.equal(options.length, 6);
    for (const theme of options) {
      await select.evaluate((field, theme) => {
        field.value = theme;
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }, theme);
      const duck = await token(page, "d5").boundingBox();
      const cell = await square(page, "d5").boundingBox();
      assert.ok(duck.x >= cell.x && duck.y >= cell.y && duck.width <= cell.width && duck.height <= cell.height);
      assert.equal(await marker(page, "e7").count(), 1);
      const dot = await marker(page, "e7").evaluate(cell => {
        const style = getComputedStyle(cell, "::before");
        return { background: style.backgroundColor, width: Number.parseFloat(style.width) };
      });
      assert.equal(dot.background, "rgb(16, 93, 85)");
      assert.ok(dot.width >= 6);
      await picture(page, `duck-${tag}-${theme}`);
    }
    await marker(page, "e7").tap();
    await ply(page, 2);
    await context.close();
  }
  console.log("PASS phone and tablet touch, six themes and in-square artwork");
}

async function online() {
  const host = await open(), guest = await open();
  const white = host.page, black = guest.page;
  const sent = [];
  white.on("request", request => {
    if (!request.url().endsWith(onlinePath) || request.method() !== "POST") return;
    const args = request.postDataJSON();
    if (args?.kind === "move") sent.push({ from: args.from, to: args.to, duck: args.duck, revision: args.revision });
  });
  await choose(white, "online");
  await white.selectOption("#onlineTimePresetSelect", "10+5");
  await white.click("#onlineCreateRoomButton");
  await modal(white).waitFor();
  const code = await white.locator("#onlineRoomCodeValue").textContent();
  assert.match(code, /^\d{6}$/);
  await choose(black, "online");
  await black.click("#onlineShowJoinButton");
  await black.fill("#onlineJoinCodeInput", code);
  await black.click("#onlineJoinRoomButton");
  await modal(black).waitFor();
  await white.waitForFunction(() => !/^(Đang chờ\.\.\.|Waiting\.\.\.)$/.test(document.querySelector("#onlineBlackValue").textContent));
  await white.click("#onlineReadyButton");
  await black.locator("#onlineWhiteValue").getByText(/sẵn sàng|ready/i).waitFor();
  await black.click("#onlineReadyButton");
  await Promise.all([white, black].map(page => modal(page).waitFor({ state: "hidden" })));
  await pieceMove(white, "e2", "e4");
  await marker(white, "d5").waitFor();
  assert.equal(sent.length, 0);
  await square(black, "e2").locator("img").waitFor();
  await white.locator("#onlineBoardBottomPlayer.online-board-player--active").waitFor();
  await white.reload();
  await square(white, "e2").locator("img").waitFor();
  await white.locator("#onlineBoardBottomPlayer.online-board-player--active").waitFor();
  await pieceMove(white, "e2", "e4");
  await marker(white, "d5").click();
  await Promise.all([white, black].map(page => ply(page, 1)));
  assert.deepEqual(sent.map(({ from, to, duck }) => ({ from, to, duck })), [{ from: "e2", to: "e4", duck: "d5" }]);
  await pieceMove(black, "g8", "f6");
  await marker(black, "e2").click();
  await Promise.all([white, black].map(page => ply(page, 2)));
  await black.reload();
  await ply(black, 2);
  await token(black, "e2").waitFor();
  await picture(black, "duck-online-reconnected");
  await black.click("#onlineResignButton");
  await black.click("#onlineResignButton");
  await white.locator("#gameOverOverlay").waitFor();
  const items = await white.evaluate(key => JSON.parse(localStorage.getItem(key)), history);
  const saved = items.find(item => item.variant === "duck-chess" && item.mode === "online");
  assert.equal(saved.reason, "resign");
  assert.ok(saved.clock.whiteMs > 0);
  assert.equal(saved.turns[1].duckAfter, "e2");
  await replay(host.context, saved.movesTextEn, "e2", /Đầu hàng|Resignation/i);
  await white.click("#newGameOverlayButton");
  await black.click("#onlineRematchAcceptButton");
  await Promise.all([white, black].map(page => modal(page).waitFor()));
  await Promise.all([white, black].map(page => ply(page, 0)));
  assert.equal(await white.locator(".duck-piece").count(), 0);
  await black.click("#onlineModalLeaveButton");
  await modal(black).waitFor({ state: "hidden" });
  await white.waitForFunction(() => [...document.querySelectorAll("#onlineWhiteValue, #onlineBlackValue")]
    .some(seat => /^(Đang chờ|Waiting)\.\.\.$/.test(seat.textContent)));
  await white.click("#onlineModalLeaveButton");
  await modal(white).waitFor({ state: "hidden" });
  console.log(JSON.stringify({ pass: "two isolated Online contexts", sent, clock: saved.clock, reason: saved.reason }));
  await host.context.close();
  await guest.context.close();
}

try {
  if (!process.env.ICHESS_DUCK_ONLY || process.env.ICHESS_DUCK_ONLY === "offline") await offline();
  if (!process.env.ICHESS_DUCK_ONLY || process.env.ICHESS_DUCK_ONLY === "bot") {
    await bot({}, "desktop");
    await bot({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, "touch");
  }
  if (!process.env.ICHESS_DUCK_ONLY || process.env.ICHESS_DUCK_ONLY === "online") await online();
  if (!process.env.ICHESS_DUCK_ONLY || process.env.ICHESS_DUCK_ONLY === "themes") await themes();
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(errors);
  throw error;
} finally {
  await browser.close();
  if (local) await new Promise(resolve => local.server.close(resolve));
}
