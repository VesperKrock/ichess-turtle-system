import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { serveGameplay } from "../four-player/qa/serve-gameplay.mjs";

const production = process.argv.includes("--production");
const local = production ? null : await serveGameplay();
const site = (production ? "https://vesperkrock.github.io" : local.origin) + "/ichess-turtle-system/";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const browser = await chromium.launch({ channel: "chrome" });
const evidence = process.env.ICHESS_STANDARD_BOT_EVIDENCE ?? join(tmpdir(), "ichess-bot-standard-hotfix");
const key = "ichessMainGame.v1";
const visibleModes = ["turtle-newborn", "turtle-standard", "turtle-2", "turtle-3", "bee-1", "bee-2"];
const changedModes = ["turtle-2", "turtle-3", "bee-1", "bee-2"];
const results = [];

const plies = (page, count) => page.waitForFunction(count => document.querySelectorAll("#moveHistory [data-ply]").length === count,
  count, { timeout: 8000 });
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const savedPlies = (page, mode, count) => page.waitForFunction(({ key, mode, count }) => {
  const snapshot = JSON.parse(localStorage.getItem(key));
  const moves = mode === "turtle-newborn" || mode === "turtle-standard" ? snapshot?.turtleMoveHistory : snapshot?.history;
  return snapshot?.mode === mode && moves?.length === count;
}, { key, mode, count });
const cell = (page, id) => page.locator('#board [data-square="' + id + '"]');
function optionalRequest(url) {
  return url !== "" && (new URL(url).pathname === "/favicon.ico" ||
    production && url.endsWith("/supabase-config.js"));
}

async function clickMove(page, from, to, mobile) {
  for (const id of [from, to]) {
    const square = cell(page, id);
    await (mobile ? square.tap() : square.click());
  }
}

async function humanMove(page, preferred, mobile) {
  const move = await page.evaluate(({ key, preferred }) => {
    const fen = JSON.parse(localStorage.getItem(key)).fen;
    const game = new window.Chess(fen);
    const legal = game.moves({ verbose: true });
    return legal.find(move => move.from + move.to === preferred) ??
      legal.find(move => !move.promotion && !move.captured && (move.piece === "p" || move.piece === "n")) ?? legal[0];
  }, { key, preferred });
  assert.ok(move);
  await clickMove(page, move.from, move.to, mobile);
}

async function selectMode(page, mode, color) {
  await page.selectOption("#modeSelect", mode);
  if (mode !== "local") await page.selectOption("#playerColorSelect", color);
  await page.locator("#applySettingsButton").click();
}

async function seedRestoredStandard(page, mobile) {
  await page.goto(site);
  await clickMove(page, "e2", "e4", mobile);
  await plies(page, 1);
  await savedPlies(page, "local", 1);
  await page.reload();
  await cell(page, "e4").locator("img").waitFor();
  await plies(page, 1);
}

async function scenario(mode, color, mobile, run) {
  const context = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } :
    { viewport: { width: 1366, height: 768 } });
  let phase = "setup";
  const errors = [];
  const failures = [];
  await context.addInitScript(() => {
    // Leave a real in-flight Bot turn long enough to reload or change modes.
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = (fn, delay, ...args) => schedule(fn, delay === 300 && window.qaBotWait ? window.qaBotWait : delay, ...args);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && !optionalRequest(message.location().url)) {
      errors.push(message.text());
    }
  });
  page.on("response", response => {
    if (response.status() >= 400 && !optionalRequest(response.url())) {
      failures.push({ url: response.url(), status: response.status() });
    }
  });
  const started = performance.now();
  try {
    await run(page, stage => { phase = stage; });
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    results.push({ mode, color, mobile, pass: true, ms: Math.round(performance.now() - started) });
  } catch (error) {
    results.push({ mode, color, mobile, pass: false, phase, error: error.message, errors, failures,
      status: await page.locator("#status").textContent({ timeout: 600 }).catch(() => null) });
  } finally {
    console.log(JSON.stringify(results.at(-1)));
    await context.close();
  }
}

