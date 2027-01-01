import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveDuckReview } from "./duck-preview.mjs";
import duckRules from "./duck.js";

const { chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const production = process.env.ICHESS_DUCK_AUDIO_LIVE_QA === "1";
const local = production ? null : await serveDuckReview();
const site = (production ? "https://vesperkrock.github.io" : local.origin) + "/ichess-turtle-system/";
const onlinePath = production ? "/functions/v1/extra-8x8-online" : "/extra-8x8-qa";
const browser = await chromium.launch({ channel: "chrome" });
const output = resolve(process.env.ICHESS_CAPTURE_QA ?? "variants/_handoff/duck-audio-evidence");
await mkdir(output, { recursive: true });
const board = (page, name) => page.locator(`#board [data-square="${name}"]`);
const duck = (page, name) => board(page, name).locator(".duck-piece");
const ply = (page, n) => page.waitForFunction(n => document.querySelectorAll("#moveHistory [data-ply]").length === n, n);
const heard = page => page.evaluate(() => qaClips.map(clip => clip.name));
const draw = (page, values) => page.evaluate(values => qaRandom.push(...values), values);
const played = (page, count) => page.waitForFunction(count => qaAudioCount() === count, count);
const ended = page => page.evaluate(() => qaClips.at(-1).player.dispatchEvent(new Event("ended")));
const modal = page => page.locator("#onlineRoomModal");
const errors = [];
const special = "donald-duck-angry.mp3";
const meme = "duck-sound-meme.mp3";
const message = /Thôi đừng chọc bạn Vịt nữa, tập trung đánh cờ đi! 🦆|Stop teasing the duck and focus on your game! 🦆/;
const status = page => page.locator("#status");
const reminder = page => status(page).filter({ hasText: message });
const shake = (page, square) => duck(page, square).evaluate(piece => getComputedStyle(piece).animationName);

async function open({ realNormal = false, mockAngry = false, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  await context.addInitScript(({ realNormal, mockAngry, special }) => {
    const random = Math.random;
    window.qaRandom = [];
    let duckModule;
    Object.defineProperty(window, "IChessDuckAudio", {
      get: () => duckModule,
      set(api) {
        duckModule = {
          create(options) {
            const controller = api.create({ ...options, random: () => qaRandom.length ? qaRandom.shift() : random() });
            window.qaAudioCount = controller.count;
            return controller;
          }
        };
      }
    });
    window.qaClips = [];
    window.qaBounces = 0;
    document.addEventListener("animationstart", event => {
      if (event.animationName === "duck-release") qaBounces++;
    });
    const NativeAudio = Audio;
    window.Audio = function (url) {
      if (!String(url).includes("/sounds/duck/")) return new NativeAudio(url);
      const name = new URL(url).pathname.split("/").at(-1);
      const real = name === special ? !mockAngry : realNormal;
      const player = real ? new NativeAudio(url) : Object.assign(new EventTarget(), {
        paused: true, play() { this.paused = false; return Promise.resolve(); },
        pause() { this.paused = true; }, removeAttribute() {}, load() {}
      });
      const trace = { name, player, real, ended: false };
      player.addEventListener("ended", event => { trace.ended = true; trace.naturalEnd = event.isTrusted; });
      qaClips.push(trace);
      return player;
    };
  }, { realNormal, mockAngry, special });
  const page = await context.newPage();
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname.includes("/sounds/duck/") && ![meme, special].includes(url.pathname.split("/").at(-1))) {
      errors.push("Unexpected Duck audio request " + url.pathname);
    }
  });
  page.setDefaultTimeout(14000);
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(site);
  await page.waitForFunction(() => localStorage.getItem("ichessMainGame.v1") !== null);
  return { context, page };
}

async function choose(page, mode) {
  await page.selectOption("#chessTypeSelect", "variants");
  await page.selectOption("#variantSelect", "duck-chess");
  await page.selectOption("#twinKingsModeSelect", mode);
  await page.click("#applySettingsButton");
  await page.waitForFunction(() => /Cờ Vịt|Duck Chess/i.test(
    (document.querySelector("#appVariantBadge") ?? document.querySelector("#appTitle"))?.textContent));
}

