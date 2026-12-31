import assert from "node:assert/strict";
import { test } from "node:test";
import duck from "./duck.js";
import capture from "./capture-rules.js";
import uci from "./duck-uci.js";

const input = (from, to, duck, promotion) => ({ from, to, duck, promotion });
const can = (game, from, to) => game.moves({ square: from }).some(move => move.to === to);

test("a staged move has no official side effects; only a changed empty duck square commits", () => {
  const game = duck.create();
  const move = input("e2", "e4");
  const draft = game.preview(move);
  assert.equal(game.fen(), duck.start);
  assert.equal(game.turn(), "w");
  assert.equal(draft.view.turn(), "w");
  assert.equal(draft.view.get("e4").type, "p");
  assert.ok(draft.targets.includes("e2"));
  assert.equal(game.makeMove(move), null);
  assert.equal(game.makeMove({ ...move, duck: "e4" }), null);
  assert.equal(game.history().length, 0);
  assert.equal(game.makeMove({ ...move, duck: "e3" }).san, "e4@e3");
  assert.equal(game.turn(), "b");
  assert.equal(game.makeMove(input("d7", "d5", "e3")), null);
  assert.equal(game.makeMove(input("d7", "d5", "d7")).duckBefore, "e3");
  assert.equal(game.duckSquare(), "d7");
  const exported = game.exportState();
  assert.deepEqual(duck.fromState(exported).exportState(), exported);
  assert.throws(() => duck.fromState({ ...exported, duck: "h5" }), /Invalid/);
  assert.equal(game.undo().san, "d5@d7");
  assert.equal(game.duckSquare(), "e3");
  assert.equal(game.move("d5@d7").san, "d5@d7");
});

test("the duck blocks sliding pieces and pawns; knights can jump over it", () => {
  const cases = [
    ["7k/8/8/8/8/2*5/8/1B2K3 w - - 0 1", "b1", "d3", true],
    ["7k/8/8/8/4*3/8/8/1B2K3 w - - 0 1", "b1", "e4", false],
    ["7k/8/8/8/4*3/8/8/1B2K3 w - - 0 1", "b1", "f5", false],
    ["7k/8/8/8/R1*5/8/8/4K3 w - - 0 1", "a4", "d4", false],
    ["7k/8/8/8/4*3/8/8/4Q1K1 w - - 0 1", "e1", "e8", false],
    ["7k/8/8/8/8/4*3/4P3/4K3 w - - 0 1", "e2", "e4", false],
    ["7k/8/8/8/8/1*6/8/1N2K3 w - - 0 1", "b1", "c3", true],
    ["7k/8/8/8/8/2*5/8/1N2K3 w - - 0 1", "b1", "c3", false]
  ];
  for (const [fen, from, to, expected] of cases) assert.equal(can(duck.create(fen), from, to), expected, fen);
});

test("there is no check; castling ignores attacks while retaining clear paths and rights", () => {
  const fen = "4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1";
  const game = duck.create(fen);
  assert.equal(can(game, "e1", "f1"), true);
  assert.equal(can(game, "e1", "g1"), true);
  assert.equal(capture.moves(capture.parse(fen), { from: "e1" }).some(move => move.to === "g1"), false);
  const move = game.makeMove(input("e1", "g1", "h1"));
  assert.equal(move.san, "O-O@h1");
  assert.equal(game.get("f1").type, "r");
  assert.equal(game.get("g1").type, "k");
  assert.equal(game.fen().split(" ")[2], "-");
  assert.equal(can(duck.create("4kr2/8/8/8/8/8/8/R3K*1R w KQ - 0 1"), "e1", "g1"), false);
  assert.equal(can(duck.create("4kr2/8/8/8/8/8/8/R*2K2R w KQ - 0 1"), "e1", "c1"), false);
});

test("promotion under choice and en passant survive the boundary between actions", () => {
  for (const type of "qrbn") {
    const game = duck.create("1r5k/P7/8/8/8/8/8/4K3 w - - 0 1");
    assert.equal(game.makeMove(input("a7", "b8", "a7")), null);
    assert.equal(game.makeMove(input("a7", "b8", "a7", type)).san, "axb8=" + type.toUpperCase() + "@a7");
    assert.equal(game.get("b8").type, type);
  }
  const fen = "7k/3p4/8/4P3/8/8/8/4K3 b - - 0 1";
  const game = duck.create(fen);
  const push = game.preview(input("d7", "d5"));
  assert.equal(push.view.fen().split(" ")[3], "d6");
  assert.ok(game.move("d5@b2"));
  assert.equal(game.makeMove(input("e5", "d6", "d5")).flags, "e");
  assert.equal(game.get("d5"), null);
  assert.equal(game.duckSquare(), "d5");
  const blocked = duck.create(fen);
  assert.ok(blocked.move("d5@d6"));
  assert.equal(can(blocked, "e5", "d6"), false);
  assert.ok(blocked.move("Kf1@a1"));
  assert.equal(blocked.fen().split(" ")[3], "-");
});

test("capture ends without placing the duck, and fowling is awarded only at a turn boundary", () => {
  const game = duck.create("7k/7Q/4*3/8/8/8/8/K7 w - - 0 1");
  assert.deepEqual(game.preview(input("h7", "h8")).targets, []);
  assert.equal(game.move("Qxh8@h7"), null);
  assert.equal(game.move("Qxh8#"), null);
  assert.equal(game.move("Qxh8").duckAfter, "e6");
  assert.deepEqual(game.status(), { state: "win", winner: "w", reason: "capture-king" });
  assert.equal(game.move("Ka2@h7"), null);
  assert.ok(game.undo());
  assert.equal(game.status().state, "ongoing");

  const fowl = duck.create("K7/PP6/8/8/8/8/8/7k b - - 0 1");
  assert.ok(fowl.preview(input("h1", "h2")).targets.includes("b8"));
  assert.equal(fowl.status().state, "ongoing");
  assert.ok(fowl.move("Kh2@b8"));
  assert.deepEqual(fowl.status(), { state: "win", winner: "w", reason: "fowling" });
  assert.ok(fowl.undo());
  assert.ok(fowl.move("Kh2@c8"));
  assert.ok(can(fowl, "a8", "b8"));
  assert.equal(duck.create("7k/8/8/8/8/8/8/K7 w - - 100 51").status().state, "ongoing");
});

test("Fairy UCI codec preserves the promoted chess move and exact placement", () => {
  const move = { from: "a7", to: "b8", promotion: "n", duckAfter: "d6" };
  assert.equal(uci.encode(move), "a7b8n,b8d6");
  assert.deepEqual(uci.decode("bestmove a7b8n,b8d6 ponder b1c3"), input("a7", "b8", "d6", "n"));
  assert.equal(uci.decode("bestmove a7b8n,a7d6"), null);
});
