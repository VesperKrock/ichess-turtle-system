import assert from "node:assert/strict";
import test from "node:test";
import { initialPosition, checkingSeats, legalMoves, playMove, positionKey, settlePosition, claimableDraw } from "../engine.mjs";
import { newSession, restoreSession } from "../local-session.mjs";

const seat = { W: "white", R: "red", B: "black" };
const initialKings = { "W-e1": "Wk", "R-e1": "Rk", "B-e1": "Bk" };
const disabledCastling = Object.fromEntries(Object.values(seat).map(id => [id, { kingSide: false, queenSide: false }]));

function position(pieces, options = {}) {
  const { rulesetId, ...overrides } = options;
  const base = initialPosition(rulesetId);
  return { ...base, castling: structuredClone(disabledCastling), ...overrides,
    pieces: Object.fromEntries(Object.entries(pieces).map(([id, code]) => [id, {
      id, seat: seat[code[0]], type: code[1], moved: false
    }])) };
}

function apply(state, from, to, promotion) {
  const next = playMove(state, { from, to, promotion });
  assert.ok(next, `${state.turn}: ${from} to ${to}`);
  return next;
}

const targetIds = (state, from) => legalMoves(state, from).map(move => move.to);
const castles = state => legalMoves(state, "W-e1").filter(move => move.kind === "castle").map(move => move.side);

test("opening admits 20 moves and follows White → Red → Black on 96 cells", () => {
  let state = initialPosition();
  assert.equal(legalMoves(state).length, 20);
  assert.deepEqual(legalMoves(state, "R-e2"), []);
  assert.equal(playMove(state, { from: "W-e2", to: "W-e4", promotion: "q" }), null);
  state = apply(state, "W-e2", "W-e4");
  assert.equal(state.turn, "red");
  state = apply(state, "R-e2", "R-e4");
  assert.equal(state.turn, "black");
  state = apply(state, "B-e2", "B-e4");
  assert.equal(state.turn, "white");
  assert.equal(state.ply, 3);
  assert.equal(Object.keys(state.pieces).length, 48);
});

