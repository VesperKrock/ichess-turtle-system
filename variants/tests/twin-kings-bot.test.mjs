import assert from "node:assert/strict";
import test from "node:test";
import { TwinKings } from "../twin-kings/engine.mjs";
import { searchMove, moveKey } from "../twin-kings/bot-search.mjs";
import { createBotRunner } from "../twin-kings/bot-runner.mjs";
import { FENS, PROMOTION_MATES, afterMove, allowsMate, position, tacticalBaseline } from "./twin-kings-bot-fixtures.mjs";
import { referenceMoves, referencePosition } from "./reference-moves.mjs";

const limits = { budgetMs: 2600, maxNodes: 3000 };

function choose(game, options = limits) {
  const state = game.exportState();
  const before = structuredClone(state);
  const answer = searchMove(state, options);
  assert.deepEqual(state, before);
  assert.deepEqual(game.exportState(), before);
  assert.ok(game.legalMoves().some(move => moveKey(move) === moveKey(answer.move)));
  assert.ok(referenceMoves(referencePosition(game.fen())).some(move => move.key === moveKey(answer.move)));
  return answer;
}

for (const [name, reason] of [["singleMate", "checkmate"], ["doubleMate", "double-king-checkmate"]]) {
  test(name + " beats the automatic fifty-move draw", () => {
    const game = position(name);
    const { move, score } = choose(game);
    const independentlyLegal = referenceMoves(referencePosition(game.fen())).find(candidate => candidate.key === moveKey(move));
    assert.deepEqual(referenceMoves(independentlyLegal.position), []);
    assert.ok(score > 99_900);
    assert.ok(game.makeMove(move));
    assert.equal(game.status().reason, reason);
  });
}

for (const fixture of PROMOTION_MATES) {
  test("mate requires promotion to " + fixture.name, () => {
    const game = position(fixture.name);
    const legal = referenceMoves(referencePosition(game.fen())).filter(move => move.key.startsWith("e7e8"));
    assert.deepEqual(legal.map(move => move.key).sort(), ["e7e8b", "e7e8n", "e7e8r"]);
    const selected = choose(game).move;
    assert.equal(moveKey(selected), fixture.move);
    const end = legal.find(move => move.key === fixture.move).position;
    assert.equal(referenceMoves(end).length, 0);
    assert.ok(game.makeMove(selected));
    assert.equal(game.status().reason, fixture.reason);
  });
}

test("answers check to either king and the one move clearing both", () => {
  for (const [name, checked, selected] of [["singleCheck", 1, "a1a2"], ["doubleCheck", 2, "f2d4"]]) {
    const game = position(name);
    assert.equal(game.checkedKings().length, checked);
    const { move } = choose(game);
    assert.equal(moveKey(move), selected);
    assert.ok(game.makeMove(move));
    assert.deepEqual(game.checkedKings("w"), []);
  }
});

test("avoids immediate mate on a position with both safe and losing choices", () => {
  const game = position("avoidMate");
  const options = game.legalMoves();
  assert.ok(options.some(move => allowsMate(game, move)));
  assert.ok(options.some(move => !allowsMate(game, move)));
  const selected = choose(game).move;
  assert.ok(!allowsMate(game, selected));
});

test("search finds the independently enumerated mate in two missed by the tactical baseline", t => {
  const game = position("mateTwo");
  const coords = key => ({ from: key.slice(0, 2), to: key.slice(2, 4), promotion: key[4] });
  const oracle = referenceMoves(referencePosition(game.fen()));
  function proves(candidate) {
    const replies = referenceMoves(candidate.position);
    return replies.length && afterMove(game, coords(candidate.key), next =>
      replies.every(reply => afterMove(next, coords(reply.key), third =>
        referenceMoves(reply.position).some(last =>
          referenceMoves(last.position).length === 0 &&
          afterMove(third, coords(last.key), end => end.status().state === "win")))));
  }
  const solutions = oracle.filter(proves).map(move => move.key);
  assert.deepEqual(solutions, ["g1f1"]);
  assert.equal(moveKey(tacticalBaseline(game)), "h6h5");
  const result = choose(game, { budgetMs: 2000, maxNodes: 8000 });
  assert.equal(moveKey(result.move), solutions[0]);
  assert.ok(result.score >= 99_997);
  t.diagnostic("Mate-in-two unique g1f1; capture-first baseline chose h6h5");
});

test("takes the en passant tactic and rejects an exposed king", () => {
  const game = position("enPassant");
  const { move } = choose(game);
  assert.equal(move.enPassant, true);
  assert.equal(moveKey(move), "f5g6");
  assert.notEqual(moveKey(choose(position("pinnedEP")).move), "f5g6");
  const castle = new TwinKings("k5k1/8/8/8/8/8/8/K3K2R w - - 0 1");
  assert.notEqual(moveKey(choose(castle).move), "e1g1");
});

