import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveGameplay } from "../four-player/qa/serve-gameplay.mjs";

const evidence = resolve(process.env.ICHESS_POLISH_QA ?? "variants/_handoff/extra-8x8-polish-evidence");
await mkdir(evidence, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?
  pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const live = process.env.ICHESS_POLISH_URL;
const local = live ? null : await serveGameplay();
const url = live ?? local.origin + "/ichess-turtle-system/";
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
const stats = [];
const variants = ["three-check", "king-of-the-hill"];
const sq = (page, square) => page.locator('#board [data-square="' + square + '"]');
const moveCount = page => page.locator("#moveHistory [data-ply]").count();
const ply = (page, count) => page.waitForFunction(n => document.querySelectorAll("#moveHistory [data-ply]").length === n, count);
const watch = (page, count) => page.waitForFunction(n => window.polishQa.requests.length === n, count);
const arrows = page => page.locator("#board .annotation-layer line");
const circles = page => page.locator("#board .annotation-layer circle");
const ghost = page => page.locator("#drag-layer .drag-ghost");
const overlay = page => page.locator("#gameOverOverlay");
const audioCount = page => page.evaluate(() => window.polishQa.audio.filter(x => x.type === "noise").length);
const screen = (page, name) => page.screenshot({ path: resolve(evidence, (live ? "production-" : "") + name + ".png") });

async function open({ mock = false, record = false, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options,
    ...(record ? { recordVideo: { dir: evidence, size: { width: 1280, height: 800 } } } : {}) });
  await context.addInitScript(() => {
    const qa = window.polishQa = { workers: [], requests: [], responses: [], audio: [], chunks: [] };
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(path, options) {
        super(path, options);
        if (!String(path).endsWith("/extra-check/bot-worker.js")) return;
        this.isExtraBotWorker = true;
        qa.workers.push(this);
        this.addEventListener("message", ({ data }) => qa.responses.push({ at: performance.now(), move: data.move }));
      }
      postMessage(message, ...args) {
        if (this.isExtraBotWorker && message.variant) qa.requests.push({
          at: performance.now(), time: message.time, hash: message.hash, ply: message.moves.length
        });
        return super.postMessage(message, ...args);
      }
    };
    const originalConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...args) {
      if (target instanceof AudioDestinationNode && this.context instanceof AudioContext && !qa.recorder) {
        const capture = this.context.createMediaStreamDestination();
        originalConnect.call(this, capture);
        qa.recorder = new MediaRecorder(capture.stream);
        qa.recorder.ondataavailable = event => qa.chunks.push(event.data);
        qa.recorder.start();
      }
      return originalConnect.call(this, target, ...args);
    };
    for (const [method, type] of [["createOscillator", "tone"], ["createBufferSource", "noise"]]) {
      const original = BaseAudioContext.prototype[method];
      BaseAudioContext.prototype[method] = function (...args) {
        const node = original.call(this, ...args);
        const start = node.start;
        node.start = function (at, ...rest) {
          qa.audio.push({ type, delayMs: Math.round((at - this.context.currentTime) * 1000) });
          return start.call(this, at, ...rest);
        };
        return node;
      };
    }
  });
  if (mock) await context.route("**/extra-check/bot-worker.js", route => route.fulfill({
    contentType: "text/javascript",
    body: 'onmessage = ({data}) => { if (data.qaMove) postMessage({move:data.qaMove}); };'
  }));
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.url().startsWith(url) && response.status() >= 400 &&
        !/\/(?:supabase-config\.js|favicon\.ico)$/.test(new URL(response.url()).pathname)) {
      errors.push(response.status() + " " + new URL(response.url()).pathname);
    }
  });
  await page.goto(url);
  await sq(page, "e2").waitFor();
  return { page, context };
}

async function choose(page, variant, mode = "local") {
  await page.selectOption("#chessTypeSelect", "variants");
  await page.selectOption("#variantSelect", variant);
  await page.selectOption("#twinKingsModeSelect", mode);
  await page.click("#applySettingsButton");
}

