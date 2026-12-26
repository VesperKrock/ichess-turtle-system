import assert from "node:assert/strict";
import { START_FEN, TwinKings } from "../twin-kings/engine.mjs";
import { BOT_BUDGET_MS, moveKey, searchMove } from "../twin-kings/bot-search.mjs";
import { referenceMoves, referencePosition } from "./reference-moves.mjs";
import { FENS, PROMOTION_MATES, afterMove, allowsMate, position, tacticalBaseline } from "./twin-kings-bot-fixtures.mjs";

const tacticalCases = [
  { name: "singleMate", reason: "checkmate" },
  { name: "doubleMate", reason: "double-king-checkmate" },
  ...PROMOTION_MATES,
  { name: "doubleCheck", move: "f2d4" },
  { name: "singleCheck", move: "a1a2" },
  { name: "enPassant", move: "f5g6" },
  { name: "avoidMate", protect: true },
  { name: "mateTwo", move: "g1f1" },
  { name: "drawToSave", reason: "fifty-move-rule" }
];

function meets(game, move, target) {
  if (target.move && target.move !== moveKey(move)) return false;
  if (target.reason && afterMove(game, move, next => next.status().reason) !== target.reason) return false;
  return !target.protect || !allowsMate(game, move);
}

const tactics = tacticalCases.map(target => {
  const game = position(target.name);
  const result = searchMove(game.exportState(), { budgetMs: 2000, maxNodes: 3000 });
  const oracle = referenceMoves(referencePosition(game.fen()));
  const chosen = oracle.find(move => move.key === moveKey(result.move));
  assert.ok(chosen, target.name);
  if (target.reason?.endsWith("checkmate")) assert.equal(referenceMoves(chosen.position).length, 0);
  const baseline = tacticalBaseline(game);
  return { case: target.name, chosen: chosen.key, baseline: moveKey(baseline),
    success: meets(game, result.move, target), baselineSuccess: meets(game, baseline, target),
    depth: result.depth, nodes: result.nodes, ms: Math.round(result.elapsedMs) };
});

const openings = [
  { name: "opening-central", fen: START_FEN, moves: ["e2e4", "e7e5", "c1d3", "c8d6"] },
  { name: "opening-flank", fen: START_FEN, moves: ["a2a4", "g7g5", "c1b3", "c8b6"] },
  { name: "asymmetric", fen: "k6k/pp2p3/6r1/3pn3/3P4/2N2R2/PP2P3/K6K w - - 0 1", moves: [] },
  { name: "rook-conversion", fen: "k6k/6p1/8/8/1R6/8/6P1/3K3K w - - 0 1", moves: [] }
];

function start({ fen, moves }) {
  const game = new TwinKings(fen);
  for (const move of moves) {
    assert.ok(game.makeMove({ from: move.slice(0, 2), to: move.slice(2, 4) }));
  }
  return game;
}

const timings = [...openings.map(item => [item.name, start(item)]),
  ...["avoidMate", "enPassant", "pinnedEP", "singleMate", "bishop", "doubleCheck"].map(name => [name, position(name)])]
  .map(([name, game]) => {
    const result = searchMove(game.exportState());
    return { case: name, ms: Math.round(result.elapsedMs), depth: result.depth, nodes: result.nodes,
      fallback: result.fallback, forced: result.forced };
  });
const ordinary = timings.filter(row => !["asymmetric", "singleMate", "bishop", "doubleCheck"].includes(row.case));

function quantile(rows, prop, percentile) {
  const values = rows.map(row => row[prop]).sort((a, b) => a - b);
  return values[Math.ceil(values.length * percentile) - 1];
}

const table = openings.map(item => {
  const game = start(item);
  const settings = { budgetMs: 5000, maxNodes: 3500 };
  return { case: item.name, ...Object.fromEntries([false, true].map(useTable => {
    const result = searchMove(game.exportState(), { ...settings, useTable });
    return [useTable ? "withTable" : "withoutTable", { move: moveKey(result.move), depth: result.depth,
      nodes: result.nodes, ms: Math.round(result.elapsedMs) }];
  })) };
});

const cap = 120;
const reduced = { budgetMs: 95, maxNodes: 550 };
const matches = [];
for (const opening of openings) {
  for (const botColor of ["w", "b"]) {
    const game = start(opening);
    let plies = 0;
    let botFallbacks = 0;
    let botTurns = 0;
    let missedMateBeforeDraw = false;
    while (plies < cap && game.status().state === "ongoing") {
      const botTurn = game.turn() === botColor;
      const result = botTurn ? searchMove(game.exportState(), reduced) : { move: tacticalBaseline(game) };
      if (botTurn) {
        botTurns++;
        if (result.fallback) botFallbacks++;
      }
      assert.ok(game.makeMove(result.move), opening.name);
      if (botTurn && game.status().state === "draw") {
        game.unmakeMove();
        missedMateBeforeDraw = game.legalMoves().some(move =>
          afterMove(game, move, next => next.status().state === "win"));
        assert.ok(game.makeMove(result.move));
      }
      plies++;
    }
    const status = game.status();
    matches.push({ opening: opening.name, botColor, plies, botTurns, botFallbacks,
      result: status.state === "draw" ? "draw" : status.state === "ongoing" ? "unfinished" : status.winner === botColor ? "win" : "loss",
      reason: status.reason, missedMateBeforeDraw });
  }
}

const counts = Object.fromEntries(["win", "draw", "loss", "unfinished"].map(outcome => [
  outcome, matches.filter(match => match.result === outcome).length
]));
const metrics = {
  p50: quantile(ordinary, "ms", .50), p95: quantile(ordinary, "ms", .95),
  depthMedian: quantile(ordinary, "depth", .50), nodesMedian: quantile(ordinary, "nodes", .50),
  fallback: timings.filter(row => row.fallback).length, samples: timings.length, ordinarySamples: ordinary.length
};
console.log(JSON.stringify({
  node: process.version, normalBudgetMs: BOT_BUDGET_MS, tactical: tactics, timings, metrics, table,
  matches, counts, cap, reduced,
  conversion: { exact: tactics.filter(row => tacticalCases.find(target => target.name === row.case)?.reason?.endsWith("checkmate")).filter(row => row.success).length,
    exactCases: tacticalCases.filter(row => row.reason?.endsWith("checkmate")).length },
  suspicious: matches.filter(row => row.missedMateBeforeDraw).length
}, null, 2));
