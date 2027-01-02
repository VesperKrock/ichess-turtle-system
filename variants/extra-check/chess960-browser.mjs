import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveGameplay } from "../four-player/qa/serve-gameplay.mjs";
import { onlineHTTP } from "../twin-kings/online/service.mjs";
import { variantOnlineService } from "./online/service.mjs";
import { chess960 } from "./chess960.mjs";

const evidence = resolve(process.env.ICHESS_960_QA ?? "variants/_handoff/chess960-evidence");
const live = process.env.ICHESS_960_QA_URL;
const staged = Boolean(live && process.env.ICHESS_960_QA_STAGED === "1");
await mkdir(evidence, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?
  pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const rows = new Map();
let nextCode = 735900;
const row = value => value ? { state: structuredClone(value.state), now: Date.now() } : null;
const handler = variantOnlineService({
  read: code => row(rows.get(code)),
  owner: owner => row([...rows.values()].find(value => value.owner === owner)),
  create(code, owner, state) {
    if (rows.has(code)) return null;
    rows.set(code, { owner, state: structuredClone(state) });
    return row(rows.get(code));
  },
  cas(code, revision, state) {
    const value = rows.get(code);
    if (value?.state.revision !== revision) return null;
    value.state = structuredClone(state);
    return row(value);
  },
  admit: () => true, legacyExists: () => false
}, { allocate: () => String(++nextCode) });
const local = live && !staged ? null : await serveGameplay(0,
  staged ? null : (request, origin) => onlineHTTP(handler, new Set([origin]))(request));
const url = live ?? local.origin + "/ichess-turtle-system/";
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const modes = { fixed: "fixed-king", full: "full-960" };
const fixedLine = ["e2e4", "a7a6", "g1f3", "a6a5", "f1e2", "a5a4", "e1h1"];
const session = "ichessVariants.chess960.session.v1";
const saved = "ichessGameHistory.v1";
const sq = (page, name) => page.locator('#board [data-square="' + name + '"]');
const ply = (page, count) => page.waitForFunction(n => document.querySelectorAll("#moveHistory [data-ply]").length === n, count);
const picture = (page, name) => page.screenshot({ path: resolve(evidence,
  (staged ? "staged-" : live ? "production-" : "") + name + ".png") });
const read = (page, key) => page.evaluate(name => JSON.parse(localStorage.getItem(name)), key);
const shownSetup = page => page.locator("#chess960Position").textContent().then(label => Number(/^#(\d+)/.exec(label)?.[1]));
const modal = page => page.locator("#onlineRoomModal");

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"], ...options });
  if (staged) await context.route(url + "**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/supabase-config.js")) return route.fulfill({ contentType: "text/javascript", body: "" });
    if (path.endsWith("/supabase-config.public.js")) {
      return route.fulfill({ contentType: "text/javascript",
        body: await readFile(new URL("../../supabase-config.public.js", import.meta.url)) });
    }
    const response = await route.fetch({ url: local.origin + path });
    const headers = response.headers();
    const csp = headers["content-security-policy"];
    if (csp) headers["content-security-policy"] = csp.replace("connect-src 'self'",
      "connect-src 'self' https://wbdegnlpcetjugkqaszn.supabase.co");
    return route.fulfill({ response, headers });
  });
  await context.addInitScript(live => {
    if (!live) window.IChessExtraOnlineConfig = { enabled: true, url: "/extra-8x8-qa" };
    const nativeRandom = Crypto.prototype.getRandomValues;
    Crypto.prototype.getRandomValues = function (words) {
      if (words instanceof Uint32Array && words.length === 1 && Number.isInteger(window.qa960Draw)) {
        words[0] = window.qa960Draw;
        window.qa960Draw = undefined;
        return words;
      }
      return nativeRandom.call(this, words);
    };
    const NativeWorker = window.Worker;
    window.qa960Bot = { workers: 0, requests: [], responses: [] };
    window.Worker = class extends NativeWorker {
      constructor(path, options) {
        super(path, options);
        this.chess960 = String(path).endsWith("/bot-worker.js?v=chess960");
        if (!this.chess960) return;
        qa960Bot.workers++;
        this.addEventListener("message", event => qa960Bot.responses.push({ at: performance.now(), ...event.data }));
      }
      postMessage(message, ...args) {
        if (this.chess960) qa960Bot.requests.push({ at: performance.now(), ...message });
        return super.postMessage(message, ...args);
      }
    };
  }, Boolean(live));
  const page = await context.newPage();
  page.setDefaultTimeout(18000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    const path = new URL(response.url()).pathname;
    if (response.url().startsWith(url) && response.status() >= 400 && !/\/(?:supabase-config\.js|favicon\.ico)$/.test(path)) {
      errors.push(response.status() + " " + path);
    }
    const isEdge = path === "/extra-8x8-qa" || path.endsWith("/extra-8x8-online");
    if (isEdge && response.request().method() === "POST" && response.request().postDataJSON()?.kind === "setup") {
      response.json().then(body => console.log(JSON.stringify({ action: "setup", status: response.status(),
        reason: body.reason ?? null, setup: body.snapshot?.engine.setup ?? null }))).catch(() => {});
    }
  });
  await page.goto(url);
  await sq(page, "e2").waitFor();
  return { page, context };
}

