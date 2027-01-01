import test from "node:test";
import assert from "node:assert/strict";
import { initialPosition, checkingSeats, legalMoves, playMove, settlePosition } from "../engine.mjs";
import { PLAYTESTS, composedPosition } from "../playtest-positions.mjs";
import { LEVELS, fallbackMove, search } from "../bot.mjs";
import { createBotController } from "../bot-controller.mjs";

const kings = { "W-e1": "Wk", "R-e1": "Rk", "B-e1": "Bk" };
const quick = state => search(state, { level: "easy", budgetMs: Infinity });
const play = (state, move) => {
  assert.ok(legalMoves(state).some(legal => legal.from === move?.from && legal.to === move?.to &&
    legal.promotion === move?.promotion), JSON.stringify(move));
  const next = playMove(state, move);
  assert.ok(next);
  assert.deepEqual(checkingSeats(next, state.turn), []);
  return next;
};

test("all levels choose from the common move generator and provide fallback on exhausted budget", () => {
  const state = initialPosition();
  for (const level of Object.keys(LEVELS)) {
    play(state, search(state, { level, budgetMs: Infinity, maxNodes: 45 }).move);
    const forced = search(state, { level, budgetMs: 0 });
    assert.equal(forced.fallback, true);
    assert.deepEqual(forced.move, fallbackMove(state));
    play(state, forced.move);
  }
});

test("Bot gỡ chiếu bắt buộc, including a capture across the hub", () => {
  const rescue = composedPosition({
    "W-a1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-a3": "Rr", "W-b4": "Br", "W-c4": "Bn"
  }, { turn: "black" });
  const saved = play(rescue, { from: "W-c4", to: "W-a3" });
  assert.deepEqual(legalMoves(saved).map(move => move.to), ["W-a2"]);
  play(saved, quick(saved).move);
  const crossed = composedPosition({ ...kings, "W-e4": "Wp", "R-e4": "Rq" });
  const result = quick(crossed);
  assert.deepEqual(result.move, { from: "W-e4", to: "R-e4", capturedAt: "R-e4" });
  play(crossed, result.move);
});

test("Bot performs castling, promotion and en passant through R1.1", () => {
  const castle = PLAYTESTS.castling.opening();
  const move = search(castle, { budgetMs: 0 }).move;
  assert.equal(move.kind, "castle");
  const castled = play(castle, move);
  assert.equal(castled.pieces[move.rookTo].type, "r");

  const promo = PLAYTESTS.promotion.opening();
  const promote = quick(promo).move;
  assert.ok("qrbn".includes(promote.promotion));
  assert.equal(play(promo, promote).pieces[promote.to].type, promote.promotion);

  const ep = play(PLAYTESTS["en-passant"].opening(), { from: "W-b2", to: "W-b4" });
  const capture = quick(ep).move;
  assert.equal(capture.kind, "en-passant");
  assert.equal(play(ep, capture).pieces["W-b4"], undefined);
});

test("Bot takes immediate First Checkmate and plays on past a Last Survivor elimination", () => {
  const pieces = { "W-e1": "Wk", "R-a1": "Rk", "B-e1": "Bk", "R-b3": "Wq", "R-c2": "Wr", "R-d3": "Rp", "B-b1": "Bn" };
  const first = composedPosition(pieces);
  const win = play(first, quick(first).move);
  assert.equal(win.result?.winner, "white");
  assert.equal(quick(win).move, null);
  const last = composedPosition(pieces, { rulesetId: "last-survivor" });
  const continued = play(last, { from: "R-c2", to: "R-a2" });
  assert.equal(continued.turn, "black");
  assert.ok(!continued.activeSeats.includes("red"));
  const answer = quick(continued).move;
  assert.notEqual(continued.pieces[answer.from].seat, "red");
  play(continued, answer);
  const drawn = settlePosition(composedPosition(kings));
  assert.equal(quick(drawn).move, null);
});

test("worker controller rejects stale jobs and validates worker/fallback results", () => {
  const original = initialPosition();
  let state = original;
  const workers = [];
  const received = [];
  const controller = createBotController({
    current: candidate => candidate === state,
    thinking() {},
    apply(answer) {
      if (playMove(state, answer.move)) {
        received.push(answer);
        return true;
      }
      return false;
    },
    makeWorker() {
      const worker = { postMessage(input) { worker.input = input; }, terminate() { worker.terminated = true; } };
      workers.push(worker);
      return worker;
    }
  });
  controller.schedule(original, "easy");
  const first = workers[0];
  controller.cancel();
  assert.equal(first.terminated, true);
  state = play(original, { from: "W-e2", to: "W-e4" });
  controller.schedule(state, "easy");
  const current = workers[1];
  first.onmessage({ data: { id: first.input.id, move: fallbackMove(original) } });
  assert.deepEqual(received, []);
  current.onmessage({ data: { id: current.input.id, move: { from: "W-a1", to: "W-h4" } } });
  assert.equal(received.length, 1);
  assert.equal(received[0].fallback, true);
  play(state, received[0].move);
  controller.dispose();
  assert.equal(current.terminated, true);
});

test("worker hard deadline commits exactly one legal fallback", async () => {
  const state = initialPosition();
  let worker;
  let count = 0;
  let done;
  const committed = new Promise(resolve => { done = resolve; });
  const controller = createBotController({
    current: candidate => candidate === state,
    thinking() {},
    apply(answer) { count++; done(answer); return true; },
    makeWorker() {
      worker = { postMessage(input) { worker.input = input; }, terminate() {} };
      return worker;
    }
  });
  try {
    controller.schedule(state, "easy");
    const answer = await committed;
    assert.ok(answer.fallback);
    play(state, answer.move);
    worker.onmessage({ data: { id: worker.input.id, move: answer.move } });
    assert.equal(count, 1);
  } finally {
    controller.dispose();
  }
});
