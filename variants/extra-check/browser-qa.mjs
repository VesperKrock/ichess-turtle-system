import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveGameplay } from "../four-player/qa/serve-gameplay.mjs";

const evidence = resolve(process.env.ICHESS_EXTRA_QA ?? "variants/_handoff/extra-8x8-evidence");
await mkdir(evidence, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const { server, origin } = await serveGameplay();
const browser = await chromium.launch({ channel: "chrome" });
const root = origin + "/ichess-turtle-system/";
const errors = [];

const sq = (page, name, board = "#board") => page.locator(board + ' [data-square="' + name + '"]');
async function choose(page, variant, mode = "local", color = "w") {
  await page.selectOption("#chessTypeSelect", variant === "standard" ? "standard" : "variants");
  if (variant !== "standard") await page.selectOption("#variantSelect", variant);
  if (variant === "three-check" || variant === "king-of-the-hill") {
    await page.selectOption("#twinKingsModeSelect", mode);
    if (mode === "bot") await page.selectOption("#twinKingsColorSelect", color);
  }
  await page.click("#applySettingsButton");
}

async function move(page, path) {
  const from = sq(page, path.slice(0, 2));
  const to = sq(page, path.slice(2));
  await from.click();
  await to.click();
}

const spent = (page, square) => sq(page, square).locator(".check-heart.spent").count();
const history = page => page.locator("#moveHistory [data-ply]").count();
const screen = (page, name) => page.screenshot({ path: resolve(evidence, name + ".png") });

async function open(options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.url().startsWith(root) && response.status() >= 400) errors.push(response.status() + " " + response.url());
  });
  page.setDefaultTimeout(8000);
  await page.goto(root);
  return [page, context];
}

