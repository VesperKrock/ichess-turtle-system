import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { SEATS } from "../topology.mjs";
import { RULE_VERSION, checkingSeats, initialPosition, legalMoves, playMove } from "../engine.mjs";
import { newSession } from "../local-session.mjs";
import { LEVELS, search } from "../bot.mjs";
import { PLAYTESTS, composedPosition } from "../playtest-positions.mjs";
import { servePreview } from "./serve.mjs";

const evidence = process.env.THREE_PLAYER_EVIDENCE ?? join(tmpdir(), "ichess-3pc-r2", "r2");
await mkdir(evidence, { recursive: true });
const rulesets = ["first-checkmate", "last-survivor"];
const levels = Object.keys(LEVELS);

function randomFor(seed) {
  let value = seed >>> 0;
  return bound => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return (value >>> 0) % bound;
  };
}

function opening(game, seed, plies) {
  const random = randomFor(seed);
  for (let index = 0; index < plies && !game.state.result; index++) {
    const legal = legalMoves(game.state);
    assert.ok(game.play(legal[random(legal.length)]));
  }
}

function inspectAnswer(state, candidate) {
  assert.ok(candidate && legalMoves(state).some(move => move.from === candidate.from &&
    move.to === candidate.to && move.promotion === candidate.promotion));
}

const distribution = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = quotient => +sorted[Math.max(0, Math.ceil(quotient * sorted.length) - 1)].toFixed(2);
  return { p50: at(.5), p95: at(.95) };
};

