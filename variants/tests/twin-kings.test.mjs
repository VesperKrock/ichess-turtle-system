import assert from "node:assert/strict";
import test from "node:test";
import { START_FEN, TwinKings } from "../twin-kings/engine.mjs";
import { referenceMoves, referencePosition } from "./reference-moves.mjs";

const EP_PIN = "k6k/8/8/4KPpr/8/8/8/K7 w - g6 0 2";
const EP_FREE = "k6k/8/8/4KPp1/8/8/8/K7 w - g6 0 2";
const DOUBLE_CHECK = "k6k/8/8/8/K2r4/8/5B2/3K4 w - - 0 1";
const DOUBLE_MATE = "r1k1r2k/8/8/8/8/8/8/K3K3 w - - 0 1";
const SINGLE_MATE = "rrk2k2/8/8/8/8/8/8/K6K w - - 0 1";
const STALEMATE = "1rk2kr1/8/8/8/8/8/2r5/K6K w - - 0 1";
const FOUR_KINGS = "k6k/8/8/8/8/8/8/K6K w - - 0 1";

function move(game, coords) {
  return game.makeMove({ from: coords.slice(0, 2), to: coords.slice(2, 4), promotion: coords[4] });
}

function key(move) {
  return move.from + move.to + (move.promotion ?? "");
}

function keys(moves) {
  return moves.map(key).sort();
}

function captureState(game) {
  return {
    saved: game.exportState(),
    board: game.board(),
    positionKey: game.positionKey(),
    repetitionCount: game.repetitionCount(),
    status: game.status()
  };
}

function enginePerft(game, depth) {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const candidate of game.legalMoves()) {
    assert.ok(game.makeMove(candidate));
    nodes += enginePerft(game, depth - 1);
    assert.deepEqual(game.unmakeMove(), candidate);
  }
  return nodes;
}

function referencePerft(position, depth) {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const candidate of referenceMoves(position)) nodes += referencePerft(candidate.position, depth - 1);
  return nodes;
}

test("starting position, board coordinates and first moves", () => {
  const game = new TwinKings();
  assert.equal(game.fen(), START_FEN);
  assert.equal(game.turn(), "w");
  const board = game.board();
  assert.deepEqual(board[0], [..."krnbbnrk"]);
  assert.deepEqual(board[7], [..."KRNBBNRK"]);
  assert.equal(board.flat().filter(Boolean).length, 32);
  assert.deepEqual(game.checkedKings("b"), []);
  assert.deepEqual(game.history(), []);
  assert.deepEqual(keys(game.legalMoves()), referenceMoves(referencePosition(START_FEN)).map(move => move.key).sort());
  assert.equal(game.status().state, "ongoing");
});

for (const depth of [1, 2, 3, 4]) {
  test("starting perft depth " + depth + " against independent generator", t => {
    const game = new TwinKings();
    const before = captureState(game);
    const expected = referencePerft(referencePosition(START_FEN), depth);
    const actual = enginePerft(game, depth);
    assert.equal(actual, expected);
    assert.deepEqual(captureState(game), before);
    t.diagnostic("perft depth=" + depth + " engine=" + actual + " reference=" + expected);
  });
}

test("friendly kings may stand together orthogonally and diagonally", () => {
  const diagonal = new TwinKings("k6k/8/8/8/8/2K5/8/K6N w - - 0 1");
  const orthogonal = new TwinKings("k6k/8/8/8/8/8/2K5/K6N w - - 0 1");
  for (const game of [diagonal, orthogonal]) {
    assert.ok(game.pseudoLegalMoves().some(move => key(move) === "a1b2"));
    assert.ok(game.legalMoves().some(move => key(move) === "a1b2"));
    assert.ok(move(game, "a1b2"));
  }
});

test("opposing kings control adjacent squares and cannot approach or be captured", () => {
  const game = new TwinKings("7k/8/8/8/4k3/8/4K3/K7 w - - 0 1");
  assert.ok(game.isAttacked("e3", "b"));
  assert.ok(game.isAttacked("f3", "b"));
  assert.ok(game.pseudoLegalMoves().some(move => key(move) === "e2e3"));
  assert.equal(move(game, "e2e3"), null);
  assert.equal(move(game, "e2f3"), null);

  // The checked side is allowed to load. Its enemy king is still never a destination.
  const checked = new TwinKings("k6k/8/8/8/8/8/r7/K6K w - - 0 1");
  for (const candidate of checked.pseudoLegalMoves()) assert.notEqual(candidate.captured, "k");
  assert.equal(move(checked, "a1a8"), null);
  assert.throws(() => new TwinKings("7k/8/8/8/4k3/4K3/8/K7 w - - 0 1"), /king in check/);
});