async function move(page, from, to, duck, action = "click") {
  await board(page, from)[action]();
  await board(page, to)[action]();
  if (duck) {
    await page.locator(`#board [data-square="${duck}"].duck-placement-target`).waitFor();
    await board(page, duck)[action]();
  }
}

async function triggerAngry(page, square, action = "click", alreadyPlayed = 0) {
  for (let count = alreadyPlayed; count < 9; count++) {
    await board(page, square)[action]();
    await played(page, count + 1);
    await ended(page);
  }
  await draw(page, [0]);
  await board(page, square)[action]();
  await played(page, 10);
  await page.locator("#board.duck-angry").waitFor();
  assert.deepEqual(await heard(page), [...Array(9).fill(meme), special]);
}

async function loadDuckPosition(page) {
  const game = duckRules.create();
  assert.ok(game.move({ from: "e2", to: "e4", duck: "d5" }));
  await page.evaluate(({ fen, history, duckInitialFen }) => {
    localStorage.setItem("ichessVariants.active-8x8.v1", "duck-chess");
    localStorage.setItem("ichessVariants.duck-chess.session.v1", JSON.stringify({
      variant: "duck-chess", version: 1, fen, history, duckInitialFen, playerColor: "w", mode: "local", soundEnabled: true
    }));
  }, { fen: game.fen(), history: game.history({ verbose: true }), duckInitialFen: game.initialFen() });
  await page.reload();
  await ply(page, 1);
  await duck(page, "d5").waitFor();
  await status(page).filter({ hasText: /Đã khôi phục|Restored saved game/ }).waitFor({ state: "hidden" });
}

async function testTouch(device, reducedMotion = "no-preference") {
  const { context, page } = await open({ ...devices[device], reducedMotion, mockAngry: reducedMotion === "reduce" });
  await loadDuckPosition(page);
  const cell = board(page, "d5");
  await cell.scrollIntoViewIfNeeded();
  const box = await cell.boundingBox();
  const pointer = { pointerType: "touch", pointerId: 87, isPrimary: true, button: 0,
    clientX: Math.round(box.x + box.width / 2), clientY: Math.round(box.y + box.height / 2) };
  await cell.dispatchEvent("pointerdown", pointer);
  if (reducedMotion === "no-preference") await page.locator(".duck-pressed").waitFor();
  else assert.equal(await page.locator(".duck-pressed").count(), 0);
  assert.deepEqual(await cell.boundingBox(), box);
  await cell.dispatchEvent("pointercancel", pointer);
  assert.equal(await page.locator(".duck-pressed,.duck-releasing").count(), 0);
  assert.deepEqual(await heard(page), []);
  await cell.tap();
  assert.equal((await heard(page)).length, 1);
  if (reducedMotion === "no-preference") {
    await page.waitForFunction(() => qaBounces === 1);
    await page.locator(".duck-releasing").waitFor({ state: "hidden" });
  } else {
    assert.equal(await page.locator(".duck-releasing").count(), 0);
    assert.equal(await page.evaluate(() => qaBounces), 0);
  }
  await played(page, 1);
  await ended(page);
  await triggerAngry(page, "d5", "tap", 1);
  assert.equal(await shake(page, "d5"), reducedMotion === "reduce" ? "none" : "duck-angry-shake");
  assert.notEqual(await duck(page, "d5").evaluate(piece => getComputedStyle(piece).filter), "none");
  const bounces = await page.evaluate(() => qaBounces);
  await cell.dispatchEvent("pointerdown", pointer);
  assert.equal(await page.locator(".duck-pressed,.duck-releasing").count(), 0);
  await cell.dispatchEvent("pointerup", pointer);
  await cell.tap();
  assert.equal(await page.evaluate(() => qaBounces), bounces);
  assert.deepEqual(await cell.boundingBox(), box);
  assert.equal((await heard(page)).length, 10);
  if (reducedMotion === "reduce") await ended(page);
  else {
    await page.waitForFunction(() => qaClips.at(-1).naturalEnd === true);
    const seconds = await page.evaluate(() => qaClips.at(-1).player.duration);
    assert.ok(seconds > 9.27 && seconds < 9.36);
  }
  await reminder(page).waitFor();
  assert.equal(await shake(page, "d5"), "none");
  await ply(page, 1);
  await page.reload();
  await ply(page, 1);
  assert.equal(await reminder(page).count(), 0);
  assert.deepEqual(await heard(page), []);
  await context.close();
  console.log(`PASS ${device} Chromium touch emulation, dispatched pointercancel, real tap, unchanged hitbox, motion ${reducedMotion}`);
}