async function workerBenchmark() {
  const dependency = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(dependency ? pathToFileURL(dependency).href : "playwright");
  const { server, origin } = await servePreview();
  const browser = await chromium.launch({ channel: "chrome" });
  const positions = [
    { id: "opening-a", state: initialPosition() },
    { id: "opening-b", state: initialPosition("last-survivor") },
    ...rulesets.flatMap(rules => [6, 18, 27, 34].map((plies, index) => {
      const game = newSession(rules);
      opening(game, 62431 + index * 193, plies);
      return { id: rules + "-" + plies, state: game.state };
    })),
    { id: "castle", state: PLAYTESTS.castling.opening() },
    { id: "promotion", state: PLAYTESTS.promotion.opening() },
    { id: "eliminated", state: playMove(PLAYTESTS.elimination.opening(), { from: "W-a2", to: "W-c3" }) },
    { id: "center", state: composedPosition({ "W-e1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-e4": "Wp", "R-e4": "Rq" }) }
  ].filter(({ state }) => !state.result);
  const rows = [];
  try {
    for (const [viewport, width, height] of [["desktop",1366,768], ["mobile-emulation",390,844]]) {
      const mobile = viewport !== "desktop";
      const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
      await page.goto(origin);
      const load = positions.map(({ id, state }) => ({ id, state }));
      const output = await page.evaluate(async ({ load, levels, ruleVersion }) => {
        const worker = new Worker("./variants/three-player/bot-worker.mjs", { type: "module" });
        let id = 0;
        function request(state, level) {
          return new Promise((resolve, reject) => {
            const start = performance.now();
            const timer = setTimeout(() => reject(new Error("Benchmark Worker timed out")), 4000);
            worker.onmessage = event => {
              clearTimeout(timer);
              resolve({ ...event.data, wallMs: performance.now() - start });
            };
            worker.onerror = event => {
              clearTimeout(timer);
              reject(new Error(event.message));
            };
            worker.postMessage({ id: ++id, ruleVersion, state, seat: state.turn, level });
          });
        }
        const outputs = [];
        try {
          await request(load[0].state, "easy");
          for (const entry of load) {
            for (const level of levels) {
              const answer = await request(entry.state, level);
              outputs.push({ case: entry.id, level, ...answer });
            }
          }
          return outputs;
        } finally {
          worker.terminate();
        }
      }, { load, levels, ruleVersion: RULE_VERSION });
      for (const answer of output) {
        assert.ok(!answer.error, answer.error);
        inspectAnswer(positions.find(entry => entry.id === answer.case).state, answer.move);
        rows.push({ viewport, ...answer });
      }
      await page.close();
    }
    const summary = [];
    for (const viewport of new Set(rows.map(row => row.viewport))) {
      for (const level of levels) {
        const sample = rows.filter(row => row.level === level && row.viewport === viewport);
        summary.push({ viewport, level, samples: sample.length, workerMs: distribution(sample.map(row => row.elapsedMs)),
          wallMs: distribution(sample.map(row => row.wallMs)), nodes: distribution(sample.map(row => row.nodes)),
          depth: distribution(sample.map(row => row.depth)),
          completed: Object.fromEntries([0,1,2,3,4].map(depth => [depth, sample.filter(row => row.depth === depth).length])),
          timeout: sample.filter(row => row.timeout).length, fallback: sample.filter(row => row.fallback).length });
      }
    }
    return { cpu: cpus()[0]?.model, node: process.version, chrome: browser.version(), rows, summary };
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

function selfPlay() {
  const matches = [];
  for (const rules of rulesets) {
    for (let rotation = 0; rotation < 3; rotation++) {
      const seed = 853219;
      const assignment = Object.fromEntries(SEATS.map((seat, index) => [seat, levels[(index + rotation) % levels.length]]));
      const game = newSession(rules);
      opening(game, seed, 6);
      let botPlies = 0;
      let eliminations = 0;
      while (!game.state.result && botPlies < 124) {
        const state = game.state;
        const answer = search(state, { level: assignment[state.turn], budgetMs: Infinity,
          maxNodes: 42, drawAvailable: Boolean(game.drawReason()) });
        if (answer.claim) assert.ok(game.claim());
        else {
          inspectAnswer(state, answer.move);
          assert.ok(game.play(answer.move));
          assert.deepEqual(checkingSeats(game.state, state.turn), []);
          botPlies++;
        }
        assert.notEqual(game.state.result?.kind, "pending");
        assert.ok(game.state.eliminations.length >= eliminations);
        eliminations = game.state.eliminations.length;
      }
      const data = game.serialize();
      const trace = createHash("sha256").update(JSON.stringify(data.actions)).digest("hex");
      matches.push({ rules, seed, assignment, botPlies, totalPlies: game.state.ply, eliminations, trace, result: game.state.result?.reason ?? "ply-cap",
        winner: game.state.result?.winner ?? null });
      console.log(JSON.stringify(matches.at(-1)));
    }
    const endgame = PLAYTESTS["last-two"].opening();
    const fixture = newSession(rules, { ...endgame, rulesetId: rules });
    while (!fixture.state.result && fixture.state.ply < 12) {
      const state = fixture.state;
      const answer = search(state, { level: "easy", budgetMs: Infinity, maxNodes: 110 });
      inspectAnswer(state, answer.move);
      assert.ok(fixture.play(answer.move));
      assert.deepEqual(checkingSeats(fixture.state, state.turn), []);
    }
    assert.equal(fixture.state.result?.winner, "white", rules);
    const trace = createHash("sha256").update(JSON.stringify(fixture.serialize().actions)).digest("hex");
    matches.push({ rules, fixture: "last-two", totalPlies: fixture.state.ply,
      eliminations: fixture.state.eliminations.length, trace, result: fixture.state.result.reason, winner: "white" });
    console.log(JSON.stringify(matches.at(-1)));
  }
  return matches;
}

if (!process.argv.includes("--self-play-only")) {
  const result = await workerBenchmark();
  await writeFile(join(evidence, "worker-benchmark.json"), JSON.stringify(result, null, 2) + "\n");
  for (const row of result.summary) console.log(JSON.stringify(row));
}
if (!process.argv.includes("--worker-only")) {
  await writeFile(join(evidence, "self-play.json"), JSON.stringify(selfPlay(), null, 2) + "\n");
}