test("a pinned bishop still controls squares by geometry", () => {
  const game = new TwinKings("k6k/b7/2K5/8/8/8/8/R6K w - - 0 1");
  assert.ok(game.isAttacked("b6", "b"));
  assert.ok(game.pseudoLegalMoves().some(move => key(move) === "c6b6"));
  assert.equal(move(game, "c6b6"), null);
});

test("one rook checks both kings, one capture solves both and saving only one fails", () => {
  const game = new TwinKings(DOUBLE_CHECK);
  assert.deepEqual(game.checkedKings(), ["a4", "d1"]);
  assert.equal(game.status().state, "ongoing");
  assert.ok(game.pseudoLegalMoves().some(move => key(move) === "a4a3"));
  const before = captureState(game);
  assert.equal(move(game, "a4a3"), null);
  assert.deepEqual(captureState(game), before);
  assert.equal(move(game, "f2d4").captured, "r");
  assert.deepEqual(game.checkedKings("w"), []);
});

test("two attackers on one king produce one checked square", () => {
  const game = new TwinKings("k6k/8/8/8/8/5n2/4r3/K3K3 w - - 0 1");
  assert.deepEqual(game.checkedKings(), ["e1"]);
  assert.equal(game.status().state, "ongoing");
});

test("single mate, double mate and stalemate take priority over draw counters", () => {
  const expected = [
    [SINGLE_MATE, "win", "checkmate", "b", ["a1"]],
    [DOUBLE_MATE, "win", "double-king-checkmate", "b", ["a1", "e1"]],
    [STALEMATE, "draw", "stalemate", null, []]
  ];
  for (const [fen, state, reason, winner, checkedKings] of expected) {
    const game = new TwinKings(fen.replace(" 0 1", " 100 1"));
    assert.deepEqual(game.legalMoves(), []);
    assert.deepEqual(game.status(), { state, reason, winner, checkedKings });
  }
  const moveToMate = new TwinKings("k6k/8/8/8/8/8/1R6/2R1K2K w - - 99 1");
  assert.ok(move(moveToMate, "c1a1"));
  assert.equal(moveToMate.fen().split(" ")[4], "100");
  assert.equal(moveToMate.status().reason, "checkmate");
  assert.equal(moveToMate.status().winner, "w");

  const moveToDoubleMate = new TwinKings("r1k4k/8/8/8/n7/8/8/K2K4 b - - 99 1");
  assert.ok(move(moveToDoubleMate, "a4c3"));
  assert.equal(moveToDoubleMate.fen().split(" ")[4], "100");
  assert.deepEqual(moveToDoubleMate.status(), {
    state: "win", reason: "double-king-checkmate", winner: "b", checkedKings: ["a1", "d1"]
  });
});

test("white and black en passant remove the correct pawn and fully unmake", () => {
  for (const [fen, coords, captured, pawn] of [
    [EP_FREE, "f5g6", [3, 6], "P"],
    ["k7/8/8/8/4kpP1/8/8/K6K b - g3 0 1", "f4g3", [4, 6], "p"]
  ]) {
    const game = new TwinKings(fen);
    const before = captureState(game);
    const applied = move(game, coords);
    assert.equal(applied.enPassant, true);
    assert.equal(applied.captured, "p");
    assert.equal(game.board()[captured[0]][captured[1]], null);
    assert.equal(game.board()[captured[0] + (pawn === "P" ? -1 : 1)][captured[1]], pawn);
    assert.equal(game.fen().split(" ")[3], "-");
    assert.deepEqual(game.unmakeMove(), applied);
    assert.deepEqual(captureState(game), before);
  }
});

test("en passant exposing the other king is pseudo-legal only", () => {
  const game = new TwinKings(EP_PIN);
  const before = captureState(game);
  assert.deepEqual(game.checkedKings("w"), []);
  assert.ok(game.pseudoLegalMoves().some(move => key(move) === "f5g6"));
  assert.ok(!game.legalMoves().some(move => key(move) === "f5g6"));
  assert.ok(!referenceMoves(referencePosition(EP_PIN)).some(move => move.key === "f5g6"));
  assert.equal(move(game, "f5g6"), null);
  assert.deepEqual(captureState(game), before);
});

