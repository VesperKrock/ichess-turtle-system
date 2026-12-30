import assert from "node:assert/strict";
import { test } from "node:test";
import rules from "./rules.js";
import { chess960 } from "./chess960.mjs";

const full = "full-960";
const fixed = "fixed-king";
const rankOf = fen => fen.split(" ")[0].split("/").at(-1);
const squares = "abcdefgh";

test("all 960 numbered positions and all 204 Fixed King positions obey FIDE setup", () => {
  const all = chess960.ids(full);
  const filtered = chess960.ids(fixed);
  assert.equal(all.length, 960);
  assert.equal(filtered.length, 204);
  const arrangements = new Set();
  for (const id of all) {
    const setup = chess960.setup(full, id);
    const parts = setup.fen.split(" ");
    const rank = rankOf(setup.fen);
    const a = rank.indexOf("B"), b = rank.lastIndexOf("B");
    assert.equal([...rank].sort().join(""), "BBKNNQRR");
    assert.ok(rank.indexOf("R") < rank.indexOf("K") && rank.indexOf("K") < rank.lastIndexOf("R"));
    assert.notEqual(a % 2, b % 2);
    assert.equal(parts[0], rank.toLowerCase() + "/pppppppp/8/8/8/8/PPPPPPPP/" + rank);
    assert.equal(filtered.includes(id), rank[4] === "K");
    assert.equal(chess960.create(setup).fen(), setup.fen);
    assert.equal(chess960.fromFen(setup.fen).id, id);
    arrangements.add(rank);
  }
  assert.equal(arrangements.size, 960);
  for (const id of filtered) assert.equal(chess960.setup(fixed, id).fen, chess960.setup(full, id).fen);
  assert.equal(rankOf(chess960.setup(fixed, 518).fen), "RNBQKBNR");
  assert.throws(() => chess960.setup(fixed, 3));
  for (const mode of [fixed, full]) {
    let prior;
    for (let i = 0; i < 80; i++) {
      const setup = chess960.shuffle(mode, prior);
      assert.ok(chess960.ids(mode).includes(setup.id));
      assert.notEqual(setup.id, prior);
      prior = setup.id;
    }
  }
});

const expand = position => position.join("").replace(/\.+/g, cells => String(cells.length));

test("all numbered setups castle from both wings for both colors when the paths are clear", () => {
  const game = chess960.create();
  let count = 0;
  for (const id of chess960.ids(full)) {
    const rank = rankOf(chess960.setup(full, id).fen);
    const king = rank.indexOf("K");
    for (const wing of ["q", "k"]) {
      const rook = wing === "q" ? rank.indexOf("R") : rank.lastIndexOf("R");
      const base = Array(8).fill(".");
      base[king] = "K";
      base[rook] = "R";
      const opposite = Array(8).fill(".");
      opposite[(rook + 4) % 8] = "K";
      for (const color of ["w", "b"]) {
        const coord = color === "w" ? "1" : "8";
        const flag = squares[rook];
        const upper = expand(color === "w" ? opposite : base).toLowerCase();
        const lower = expand(color === "w" ? base : opposite);
        const fen = upper + "/8/8/8/8/8/8/" + lower + " " + color + " " +
          (color === "w" ? flag.toUpperCase() : flag) + " - 0 1";
        assert.ok(game.load(fen), fen);
        assert.equal(game.makeMove({ from: squares[king] + coord, to: flag + coord })?.flags, wing, id + " " + fen);
        assert.deepEqual(game.get((wing === "q" ? "c" : "g") + coord), { type: "k", color });
        assert.deepEqual(game.get((wing === "q" ? "d" : "f") + coord), { type: "r", color });
        assert.equal(game.fen().split(" ")[2], "-");
        game.undo();
        assert.equal(game.fen(), fen);
        count++;
      }
    }
  }
  assert.equal(count, 3840);
});