async function center(locator) {
  const { x, y, width, height } = await locator.boundingBox();
  return [x + width / 2, y + height / 2];
}
async function move(page, input) {
  await sq(page, input.slice(0, 2)).click();
  await sq(page, input.slice(2, 4)).click();
}
async function drag(page, from, to, button = "left") {
  const start = await center(sq(page, from));
  const end = await center(sq(page, to));
  await page.mouse.move(...start);
  await page.mouse.down({ button });
  await page.mouse.move(...end, { steps: 3 });
  await page.mouse.up({ button });
}
async function highlights(page, expected) {
  const sorted = [...expected].sort();
  await page.waitForFunction(squares => [...document.querySelectorAll("#board .premove")].map(x => x.dataset.square).sort().join() ===
    squares.join(), sorted);
}

async function seed(page, variant, sans, playerColor = "b") {
  await page.evaluate(({ variant, sans, playerColor }) => {
    const game = window.IChessExtraRules.create(window.Chess, variant);
    for (const san of sans) if (!game.move(san)) throw Error("Invalid fixture move " + san);
    const save = {
      version: 1, variant, fen: game.fen(), history: game.history({ verbose: true }), mode: "bot",
      playerColor, language: "vi", theme: "light", boardTheme: "classic", soundEnabled: true
    };
    localStorage.setItem("ichessVariants." + variant + ".session.v1", JSON.stringify(save));
    localStorage.setItem("ichessVariants.active-8x8.v1", variant);
  }, { variant, sans, playerColor });
  await page.reload();
  await ply(page, sans.length);
  await watch(page, 1);
}

const reply = (page, from, to, promotion) => page.evaluate(move => {
  window.polishQa.workers.at(-1).postMessage({ qaMove: move });
}, { from, to, promotion });

async function saveVideo(page, context, title) {
  const video = page.video();
  await context.close();
  await video?.saveAs(resolve(evidence, title + ".webm"));
}

async function captureAudio(page) {
  const data = await page.evaluate(async () => {
    const qa = window.polishQa;
    if (!qa.recorder) return null;
    await new Promise(resolve => {
      qa.recorder.onstop = resolve;
      qa.recorder.stop();
    });
    const file = new Blob(qa.chunks, { type: qa.recorder.mimeType });
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  });
  assert.ok(data?.length > 100);
  await writeFile(resolve(evidence, "three-check-sfx.webm"), Buffer.from(data));
}