test("en passant is set by a double push and expires after the reply", () => {
  const game = new TwinKings();
  assert.ok(move(game, "e2e4"));
  assert.deepEqual(game.fen().split(" ").slice(1), ["b", "-", "e3", "0", "1"]);
  assert.ok(move(game, "c8b6"));
  assert.deepEqual(game.fen().split(" ").slice(1), ["w", "-", "-", "1", "2"]);
  game.unmakeMove();
  assert.deepEqual(game.fen().split(" ").slice(1), ["b", "-", "e3", "0", "1"]);
});

test("white and black can promote to rook, bishop and knight, including captures", () => {
  for (const [fen, from, advances, capture, color] of [
    ["k4r1k/4P3/8/8/8/8/8/K6K w - - 7 1", "e7", "e8", "f8", "w"],
    ["k6k/8/8/8/8/8/4p3/K4R1K b - - 7 1", "e2", "e1", "f1", "b"]
  ]) {
    const game = new TwinKings(fen);
    const before = captureState(game);
    for (const to of [advances, capture]) {
      assert.deepEqual(game.legalMoves().filter(move => move.from === from && move.to === to)
        .map(move => move.promotion).sort(), ["b", "n", "r"]);
      for (const promotion of ["r", "b", "n"]) {
        const result = move(game, from + to + promotion);
        assert.equal(result.promotion, promotion);
        assert.equal(result.captured, to === capture ? "r" : undefined);
        const row = color === "w" ? 0 : 7;
        const column = to === capture ? 5 : 4;
        assert.equal(game.board()[row][column], color === "w" ? promotion.toUpperCase() : promotion);
        assert.equal(game.fen().split(" ")[4], "0");
        game.unmakeMove();
        assert.deepEqual(captureState(game), before);
      }
    }
  }
});

test("queen, missing, unrelated and invalid promotions are rejected", () => {
  const game = new TwinKings("k6k/4P3/8/8/8/8/8/K6K w - - 0 1");
  const before = captureState(game);
  for (const coords of ["e7e8q", "e7e8", "e7e8k", "a1a2r"]) assert.equal(move(game, coords), null);
  assert.deepEqual(captureState(game), before);
});

test("castling is unavailable even if squares between king and rook are empty", () => {
  const game = new TwinKings("k5k1/8/8/8/8/8/8/K3K2R w - - 0 1");
  assert.ok(!game.pseudoLegalMoves().some(move => key(move) === "e1g1"));
  assert.equal(move(game, "e1g1"), null);
  assert.throws(() => new TwinKings(game.fen().replace(" w - ", " w K ")), /castling/);
});

test("third occurrence draws, and undo and redo restore the count", () => {
  const game = new TwinKings();
  const cycle = ["c1b3", "c8b6", "b3c1", "b6c8"];
  assert.equal(game.repetitionCount(), 1);
  assert.notEqual(game.positionKey(), new TwinKings(START_FEN.replace(" w ", " b ")).positionKey());
  for (const coords of cycle) assert.ok(move(game, coords));
  assert.equal(game.repetitionCount(), 2);
  assert.equal(game.status().state, "ongoing");
  for (const coords of cycle) assert.ok(move(game, coords));
  assert.equal(game.repetitionCount(), 3);
  assert.equal(game.status().reason, "threefold-repetition");
  assert.equal(move(game, "c1b3"), null);
  assert.ok(game.undoMove());
  assert.equal(game.repetitionCount(), 2);
  assert.equal(game.status().state, "ongoing");
  assert.ok(game.redoMove());
  assert.equal(game.status().reason, "threefold-repetition");
  assert.deepEqual(captureState(TwinKings.fromState(game.exportState())), captureState(game));
  assert.equal(new TwinKings(game.fen()).repetitionCount(), 1);
});

test("repetition keys retain only ep targets with a legal capture", () => {
  const unused = new TwinKings("k6k/8/8/4K1p1/8/8/8/K7 w - g6 0 2");
  for (const game of [new TwinKings(EP_PIN), unused]) {
    assert.equal(game.positionKey(), new TwinKings(game.fen().replace(" g6 ", " - ")).positionKey());
  }
  const free = new TwinKings(EP_FREE);
  assert.notEqual(free.positionKey(), new TwinKings(EP_FREE.replace(" g6 ", " - ")).positionKey());
});