async function choose(page, mode = "local") {
  await page.selectOption("#chessTypeSelect", "variants");
  await page.selectOption("#variantSelect", "chess960");
  await page.selectOption("#twinKingsModeSelect", mode);
  await page.locator("#chess960Position").waitFor();
}
async function shuffleTo(page, mode, id) {
  const prior = await shownSetup(page);
  const current = await page.inputValue("#chess960SetupMode");
  if (current === mode && prior === id) return;
  const options = chess960.ids(mode).filter(candidate => candidate !== prior);
  assert.ok(options.includes(id));
  await page.evaluate(index => { window.qa960Draw = index; }, options.indexOf(id));
  if (current !== mode) await page.selectOption("#chess960SetupMode", mode);
  else await page.click("#chess960Shuffle");
  await page.waitForFunction(value => document.querySelector("#chess960Position").textContent.startsWith("#" + value[0]) &&
    document.querySelector("#chess960SetupMode").value === value[1], [id, mode]);
  assert.equal(await shownSetup(page), id);
}
async function move(page, path, input = "click") {
  const from = sq(page, path.slice(0, 2));
  const to = sq(page, path.slice(2, 4));
  if (input === "drag") {
    await from.dragTo(to);
  } else {
    await from[input]();
    await to[input]();
  }
}
async function piece(page, square, name) {
  await sq(page, square).locator('img[src*="' + name + '."]').waitFor();
}
async function copy(page) {
  await page.click("#copyHistoryButton");
  return page.evaluate(() => navigator.clipboard.readText());
}