try {
  const [desktop, desktopContext] = await open({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"],
    recordVideo: { dir: evidence, size: { width: 1280, height: 800 } } });
  await move(desktop, "a2a3"); // Standard must survive 4PC.
  await choose(desktop, "three-check");
  assert.equal(await sq(desktop, "e8").locator(".check-heart").count(), 3);
  const themeValues = await desktop.locator("#boardThemeSelect option").evaluateAll(options => options.map(x => x.value));
  for (const theme of themeValues) {
    await desktop.locator("#boardThemeSelect").evaluate((select, value) => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, theme);
    assert.equal(await sq(desktop, "e8").locator(".check-heart").first().evaluate(el => getComputedStyle(el).webkitTextFillColor), "rgb(255, 60, 80)");
    await screen(desktop, "three-check-theme-" + theme);
  }
  for (const path of ["e2e4", "d7d5", "e4d5", "e7e6"]) await move(desktop, path);
  await move(desktop, "f1b5");
  const id = await sq(desktop, "e8").locator(".check-king-art").getAttribute("data-check-event");
  assert.ok(id);
  const from = await sq(desktop, "e8").boundingBox();
  const to = await sq(desktop, "e7").boundingBox();
  await desktop.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await desktop.mouse.down();
  await desktop.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 3 });
  await desktop.mouse.up();
  assert.equal(await sq(desktop, "e7").locator(".check-king-art").getAttribute("data-check-event"), id);
  const activeMs = await sq(desktop, "e7").locator(".check-king-art").evaluate(el => el.getAnimations()[0]?.currentTime);
  assert.ok(activeMs >= 0 && activeMs < 1150, String(activeMs));
  await screen(desktop, "three-check-after-king-drag");
  await desktop.waitForFunction(() => !document.querySelector('[data-square="e7"] .check-king-art')?.getAnimations().length);
  assert.equal(await spent(desktop, "e7"), 1);
  await desktop.reload();
  assert.equal(await spent(desktop, "e7"), 1);
  await desktop.click("#undoButton");
  assert.equal(await spent(desktop, "e8"), 1);
  await desktop.click("#undoButton");
  assert.equal(await spent(desktop, "e8"), 0);
  await desktop.click("#redoButton");
  assert.equal(await spent(desktop, "e8"), 1);
  await desktop.click("#resetButton");
  for (const path of ["e2e4", "d7d5", "f1b5", "c7c6", "b5c6", "b8d7", "c6d7"]) await move(desktop, path);
  assert.equal(await spent(desktop, "e8"), 3);
  await desktop.locator("#gameOverOverlay").waitFor();
  assert.match(await desktop.locator("#gameOverReason").innerText(), /ba lần chiếu/i);
  await screen(desktop, "three-check-win");
  const saved = await desktop.evaluate(() => {
    const items = Object.keys(localStorage).flatMap(key => {
      try { const value = JSON.parse(localStorage.getItem(key)); return Array.isArray(value) ? value : []; } catch { return []; }
    });
    return items.find(item => item.variant === "three-check" && item.reason === "third-check");
  });
  assert.deepEqual(saved.lives, { w: 3, b: 0 });
  assert.match(saved.movesTextEn, /Variant "three-check"/);

  const replay = await desktopContext.newPage();
  replay.on("pageerror", error => errors.push(error.message));
  await replay.goto(root + "replay/");
  await replay.fill("#notationInput", saved.movesTextEn);
  await replay.locator("#loadGameButton").click();
  await replay.click("#lastMoveButton");
  assert.equal(await sq(replay, "e8", "#replayBoard").locator(".check-heart.spent").count(), 3);
  assert.match(await replay.locator("#replayStatus").innerText(), /Ba lần chiếu|Third check/i);
  await screen(replay, "three-check-replay");
  await replay.reload();
  assert.equal(await sq(replay, "e8", "#replayBoard").locator(".check-heart.spent").count(), 3);
  await replay.close();

  await choose(desktop, "king-of-the-hill");
  assert.equal(await desktop.locator("#board .hill-square").count(), 4);
  const themes = await desktop.locator("#boardThemeSelect option").evaluateAll(options => options.map(x => x.value));
  assert.equal(themes.length, 6);
  for (const theme of themes) {
    await desktop.locator("#boardThemeSelect").evaluate((select, value) => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, theme);
    assert.equal(await desktop.locator("#board .hill-square").count(), 4);
    await screen(desktop, "hill-theme-" + theme);
  }
  for (const path of ["e2e4", "a7a6", "e1e2", "a6a5", "e2e3", "a5a4", "e3d4"]) await move(desktop, path);
  assert.equal(await sq(desktop, "d4").locator("img").count(), 1);
  assert.equal(await desktop.locator(".hill-won").getAttribute("data-square"), "d4");
  assert.match(await desktop.locator("#gameOverReason").innerText(), /ngọn đồi/i);
  await screen(desktop, "hill-win");

  const [four, fourContext] = await open({ viewport: { width: 1440, height: 900 },
    storageState: await desktopContext.storageState() });
  await four.goto(root + "?4pc=1");
  await choose(four, "four-player");
  const exit = four.locator('#fourPlayerMount [data-action="switch"]:visible').first();
  await four.locator("#fourPlayerMount #fp-board").waitFor();
  await four.reload();
  await exit.click();
  await four.waitForFunction(() => document.querySelector("#chessTypeSelect").value === "standard");
  assert.equal(await four.locator("#variantField").isHidden(), true);
  assert.equal(await history(four), 1);
  await four.reload();
  assert.equal(await four.locator("#variantField").isHidden(), true);
  assert.equal(await history(four), 1);
  await choose(four, "four-player");
  await exit.click();
  await four.waitForFunction(() => document.querySelector("#chessTypeSelect").value === "standard");
  await choose(four, "three-check");
  assert.equal(await sq(four, "e8").locator(".check-heart").count(), 3);
  await fourContext.close();

  const [mobile, mobileContext] = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await choose(mobile, "three-check");
  for (const path of ["e2e4", "d7d5", "f1b5"]) await move(mobile, path);
  assert.equal(await spent(mobile, "e8"), 1);
  assert.equal(await sq(mobile, "e8").locator(".check-king-art").getAttribute("data-check-event"), null);
  await screen(mobile, "three-check-mobile-reduced-motion");
  await choose(mobile, "king-of-the-hill");
  assert.equal(await mobile.locator("#board .hill-square").count(), 4);
  await screen(mobile, "hill-mobile");
  await mobileContext.close();

  if (process.env.ICHESS_EXTRA_BOT === "1") {
    const [bot, context] = await open({ viewport: { width: 1280, height: 780 } });
    for (const variant of ["three-check", "king-of-the-hill"]) {
      await choose(bot, variant, "bot", "b");
      await bot.waitForFunction(() => document.querySelectorAll("#moveHistory [data-ply]").length === 1);
      assert.equal(await history(bot), 1);
    }
    await choose(bot, "three-check", "bot", "b");
    await choose(bot, "king-of-the-hill", "local");
    await bot.waitForTimeout(2000);
    assert.equal(await history(bot), 0);
    await context.close();

    const [mobileBot, mobileBotContext] = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const started = Date.now();
    await choose(mobileBot, "three-check", "bot", "b");
    await mobileBot.waitForFunction(() => document.querySelectorAll("#moveHistory [data-ply]").length === 1);
    const firstMs = Date.now() - started;
    await mobileBotContext.setOffline(true);
    const replyStarted = Date.now();
    const response = await mobileBot.locator("#board .square.black-piece").evaluateAll(squares => {
      const position = window.IChessExtraRules.create(window.Chess, "three-check");
      const move = document.querySelector(".move-history-item[data-ply='1']").textContent;
      const vi = { V: "K", H: "Q", X: "R", T: "B", M: "N" };
      position.move(move.replace(/[VHXTM]/g, key => vi[key]));
      return position.moves({ verbose: true }).find(candidate => squares.some(square => square.dataset.square === candidate.from));
    });
    await move(mobileBot, response.from + response.to);
    await mobileBot.waitForFunction(() => document.querySelectorAll("#moveHistory [data-ply]").length === 3);
    console.log("Chrome mobile emulation, first Bot move " + firstMs + " ms, loaded Worker offline reply " + (Date.now() - replyStarted) + " ms.");
    await mobileBotContext.close();
  }
  const video = desktop.video();
  await desktopContext.close();
  await video?.saveAs(resolve(evidence, "three-check-gameplay.webm"));
  assert.deepEqual(errors, []);
  console.log("PASS Chrome checks, non-blocking king drag, Undo/Redo, F5, replay, 4PC exit, six hill themes and reduced-motion mobile.");
} finally {
  await browser.close();
  server.close();
}
