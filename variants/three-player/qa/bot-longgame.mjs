import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SEATS } from "../topology.mjs";
import { checkingSeats, legalMoves, playMove, positionKey } from "../engine.mjs";
import { newSession } from "../local-session.mjs";
import { search } from "../bot.mjs";
import { PLAYTESTS } from "../playtest-positions.mjs";

const rulesets = ["first-checkmate", "last-survivor"];
const seed = 853219;
const cap = 320;
const maxNodes = 42;
const levels = ["easy", "medium", "hard"];
const output = process.env.THREE_PLAYER_EVIDENCE ?? join(tmpdir(), "ichess-3pc-r21", "bot");
await mkdir(output, { recursive: true });
const matches = [];

function opening(game) {
  let random = seed;
  for (let ply = 0; ply < 6; ply++) {
    random ^= random << 13;
    random ^= random >>> 17;
    random ^= random << 5;
    const moves = legalMoves(game.state);
    assert.ok(game.play(moves[(random >>> 0) % moves.length]));
  }
}

function play(rules, rotation, fixture) {
  const game = newSession(rules, fixture ? { ...PLAYTESTS[fixture].opening(), rulesetId: rules } : null);
  if (!fixture) opening(game);
  if (fixture === "elimination") {
    assert.ok(game.play({ from: "W-a2", to: "W-c3" }));
    assert.deepEqual(game.state.activeSeats, ["red", "black"]);
  }
  const assignment = Object.fromEntries(SEATS.map((seat, i) => [seat, levels[(i + rotation) % 3]]));
  const row = { rules, rotation, assignment, seed, fixture, botPlies: 0, captures: 0, checks: 0,
    promotions: 0, promotionOpportunities: 0, missedPromotions: 0, mateSamples: 0, missedWins: 0,
    repeats: 0, maxQuiet: 0, maxOccurrence: 0, twoSeatPlies: 0, nodes: 0 };
  const keys = new Map();
  while (!game.state.result && row.botPlies < (fixture ? 18 : cap)) {
    const state = game.state;
    const legal = legalMoves(state);
    const key = positionKey(state);
    const occurrences = (keys.get(key) ?? 0) + 1;
    keys.set(key, occurrences);
    row.maxOccurrence = Math.max(row.maxOccurrence, occurrences);
    row.repeats += Number(occurrences > 1);
    row.maxQuiet = Math.max(row.maxQuiet, state.quietPly);
    row.twoSeatPlies += Number(state.activeSeats.length === 2);
    const level = fixture ? "easy" : assignment[state.turn];
    const answer = search(state, { level, budgetMs: Infinity, maxNodes: fixture ? 110 : maxNodes,
      drawAvailable: Boolean(game.drawReason()) });
    row.nodes += answer.nodes;
    if (answer.claim) {
      assert.ok(game.claim());
      continue;
    }
    const selected = legal.find(move => move.from === answer.move?.from && move.to === answer.move?.to &&
      move.promotion === answer.move?.promotion);
    assert.ok(selected, "Bot must choose a legal move");
    const promotionOffered = legal.some(move => move.promotion);
    row.captures += Number(Boolean(selected.capturedAt));
    row.promotionOpportunities += Number(promotionOffered);
    row.missedPromotions += Number(promotionOffered && !selected.promotion);
    row.promotions += Number(Boolean(selected.promotion));
    assert.ok(game.play(selected));
    assert.deepEqual(checkingSeats(game.state, state.turn), []);
    row.checks += Number(checkingSeats(game.state, game.state.turn).length > 0);
    assert.notEqual(game.state.result?.kind, "pending");
    if (fixture || row.botPlies % 16 === 0) {
      row.mateSamples++;
      const won = game.state.result?.winner === state.turn;
      if (!won && legal.some(move => playMove(state, move)?.result?.winner === state.turn)) row.missedWins++;
    }
    row.botPlies++;
  }
  return { ...row, result: game.state.result?.reason ?? "ply-cap", winner: game.state.result?.winner ?? null,
    outcome: game.state.result?.kind ?? "capped", eliminations: game.state.eliminations.length,
    remaining: Object.keys(game.state.pieces).length, quietAtEnd: game.state.quietPly,
    trace: createHash("sha256").update(JSON.stringify(game.serialize().actions)).digest("hex") };
}

for (const rules of rulesets) {
  for (const rotation of process.argv.includes("--fixtures-only") ? [] : [0, 1, 2]) {
    matches.push(play(rules, rotation, null));
    console.log(JSON.stringify(matches.at(-1)));
  }
  const fixtures = rules === "last-survivor" ? ["last-two", "promotion", "elimination"] : ["last-two", "promotion"];
  for (const fixture of fixtures) {
    matches.push(play(rules, 0, fixture));
    console.log(JSON.stringify(matches.at(-1)));
  }
}
await writeFile(join(output, process.argv.includes("--fixtures-only") ? "fixtures.json" : "longgame.json"), JSON.stringify({ seed, maxNodes, cap, matches }, null, 2));