test("attacked or blocked paths and forfeited rights prevent castling", () => {
  const game = chess960.create();
  for (const fen of [
    "4kr2/8/8/8/8/8/8/4K2R w H - 0 1",
    "4k1r1/8/8/8/8/8/8/4K2R w H - 0 1",
    "4r2k/8/8/8/8/8/8/4K2R w H - 0 1",
    "4k3/8/8/8/8/8/8/4KN1R w H - 0 1",
    "4k3/8/8/8/8/8/8/RN2K3 w A - 0 1",
    "4k3/8/8/8/8/8/8/rRK5 w B - 0 1"
  ]) {
    assert.ok(game.load(fen), fen);
    assert.ok(!game.moves().some(move => move.startsWith("O-O")), fen);
  }
  const initial = "4k3/8/8/8/8/8/8/4K2R w H - 0 1";
  for (const line of [["Rh2", "Kd7", "Rh1", "Ke8"], ["Kf1", "Kd7", "Ke1", "Ke8"]]) {
    assert.ok(game.load(initial));
    for (const san of line) assert.ok(game.move(san), san);
    assert.equal(game.move("O-O"), null);
    while (game.undo()) {}
    assert.ok(game.move("O-O"));
  }
  assert.ok(game.load("4kr2/8/8/8/8/8/8/6KR w H - 0 1"));
  assert.ok(game.move("O-O"), "rook can cross attacked f1 while its king stays on g1");
  assert.ok(game.load("4k3/8/8/8/8/8/8/1R2K2R w KQ - 0 1"));
  assert.equal(game.fen().split(" ")[2], "HB");
  assert.ok(game.load("4k3/8/8/8/8/8/8/4KR1R w F - 0 1"));
  assert.equal(game.move("O-O").to, "f1");
});

test("normal rules and canonical setup, SAN, undo and record round-trip", () => {
  const setup = chess960.setup(full, 3);
  const game = chess960.create(setup);
  assert.equal(game.move("O-O").to, "g1");
  assert.equal(game.move("O-O").to, "g8");
  const state = game.exportState();
  assert.deepEqual(chess960.fromState(state).exportState(), state);
  assert.throws(() => chess960.fromState({ ...state, setup: { ...setup, fen: "forged" } }));
  const record = rules.record("chess960", "1. O-O O-O", game.status(), setup);
  assert.deepEqual(chess960.fromText(record), setup);
  assert.deepEqual(chess960.fromText(record.replace("GEge", "KQkq")), setup);
  assert.throws(() => chess960.fromText(record.replace('Chess960Position "3"', 'Chess960Position "4"')));
  game.reset();
  assert.equal(game.fen(), setup.fen);
  assert.deepEqual(game.history(), []);

  const standardLayout = chess960.create(chess960.setup(fixed, 518));
  for (const move of ["e4", "a6", "e5", "d5", "exd6"]) assert.ok(standardLayout.move(move));
  assert.equal(standardLayout.history({ verbose: true }).at(-1).flags, "e");
  assert.ok(standardLayout.load("4k3/P7/8/8/8/8/8/4K3 w - - 0 1"));
  assert.equal(standardLayout.makeMove({ from: "a7", to: "a8" }), null);
  assert.equal(standardLayout.makeMove({ from: "a7", to: "a8", promotion: "r" }).promotion, "r");
  standardLayout.reset();
  for (const move of ["f3", "e5", "g4", "Qh4#"]) assert.ok(standardLayout.move(move));
  assert.deepEqual(standardLayout.status(), { state: "win", reason: "checkmate", winner: "b" });
  assert.ok(standardLayout.load("7k/5K2/6Q1/8/8/8/8/8 b - - 0 1"));
  assert.equal(standardLayout.status().reason, "stalemate");
  assert.ok(standardLayout.load("7k/8/8/8/8/8/8/K7 w - - 0 1"));
  assert.equal(standardLayout.status().reason, "insufficient");
  assert.ok(standardLayout.load("7k/8/8/8/8/8/6R1/K7 w - - 100 60"));
  assert.equal(standardLayout.status().reason, "draw");
  standardLayout.reset();
  for (const move of "Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8".split(" ")) assert.ok(standardLayout.move(move));
  assert.equal(standardLayout.status().reason, "threefold");
});
