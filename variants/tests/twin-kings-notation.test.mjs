import assert from "node:assert/strict";
import { test } from "node:test";
import { TwinKings } from "../twin-kings/engine.mjs";
import { createReview, decodeReview, encodeReview, formatReviewText } from "../twin-kings/manual-review.mjs";

function recorded(fen, moves, result) {
  const game = new TwinKings(fen);
  for (const [from, to, promotion] of moves) assert.ok(game.makeMove({ from, to, promotion }));
  return decodeReview(encodeReview(createReview(game, result)));
}

function roundTrip(review, locale = "VI") {
  const text = formatReviewText(review.data, review.moves, locale);
  assert.deepEqual(decodeReview(text), review);
  assert.deepEqual(decodeReview(text.replace(/^TK/, "SV").replaceAll("\n", "\r\n")), review);
  return text;
}

test("compact notation groups White and Black and distinguishes VI/EN", () => {
  const game = recorded(undefined, [["d2", "d4"], ["d7", "d5"], ["c1", "d3"], ["c8", "d6"]]);
  assert.equal(roundTrip(game), "TK\n1. d4 d5\n2. Md3 Md6");
  assert.equal(roundTrip(game, "EN"), "TK\n1. d4 d5\n2. Nd3 Nd6");
});

test("both kings use the smallest legal file or rank qualifier", () => {
  const file = recorded("k6k/8/8/8/8/8/8/1K1K2R1 w - - 0 1", [["b1", "c2"]]);
  assert.match(roundTrip(file), /1\. Vbc2$/);
  assert.throws(() => decodeReview(roundTrip(file).replace("Vbc2", "Vc2")), /ambiguous/);
  const rank = recorded("k6k/8/8/8/8/1K6/8/1K4R1 w - - 0 1", [["b1", "c2"]]);
  assert.match(roundTrip(rank, "EN"), /1\. K1c2$/);
});

test("full origin is used only when file and rank are both insufficient; pinned rivals do not count", () => {
  const knights = recorded("k6k/8/2N5/8/8/8/2N1N3/K6K w - - 0 1", [["c2", "d4"]]);
  assert.match(roundTrip(knights), /1\. Mc2d4$/);
  const pinned = recorded("kr5k/8/8/8/8/8/1N3N2/1K5K w - - 0 1", [["f2", "d3"]]);
  assert.match(roundTrip(pinned), /1\. Md3$/);
});

test("captures, en passant, promotion and escaped notes rebuild every position", () => {
  const review = recorded("k6k/4P3/8/4KPp1/8/8/8/K7 w - g6 0 2",
    [["f5", "g6"], ["a8", "b8"], ["e7", "e8", "n"]]);
  review.moves[0].annotation = "!?";
  review.moves[0].comment = 'Có {ngoặc}, "quote" và xuống dòng.\nDòng 2.';
  assert.match(roundTrip(review), /2\. fxg6!\?.* Vb8\n3\. e8=M$/);
  assert.match(roundTrip(review, "EN"), /3\. e8=N$/);
  assert.throws(() => decodeReview(roundTrip(review).replace("e8=M", "e8=H")), /ambiguous/);
  assert.throws(() => decodeReview(roundTrip(review).replace("fxg6", "fg6")), /ambiguous/);
  const r2 = '[Variant "Twin Kings"]\n[RulesVersion "1"]\n[FEN "' + review.data.initialFen +
    '"]\n\n2. f5xg6 Va8–b8\n3. e7–e8=M';
  assert.deepEqual(decodeReview(r2).frames, review.frames);
  assert.deepEqual(decodeReview(encodeReview(review.data, review.moves)), review);
});

test("Black-to-move exports preserve fullmove number and Online result", () => {
  const review = recorded("k6k/1p6/8/8/8/8/8/K6K b - - 0 7", [["b7", "b6"]],
    { state: "win", reason: "resign", winner: "b" });
  assert.match(roundTrip(review), /\[Result "win resign b"\]\n7\.\.\. b6$/);
  assert.throws(() => decodeReview("TK\n1. e5"), /ambiguous/);
  assert.throws(() => decodeReview("TK\n1. e4++"), /check marker/);
});

test("single mate and simultaneous mate have distinct round-trip markers", () => {
  const single = recorded("k6k/8/8/8/8/8/1R6/2R1K2K w - - 99 1", [["c1", "a1"]]);
  const double = recorded("r1k4k/8/8/8/n7/8/8/K2K4 b - - 99 1", [["a4", "c3"]]);
  assert.match(roundTrip(single), /1\. Xa1#$/);
  assert.match(roundTrip(double), /1\.\.\. Mc3##$/);
  assert.equal(double.frames.at(-1).status.reason, "double-king-checkmate");
});

test("a seeded 80-ply record round-trips every board and result in both notations", () => {
  const game = new TwinKings();
  let seed = 2026;
  while (game.history().length < 80 && game.status().state === "ongoing") {
    const legal = game.legalMoves();
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    assert.ok(game.makeMove(legal[seed % legal.length]));
  }
  assert.equal(game.history().length, 80);
  const review = decodeReview(encodeReview(createReview(game)));
  roundTrip(review);
  roundTrip(review, "EN");
});
