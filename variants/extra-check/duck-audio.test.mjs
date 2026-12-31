import assert from "node:assert/strict";
import { test } from "node:test";
import duckAudio from "./duck-audio.js";

const special = "donald-duck-angry.mp3";

function fixture() {
  const clips = [], values = [], mood = [], reminders = [];
  let draws = 0;
  class Audio extends EventTarget {
    constructor(url) {
      super();
      this.file = new URL(url).pathname.split("/").at(-1);
      this.pausedByController = false;
      clips.push(this);
    }
    play() { return new Promise((resolve, reject) => Object.assign(this, { resolve, reject })); }
    pause() { this.pausedByController = true; }
    load() {}
    removeAttribute() {}
    end() { this.dispatchEvent(new Event("ended")); }
  }
  const controller = duckAudio.create({ base: "https://example.invalid/audio/", createAudio: url => new Audio(url),
    random: () => { draws++; return values.shift() ?? 0; }, setAngry: value => mood.push(value), onAngryEnd: () => reminders.push(mood.at(-1)) });
  async function start(...random) {
    values.push(...random);
    controller.play();
    const clip = clips.at(-1);
    clip.resolve();
    await Promise.resolve();
    return clip;
  }
  return { controller, start, clips, mood, reminders, draws: () => draws };
}

test("seven sounds are sampled without repeats or an angry clip before click ten", async () => {
  const { controller, start, mood } = fixture();
  const heard = new Set();
  let last;
  for (const draw of [0, 0.2, 0.4, 0.6, 0.8, 0.99, 0, 0, 0]) {
    const clip = await start(draw);
    assert.notEqual(clip.file, special);
    assert.notEqual(clip.file, last);
    last = clip.file;
    heard.add(last);
    clip.end();
  }
  assert.equal(heard.size, 6);
  assert.equal(controller.count(), 9);
  const tenth = await start(0.05, 0.5);
  assert.notEqual(tenth.file, special);
  tenth.end();
  const firstAngry = await start(0.09999);
  assert.equal(firstAngry.file, special);
  assert.equal(mood.at(-1), true);
  firstAngry.end();
  assert.equal(mood.at(-1), false);
  const cooldown = await start(0);
  assert.notEqual(cooldown.file, special);
  cooldown.end();
  assert.equal((await start(0)).file, special);
});

test("only a real ended event reopens a healthy clip and blocked clicks do not count", async () => {
  const { controller, clips, draws } = fixture();
  controller.play();
  controller.play();
  assert.equal(clips.length, 1);
  assert.equal(draws(), 1);
  assert.equal(controller.count(), 0);
  clips[0].resolve();
  await Promise.resolve();
  for (let click = 0; click < 100; click++) controller.play();
  assert.equal(clips.length, 1);
  assert.equal(draws(), 1);
  assert.equal(controller.count(), 1);
  assert.equal(clips[0].pausedByController, false);
  clips[0].end();
  assert.equal(clips.length, 1);
  controller.play();
  assert.equal(clips.length, 2);
});

test("load failure, play rejection and reset never leave admission locked", async () => {
  const { controller, clips, start } = fixture();
  controller.play();
  clips.at(-1).reject(Error("blocked"));
  await Promise.resolve();
  assert.equal(controller.count(), 0);
  controller.play();
  clips.at(-1).dispatchEvent(new Event("error"));
  assert.equal(controller.count(), 0);
  const current = await start();
  controller.reset();
  assert.equal(controller.count(), 0);
  assert.equal(current.pausedByController, true);
  current.end();
  await start();
  assert.equal(controller.count(), 1);
});

async function missUntil(start, click) {
  for (let i = 1; i < click; i++) {
    const clip = await (i < 10 ? start(0.99) : start(0.99999, 0.99));
    assert.notEqual(clip.file, special, "early hit at click " + i);
    clip.end();
  }
}

test("first-cycle thresholds are 5%, 30%, 55% and 100% at clicks 10, 15, 20 and 29", async () => {
  for (const [click, limit] of [[10, .05], [15, .3], [20, .55]]) {
    const miss = fixture();
    await missUntil(miss.start, click);
    assert.notEqual((await miss.start(limit, 0)).file, special);

    const hit = fixture();
    await missUntil(hit.start, click);
    assert.equal((await hit.start(limit - .00001)).file, special);
  }
  const maximum = fixture();
  await missUntil(maximum.start, 29);
  assert.equal((await maximum.start(.99999)).file, special);
  assert.equal(maximum.controller.count(), 29);
});

test("angry resets the ramp after one required normal and the new cycle is capped at 20 attempts", async () => {
  const { controller, start, draws } = fixture();
  await missUntil(start, 10);
  (await start(0)).end();
  const beforeCooldown = draws();
  const cooldown = await start(0);
  assert.notEqual(cooldown.file, special);
  assert.equal(draws(), beforeCooldown + 1);
  cooldown.end();
  for (let i = 1; i < 20; i++) {
    const clip = await start(i / 20, 0);
    assert.notEqual(clip.file, special, "probability at attempt " + i);
    clip.end();
  }
  const maximum = await start(.99999);
  assert.equal(maximum.file, special);
  maximum.end();
  (await start(0)).end();
  assert.equal((await start(.04999)).file, special);

  controller.reset();
  const first = await start(0);
  assert.notEqual(first.file, special);
  assert.equal(controller.count(), 1);
});

test("failed audio does not advance the probability ramp", async () => {
  const { controller, start, clips } = fixture();
  await missUntil(start, 10);
  controller.play();
  assert.equal(clips.at(-1).file, special);
  clips.at(-1).reject(Error("blocked playback"));
  await Promise.resolve();
  assert.equal(controller.count(), 9);
  assert.notEqual((await start(.05, 0)).file, special);
});

test("only natural completion of a started angry clip requests a reminder after clearing the mood", async () => {
  for (const finish of ["ended", "error", "abort", "stop", "reset", "rejection"]) {
    const { controller, start, clips, mood, reminders } = fixture();
    await missUntil(start, 10);
    if (finish === "rejection") {
      controller.play();
      clips.at(-1).reject(Error("blocked playback"));
      await Promise.resolve();
    } else {
      const clip = await start(0);
      assert.deepEqual(mood, [true]);
      if (finish === "stop" || finish === "reset") controller[finish]();
      else clip.dispatchEvent(new Event(finish));
    }
    clips.at(-1).end();
    assert.deepEqual(mood, finish === "rejection" ? [] : [true, false]);
    assert.deepEqual(reminders, finish === "ended" ? [false] : []);
  }
});
