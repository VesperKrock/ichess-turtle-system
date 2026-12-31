import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { serveDuckReview } from "./duck-preview.mjs";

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
const ended = page => page.evaluate(() => qaClips.at(-1).player.dispatchEvent(new Event("ended")));
const modal = page => page.locator("#onlineRoomModal");
const errors = [];

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  await context.addInitScript(() => {
    const random = Math.random;
    window.qaRandom = [];
    Math.random = () => qaRandom.length ? qaRandom.shift() : random();
    window.qaClips = [];
    window.qaBounces = 0;
    document.addEventListener("animationstart", event => {
      if (event.animationName === "duck-release") qaBounces++;
    });
    const NativeAudio = Audio;
    window.Audio = function (url) {
      if (!String(url).includes("/sounds/duck/")) return new NativeAudio(url);
      const name = String(url).split("/").at(-1);
      const real = name === "donald-duck-angry.mp3";
      const player = real ? new NativeAudio(url) : Object.assign(new EventTarget(), {
        paused: true, play() { this.paused = false; return Promise.resolve(); },
        pause() { this.paused = true; }, removeAttribute() {}, load() {}
      });
      const trace = { name, player, real, ended: false };
      player.addEventListener("ended", () => { trace.ended = true; });
      qaClips.push(trace);
      return player;
    };
  });
  const page = await context.newPage();
  page.setDefaultTimeout(14000);
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(site);
  return { context, page };
}

async function choose(page, mode) {
  await page.selectOption("#chessTypeSelect", "variants");
  await page.selectOption("#variantSelect", "duck-chess");
  await page.selectOption("#twinKingsModeSelect", mode);
  await page.click("#applySettingsButton");
}

async function move(page, from, to, duck, action = "click") {
  await board(page, from)[action]();
  await board(page, to)[action]();
  if (duck) await board(page, duck)[action]();
}

async function testTouch(device, reducedMotion = "no-preference") {
  const { context, page } = await open({ ...devices[device], reducedMotion });
  await choose(page, "local");
  await move(page, "e2", "e4", "d5", "tap");
  const cell = board(page, "d5");
  await cell.scrollIntoViewIfNeeded();
  const box = await cell.boundingBox();
  const client = await context.newCDPSession(page);
  const point = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  if (reducedMotion === "no-preference") await page.locator(".duck-pressed").waitFor();
  else assert.equal(await page.locator(".duck-pressed").count(), 0);
  assert.deepEqual(await cell.boundingBox(), box);
  await client.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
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
  await ply(page, 1);
  await context.close();
  console.log(`PASS ${device} Chromium touch emulation, cancel, one tap, unchanged hitbox, motion ${reducedMotion}`);
}

try {
  const { context, page } = await open();
  assert.deepEqual(await heard(page), []);
  const media = await page.evaluate(async () => {
    const files = ["discord-quack-sound-effect.mp3", "quack-reverb.mp3", "censor-beep-duck-bird_V2wv2eV.mp3",
      "sms-squeez.mp3", "duck-toy-sound.mp3", "duck-sound-meme.mp3", "donald-duck-angry.mp3"];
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
  });
  assert.ok(media.every(clip => clip.seconds > 0 && clip.rms > 0));
  console.log(JSON.stringify({ decodedMedia: media }));
  await choose(page, "local");
  await move(page, "e2", "e4", "d5");
  await ply(page, 1);
  for (let index = 0; index < 9; index++) {
    await draw(page, [0]);
    await board(page, "d5").click();
    await ended(page);
  }
  await draw(page, [0]);
  await board(page, "d5").click();
  await page.locator("#board.duck-angry").waitFor();
  assert.equal((await heard(page)).at(-1), "donald-duck-angry.mp3");
  const before = await board(page, "d5").boundingBox();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.locator("#board.duck-angry .duck-pressed").waitFor();
  assert.notEqual(await duck(page, "d5").evaluate(piece => getComputedStyle(piece).transform), "none");
  assert.deepEqual(await board(page, "d5").boundingBox(), before);
  await page.screenshot({ path: resolve(output, "duck-rubber-press.png"), animations: "allow" });
  const bounces = await page.evaluate(() => qaBounces);
  await page.mouse.up();
  await page.waitForFunction(bounces => qaBounces > bounces, bounces);
  await page.locator(".duck-releasing").waitFor({ state: "hidden" });
  await board(page, "d5").click({ clickCount: 4 });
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
  await page.waitForFunction(() => qaClips.at(-1).ended, null, { timeout: 13000 });
  assert.equal(await page.locator("#board.duck-angry").count(), 0);
  const duration = await page.evaluate(() => qaClips.at(-1).player.duration);
  assert.ok(duration > 9 && duration < 10);
  await draw(page, [0]);
  await board(page, "g6").click();
  assert.notEqual((await heard(page)).at(-1), "donald-duck-angry.mp3");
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

  const mobile = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await choose(mobile.page, "bot");
  await move(mobile.page, "e2", "e4", "d5", "tap");
  await board(mobile.page, "d5").tap();
  assert.equal((await heard(mobile.page)).length, 1);
  await ply(mobile.page, 2);
  await mobile.context.close();
  console.log("PASS mobile tap, no synthetic duplicate, and real Duck Bot continues while the clip is active");

  const host = await open();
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
  for (let index = 0; index < 9; index++) {
    await draw(host.page, [0]);
    await board(host.page, "d5").click();
    await ended(host.page);
  }
  await draw(host.page, [0]);
  await board(host.page, "d5").click();
  await host.page.locator("#board.duck-angry").waitFor();
  await board(host.page, "d5").click();
  assert.equal((await heard(host.page)).length, 10);
  assert.deepEqual(await heard(guest.page), []);
  assert.equal(await guest.page.locator("#board.duck-angry").count(), 0);
  assert.deepEqual(mutations, []);
  await ply(host.page, 1);
  await ply(guest.page, 1);
  await guest.page.click("#onlineResignButton");
  await guest.page.click("#onlineResignButton");
  await host.page.locator("#duckAudioSummary").waitFor();
  assert.match(await host.page.locator("#duckAudioSummary").textContent(), /10 lần|10 times/);
  assert.equal(await guest.page.locator("#duckAudioSummary").isVisible(), false);
  const record = await host.page.evaluate(() => JSON.parse(localStorage.getItem("ichessGameHistory.v1")).find(item => item.variant === "duck-chess"));
  assert.match(record.movesTextEn, /e4@d5/);
  assert.ok(!record.movesTextEn.includes("quack"));
  assert.deepEqual(errors, []);
  console.log(`PASS two ${production ? "Production" : "local"} Online clients keep audio and game counts local, with the same SAN, History and server state`);
} finally {
  await browser.close();
  if (local) await new Promise(resolve => local.server.close(resolve));
}