async function offline() {
  const { page, context } = await open();
  await move(page, "e2e4");
  await ply(page, 1);
  await choose(page);
  assert.equal(await page.inputValue("#chess960SetupMode"), modes.fixed);
  await piece(page, "e1", "white-king");
  await move(page, "e2e4");
  await ply(page, 0);
  assert.equal(await read(page, session), null);
  const oldHistory = await read(page, saved);
  const original = await shownSetup(page);
  await page.click("#chess960Shuffle");
  assert.notEqual(await shownSetup(page), original);
  await shuffleTo(page, modes.full, 3);
  await picture(page, "full-preview");
  assert.deepEqual(await read(page, saved), oldHistory);
  assert.equal(await page.evaluate(() => qa960Bot.workers), 0);
  await piece(page, "f1", "white-king");
  await page.click("#applySettingsButton");
  assert.ok(await page.locator("#chess960Shuffle").isDisabled());
  await move(page, "f1g1");
  await ply(page, 1);
  await piece(page, "g1", "white-king");
  await piece(page, "f1", "white-rook");
  await move(page, "f8g8", "drag");
  await ply(page, 2);
  await piece(page, "g8", "black-king");
  await page.click("#undoButton");
  await piece(page, "f8", "black-king");
  await page.click("#redoButton");
  await piece(page, "g8", "black-king");
  const text = await copy(page);
  assert.match(text, /\[Chess960Mode "full-960"\]/);
  assert.match(text, /\[Chess960Position "3"\]/);
  assert.match(text, /O-O O-O/);
  await page.reload();
  await ply(page, 2);
  assert.deepEqual((await read(page, session)).setup, chess960.setup(modes.full, 3));
  await piece(page, "g1", "white-king");
  await picture(page, "full-castle");

  const replay = await context.newPage();
  await replay.goto(url + "replay/");
  await replay.fill("#notationInput", text);
  await replay.locator("#notationInput").press("Tab");
  await replay.click("#loadGameButton");
  await replay.locator('#replayBoard [data-square="f1"] img[src*="white-king."]').waitFor();
  await replay.click("#lastMoveButton");
  await replay.locator('#replayBoard [data-square="g1"] img[src*="white-king."]').waitFor();
  await replay.reload();
  await replay.locator('#replayBoard [data-square="g1"] img[src*="white-king."]').waitFor();
  await picture(replay, "full-replay");
  await replay.close();

  await page.evaluate(key => {
    const write = Storage.prototype.setItem;
    window.qa960RestoreHistory = () => { Storage.prototype.setItem = write; };
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) throw new DOMException("QA History quota", "QuotaExceededError");
      return write.call(this, name, value);
    };
  }, saved);
  await page.click("#resetButton");
  assert.equal(await page.locator("#moveHistory [data-ply]").count(), 2);
  await piece(page, "g1", "white-king");
  await page.evaluate(() => qa960RestoreHistory());
  await page.click("#resetButton");
  assert.match(await page.locator("#status").textContent(), /xem trước|preview/i);
  const history = await read(page, saved);
  assert.equal(history.find(item => item.variant === "chess960").setup.id, 3);
  await shuffleTo(page, modes.fixed, 518);
  await page.click("#applySettingsButton");
  for (const path of fixedLine) await move(page, path);
  await ply(page, fixedLine.length);
  await piece(page, "g1", "white-king");
  const themeSelect = page.locator("#boardThemeSelect");
  const themes = await themeSelect.locator("option").evaluateAll(options => options.map(option => option.value));
  assert.equal(themes.length, 6);
  for (const name of themes) {
    await themeSelect.evaluate((select, value) => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, name);
    await picture(page, "fixed-" + name);
  }
  await page.selectOption("#chessTypeSelect", "standard");
  await page.click("#applySettingsButton");
  await ply(page, 1);
  await piece(page, "e4", "white-pawn");
  await context.close();

  const touch = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await choose(touch.page);
  await shuffleTo(touch.page, modes.full, 96);
  await touch.page.click("#applySettingsButton");
  for (const path of ["f1e3", "a7a6", "g1h1"]) await move(touch.page, path, "tap");
  await ply(touch.page, 3);
  await piece(touch.page, "g1", "white-king");
  await piece(touch.page, "f1", "white-rook");
  assert.ok(await touch.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await picture(touch.page, "full-castle-mobile");
  await touch.context.close();
  console.log("PASS preview, shuffle, Standard session, castling click/drag/touch, F5, Undo/Redo, Replay, History, six themes");
}

async function bot() {
  for (const [mode, id, first, queued] of [
    [modes.fixed, 518, "e2e4", "g1f3"], [modes.full, 3, "a2a3", "f1g1"]
  ]) {
    const { page, context } = await open();
    await choose(page, "bot");
    await shuffleTo(page, mode, id);
    await page.click("#applySettingsButton");
    await move(page, first);
    await page.waitForFunction(() => qa960Bot.requests.length === 1);
    assert.match(await page.locator("#status").textContent(), /Bot đang suy nghĩ|Bot is thinking/);
    await move(page, queued);
    await sq(page, "c4").click({ button: "right" });
    const box = await sq(page, "d4").boundingBox();
    const target = await sq(page, "e5").boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
    await page.mouse.up({ button: "right" });
    await ply(page, 3);
    if (mode === modes.full) await piece(page, "g1", "white-king");
    const observed = await page.evaluate(() => qa960Bot);
    assert.equal(observed.workers, 1);
    assert.equal(observed.requests[0].initialFen, chess960.setup(mode, id).fen);
    assert.equal(observed.requests[0].time, 1300);
    assert.equal(observed.requests[0].hash, 24);
    assert.equal(await page.locator("#board .annotation-layer circle").count(), 1);
    assert.equal(await page.locator("#board .annotation-layer line").count(), 1);
    await picture(page, "bot-" + mode);
    await page.waitForFunction(() => qa960Bot.requests.length === 2);
    await page.click("#resetButton");
    await shuffleTo(page, mode, mode === modes.full ? 96 : 519);
    await page.click("#applySettingsButton");
    await page.waitForTimeout(1600);
    assert.equal(await page.locator("#moveHistory [data-ply]").count(), 0);
    assert.equal(await page.evaluate(() => qa960Bot.workers), 1);
    await context.close();
    console.log(JSON.stringify({ pass: mode, workerMs: Math.round(observed.responses[0].at - observed.requests[0].at),
      opening: first, premove: queued, report: observed.responses[0].report }));
  }
}