test("100 halfmoves draw and pawn progress and captures reset the clock", () => {
  const game = new TwinKings(START_FEN.replace(" 0 1", " 99 1"));
  assert.equal(game.status().state, "ongoing");
  assert.ok(move(game, "c1b3"));
  assert.equal(game.status().reason, "fifty-move-rule");
  assert.ok(game.legalMoves().length > 0);
  assert.equal(move(game, "c8b6"), null);
  game.unmakeMove();
  assert.ok(move(game, "e2e4"));
  assert.equal(game.fen().split(" ")[4], "0");
  assert.equal(game.status().state, "ongoing");

  const capture = new TwinKings("k6k/8/8/8/3p4/8/3R4/K6K w - - 99 1");
  assert.equal(move(capture, "d2d4").captured, "p");
  assert.equal(capture.fen().split(" ")[4], "0");
});

test("only the four-kings case draws automatically for material", () => {
  const loneKings = new TwinKings(FOUR_KINGS);
  assert.equal(loneKings.status().reason, "four-kings");
  assert.ok(loneKings.legalMoves().some(move => key(move) === "a1a2"));
  assert.equal(move(loneKings, "a1a2"), null);
  const bishop = new TwinKings("k6k/8/8/8/8/3b4/2K5/7K w - - 0 1");
  const knight = new TwinKings("k6k/8/8/8/8/8/1N6/K6K w - - 0 1");
  assert.equal(bishop.status().state, "ongoing");
  assert.equal(knight.status().state, "ongoing");
  assert.ok(move(bishop, "c2d3"));
  assert.equal(bishop.status().reason, "four-kings");
  bishop.undoMove();
  assert.equal(bishop.status().state, "ongoing");
  bishop.redoMove();
  assert.equal(bishop.status().reason, "four-kings");
});

test("undo, redo, branch clearing, JSON state and search unmake", () => {
  const game = new TwinKings();
  assert.equal(game.undoMove(), null);
  assert.equal(game.unmakeMove(), null);
  assert.equal(game.redoMove(), null);
  for (const coords of ["e2e4", "e7e5", "c1d3"]) assert.ok(move(game, coords));
  game.undoMove();
  game.undoMove();
  const before = captureState(game);
  assert.deepEqual(game.exportState().redo.map(key), ["e7e5", "c1d3"]);
  assert.ok(move(game, "c8b6"));
  assert.equal(game.redoMove(), null);
  assert.ok(game.unmakeMove());
  assert.deepEqual(captureState(game), before);
  const restored = TwinKings.fromState(JSON.parse(JSON.stringify(game.exportState())));
  assert.deepEqual(captureState(restored), before);
  assert.equal(key(restored.redoMove()), "e7e5");
  assert.equal(key(restored.redoMove()), "c1d3");
  assert.equal(restored.redoMove(), null);
  assert.equal(key(game.redoMove()), "e7e5");
  assert.ok(game.unmakeMove());
  assert.deepEqual(captureState(game), before);
  assert.ok(move(game, "c8b6"));
  assert.ok(game.undoMove());
  assert.deepEqual(game.exportState().redo.map(key), ["c8b6"]);
});

test("restoring a save with en passant, promotion and a redo tail", () => {
  const game = new TwinKings("k6k/4P3/8/4KPp1/8/8/8/K7 w - g6 0 2");
  for (const coords of ["f5g6", "a8b8", "e7e8n"]) assert.ok(move(game, coords), coords);
  const end = captureState(game);
  game.undoMove();
  game.undoMove();
  const restored = TwinKings.fromState(JSON.parse(JSON.stringify(game.exportState())));
  assert.deepEqual(captureState(restored), captureState(game));
  assert.equal(key(restored.redoMove()), "a8b8");
  assert.equal(key(restored.redoMove()), "e7e8n");
  assert.deepEqual(captureState(restored), end);
});

