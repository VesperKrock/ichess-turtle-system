import assert from "node:assert/strict";
import { TwinKings } from "../twin-kings/engine.mjs";
import { BOT_BUDGET_MS, moveKey, searchMove } from "../twin-kings/bot-search.mjs";
import { tacticalBaseline } from "./twin-kings-bot-fixtures.mjs";

const fen = "k6k/6p1/8/8/1R6/8/6P1/3K3K w - - 0 1";
const game = new TwinKings(fen);
const trace = [];
while (trace.length < 120 && game.status().state === "ongoing") {
  const color = game.turn();
  const answer = color === "w" ? searchMove(game.exportState()) : { move: tacticalBaseline(game) };
  assert.ok(game.makeMove(answer.move));
  trace.push({ move: moveKey(answer.move), color, ms: Math.round(answer.elapsedMs ?? 0),
    depth: answer.depth, fallback: answer.fallback });
}
const plies = trace.filter(row => row.color === "w");
const ms = plies.map(row => row.ms).sort((a, b) => a - b);
console.log(JSON.stringify({ fen, budgetMs: BOT_BUDGET_MS, cap: 120, status: game.status(), finalFen: game.fen(),
  plies: trace.length, p50: ms[Math.ceil(ms.length * .5) - 1], p95: ms[Math.ceil(ms.length * .95) - 1],
  fallbacks: plies.filter(row => row.fallback).length, trace }, null, 2));