async function online() {
  for (const [mode, id, line] of [[modes.fixed, 518, fixedLine], [modes.full, 3, ["f1g1", "f8g8"]]]) {
    const host = await open(), guest = await open();
    const { page: white } = host, { page: black } = guest;
    await choose(white, "online");
    await shuffleTo(white, modes.fixed, 518);
    await white.click("#applySettingsButton");
    await white.selectOption("#onlineTimePresetSelect", "10+5");
    await white.click("#onlineCreateRoomButton");
    await modal(white).waitFor();
    const code = await white.locator("#onlineRoomCodeValue").textContent();
    assert.match(code, /^\d{6}$/);
    await white.click("#onlineInviteLinkButton");
    const invite = new URL(await white.evaluate(() => navigator.clipboard.readText()));
    assert.equal(invite.searchParams.get("variant"), "chess960");
    if (mode === modes.fixed) {
      await choose(black, "online");
      await black.click("#applySettingsButton");
      await black.click("#onlineShowJoinButton");
      await black.fill("#onlineJoinCodeInput", code);
      await black.click("#onlineJoinRoomButton");
    } else {
      await black.goto(invite.href);
    }
    await modal(black).waitFor();
    assert.equal(await shownSetup(black), 518);
    assert.ok(await black.locator("#chess960Shuffle").isDisabled());
    await white.click("#onlineChess960SetupButton");
    await shuffleTo(white, mode, id);
    await black.waitForFunction(value => document.querySelector("#chess960Position").textContent === "#" + value, id);
    await picture(white, "online-lobby-" + mode);
    await white.click("#chess960BackRoom");
    await white.click("#onlineReadyButton");
    await black.locator("#onlineWhiteValue").getByText(/sẵn sàng|ready/i).waitFor();
    await black.click("#onlineReadyButton");
    await Promise.all([white, black].map(page => modal(page).waitFor({ state: "hidden" })));
    assert.equal(await white.locator(".online-board-player--active").count(), 1);
    for (const [index, path] of line.entries()) {
      await move(index % 2 ? black : white, path);
      await Promise.all([white, black].map(page => ply(page, index + 1)));
    }
    await black.reload();
    await ply(black, line.length);
    await piece(black, "g1", "white-king");
    await picture(black, "online-castle-" + mode);
    await black.click("#onlineResignButton");
    await black.click("#onlineResignButton");
    await white.locator("#gameOverOverlay").waitFor();
    const history = (await read(white, saved)).find(item => item.variant === "chess960" && item.mode === "online");
    assert.equal(history.setup.id, id);
    assert.equal(history.reason, "resign");
    assert.match(history.movesTextEn, /O-O/);
    assert.ok(history.clock.whiteMs > 0);
    const replay = await host.context.newPage();
    await replay.goto(url + "replay/");
    await replay.fill("#notationInput", history.movesTextEn);
    await replay.selectOption("#inputNotationSelect", "EN");
    await replay.click("#loadGameButton");
    await replay.click("#lastMoveButton");
    await replay.locator('#replayBoard [data-square="g1"] img[src*="white-king."]').waitFor();
    assert.match(await replay.locator("#replayStatus").textContent(), /resign|thua|win|thắng/i);
    await picture(replay, "online-replay-" + mode);
    await replay.close();
    await white.click("#newGameOverlayButton");
    await black.click("#onlineRematchAcceptButton");
    await Promise.all([white, black].map(page => modal(page).waitFor()));
    assert.equal(await shownSetup(white), id);
    assert.equal(await shownSetup(black), id);
    for (const page of [black, white]) {
      await page.click("#onlineModalLeaveButton");
      await page.waitForFunction(() => document.querySelector("#chessTypeSelect").value === "standard");
    }
    await host.context.close();
    await guest.context.close();
    console.log("PASS", mode, "rooms, canonical setup, castling, F5, clock, resignation, history and rematch");
  }
}

try {
  if (process.env.ICHESS_960_ONLY !== "online") { await offline(); await bot(); }
  if (process.env.ICHESS_960_ONLY !== "offline") await online();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  local?.server.close();
}
