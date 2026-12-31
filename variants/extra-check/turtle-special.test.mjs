import assert from "node:assert/strict";
import { test } from "node:test";
import rules from "./capture-rules.js";

function play(fen, from, to, promotion) {
  const position = rules.parse(fen);
  const move = rules.moves(position, { from }).find(m => m.to === to && m.promotion === promotion);
  return move && { move, fen: rules.fen(rules.advance(position, move)), san: rules.san(position, move, true) };
}

const rooks = "r3k2r/8/8/8/8/8/8/R3K2R";
test("Turtle castling has two wings for each color and advances exactly one turn", () => {
  for (const [color, rank, opponentRights] of [["w", "1", "kq"], ["b", "8", "KQ"]]) {
    for (const [to, san, home] of [["g", "O-O", "R4RK1"], ["c", "O-O-O", "2KR3R"]]) {
      const result = play(rooks + " " + color + " KQkq - 2 4", "e" + rank, to + rank);
      assert.equal(result.san, san);
      const fields = result.fen.split(" ");
      const ranks = fields[0].split("/");
      assert.equal(color === "w" ? ranks.at(-1) : ranks[0].toUpperCase(), home);
      assert.deepEqual(fields.slice(1), [color === "w" ? "b" : "w", opponentRights, "-", "3", color === "w" ? "4" : "5"]);
    }
  }
});

test("Turtle can expose its king on ordinary moves but cannot castle out of, across, or into attack", () => {
  for (const [position, from, to] of [
    ["k3r3/8/8/8/8/8/8/4K2R w K - 0 1", "e1", "g1"],
    ["k4r2/8/8/8/8/8/8/4K2R w K - 0 1", "e1", "g1"],
    ["k5r1/8/8/8/8/8/8/4K2R w K - 0 1", "e1", "g1"],
    ["k7/8/8/8/8/8/8/4KB1R w K - 0 1", "e1", "g1"],
    ["k7/8/8/8/8/8/8/4K3 w K - 0 1", "e1", "g1"],
    ["k7/8/8/8/8/8/8/RN2K3 w Q - 0 1", "e1", "c1"]
  ]) assert.equal(play(position, from, to), undefined);
  const attacked = "k3r3/8/8/8/8/8/8/4K2R w K - 0 1";
  assert.ok(play(attacked, "h1", "h2"));
  assert.ok(play("7k/8/8/8/8/8/5p2/4K2R w K - 0 1", "e1", "f1"));
  assert.ok(play("1r5k/8/8/8/8/8/8/R3K3 w Q - 0 1", "e1", "c1"));
});

test("returning a rook cannot restore rights and captures remove the opposing rook's right", () => {
  const start = rooks + " w KQkq - 0 1";
  const up = play(start, "h1", "h2");
  const down = play(play(up.fen, "e8", "e7").fen, "h2", "h1");
  assert.equal(down.fen.split(" ")[2], "Q");
  assert.equal(play(play(down.fen, "e7", "e8").fen, "e1", "g1"), undefined);
  const capture = play(start, "a1", "a8");
  assert.equal(capture.fen.split(" ")[2], "Kk");
  assert.equal(capture.move.capturedSquare, "a8");
});

test("en passant is immediate, keeps the actual captured square and resets the counters", () => {
  const cases = [
    ["7k/3p4/8/4P3/8/8/8/7K b - - 19 4", "d7", "d5", "e5", "d6", "d5", "exd6"],
    ["7k/8/8/8/4p3/8/3P4/7K w - - 19 4", "d2", "d4", "e4", "d3", "d4", "exd3"]
  ];
  for (const [start, a, b, c, d, captured, san] of cases) {
    const push = play(start, a, b);
    assert.equal(push.fen.split(" ")[3], d);
    const result = play(push.fen, c, d);
    assert.equal(result.move.flags, "e");
    assert.equal(result.move.capturedSquare, captured);
    assert.equal(result.san, san);
    assert.equal(rules.parse(result.fen).board[rules.squares.indexOf(captured)], null);
    assert.equal(result.fen.split(" ")[4], "0");
    const pass = push.move.color === "w" ? play(push.fen, "h8", "h7") : play(push.fen, "h1", "h2");
    assert.equal(pass.fen.split(" ")[3], "-");
  }
  const occupied = play("7k/8/3n4/3pP3/8/8/8/7K w - d6 0 2", "e5", "d6");
  assert.equal(occupied.move.flags, "c");
  assert.equal(occupied.move.capturedSquare, "d6");
});

test("straight and capturing promotions have all four SAN forms, including king capture", () => {
  for (const promotion of rules.promotions) {
    const rank = "1r5k/P7/8/8/8/8/8/7K w - - 2 1";
    assert.equal(play(rank, "a7", "a8", promotion).san, "a8=" + promotion.toUpperCase());
    assert.equal(play(rank, "a7", "b8", promotion).san, "axb8=" + promotion.toUpperCase());
  }
  assert.equal(play("1k6/P7/8/8/8/8/8/7K w - - 0 1", "a7", "b8", "n").san, "axK=N");
});