async function testRealNormalMedia(device) {
  const { context, page } = await open({ ...(device && devices[device]), realNormal: true });
  await loadDuckPosition(page);
  const action = device ? "tap" : "click";
  const result = [];
  for (let index = 0; index < 2; index++) {
    await board(page, "d5")[action]();
    await played(page, index + 1);
    await page.waitForFunction(() => qaClips.at(-1).naturalEnd === true);
    const values = await page.evaluate(() => {
      const { player, name } = qaClips.at(-1);
      return { file: name, seconds: player.duration, playedTo: player.currentTime, volume: player.volume,
        version: new URL(player.currentSrc).searchParams.get("v") };
    });
    assert.equal(values.file, meme);
    assert.ok(values.seconds > .15 && values.seconds < .19);
    assert.ok(values.playedTo >= values.seconds - .02);
    assert.equal(values.volume, 1);
    assert.equal(values.version, "r4");
    result.push(values);
  }
  assert.deepEqual(await heard(page), [meme, meme]);
  await context.close();
  console.log(JSON.stringify({ nativePlayback: device || "desktop", clips: result }));
}

async function testThemesAndMode() {
  const { context, page } = await open({ mockAngry: true });
  await loadDuckPosition(page);
  await triggerAngry(page, "d5");
  await page.click("#settingsPopoverButton");
  await page.click("#boardThemeButton");
  const colors = new Set();
  for (const theme of ["classic", "iChessRed", "ocean", "forest", "rose", "darkWood"]) {
    await page.selectOption("#boardThemeSelect", theme);
    await page.waitForFunction(theme => localStorage.getItem("ichessBoardTheme") === theme, theme);
    assert.equal(await shake(page, "d5"), "duck-angry-shake");
    assert.notEqual(await duck(page, "d5").evaluate(piece => getComputedStyle(piece).filter), "none");
    colors.add(await board(page, "d5").evaluate(cell => getComputedStyle(cell).backgroundColor));
  }
  assert.equal(colors.size, 6);
  await page.click("#settingsPopoverButton");
  await page.selectOption("#chessTypeSelect", "standard");
  await page.selectOption("#modeSelect", "local");
  await page.click("#applySettingsButton");
  await page.locator("#board.duck-angry").waitFor({ state: "hidden" });
  assert.equal(await page.evaluate(() => qaClips.at(-1).player.paused), true);
  assert.equal(await page.evaluate(() => qaAudioCount()), 0);
  await ended(page);
  assert.equal(await reminder(page).count(), 0);
  await ply(page, 0);
  await context.close();
  console.log("PASS six board themes keep shake and color, then switch to Standard stops and resets Duck Audio");
}

