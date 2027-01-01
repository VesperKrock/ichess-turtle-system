import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { POLYGONS } from "../geometry.mjs";
import { LOCAL_KEY, newSession, restoreSession } from "../local-session.mjs";
import { PLAYTESTS, composedPosition } from "../playtest-positions.mjs";
import { servePreview } from "./serve.mjs";

const dependency = process.env.PLAYWRIGHT_MODULE;
const { chromium } = await import(dependency ? pathToFileURL(dependency).href : "playwright");
const out = process.env.THREE_PLAYER_EVIDENCE ?? join(tmpdir(), "ichess-3pc-r2", "r2");
await mkdir(out, { recursive: true });
const { server, origin } = await servePreview();
const browser = await chromium.launch({ channel: "chrome" });
const path = origin + "/?3pc=1&play=1";
const issues = [];
const tile = (page, id) => page.locator(`[data-cell="${id}"]`);
const field = (page, seat) => page.locator(`[data-controller-seat="${seat}"]`);

async function open(options = {}, setup = null) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, ...options });
  await context.addInitScript(({ key, setup }) => {
    if (setup && !localStorage.getItem(key)) localStorage.setItem(key, setup);
    const Native = Worker;
    window.qaBot = { jobs: [], results: [], robots: [], stall: false, terminated: 0 };
    window.Worker = function (url, options) {
      if (!String(url).includes("/three-player/bot-worker.mjs")) return new Native(url, options);
      const instance = qaBot.stall ? {
        postMessage() {},
        terminate() {}
      } : new Native(url, options);
      const post = instance.postMessage.bind(instance);
      const terminate = instance.terminate.bind(instance);
      instance.postMessage = message => {
        qaBot.jobs.push({ id: message.id, seat: message.seat, level: message.level });
        instance.qaJob = message;
        post(message);
      };
      instance.terminate = () => { qaBot.terminated++; terminate(); };
      instance.addEventListener?.("message", event => qaBot.results.push(event.data));
      qaBot.robots.push(instance);
      return instance;
    };
  }, { key: LOCAL_KEY, setup });
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  page.on("pageerror", error => issues.push(error.message));
  page.on("console", msg => { if (msg.type() === "error") issues.push(msg.text()); });
  page.on("response", response => { if (response.status() >= 400) issues.push(response.status() + " " + response.url()); });
  await page.goto(path);
  await tile(page, "W-e2").waitFor();
  return page;
}

const save = page => page.evaluate(key => localStorage.getItem(key), LOCAL_KEY);
async function waitPly(page, count) {
  await page.waitForFunction(([key, expected]) => JSON.parse(localStorage.getItem(key))?.cursor === expected, [LOCAL_KEY, count]);
  return restoreSession(await save(page));
}

async function click(page, id, touch = false) {
  const cell = tile(page, id);
  await cell.scrollIntoViewIfNeeded();
  const pt = await cell.evaluate((element, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(element.getScreenCTM());
    return [p.x, p.y];
  }, POLYGONS[id].center);
  if (touch) await page.touchscreen.tap(...pt);
  else await page.mouse.click(...pt);
}

async function move(page, from, to, touch = false) {
  await click(page, from, touch);
  await click(page, to, touch);
}

const jobs = page => page.evaluate(() => qaBot.jobs);
async function expand(page) {
  await page.locator(".three-player-setup summary").click();
}