test("takes a draw while materially behind", () => {
  const game = position("drawToSave");
  const { move, score } = choose(game);
  assert.equal(Math.abs(score), 0);
  assert.equal(afterMove(game, move, next => next.status().reason), "fifty-move-rule");
});

test("uses history, does not change a search input or reopen a finished position", () => {
  const game = new TwinKings();
  for (const key of ["c1b3", "c8b6", "b3c1", "b6c8", "c1b3", "c8b6", "b3c1"]) {
    assert.ok(game.makeMove({ from: key.slice(0, 2), to: key.slice(2) }));
  }
  assert.equal(afterMove(game, { from: "b6", to: "c8" }, next => next.status().reason), "threefold-repetition");
  game.undoMove();
  const original = game.exportState();
  choose(game);
  assert.deepEqual(game.exportState(), original);
  const mate = position("doubleMate", ["a4c3"]);
  assert.equal(searchMove(mate.exportState()).move, null);
});

test("opening search deepens past two plies where feasible and fallback is legal", () => {
  const game = new TwinKings("k6k/8/8/8/1R6/8/8/3K3K w - - 0 1");
  const fast = choose(game, { budgetMs: 0 });
  assert.equal(fast.fallback, true);
  const { depth, nodes } = choose(game);
  assert.ok(depth >= 3, "depth=" + depth + " nodes=" + nodes);
});

test("deterministic positions preserve legality across a bot playout and engine restores", () => {
  const game = new TwinKings(FENS.avoidMate);
  for (let ply = 0; ply < 24 && game.status().state === "ongoing"; ply++) {
    const { move } = choose(game, { budgetMs: 2000, maxNodes: 350 });
    assert.ok(game.makeMove(move));
    assert.deepEqual(TwinKings.fromState(game.exportState()).exportState(), game.exportState());
  }
  assert.ok(game.history().length >= 2);
});

function controlledWorker() {
  const workers = [];
  const makeWorker = () => {
    const worker = { terminate() { this.terminated = true; }, postMessage(data) { this.sent = data; } };
    workers.push(worker);
    return worker;
  };
  function send(worker, type, move, overrides) {
    worker.onmessage({ data: { type, move, id: worker.sent.id, gameId: worker.sent.gameId, ...overrides } });
  }
  return { workers, makeWorker, send };
}

test("worker cancellation drops both old and mismatched replies", async () => {
  const fake = controlledWorker();
  const runner = createBotRunner({ createWorker: fake.makeWorker, watchdogMs: 500 });
  const game = new TwinKings();
  const candidate = game.legalMoves().at(-1);
  const first = runner.request(game, "old");
  const next = runner.request(game, "next");
  const [old, current] = fake.workers;
  assert.equal(await first, null);
  assert.equal(old.terminated, true);
  fake.send(old, "result", candidate);
  fake.send(current, "result", candidate, { gameId: "old" });
  fake.send(current, "result", candidate);
  assert.deepEqual((await next).move, candidate);
  assert.equal(current.terminated, true);
});

test("timeout uses the last legal result and unsolicited illegal moves fall back", async () => {
  const fake = controlledWorker();
  const runner = createBotRunner({ createWorker: fake.makeWorker, watchdogMs: 24 });
  const game = new TwinKings();
  const candidate = game.legalMoves().at(-1);
  const waiting = runner.request(game, "same");
  fake.send(fake.workers.at(-1), "best", candidate);
  assert.deepEqual(await waiting, { move: candidate, fallback: true, reason: "timeout" });
  const malformed = runner.request(game, "same");
  fake.send(fake.workers.at(-1), "result", { from: "a1", to: "h8", promotion: "q" });
  const answer = await malformed;
  assert.equal(answer.reason, "invalid-move");
  assert.ok(game.legalMoves().some(move => moveKey(move) === moveKey(answer.move)));
});

test("worker startup and worker errors produce legal fallbacks", async () => {
  const game = new TwinKings();
  const runner = createBotRunner({ createWorker: () => { throw new Error("offline"); } });
  assert.equal((await runner.request(game, "one")).reason, "unavailable");
  const fake = controlledWorker();
  const withWorker = createBotRunner({ createWorker: fake.makeWorker, watchdogMs: 80 });
  const pending = withWorker.request(game, "test");
  fake.workers[0].onerror({ preventDefault() {} });
  const answer = await pending;
  assert.equal(answer.reason, "worker");
  assert.ok(game.legalMoves().some(move => moveKey(move) === moveKey(answer.move)));
});

test("tactical baseline has a meaningful one-reply decision", () => {
  const game = position("avoidMate");
  assert.ok(game.legalMoves().some(move => moveKey(move) === moveKey(tacticalBaseline(game))));
});