try {
  const { context, page } = await open();
  assert.deepEqual(await heard(page), []);
  const media = await page.evaluate(async files => {
    const decoder = new AudioContext();
    try {
      return await Promise.all(files.map(async file => {
        const response = await fetch("assets/sounds/duck/" + file);
        if (!response.ok) throw Error("Missing duck audio " + file);
        const data = await decoder.decodeAudioData(await response.arrayBuffer());
        const channel = data.getChannelData(0);
        const rms = Math.sqrt(channel.reduce((sum, n) => sum + n * n, 0) / channel.length);
        return { file, seconds: Math.round(data.duration * 100) / 100, rms: Math.round(rms * 1000) / 1000 };
      }));
    } finally { await decoder.close(); }
  }, [meme, special]);
  assert.ok(media.every(clip => clip.seconds > 0 && clip.rms > 0));
  console.log(JSON.stringify({ decodedMedia: media }));
  await choose(page, "local");
  await move(page, "e2", "e4", "d5");
  await ply(page, 1);
  await triggerAngry(page, "d5");
  const before = await board(page, "d5").boundingBox();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  assert.equal(await page.locator(".duck-pressed,.duck-releasing").count(), 0);
  assert.equal(await shake(page, "d5"), "duck-angry-shake");
  const transforms = await duck(page, "d5").evaluate(async piece => {
    const results = [];
    for (let i = 0; i < 3; i++) {
      await new Promise(resolve => setTimeout(resolve, 65));
      const matrix = new DOMMatrix(getComputedStyle(piece).transform);
      if (Math.abs(Math.hypot(matrix.a, matrix.b) - 1) > 0.001) throw Error("Angry effect scales artwork");
      results.push(matrix.e);
    }
    return results;
  });
  assert.equal(new Set(transforms).size, 3);
  assert.deepEqual(await board(page, "d5").boundingBox(), before);
  const bounces = await page.evaluate(() => qaBounces);
  await page.mouse.up();
  await board(page, "d5").click({ clickCount: 4 });
  assert.equal(await page.locator(".duck-pressed,.duck-releasing").count(), 0);
  assert.equal(await page.evaluate(() => qaBounces), bounces);
  assert.equal(await reminder(page).count(), 0);
  await ply(page, 1);
  await page.screenshot({ path: resolve(output, "duck-angry-desktop.png") });
  assert.equal((await heard(page)).length, 10);
  assert.equal(await page.evaluate(() => qaClips.at(-1).player.paused), false);
  await move(page, "g8", "f6");
  const after = await board(page, "g6").boundingBox();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(after.x + after.width / 2, after.y + after.height / 2, { steps: 5 });
  await page.mouse.up();
  await ply(page, 2);
  assert.equal((await heard(page)).length, 10);
  await played(page, 10);
  assert.equal(await shake(page, "g6"), "duck-angry-shake");
  await page.waitForFunction(() => qaClips.at(-1).player.currentTime > 8.5, null, { timeout: 11000 });
  assert.equal(await shake(page, "g6"), "duck-angry-shake");
  assert.equal(await reminder(page).count(), 0);
  await page.waitForFunction(() => qaClips.at(-1).ended, null, { timeout: 3000 });
  await reminder(page).waitFor();
  await page.screenshot({ path: resolve(output, "duck-reminder-desktop.png") });
  assert.equal(await page.locator("#board.duck-angry").count(), 0);
  const duration = await page.evaluate(() => qaClips.at(-1).player.duration);
  assert.deepEqual(await page.evaluate(() => {
    const { player, naturalEnd } = qaClips.at(-1);
    return { naturalEnd, volume: player.volume, version: new URL(player.currentSrc).searchParams.get("v") };
  }), { naturalEnd: true, volume: 1, version: "r5" });
  assert.ok(duration > 9.27 && duration < 9.36);
  assert.equal(await shake(page, "g6"), "none");
  assert.match(await status(page).textContent(), /Thôi đừng chọc/);
  await page.click("#settingsPopoverButton");
  await page.click("#languageButton");
  await page.click("#settingsPopoverButton");
  assert.match(await status(page).textContent(), /Stop teasing the duck/);
  await board(page, "g6").click();
  await played(page, 11);
  await page.waitForFunction(bounces => qaBounces > bounces, bounces);
  assert.equal((await heard(page)).at(-1), meme);
  const regularBounces = await page.evaluate(() => qaBounces);
  await board(page, "g6").click();
  await page.waitForFunction(bounces => qaBounces > bounces, regularBounces);
  await played(page, 11);
  await reminder(page).waitFor({ state: "hidden", timeout: 4000 });
  assert.match(await status(page).textContent(), /white.*move/i);
  await page.click("#settingsPopoverButton");
  await page.click("#soundButton");
  await page.click("#settingsPopoverButton");
  assert.equal(await page.evaluate(() => qaClips.at(-1).player.paused), true);
  await board(page, "g6").click();
  assert.equal((await heard(page)).length, 11);
  await page.click("#resetButton");
  await ply(page, 0);
  await context.close();
  console.log(JSON.stringify({ local: "PASS", realAngrySeconds: duration, priority: "move and drag remain available during playback" }));

  await testTouch("Pixel 7");
  await testTouch("iPhone 13");
  await testTouch("iPhone 13", "reduce");
  await testRealNormalMedia();
  await testRealNormalMedia("Pixel 7");
  await testRealNormalMedia("iPhone 13");
  await testThemesAndMode();

  const mobile = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await choose(mobile.page, "bot");
  await move(mobile.page, "e2", "e4", "d5", "tap");
  await board(mobile.page, "d5").tap();
  assert.equal((await heard(mobile.page)).length, 1);
  await ply(mobile.page, 2);
  await mobile.context.close();
  console.log("PASS mobile tap, no synthetic duplicate, and real Duck Bot continues while the clip is active");

  const host = await open({ mockAngry: true });
  const guest = await open();
  await choose(host.page, "online");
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
  await Promise.all([host.page, guest.page].map(page => modal(page).waitFor({ state: "hidden" })));
  await move(host.page, "e2", "e4", "d5");
  await ply(guest.page, 1);
  const mutations = [];
  host.page.on("request", request => {
    if (request.url().endsWith(onlinePath) && request.method() === "POST" && request.postDataJSON()?.op === "action") mutations.push(request.postDataJSON().kind);
  });
  await triggerAngry(host.page, "d5");
  await board(host.page, "d5").click();
  assert.equal((await heard(host.page)).length, 10);
  assert.deepEqual(await heard(guest.page), []);
  assert.equal(await guest.page.locator("#board.duck-angry").count(), 0);
  assert.deepEqual(mutations, []);
  await ply(host.page, 1);
  await ply(guest.page, 1);
  await ended(host.page);
  await reminder(host.page).waitFor();
  assert.equal(await reminder(guest.page).count(), 0);
  assert.deepEqual(mutations, []);
  const disconnect = url => url.pathname === onlinePath;
  const fail = route => route.abort();
  await host.page.route(disconnect, fail);
  await status(host.page).filter({ hasText: /Mất kết nối Online|Online connection lost/ }).waitFor();
  assert.equal(await reminder(host.page).count(), 0);
  await host.page.unroute(disconnect, fail);
  await status(host.page).filter({ hasText: /Mất kết nối Online|Online connection lost/ }).waitFor({ state: "hidden" });
  assert.equal(await reminder(host.page).count(), 0);
  await board(host.page, "d5").click();
  await played(host.page, 11);
  assert.equal((await heard(host.page)).at(-1), meme);
  await ended(host.page);
  await draw(host.page, [0]);
  await board(host.page, "d5").click();
  await played(host.page, 12);
  await host.page.locator("#board.duck-angry").waitFor();
  await guest.page.click("#onlineResignButton");
  await guest.page.click("#onlineResignButton");
  await host.page.locator("#duckAudioSummary").waitFor();
  assert.equal(await reminder(host.page).count(), 0);
  assert.equal(await reminder(guest.page).count(), 0);
  await ended(host.page);
  assert.equal(await reminder(host.page).count(), 0);
  assert.match(await status(host.page).textContent(), /Trắng thắng|White wins/i);
  assert.match(await host.page.locator("#duckAudioSummary").textContent(), /12 lần|12 times/);
  assert.equal(await guest.page.locator("#duckAudioSummary").isVisible(), false);
  const record = await host.page.evaluate(() => JSON.parse(localStorage.getItem("ichessGameHistory.v1")).find(item => item.variant === "duck-chess"));
  assert.match(record.movesTextEn, /e4@d5/);
  assert.ok(!record.movesTextEn.includes(meme) && !record.movesTextEn.includes(special));
  assert.deepEqual(errors, []);
  console.log(`PASS two ${production ? "Production" : "local"} Online clients keep audio and game counts local, with the same SAN, History and server state`);
} finally {
  await browser.close();
  if (local) await new Promise(resolve => local.server.close(resolve));
}
