import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveDuckReview } from "./duck-preview.mjs";
import { serveGameplay } from "../four-player/qa/serve-gameplay.mjs";
import { onlineHTTP } from "../twin-kings/online/service.mjs";
import { variantOnlineService } from "./online/service.mjs";
import { createQaPostgres } from "./online/postgres-qa.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const deployCheck = process.env.ICHESS_ATOMIC_EDGE_QA;
const staged = deployCheck === "staged";
const production = deployCheck === "production";
const remoteEdge = staged || production;
const postgres = !remoteEdge && process.env.ICHESS_PGLITE_MODULE ? await createQaPostgres({ withAtomic: true }) : null;
const handler = postgres && variantOnlineService(postgres.store);
const local = production ? null : staged ? await serveGameplay() :
  postgres ? await serveGameplay(0, (request, origin) =>
    onlineHTTP(handler, new Set([origin]))(request), { extra8x8: true }) : await serveDuckReview();
const site = (remoteEdge ? "https://vesperkrock.github.io" : local.origin) + "/ichess-turtle-system/";
const edgeUrl = "https://wbdegnlpcetjugkqaszn.supabase.co/functions/v1/extra-8x8-online";
const acceptedOnlineOps = new Set();
const browser = await chromium.launch({ channel: "chrome" });
const output = resolve(process.env.ICHESS_CAPTURE_QA ?? "variants/_handoff/atomic-evidence");
await mkdir(output, { recursive: true });
const key = "ichessVariants.atomic.session.v1";
const flashFen = "4r3/7k/7p/8/8/7R/8/4K3 w - - 0 1";
const normalFen = "7k/8/2nRp3/2bqP3/2PrN3/8/8/K2R4 w - - 0 1";
const errors = [];
const blastSound = "assets/sounds/atomic/blast.wav?v=r3";
const kingBlastSound = "assets/sounds/atomic/king-blast.wav?v=r3";
const square = (p, name) => p.locator(`#board [data-square="${name}"]`);
const modal = p => p.locator("#onlineRoomModal");
const result = p => p.locator("#gameOverOverlay");
const effect = p => p.locator(".atomic-effects");
const ply = (p, n) => p.waitForFunction(n => document.querySelectorAll("#moveHistory [data-ply]").length === n, n);
const picture = (p, name) => p.screenshot({ path: resolve(output, name + ".png") });
const move = async (p, from, to, how = "click") => { await square(p, from)[how](); await square(p, to)[how](); };

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"], ...options });
  if (staged) {
    await context.route(site + "**", async route => {
      const { pathname, search } = new URL(route.request().url());
      if (pathname.endsWith("/supabase-config.public.js")) return route.continue();
      if (pathname.endsWith("/supabase-config.js")) return route.fulfill({ contentType: "text/javascript", body: "" });
      const response = await fetch(local.origin + pathname + search);
      return route.fulfill({ status: response.status, contentType: response.headers.get("content-type") ?? "text/plain",
        body: Buffer.from(await response.arrayBuffer()) });
    });
  }
  await context.addInitScript(() => {
    const fixture = sessionStorage.getItem("atomic-fixture");
    if (fixture) {
      sessionStorage.removeItem("atomic-fixture");
      localStorage.setItem("ichessVariants.active-8x8.v1", "atomic");
      localStorage.setItem("ichessVariants.atomic.session.v1", fixture);
    }
    window.atomicQa = { sound: [], players: [], requests: [], replies: [] };
    const NativeAudio = window.Audio;
    window.Audio = function (src) {
      const audio = new NativeAudio(src);
      if (String(src).includes("sounds/atomic/")) {
        atomicQa.players.push(audio);
        const play = audio.play.bind(audio);
        audio.play = () => { atomicQa.sound.push(src); return play(); };
      }
      return audio;
    };
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(src, options) {
        super(src, options);
        this.atomic = String(src).includes("bot-worker.js?v=atomic");
        if (this.atomic) this.addEventListener("message", event => atomicQa.replies.push(event.data));
      }
      postMessage(input, ...rest) {
        if (this.atomic) atomicQa.requests.push(input);
        return super.postMessage(input, ...rest);
      }
    };
  });
  const page = await context.newPage();
  page.setDefaultTimeout(14000);
  page.on("pageerror", error => errors.push(error.message));
  if (remoteEdge) page.on("response", response => {
    const request = response.request();
    if (!response.ok() || response.url() !== edgeUrl || request.method() !== "POST") return;
    const input = request.postDataJSON();
    if (input?.variantId === "atomic") acceptedOnlineOps.add(input.kind ?? input.op);
  });
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource:")) errors.push(message.text());
  });
  await page.goto(site);
  await page.waitForFunction(() => localStorage.getItem("ichessMainGame.v1") !== null);
  return { page, context };
}