async function lesson(mode, color, mobile) {
  return scenario(mode, color, mobile, async (page, stage) => {
    await seedRestoredStandard(page, mobile);
    await selectMode(page, mode, color);
    const opening = color === "b" ? 1 : 0;
    await plies(page, opening);
    await savedPlies(page, mode, opening);
    const firstHuman = color === "w" ? "e2e4" : "e7e5";

    stage("first reply after restoring a previous game");
    await humanMove(page, firstHuman, mobile);
    await plies(page, opening + 2);
    await savedPlies(page, mode, opening + 2);

    stage("F5 during the next Bot turn");
    await page.evaluate(() => { window.qaBotWait = 15000; });
    await humanMove(page, color === "w" ? "d2d4" : "d7d5", mobile);
    await savedPlies(page, mode, opening + 3);
    assert.equal(await page.locator("#moveHistory [data-ply]").count(), opening + 3);
    await page.reload();
    await plies(page, opening + 4);
    await savedPlies(page, mode, opening + 4);
    assert.equal((await saved(page)).fen.split(" ")[1], color);

    stage("undo and redo");
    const before = await saved(page);
    await page.locator("#undoButton").click();
    await plies(page, opening + 2);
    await savedPlies(page, mode, opening + 2);
    await page.locator("#redoButton").click();
    await plies(page, opening + 4);
    await savedPlies(page, mode, opening + 4);
    assert.equal((await saved(page)).fen, before.fen);

    stage("reset and mode change");
    await page.locator("#resetButton").click();
    await plies(page, opening);
    await savedPlies(page, mode, opening);
    await page.evaluate(() => { window.qaBotWait = 1200; });
    await humanMove(page, firstHuman, mobile);
    await plies(page, opening + 1);
    await selectMode(page, "local", color);
    await savedPlies(page, "local", 0);
    await page.waitForTimeout(1300);
    assert.equal(await page.locator("#moveHistory [data-ply]").count(), 0);
  });
}

async function bee2Draft() {
  await scenario("bee-2 draft", "w", false, async (page, stage) => {
    await seedRestoredStandard(page, false);
    await selectMode(page, "bee-2", "w");
    await savedPlies(page, "bee-2", 0);
    await page.evaluate(() => {
      window.qaBotWait = 1600;
      const calls = window.qaBeeCalls = [];
      const bee1 = window.chooseBee1BotMove;
      const bee2 = window.Bee2Bot.chooseBee2Move;
      window.chooseBee1BotMove = (...args) => { calls.push("bee-1"); return bee1(...args); };
      window.Bee2Bot.chooseBee2Move = (...args) => { calls.push("bee-2"); return bee2(...args); };
    });
    stage("Bee 2 replies while Bee 1 is an unapplied draft");
    await clickMove(page, "e2", "e4", false);
    await page.selectOption("#modeSelect", "bee-1");
    await plies(page, 2);
    await savedPlies(page, "bee-2", 2);
    assert.deepEqual(await page.evaluate(() => window.qaBeeCalls), ["bee-2"]);
  });
}

async function bee3Worker() {
  for (const color of ["w", "b"]) {
    await scenario("bee-3 Worker", color, false, async (page, stage) => {
      await page.goto(site);
      stage("Worker returns legal moves");
      const count = await page.evaluate(color => new Promise((resolve, reject) => {
        const worker = new Worker("bots/bee3-worker.js");
        const game = new window.Chess();
        if (color === "b") game.move("e4");
        let count = 0;
        const finish = (error) => {
          clearTimeout(timer);
          worker.terminate();
          if (error) reject(error);
          else resolve(count);
        };
        const request = () => worker.postMessage({ type: "chooseBee3Move", requestId: count + 1, fen: game.fen(), botColor: color });
        const timer = setTimeout(() => finish(new Error("Bee 3 Worker timed out")), 20000);
        worker.onerror = event => finish(new Error(event.message));
        worker.onmessage = ({ data }) => {
          if (data.type === "bee3WorkerLoaded") { request(); return; }
          if (data.type !== "bee3MoveResult") return;
          if (data.error || !data.move || !game.move(data.move)) { finish(new Error("Bee 3 returned an invalid move")); return; }
          if (++count === 2) { finish(); return; }
          const [reply] = game.moves({ verbose: true });
          if (!reply || !game.move(reply)) { finish(new Error("Expected a legal human reply")); return; }
          request();
        };
      }), color);
      assert.equal(count, 2);
    });
  }
}

try {
  await mkdir(evidence, { recursive: true });
  for (const mode of visibleModes) await Promise.all(["w", "b"].map(color => lesson(mode, color, false)));
  for (const mode of changedModes) await lesson(mode, "w", true);
  await bee2Draft();
  await bee3Worker();
  await writeFile(join(evidence, production ? "browser-pages.json" : "browser-local.json"), JSON.stringify(results, null, 2) + "\n");
  assert.ok(results.every(result => result.pass), results.filter(result => !result.pass).map(result => result.mode + "/" + result.color + "/" + result.phase).join(", "));
} finally {
  await browser.close();
  if (local) await new Promise(resolve => local.server.close(resolve));
}