test("invalid FEN and inconsistent ep metadata are rejected", () => {
  for (const fen of [
    7, "", START_FEN.split(" ").slice(0, -1).join(" "),
    START_FEN.replace("krnbbnrk", "krnqbnrk"), START_FEN.replace("krnbbnrk", "krnbbnr1"),
    START_FEN.replace("krnbbnrk", "9"), START_FEN.replace("/8/", "/44/"),
    START_FEN.replace(" w ", " x "), START_FEN.replace(" 0 1", " -1 1"),
    START_FEN.replace(" 0 1", " 0 0"), START_FEN.replace(" 0 1", " 0 9007199254740992"),
    "k6k/8/8/4KPp1/8/8/8/K7 w - g6 1 2",
    "k6k/6n1/8/4KPp1/8/8/8/K7 w - g6 0 2",
    "k6k/8/6N1/4KPp1/8/8/8/K7 w - g6 0 2",
    "k6k/8/8/4KPp1/8/8/8/K7 w - g3 0 2",
    "k6k/8/8/4KP2/8/8/8/K7 w - g6 0 2",
    EP_FREE.replace(" 0 2", " 0 1"),
    "k6k/8/8/8/8/8/8/K5PK w - - 0 1",
    "k6k/8/8/8/8/R7/PPPPPPPP/KRR4K w - - 0 1",
    "k6k/8/8/8/8/8/8/KR5R w - - 0 1",
    "k6k/8/8/8/8/8/8/K6R w - - 0 1"
  ]) {
    assert.throws(() => new TwinKings(fen), /Invalid Twin Kings FEN|Twin Kings FEN|Expected /, String(fen));
  }
  assert.throws(() => new TwinKings("k6k/8/8/8/8/8/8/RK5K w - - 0 1"), /king in check/);
});

test("corrupt saved state and invalid move inputs leave valid game state intact", () => {
  const game = new TwinKings();
  assert.ok(move(game, "e2e4"));
  const before = captureState(game);
  const saved = game.exportState();
  for (const state of [
    { ...saved, rulesVersion: 2 },
    { ...saved, variantId: "standard" },
    { ...saved, initialFen: undefined },
    { ...saved, fen: START_FEN },
    { ...saved, moves: [{ from: "e2", to: "e5" }] },
    { ...saved, redo: [{ from: "e7", to: "a1" }] },
    { ...saved, redo: null }
  ]) assert.throws(() => TwinKings.fromState(state), /Twin Kings/);
  for (const candidate of [null, {}, { from: "e0", to: "e3" }, { from: "a1", to: "a9" },
    { from: "e7\n", to: "e5" }, { from: "e7", to: "e5\n" }]) {
    assert.equal(game.makeMove(candidate), null);
  }
  saved.moves[0].from = "a1";
  game.board()[0][0] = null;
  game.history()[0].to = "h8";
  assert.deepEqual(captureState(game), before);
});

test("integer boundary fails before mutating the position", () => {
  const game = new TwinKings(START_FEN.replace(" w - - 0 1", " b - - 0 9007199254740991"));
  const before = captureState(game);
  assert.throws(() => move(game, "c8b6"), /counter limit/);
  assert.deepEqual(captureState(game), before);
});

function randomSource(seed) {
  let state = seed;
  return count => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % count;
  };
}

for (const seed of [1, 2026, 0x9e3779b9, 0xdecafbad]) {
  test("seeded playout checks all moves and full make/unmake state, seed " + seed, t => {
    const game = new TwinKings();
    const choose = randomSource(seed);
    const before = captureState(game);
    let plies = 0;
    while (plies < 120 && game.status().state === "ongoing") {
      const current = captureState(game);
      const moves = game.legalMoves();
      const reference = referenceMoves(referencePosition(game.fen()));
      assert.deepEqual(keys(moves), reference.map(move => move.key).sort(), game.fen());
      const candidate = moves[choose(moves.length)];
      const expected = reference.find(move => move.key === key(candidate)).position;
      assert.deepEqual(game.makeMove(candidate), candidate);
      assert.deepEqual(referencePosition(game.fen()), expected);
      assert.deepEqual(game.checkedKings(candidate.color), []);
      const advanced = captureState(game);
      assert.deepEqual(game.unmakeMove(), candidate);
      assert.deepEqual(captureState(game), current);
      assert.deepEqual(game.makeMove(candidate), candidate);
      assert.deepEqual(captureState(game), advanced);
      plies++;
    }
    assert.ok(plies >= 20);
    const finalFen = game.fen();
    const restored = TwinKings.fromState(JSON.parse(JSON.stringify(game.exportState())));
    assert.deepEqual(captureState(restored), captureState(game));
    while (game.unmakeMove()) {}
    assert.deepEqual(captureState(game), before);
    t.diagnostic("playout seed=" + seed + " plies=" + plies + " finalFEN=" + finalFen);
  });
}