async function fixture(page, fen, mode = "local") {
  await page.evaluate(value => sessionStorage.setItem("atomic-fixture", JSON.stringify(value)),
    { variant: "atomic", version: 1, atomicInitialFen: fen, fen, history: [], mode, playerColor: "w", language: "en", soundEnabled: true });
  await page.reload();
  await page.locator("#board .square").first().waitFor();
  await page.waitForFunction(() => document.querySelector("#variantSelect")?.value === "atomic" &&
    document.querySelector("#chessTypeSelect")?.value === "variants");
}

async function choose(page, mode, duck = false) {
  await page.selectOption("#chessTypeSelect", "variants");
  await page.selectOption("#variantSelect", duck ? "duck-chess" : "atomic");
  await page.selectOption("#twinKingsModeSelect", mode);
  await page.click("#applySettingsButton");
}

async function replay(context, record, explodedKing = "h7") {
  const page = await context.newPage();
  await page.goto(site + "replay/");
  await page.fill("#notationInput", record);
  await page.selectOption("#inputNotationSelect", "EN");
  await page.click("#loadGameButton");
  await page.click("#lastMoveButton");
  const kingSquare = page.locator('#replayBoard [data-square="' + explodedKing + '"]');
  await kingSquare.waitFor();
  assert.equal(await kingSquare.locator(".piece").count(), 0);
  assert.equal(await page.locator("#replayBoard .square").count(), 64);
  await page.reload();
  await kingSquare.waitFor();
  assert.equal(await kingSquare.locator(".piece").count(), 0);
  assert.deepEqual(await page.evaluate(() => atomicQa.sound), []);
  await page.close();
}

