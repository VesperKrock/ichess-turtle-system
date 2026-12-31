import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "../../chess.js";
import rules from "./rules.js";

const play = (id, moves) => {
  const game = rules.create(Chess, id);
  for (const san of moves.split(" ")) assert.ok(game.move(san), san);
  return game;
};
export const thirdCheck = "e4 d5 Bb5+ c6 Bxc6+ Nd7 Bxd7+";
export const hillWin = "e4 a6 Ke2 a5 Ke3 a4 Kd4";

test("Third check takes exactly one life and ends play. Undo and replay recompute it", () => {
  const game = play("three-check", thirdCheck);
  assert.deepEqual(game.lives(), { w: 3, b: 0 });
  assert.equal(game.status().reason, "third-check");
  assert.equal(game.status().winner, "w");
  assert.equal(game.move("Qxd7"), null);
  const state = game.exportState();
  assert.deepEqual(rules.fromState(Chess, "three-check", state).lives(), game.lives());
  assert.throws(() => rules.fromState(Chess, "three-check", { ...state, lives: { w: 0, b: 0 } }));
  assert.equal(game.undo().san, "Bxd7+");
  assert.deepEqual(game.lives(), { w: 3, b: 1 });
  assert.ok(game.move("Bxd7+"));
  assert.deepEqual(game.lives(), { w: 3, b: 0 });
});

for (const [name, fen, san] of [
  ["direct", "4k3/8/8/8/8/8/4R3/K7 w - - 0 1", "Re3+"],
  ["discovered", "4k3/8/8/8/8/8/4N3/K3R3 w - - 0 1", "Nc3+"],
  ["double", "4k3/8/8/8/8/8/4B3/K3R3 w - - 0 1", "Bb5+"],
  ["promotion", "4k3/6P1/8/8/8/8/8/K7 w - - 0 1", "g8=Q+"],
  ["en passant", "8/8/8/R2pP2k/8/8/8/K7 w - d6 0 1", "exd6+"]
]) {
  test("One mark for " + name + " check", () => {
    const game = rules.create(Chess, "three-check", fen);
    assert.ok(game.move(san));
    assert.ok(game.in_check());
    assert.deepEqual(game.lives(), { w: 3, b: 2 });
    assert.ok(game.undo());
    assert.deepEqual(game.lives(), { w: 3, b: 3 });
  });
}

test("Ordinary mate wins in Three-Check, King of the Hill and Chess960", () => {
  for (const id of ["three-check", "king-of-the-hill", "chess960"]) assert.equal(play(id, "f3 e5 g4 Qh4#").status().reason, "checkmate");
});

test("A third check takes precedence over checkmate", () => {
  const game = rules.create(Chess, "three-check", "7k/8/5K2/8/8/8/1Q6/8 w - - 0 1");
  for (const san of ["Qb8+", "Kh7", "Qb7+", "Kh8", "Qg7#"]) assert.ok(game.move(san), san);
  assert.equal(game.in_checkmate(), true);
  assert.equal(game.status().reason, "third-check");
});

test("Hill applies only to safe king moves to the four centre squares", () => {
  const game = play("king-of-the-hill", hillWin);
  assert.deepEqual(game.status(), { state: "win", winner: "w", reason: "hill-win", square: "d4" });
  assert.equal(game.move("a3"), null);
  assert.equal(game.undo().to, "d4");
  assert.equal(game.status().state, "ongoing");
  for (const square of ["d4", "e4", "d5", "e5"]) assert.equal(rules.isHill(square), true);
  for (const square of ["c4", "e3", "f5", "d6"]) assert.equal(rules.isHill(square), false);
  const attacked = rules.create(Chess, "king-of-the-hill", "7k/8/8/4p3/8/4K3/8/8 w - - 0 1");
  assert.equal(attacked.move({ from: "e3", to: "d4" }), null);
  assert.equal(attacked.status().state, "ongoing");
  assert.ok(attacked.move("Ke4"));
  assert.equal(attacked.status().reason, "hill-win");
});

test("Stalemate, fifty moves, repetition, and variant-specific dead positions", () => {
  for (const id of ["three-check", "king-of-the-hill"]) {
    assert.equal(play(id, "Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8").status().reason, "threefold");
    assert.equal(rules.create(Chess, id, "7k/5K2/6Q1/8/8/8/8/8 b - - 0 1").status().reason, "stalemate");
    assert.equal(rules.create(Chess, id, "7k/8/8/8/8/8/6R1/K7 w - - 100 60").status().reason, "draw");
  }
  assert.equal(rules.create(Chess, "three-check", "7k/8/8/8/8/8/8/K7 w - - 0 1").status().reason, "insufficient");
  assert.equal(rules.create(Chess, "three-check", "7k/8/8/8/8/8/1B6/K7 w - - 0 1").status().state, "ongoing");
  assert.equal(rules.create(Chess, "king-of-the-hill", "7k/8/8/8/8/8/8/K7 w - - 0 1").status().state, "ongoing");
});

test("Variant notation tags are preserved alongside Standard SAN", () => {
  const record = rules.record("three-check", "1. e4 d5", { state: "win", winner: "w", reason: "third-check" });
  assert.equal(rules.variantFromText(record), "three-check");
  assert.match(record, /\[Result "1-0"\]/);
  assert.match(record, /\[Termination "third-check"\]/);
  assert.equal(rules.variantFromText('[Variant "4PC"]'), null);
  assert.equal(rules.record(null, "1. e4 d5"), "1. e4 d5");
});