test("pseudo-legal movement that exposes the moving king fails against either opponent", () => {
  const state = position({ ...initialKings, "W-e2": "Wn", "W-e4": "Rr" });
  assert.deepEqual(checkingSeats(state, "white"), []);
  assert.deepEqual(legalMoves(state, "W-e2"), []);
  assert.equal(playMove(state, { from: "W-e2", to: "W-c3" }), null);
  const both = position({ "W-d4": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-d1": "Rr", "B-b2": "Bb" });
  assert.deepEqual(checkingSeats(both, "white"), ["red", "black"]);
  assert.ok(targetIds(both, "W-d4").includes("W-e4"));
  assert.ok(!targetIds(both, "W-d4").includes("B-e4"));
  assert.ok(!targetIds(both, "W-d4").includes("R-e4"));
});

test("cross-center moves use the approved rails and pawn direction reverses in a foreign sector", () => {
  let state = position({ ...initialKings, "W-e4": "Wp", "R-e4": "Rn", "B-e4": "Bn" });
  assert.deepEqual(targetIds(state, "W-e4").sort(), ["B-e4", "R-d4", "R-e4"]);
  state = apply(state, "W-e4", "R-d4");
  assert.equal(state.pieces["R-d4"].id, "W-e4");
  state = apply(state, "R-e4", "R-f2");
  state = apply(state, "B-e4", "B-f2");
  assert.ok(targetIds(state, "R-d4").includes("R-d3"));
  assert.ok(!targetIds(state, "R-d4").includes("W-e4"));
});

test("both castling sides are applied atomically and check all king squares against both opponents", () => {
  const base = position({ ...initialKings, "W-a1": "Wr", "W-h1": "Wr" });
  base.castling.white = { kingSide: true, queenSide: true };
  assert.deepEqual(castles(base), ["kingSide", "queenSide"]);
  const short = apply(base, "W-e1", "W-g1");
  assert.equal(short.pieces["W-g1"].type, "k");
  assert.equal(short.pieces["W-f1"].id, "W-h1");
  assert.equal(short.pieces["W-h1"], undefined);
  assert.equal(short.lastMove.kind, "castle");
  assert.deepEqual(short.castling.white, { kingSide: false, queenSide: false });
  const long = apply(base, "W-e1", "W-c1");
  assert.equal(long.pieces["W-c1"].type, "k");
  assert.equal(long.pieces["W-d1"].id, "W-a1");
  const attacks = position({ ...initialKings, "W-a1": "Wr", "W-h1": "Wr", "W-f3": "Rr", "W-d3": "Br" },
    { castling: base.castling });
  assert.deepEqual(castles(attacks), []);
  delete attacks.pieces["W-d3"];
  assert.deepEqual(castles(attacks), ["queenSide"]);

  const movedRook = apply(base, "W-h1", "W-h2");
  assert.deepEqual(movedRook.castling.white, { kingSide: false, queenSide: true });
  const capture = position({ ...initialKings, "W-a1": "Wr", "W-h1": "Wr", "W-h3": "Rr" },
    { turn: "red", castling: base.castling });
  const lostRook = apply(capture, "W-h3", "W-h1");
  assert.deepEqual(lostRook.castling.white, { kingSide: false, queenSide: true });
});

test("quiet and capture promotions each require selecting Q, R, B or N", () => {
  const state = position({ ...initialKings, "R-b2": "Wp", "R-a1": "Rn" });
  assert.deepEqual(legalMoves(state, "R-b2").map(move => [move.to, move.promotion]).sort(), [
    ["R-a1","b"], ["R-a1","n"], ["R-a1","q"], ["R-a1","r"],
    ["R-b1","b"], ["R-b1","n"], ["R-b1","q"], ["R-b1","r"]
  ]);
  assert.equal(playMove(state, { from: "R-b2", to: "R-b1" }), null);
  const promoted = apply(state, "R-b2", "R-a1", "n");
  assert.deepEqual(promoted.pieces["R-a1"], { id: "R-b2", seat: "white", type: "n", moved: true });
  assert.equal(promoted.lastMove.captured.type, "n");
  assert.equal(promoted.lastMove.captured.seat, "red");
  assert.equal(promoted.quietPly, 0);
});

test("en passant is for the next actual turn only and removes the passed pawn", () => {
  const base = position({ ...initialKings, "W-b2": "Wp", "W-a4": "Rp", "W-c4": "Bp", "R-g1": "Rn" });
  const offered = apply(base, "W-b2", "W-b4");
  assert.deepEqual(offered.enPassant[0].eligibleSeats, ["red"]);
  assert.ok(legalMoves(offered, "W-a4").some(move => move.to === "W-b3" && move.kind === "en-passant"));
  assert.deepEqual(legalMoves(offered, "W-c4"), []);
  const capture = apply(offered, "W-a4", "W-b3");
  assert.equal(capture.pieces["W-b4"], undefined);
  assert.equal(capture.pieces["W-b3"].id, "W-a4");
  assert.equal(capture.lastMove.capturedAt, "W-b4");
  assert.equal(capture.enPassant.length, 0);
  const passed = apply(offered, "R-g1", "R-f3");
  assert.equal(passed.turn, "black");
  assert.ok(!targetIds(passed, "W-c4").includes("W-b3"));
  assert.notEqual(positionKey(offered), positionKey({ ...offered, enPassant: [] }));

  const pinned = position({ "W-e1": "Wk", "W-a1": "Rk", "B-e1": "Bk", "W-b2": "Wp", "W-a4": "Rp", "B-h4": "Br" });
  const opportunity = apply(pinned, "W-b2", "W-b4");
  assert.equal(opportunity.turn, "red");
  assert.ok(!targetIds(opportunity, "W-a4").includes("W-b3"));
  assert.equal(positionKey(opportunity), positionKey({ ...opportunity, enPassant: [] }));
});

test("First Checkmate credits the earliest opponent after the mated seat", () => {
  const state = position({ "W-a1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-a3": "Rr", "W-c1": "Br", "W-c3": "Bb" });
  const final = settlePosition(state);
  assert.equal(final.result.kind, "win");
  assert.deepEqual(final.result.scoreBySeat, { white: 0, red: 1, black: .5 });
  assert.equal(final.result.third, "black");
  assert.deepEqual(final.eliminations[0].checkingSeats, ["red", "black"]);
  assert.equal(legalMoves(final).length, 0);
});

test("the third seat can rescue before the checked seat's turn", () => {
  const state = position({
    "W-a1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-a3": "Rr", "W-b4": "Br", "W-c4": "Bn"
  }, { turn: "black" });
  assert.equal(settlePosition(state).result, null);
  const rescued = apply(state, "W-c4", "W-a3");
  assert.deepEqual(checkingSeats(rescued, "white"), []);
  assert.deepEqual(targetIds(rescued, "W-a1"), ["W-a2"]);
  const ignored = apply(state, "B-e1", "B-f1");
  assert.equal(ignored.result.loser, "white");
  assert.equal(ignored.result.winner, "red");
});

test("Last Survivor freezes an eliminated army and continues with two people", () => {
  const base = position({
    "W-e1": "Wk", "R-a1": "Rk", "B-e1": "Bk", "R-b3": "Wq", "R-c2": "Wr", "R-d3": "Rp", "B-b1": "Bn"
  }, { rulesetId: "last-survivor" });
  const firstMate = apply(base, "R-c2", "R-a2");
  assert.equal(firstMate.result, null);
  assert.deepEqual(firstMate.activeSeats, ["white", "black"]);
  assert.equal(firstMate.turn, "black");
  assert.equal(firstMate.eliminations[0].seat, "red");
  assert.equal(firstMate.pieces["R-a1"].type, "k");
  assert.equal(firstMate.pieces["R-d3"].type, "p");
  assert.deepEqual(legalMoves(firstMate, "R-d3"), []);
  const next = apply(firstMate, "B-b1", "B-c3");
  assert.equal(next.turn, "white");
  assert.ok(targetIds(next, "R-a2").includes("R-a1"));
  const cleared = apply(next, "R-a2", "R-a1");
  assert.equal(cleared.lastMove.captured.seat, "red");
  assert.equal(cleared.lastMove.captured.type, "k");

  const second = position({
    "W-e1": "Wk", "B-a1": "Bk", "R-a1": "Rk", "B-b3": "Wq", "B-c2": "Wr"
  }, { rulesetId: "last-survivor", activeSeats: ["white", "black"], eliminations: firstMate.eliminations });
  const final = apply(second, "B-c2", "B-a2");
  assert.equal(final.result.winner, "white");
  assert.deepEqual(final.result.placements, ["white", "black", "red"]);
});

test("Green Chess capturable king result and explicitly pending Last Survivor case", () => {
  const pieces = { "W-a1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-a4": "Br", "W-a2": "Rn" };
  const first = apply(position(pieces, { turn: "red" }), "W-a2", "W-c3");
  assert.equal(first.result.winner, "black");
  assert.equal(first.result.reason, "capturable-king");
  const last = apply(position(pieces, { turn: "red", rulesetId: "last-survivor" }), "W-a2", "W-c3");
  assert.deepEqual(last.result, { kind: "pending", reason: "capturable-king-policy", actor: "black", victims: ["white"] });
});

test("stalemate draws for three or two seats, and bare active kings cannot mate", () => {
  const pieces = { "W-a1": "Wk", "R-e1": "Rk", "B-e1": "Bk", "W-b3": "Rq" };
  const three = settlePosition(position(pieces));
  assert.equal(three.result.reason, "stalemate");
  assert.deepEqual(three.result.scoreBySeat, { white: .5, red: .5, black: .5 });
  const two = settlePosition(position(pieces, { rulesetId: "last-survivor", activeSeats: ["white", "red"] }));
  assert.equal(two.result.reason, "stalemate");
  assert.equal(two.result.scoreBySeat.black, 0);
  assert.equal(settlePosition(position(initialKings)).result.reason, "insufficient-material");
  const inactiveOnly = position({ ...initialKings, "B-g2": "Bq" }, { activeSeats: ["white", "red"] });
  assert.equal(settlePosition(inactiveOnly).result.reason, "insufficient-material");
  assert.equal(claimableDraw({ ...position(pieces), quietPly: 149 }, 1), null);
  assert.equal(claimableDraw({ ...position(pieces), quietPly: 150 }, 1), "fifty-rounds");
});

test("history, repetition, replay and branch replacement survive serialization", () => {
  const game = newSession();
  for (let round = 0; round < 2; round++) {
    for (const file of ["W", "R", "B"]) assert.ok(game.play({ from: file + "-b1", to: file + "-c3" }));
    for (const file of ["W", "R", "B"]) assert.ok(game.play({ from: file + "-c3", to: file + "-b1" }));
  }
  assert.equal(game.drawReason(), "threefold-repetition");
  assert.ok(game.claim());
  assert.equal(game.state.result.reason, "threefold-repetition");
  assert.ok(game.undo());
  assert.ok(game.seek(3));
  assert.equal(game.view.ply, 3);
  assert.equal(game.state.ply, 12);
  const restored = restoreSession(JSON.stringify(game.serialize()));
  assert.ok(restored);
  assert.equal(restored.review, 3);
  assert.equal(restored.play({ from: "W-a2", to: "W-a4" }), false);
  assert.ok(restored.seek(null));
  assert.ok(restored.redo());
  assert.equal(restored.state.result.reason, "threefold-repetition");
  assert.ok(restored.undo());
  assert.ok(restored.play({ from: "W-a2", to: "W-a4" }));
  assert.equal(restored.redo(), false);
  assert.equal(restored.state.result, null);
  assert.equal(restored.state.ply, 13);
  const corrupt = restored.serialize();
  corrupt.actions.push({ kind: "move", from: "W-a8", to: "W-a2" });
  assert.equal(restoreSession(JSON.stringify(corrupt)), null);
});