async function offline() {
  const { page, context } = await open();
  await fixture(page, normalFen);
  const sharedBoard = await page.locator("#board").boundingBox();
  await move(page, "d6", "d5");
  await ply(page, 1);
  assert.equal(await square(page, "d5").locator("img").count(), 0);
  await square(page, "e5").locator('img[src*="white-pawn"]').waitFor();
  assert.equal(await effect(page).count(), 1);
  assert.deepEqual(await page.locator("#board").boundingBox(), sharedBoard);
  await page.waitForTimeout(128);
  await picture(page, "atomic-collateral-desktop");
  await page.click("#undoButton");
  await ply(page, 0);
  assert.ok(await page.evaluate(() => atomicQa.players.every(player => player.paused)));
  await page.click("#redoButton");
  await ply(page, 1);
  assert.equal(await effect(page).count(), 0);
  assert.equal((await page.evaluate(() => atomicQa.sound)).length, 1);
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.history.length === 1, key);
  await page.reload();
  await ply(page, 1);
  assert.equal(await square(page, "d5").locator("img").count(), 0);
  assert.deepEqual(await page.evaluate(() => atomicQa.sound), []);
  await fixture(page, "4k2r/8/7P/8/8/p7/8/R3K3 w - - 0 1");
  await move(page, "a1", "a3");
  await move(page, "h8", "h6");
  await ply(page, 2);
  assert.deepEqual(await page.evaluate(() => atomicQa.sound), [blastSound, blastSound]);
  assert.equal(await square(page, "a3").locator("img").count(), 0);
  assert.equal(await square(page, "h6").locator("img").count(), 0);
  await fixture(page, flashFen);
  await move(page, "h3", "h6");
  await effect(page).locator(".atomic-plume").waitFor();
  assert.equal(await result(page).isVisible(), false);
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.history.length === 1, key);
  await picture(page, "atomic-king-plume-desktop");
  await result(page).waitFor();
  assert.match(await page.locator("#gameOverReason").textContent(), /king exploded/i);
  assert.deepEqual(await page.evaluate(() => atomicQa.sound), [kingBlastSound]);
  await page.click("#copyHistoryButton");
  const record = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(record, /\[Variant "atomic"\]/);
  assert.match(record, /Rxh6#/);
  await replay(context, record);
  await context.close();
  console.log("PASS local Atomic, immediate logical result, delayed modal, blast geometry, undo/redo, F5, Copy and Replay");

  for (const [width, height, reduced, muted] of [[390, 844, false, false], [1024, 768, true, false], [1024, 768, false, true]]) {
    const touch = await open({ viewport: { width, height }, hasTouch: true, isMobile: width < 500,
      reducedMotion: reduced ? "reduce" : "no-preference" });
    await fixture(touch.page, flashFen);
    const themes = await touch.page.locator("#boardThemeSelect option").evaluateAll(options => options.map(option => option.value));
    assert.equal(themes.length, 6);
    for (const theme of themes) {
      await touch.page.locator("#boardThemeSelect").evaluate((select, value) => {
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }, theme);
      assert.ok(await touch.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.equal(await touch.page.locator("#board .square").count(), 64);
    }
    if (muted) {
      await touch.page.click("#settingsPopoverButton");
      await touch.page.click("#soundButton");
      await touch.page.click("#settingsPopoverButton");
    }
    await move(touch.page, "h3", "h6", "tap");
    if (reduced) {
      assert.equal(await effect(touch.page).count(), 0);
    } else {
      await effect(touch.page).waitFor();
      if (width < 500) {
        await touch.page.waitForTimeout(125);
        await picture(touch.page, "atomic-king-plume-mobile");
      }
    }
    await result(touch.page).waitFor();
    assert.deepEqual(await touch.page.evaluate(() => atomicQa.sound), muted ? [] : [kingBlastSound]);
    if (!muted) {
      await touch.page.waitForFunction(() => atomicQa.players.some(player => player.currentSrc.includes("king-blast.wav") && player.ended));
    }
    await touch.context.close();
  }
  console.log("PASS mobile touch, tablet, six theme layouts, Reduced Motion and mute");

  const bot = await open();
  await choose(bot.page, "bot");
  await move(bot.page, "e2", "e4");
  await bot.page.waitForFunction(() => atomicQa.requests.length === 1);
  await move(bot.page, "g1", "f3");
  await square(bot.page, "c4").click({ button: "right" });
  const from = await square(bot.page, "d4").boundingBox();
  const to = await square(bot.page, "e5").boundingBox();
  await bot.page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await bot.page.mouse.down({ button: "right" });
  await bot.page.mouse.move(to.x + to.width / 2, to.y + to.height / 2);
  await bot.page.mouse.up({ button: "right" });
  await ply(bot.page, 3);
  assert.equal(await bot.page.locator("#board .annotation-layer circle").count(), 1);
  assert.equal(await bot.page.locator("#board .annotation-layer line").count(), 1);
  assert.equal(await bot.page.evaluate(() => atomicQa.requests[0].variant), "atomic");
  assert.ok(await bot.page.evaluate(() => atomicQa.replies[0].move));
  await bot.page.click("#resetButton");
  await ply(bot.page, 0);
  await bot.page.waitForTimeout(1400);
  await ply(bot.page, 0);
  await bot.context.close();

  const invalid = await open();
  await invalid.page.route("**/bot-worker.js?v=atomic", route => route.fulfill({ contentType: "application/javascript",
    body: 'self.onmessage = () => setTimeout(() => self.postMessage({move:{from:"g8",to:"g2"}}), 850);' }));
  await fixture(invalid.page, "6rk/8/8/8/8/8/1P4P1/K5N1 w - - 0 1", "bot");
  await move(invalid.page, "b2", "b3");
  await invalid.page.waitForFunction(() => atomicQa.requests.length === 1);
  await move(invalid.page, "g1", "f3");
  await square(invalid.page, "f3").filter({ visible: true }).waitFor();
  assert.match(await square(invalid.page, "f3").getAttribute("class"), /premove/);
  await ply(invalid.page, 2);
  assert.equal(await square(invalid.page, "g1").locator("img").count(), 0);
  assert.equal(await square(invalid.page, "f3").locator("img").count(), 0);
  await invalid.context.close();
  console.log("PASS real Atomic WASM, responsive annotations and premove, cancel on reset and invalidated premove after a blast");
}

try {
  if (!staged) await offline();
  const host = await open();
  const guest = await open();
  await choose(host.page, "online");
  await host.page.selectOption("#onlineTimePresetSelect", "10+5");
  await host.page.click("#onlineCreateRoomButton");
  await modal(host.page).waitFor();
  const code = await host.page.locator("#onlineRoomCodeValue").textContent();
  await choose(guest.page, "online");
  await guest.page.click("#onlineShowJoinButton");
  await guest.page.fill("#onlineJoinCodeInput", code);
  await guest.page.click("#onlineJoinRoomButton");
  await modal(guest.page).waitFor();
  await host.page.waitForFunction(() => !/^(Đang chờ|Waiting)\.\.\.$/.test(document.querySelector("#onlineBlackValue").textContent));
  await host.page.click("#onlineReadyButton");
  await guest.page.locator("#onlineWhiteValue").getByText(/sẵn sàng|ready/i).waitFor();
  await guest.page.click("#onlineReadyButton");
  const pages = [host.page, guest.page];
  await Promise.all(pages.map(page => modal(page).waitFor({ state: "hidden" })));
  for (const [index, path] of ["g1f3", "a7a6", "f3e5", "a6a5", "e5f7"].entries()) {
    await move(pages[index % 2], path.slice(0, 2), path.slice(2));
    await Promise.all(pages.map(page => ply(page, index + 1)));
  }
  await Promise.all(pages.map(page => result(page).waitFor()));
  for (const page of pages) {
    assert.equal(await square(page, "e8").locator("img").count(), 0);
    assert.equal(await square(page, "f7").locator("img").count(), 0);
    assert.deepEqual(await page.evaluate(() => atomicQa.sound), [kingBlastSound]);
    await page.reload();
    await ply(page, 5);
    assert.equal(await square(page, "e8").locator("img").count(), 0);
    assert.deepEqual(await page.evaluate(() => atomicQa.sound), []);
  }
  const saved = await host.page.evaluate(() => JSON.parse(localStorage.getItem("ichessGameHistory.v1")).find(item => item.variant === "atomic"));
  assert.equal(saved.reason, "king-explosion");
  assert.ok(saved.clock.whiteMs > 0 && saved.clock.blackMs > 0);
  assert.match(saved.movesTextEn, /Nxf7#/);
  await host.page.click("#copyHistoryButton");
  const copied = await host.page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /[NM]xf7#/);
  await replay(host.context, saved.movesTextEn, "e8");
  await host.page.click("#newGameOverlayButton");
  await guest.page.click("#onlineRematchAcceptButton");
  await Promise.all(pages.map(page => modal(page).waitFor()));
  await Promise.all(pages.map(page => ply(page, 0)));
  await host.page.click("#onlineReadyButton");
  await guest.page.locator("#onlineBlackValue, #onlineWhiteValue").getByText(/sẵn sàng|ready/i).first().waitFor();
  await guest.page.click("#onlineReadyButton");
  await Promise.all(pages.map(page => modal(page).waitFor({ state: "hidden" })));
  await guest.page.click("#onlineResignButton");
  await guest.page.click("#onlineResignButton");
  await host.page.locator("#gameOverOverlay").waitFor();
  assert.match(await host.page.locator("#gameOverReason").textContent(), /đầu hàng|resignation|chịu thua/i);
  if (remoteEdge) {
    for (const operation of ["create", "join", "ready", "move", "rematch", "resign"]) assert.ok(acceptedOnlineOps.has(operation), operation);
  }
  await Promise.all([host.context.close(), guest.context.close()]);
  assert.deepEqual(errors, []);
  console.log(`PASS Atomic two-seat Online with ${remoteEdge ? "Production Edge" : postgres ? "isolated PostgreSQL" : "loopback memory"}, server clocks, king explosion, cross-client F5, History, Copy, Replay, rematch and resignation`);
} finally {
  await browser.close();
  if (local) await new Promise(resolve => local.server.close(resolve));
  await postgres?.db.close();
}