try {
  for (const variant of variants) {
    const { page, context } = await open({ record: !live && variant === "three-check" });
    await choose(page, variant, "bot");
    assert.match(await page.locator('#twinKingsModeSelect option[value="bot"]').innerText(), /Đấu với Bot|Play vs Bot/);
    await move(page, "e2e4");
    await watch(page, 1);
    assert.match(await page.locator("#status").innerText(), /Bot đang suy nghĩ|Bot is thinking/);

    const from = await center(sq(page, "g1"));
    const to = await center(sq(page, "f3"));
    const right = await center(sq(page, "c4"));
    const arrowEnd = await center(sq(page, "d5"));
    if (variant === "three-check") {
      await page.mouse.click(...from);
      await page.mouse.click(...to);
    } else {
      await page.mouse.move(...from);
      await page.mouse.down();
      await page.mouse.move(...to, { steps: 3 });
      await page.mouse.up();
    }
    await page.mouse.click(...right, { button: "right" });
    await page.mouse.move(...right);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(...arrowEnd);
    await page.mouse.up({ button: "right" });
    assert.equal(await arrows(page).count(), 1);
    assert.equal(await circles(page).count(), 1);
    await ply(page, 3);
    assert.match(await page.locator('#moveHistory [data-ply="3"]').innerText(), /[MN]f3/);
    const observed = await page.evaluate(() => ({
      workers: polishQa.workers.length, requests: polishQa.requests.slice(0, 2),
      responses: polishQa.responses.slice(0, 1)
    }));
    assert.equal(observed.workers, 1);
    assert.equal(observed.requests[0].time, 1300);
    assert.equal(observed.requests[0].hash, 24);
    assert.equal(observed.responses.length, 1);
    stats.push({ variant, realWorkerMs: Math.round(observed.responses[0].at - observed.requests[0].at) });
    await screen(page, variant + "-real-worker-premove-annotation");
    await saveVideo(page, context, variant + "-real-worker");
    console.log("PASS", variant, "real Worker", variant === "three-check" ? "click" : "drag",
      "premove, annotations, legal automatic move and no Worker restart");
  }

  for (const variant of variants) {
    const { page, context } = await open({ mock: true });
    await choose(page, variant, "bot");
    await move(page, "e2e4");
    await watch(page, 1);
    await move(page, "g1f3");
    await highlights(page, ["g1", "f3"]);
    await drag(page, "d2", "d4");
    await highlights(page, ["d2", "d4"]);
    await page.keyboard.press("Escape");
    await highlights(page, []);
    await move(page, "g1f3");
    await highlights(page, ["g1", "f3"]);
    const origin = await center(sq(page, "d2"));
    const target = await center(sq(page, "d4"));
    await page.mouse.move(...origin);
    await page.mouse.down();
    await page.mouse.move(...target, { steps: 5 });
    assert.equal(await ghost(page).count(), 1);
    await page.mouse.down({ button: "right" });
    await page.mouse.up({ button: "right" });
    await page.mouse.up();
    await ghost(page).waitFor({ state: "detached" });
    assert.equal(await circles(page).count() + await arrows(page).count(), 0);
    await highlights(page, ["g1", "f3"]);
    assert.equal(await moveCount(page), 1);
    await sq(page, "e7").click();
    await sq(page, "e5").click();
    await highlights(page, ["g1", "f3"]);
    await drag(page, "d2", "d4");
    await highlights(page, ["d2", "d4"]);
    // The Bot may return while a new drag is still incomplete. The queued move takes precedence.
    await page.mouse.move(...await center(sq(page, "g1")));
    await page.mouse.down();
    await page.mouse.move(...await center(sq(page, "f3")));
    assert.equal(await ghost(page).count(), 1);
    await reply(page, "e7", "e5");
    await ply(page, 3);
    await page.mouse.up();
    await ghost(page).waitFor({ state: "detached" });
    assert.equal(await page.locator('#moveHistory [data-ply="3"]').innerText(), "d4");
    await highlights(page, []);
    assert.equal(await page.evaluate(() => polishQa.workers.length), 1);
    await watch(page, 2);
    await move(page, "g1f3");
    await highlights(page, ["g1", "f3"]);
    await page.click("#undoButton");
    await highlights(page, []);
    await ply(page, 2);
    await page.click("#redoButton");
    await ply(page, 3);
    await watch(page, 3);
    await move(page, "g1f3");
    await highlights(page, ["g1", "f3"]);
    await page.click("#resetButton");
    await ply(page, 0);
    await highlights(page, []);
    await move(page, "d2d4");
    await watch(page, 4);
    await move(page, "g1f3");
    await highlights(page, ["g1", "f3"]);
    await page.reload();
    await ply(page, 1);
    await highlights(page, []);
    await watch(page, 1);
    await move(page, "g1f3");
    await highlights(page, ["g1", "f3"]);
    await choose(page, variant === variants[0] ? variants[1] : variants[0]);
    await ply(page, 0);
    await highlights(page, []);
    console.log("PASS", variant, "drag replacement, cancellation, right-button drag interruption, turn guard, Undo/Redo, restart, F5 and variant switch");
    await context.close();
  }

  for (const variant of variants) {
    const { page, context } = await open({ mock: true });
    await seed(page, variant, ["e4", "d5", "exd5", "e6"]);
    await move(page, "a7a6");
    await highlights(page, ["a7", "a6"]);
    await reply(page, "f1", "b5");
    await ply(page, 5);
    await highlights(page, []);
    const id = variant === variants[0] ? await sq(page, "e8").locator(".check-king-art").getAttribute("data-check-event") : null;
    await sq(page, "h5").click({ button: "right" });
    assert.equal(await circles(page).count(), 1);
    await drag(page, "e8", "e7");
    await ply(page, 6);
    if (id) assert.equal(await sq(page, "e7").locator(".check-king-art").getAttribute("data-check-event"), id);
    await context.close();
    console.log("PASS", variant, "Bot check rejects unrelated premove and allows immediate drag response");
  }

  for (const [variant, opening, from, to, queued] of [
    ["three-check", ["e4", "d5", "Bb5+", "c6", "Bxc6+", "Nd7"], "c6", "d7", "a7a6"],
    ["king-of-the-hill", ["e4", "a6", "Ke2", "a5", "Ke3", "a4"], "e3", "d4", "b7b6"],
    ["three-check", ["f3", "e5", "g4"], "d8", "h4", "a2a3"]
  ]) {
    const { page, context } = await open({ mock: true });
    await seed(page, variant, opening, opening.length % 2 ? "w" : "b");
    await move(page, queued);
    await highlights(page, [queued.slice(0, 2), queued.slice(2)]);
    await reply(page, from, to);
    await ply(page, opening.length + 1);
    await overlay(page).waitFor();
    console.log("PASS", variant, "terminal move", from + to, "clears premove");
    await highlights(page, []);
    assert.equal(await moveCount(page), opening.length + 1);
    assert.equal(await page.evaluate(() => polishQa.requests.length), 1);
    await context.close();
  }
  console.log("PASS Bot third check, hill win and checkmate consume no queued move");

  {
    const { page, context } = await open({ mock: true });
    await seed(page, "three-check", ["a4", "h5", "a5", "h4", "a6", "h3", "axb7"], "w");
    await move(page, "b7a8");
    await highlights(page, ["b7", "a8"]);
    assert.ok(await page.locator("#promotionModal").isHidden());
    await reply(page, "h3", "g2");
    await ply(page, 9);
    assert.match(await sq(page, "a8").locator("img").getAttribute("src"), /white-queen/);
    assert.ok(await page.locator("#promotionModal").isHidden());
    await context.close();
    console.log("PASS promotion premove defaults to queen without opening a picker");
  }

  {
    const { page, context } = await open({ mock: true });
    await seed(page, "king-of-the-hill", ["e4"], "w");
    await move(page, "e4e5");
    await highlights(page, ["e4", "e5"]);
    await reply(page, "e7", "e5");
    await ply(page, 2);
    await highlights(page, []);
    assert.match(await sq(page, "e4").locator("img").getAttribute("src"), /white-pawn/);
    await context.close();
    console.log("PASS occupied destination invalidates premove without substituting another move");
  }

  const { page, context } = await open({ record: true });
  await choose(page, "three-check");
  const line = ["e2e4", "d7d5", "f1b5", "c7c6", "b5c6", "b8d7", "c6d7"];
  for (const [index, path] of line.entries()) {
    await move(page, path);
    if ([2, 4, 6].includes(index)) {
      await page.waitForFunction(count => polishQa.audio.filter(x => x.type === "noise").length === count, (index - 2) / 2 + 1);
      assert.equal(await sq(page, "e8").locator(".check-heart.spent").count(), (index - 2) / 2 + 1);
      if (index < 6) await page.waitForTimeout(180);
    }
  }
  await ply(page, 7);
  assert.ok(await overlay(page).isHidden());
  const fallen = sq(page, "e8").locator(".check-king-art");
  const event = await fallen.getAttribute("data-check-event");
  const frames = await fallen.evaluate(el => el.getAnimations()[0].effect.getKeyframes().map(frame => frame.transform));
  assert.ok(frames.some(frame => frame.includes("rotate(-74deg)")));
  assert.equal(await sq(page, "e1").locator(".check-king-fallen").count(), 0);
  await sq(page, "h4").click({ button: "right" });
  assert.equal(await fallen.getAttribute("data-check-event"), event);
  assert.equal(await audioCount(page), 3);
  await overlay(page).waitFor();
  const centerGap = await page.locator("#gameOverOverlay .game-over-card").evaluate(card => {
    const a = card.getBoundingClientRect();
    const b = card.parentElement.getBoundingClientRect();
    return [Math.abs(a.x + a.width / 2 - b.x - b.width / 2), Math.abs(a.y + a.height / 2 - b.y - b.height / 2)];
  });
  assert.ok(centerGap.every(gap => gap <= 6), JSON.stringify(centerGap));
  const noiseDelays = await page.evaluate(() => polishQa.audio.filter(x => x.type === "noise").map(x => x.delayMs));
  assert.ok(noiseDelays[2] - noiseDelays[1] > 250, noiseDelays.join());
  await screen(page, "third-check-centered-result");
  await page.click("#reviewGameButton");
  assert.equal(await fallen.getAttribute("data-check-event"), null);
  assert.equal(await audioCount(page), 3);
  await captureAudio(page);
  await page.reload();
  assert.equal(await audioCount(page), 0);
  await saveVideo(page, context, "three-check-collapse");
  console.log("PASS Three-Check three sound cues, synchronized crash, one fall, centered dialog and silent Replay/F5");

  const { page: mobile, context: mobileContext } = await open({ viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await choose(mobile, "three-check");
  await mobile.locator("#soundButton").evaluate(button => button.click());
  for (const path of line) await move(mobile, path);
  await overlay(mobile).waitFor();
  assert.equal(await audioCount(mobile), 0);
  assert.equal(await sq(mobile, "e8").locator(".check-king-fallen").count(), 1);
  assert.equal(await sq(mobile, "e8").locator(".check-king-art").getAttribute("data-check-event"), null);
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await screen(mobile, "third-check-mobile-reduced-motion");
  await choose(mobile, "king-of-the-hill");
  const hill = await sq(mobile, "d4").evaluate(square => {
    const b = square.getBoundingClientRect();
    const reference = square.parentElement.querySelector('[data-square="c3"]');
    return { background: getComputedStyle(square).backgroundColor, compare: getComputedStyle(reference).backgroundColor,
      width: b.width, referenceWidth: reference.getBoundingClientRect().width, hit: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.dataset.square };
  });
  assert.equal(hill.background, hill.compare);
  assert.ok(Math.abs(hill.width - hill.referenceWidth) < 1);
  assert.equal(hill.hit, "d4");
  await screen(mobile, "hill-mobile");
  await mobileContext.close();

  const { page: tablet, context: tabletContext } = await open({ viewport: { width: 1024, height: 768 } });
  if (!await tablet.locator("#languageButton").isVisible()) await tablet.click("#settingsPopoverButton");
  await tablet.click("#languageButton");
  if (await tablet.locator("#settingsPopoverButton").getAttribute("aria-expanded") === "true") {
    await tablet.click("#settingsPopoverButton");
  }
  await choose(tablet, "three-check");
  assert.equal(await tablet.locator('#twinKingsModeSelect option[value="bot"]').innerText(), "Play vs Bot");
  for (const path of line) await move(tablet, path);
  await overlay(tablet).waitFor();
  assert.match(await tablet.locator("#gameOverReason").innerText(), /Victory by third check/);
  await screen(tablet, "three-check-tablet-en");
  await tabletContext.close();

  const { page: themes, context: themeContext } = await open();
  await choose(themes, "king-of-the-hill");
  const names = await themes.locator("#boardThemeSelect option").evaluateAll(options => options.map(o => o.value));
  assert.equal(names.length, 6);
  for (const name of names) {
    await themes.locator("#boardThemeSelect").evaluate((select, value) => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, name);
    assert.equal(await themes.locator("#board .hill-square").count(), 4);
    assert.match(await sq(themes, "d4").evaluate(square => getComputedStyle(square, "::before").boxShadow), /inset/);
    await screen(themes, "hill-" + name);
  }
  for (const path of ["e2e4", "a7a6", "e1e2", "a6a5", "e2e3", "a5a4"]) await move(themes, path);
  await drag(themes, "e3", "d4");
  await overlay(themes).waitFor();
  assert.equal(await overlay(themes).evaluate(el => getComputedStyle(el).alignItems), "start");
  assert.equal(await sq(themes, "d4").locator("img").count(), 1);
  await screen(themes, "hill-win");
  await themeContext.close();
  assert.deepEqual(errors, []);
  console.log("PASS muted and reduced-motion mobile, six hill themes, hill hitbox and unchanged hill dialog");
  console.log(JSON.stringify({ chrome: browser.version(), stats, noiseDelays }));
} finally {
  await browser.close();
  local?.server.close();
}