try {
  const desktop = await open();
  await expand(desktop);
  assert.equal(await field(desktop, "white").inputValue(), "human");
  assert.equal(await field(desktop, "red").inputValue(), "bot");
  assert.equal(await field(desktop, "black").inputValue(), "bot");
  assert.equal(await desktop.locator("#threePlayerBotLevel").locator("option").count(), 3);
  await desktop.locator("#threePlayerBotLevel").selectOption("easy");
  await move(desktop, "W-e2", "W-e4");
  await desktop.locator("#threePlayerTargets").uncheck();
  await desktop.locator("#threePlayerTargets").check();
  const session = await waitPly(desktop, 3);
  assert.equal(session.state.turn, "white");
  assert.deepEqual((await jobs(desktop)).map(job => [job.seat, job.level]), [["red", "easy"], ["black", "easy"]]);
  assert.equal(await desktop.evaluate(() => qaBot.results.filter(answer => answer.move).length), 2);
  await desktop.screenshot({ path: join(out, "default-bots-desktop.png"), fullPage: true });
  await desktop.close();
  console.log("PASS two real workers turns for default 1 human + 2 bots");

  const mobile = await open({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  await expand(mobile);
  await field(mobile, "red").selectOption("human");
  await mobile.locator("#threePlayerBotLevel").selectOption("hard");
  await move(mobile, "W-e2", "W-e4", true);
  await waitPly(mobile, 1);
  assert.equal((await jobs(mobile)).length, 0);
  await move(mobile, "R-e2", "R-e4", true);
  await mobile.locator("#threePlayerTargets").uncheck();
  await waitPly(mobile, 3);
  assert.deepEqual((await jobs(mobile)).map(job => [job.seat, job.level]), [["black", "hard"]]);
  await mobile.reload();
  await tile(mobile, "W-e2").waitFor();
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 320);
  assert.ok(await mobile.locator(".three-player-viewport").evaluate(el =>
    el.clientHeight === el.scrollHeight && el.clientWidth === el.scrollWidth));
  assert.deepEqual(await jobs(mobile), []);
  await mobile.screenshot({ path: join(out, "two-humans-mobile.png"), fullPage: true });
  await mobile.close();
  console.log("PASS 2 humans + 1 hard bot on 320px touch with interactive settings and F5");

  const fallback = await open();
  await expand(fallback);
  await fallback.locator("#threePlayerBotLevel").selectOption("easy");
  await fallback.evaluate(() => { qaBot.stall = true; });
  await move(fallback, "W-e2", "W-e4");
  await waitPly(fallback, 3);
  const deadlineAudit = await fallback.evaluate(() => {
    for (const worker of qaBot.robots) worker.onmessage?.({
      data: { id: worker.qaJob.id, move: { from: "R-e2", to: "R-e4" } }
    });
    return { terminated: qaBot.terminated, jobs: qaBot.jobs.length };
  });
  assert.deepEqual(deadlineAudit, { terminated: 2, jobs: 2 });
  assert.equal(restoreSession(await save(fallback)).cursor, 3);
  await fallback.close();
  console.log("PASS browser timeout fallback for both seats and stale Worker response rejection");

  const undo = await open();
  await expand(undo);
  await field(undo, "black").selectOption("human");
  await undo.evaluate(() => { qaBot.stall = true; });
  await move(undo, "W-e2", "W-e4");
  assert.equal((await jobs(undo)).length, 1);
  await undo.locator("#threePlayerUndo").click();
  assert.equal((await waitPly(undo, 0)).state.turn, "white");
  await undo.locator("#threePlayerRedo").click();
  await waitPly(undo, 1);
  assert.equal((await jobs(undo)).length, 1);
  await undo.reload();
  await undo.locator("#threePlayerResumeBot").waitFor();
  assert.deepEqual(await jobs(undo), []);
  await undo.locator("#threePlayerResumeBot").click();
  await waitPly(undo, 2);
  assert.equal((await jobs(undo)).length, 1);
  await undo.close();

  const reload = await open();
  await expand(reload);
  await reload.locator("#threePlayerBotLevel").selectOption("easy");
  await field(reload, "black").selectOption("human");
  await reload.evaluate(() => { qaBot.stall = true; });
  await move(reload, "W-e2", "W-e4");
  await reload.reload();
  await waitPly(reload, 2);
  assert.deepEqual((await jobs(reload)).map(job => job.seat), ["red"]);
  await reload.close();
  console.log("PASS Undo/Redo pause, manual resume, F5 during search and no duplicate bot ply");

  const changed = await open();
  await expand(changed);
  await changed.evaluate(() => { qaBot.stall = true; });
  await move(changed, "W-e2", "W-e4");
  await changed.locator("#threePlayerRuleset").selectOption("last-survivor");
  assert.equal(await changed.evaluate(() => qaBot.terminated), 1);
  await changed.locator("#threePlayerReset").click();
  assert.equal((await waitPly(changed, 0)).state.rulesetId, "last-survivor");
  assert.equal((await jobs(changed)).length, 1);
  await field(changed, "red").selectOption("human");
  await field(changed, "black").selectOption("human");
  await move(changed, "W-e2", "W-e4");
  await move(changed, "R-e2", "R-e4");
  await move(changed, "B-e2", "B-e4");
  await waitPly(changed, 3);
  assert.equal((await jobs(changed)).length, 1);
  await changed.close();
  console.log("PASS Reset and ruleset change cancel work; three humans play without Bot");

  const matePosition = composedPosition({ "W-e1": "Wk", "R-a1": "Rk", "B-e1": "Bk",
    "R-b3": "Wq", "R-c2": "Wr", "R-d3": "Rp", "B-b1": "Bn" });
  const mate = await open({}, JSON.stringify({ ...newSession("first-checkmate", matePosition).serialize(),
    settings: { players: { white: "bot", red: "human", black: "bot" }, level: "easy" } }));
  assert.equal((await waitPly(mate, 1)).state.result?.winner, "white");
  assert.equal((await jobs(mate)).length, 1);
  await mate.reload();
  await tile(mate, "W-e2").waitFor();
  assert.deepEqual(await jobs(mate), []);
  await mate.close();
  const last = await open({}, JSON.stringify({
    ...newSession("last-survivor", PLAYTESTS["last-two"].opening()).serialize(),
    settings: { players: { white: "human", red: "bot", black: "bot" }, level: "easy" }
  }));
  await move(last, "R-c2", "R-a2");
  const middle = await waitPly(last, 2);
  assert.deepEqual(middle.state.activeSeats, ["white", "black"]);
  assert.equal(middle.state.turn, "white");
  assert.equal(await last.locator(".three-player-artwork [data-piece=red].is-frozen").count(), 2);
  await move(last, "B-c2", "B-a2");
  const finished = await waitPly(last, 3);
  assert.deepEqual(finished.state.result.placements, ["white", "black", "red"]);
  assert.deepEqual((await jobs(last)).map(job => job.seat), ["black"]);
  await last.screenshot({ path: join(out, "last-survivor-bots.png"), fullPage: true });
  await last.close();
  assert.deepEqual(issues, []);
  console.log("PASS both terminal modes; Last Survivor completes with 1 human + 2 bot seats and no console or asset errors");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
