import assert from "node:assert/strict";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import atomic from "./atomic.js";
import { makeRoom, progress } from "../twin-kings/online/match.mjs";

const blast = "7k/8/2nRp3/2bqP3/2PrN3/8/8/K2R4 w - - 0 1";
const ep = "7k/2r1n3/2n1B3/3pP3/2R5/8/8/K7 w - d6 0 1";
const winning = "4r3/7k/7p/8/8/7R/8/4K3 w - - 0 1";
const nearby = "7r/8/8/8/8/8/3k4/4K2R w - - 0 1";
const castle = "4k2r/8/8/8/8/8/8/R3K2R w KQk - 0 1";
const checkmate = "k7/1Q6/8/8/8/8/8/7K b - - 0 1";
const stalemate = "k7/2Q5/8/8/8/8/8/7K b - - 0 1";
const uci = move => move.from + move.to + (move.promotion ?? "");
const turn = (game, input) => game.makeMove({ from: input.slice(0, 2), to: input.slice(2, 4), promotion: input[4] });

test("one 3×3 blast removes both participants and nearby non-pawns on both sides", () => {
  const game = atomic.create(blast);
  const move = turn(game, "d6d5");
  assert.equal(move.explosion.center, "d5");
  assert.deepEqual(move.explosion.removed.map(man => man.square).sort(), ["c5", "c6", "d4", "d5", "d5", "e4"]);
  for (const square of ["c5", "c6", "d4", "d5", "d6", "e4"]) assert.equal(game.get(square), null);
  for (const square of ["c4", "e5", "e6"]) assert.equal(game.get(square).type, "p");
  assert.equal(game.get("d1").type, "r");
  const after = game.fen();
  assert.deepEqual(game.undo(), move);
  assert.equal(game.fen(), blast);
  assert.deepEqual(game.move(move.san), move);
  assert.equal(game.fen(), after);
});

test("en passant explodes on the destination and removes the participating pawns", () => {
  const game = atomic.create(ep);
  const move = turn(game, "e5d6");
  assert.equal(move.explosion.center, "d6");
  assert.ok(move.explosion.removed.some(man => man.square === "d5" && man.role === "target"));
  for (const square of ["e5", "d5", "d6", "c6", "e6", "c7", "e7"]) assert.equal(game.get(square), null);
  assert.equal(game.get("c4").type, "r");
});

test("no king captures or own explosions, connected kings are legal and an enemy blast overrides check", () => {
  const connected = atomic.create(nearby);
  assert.equal(turn(connected, "e1d2"), null);
  assert.ok(turn(connected, "e1e2"));
  assert.equal(connected.in_check(), false);
  const ownBlast = atomic.create("7k/8/3R4/3q4/4K3/8/8/8 w - - 0 1");
  assert.equal(turn(ownBlast, "d6d5"), null);
  const game = atomic.create(winning);
  assert.equal(game.in_check(), true);
  const move = turn(game, "h3h6");
  assert.equal(move.explosion.kingExploded, true);
  assert.equal(move.san, "Rxh6#");
  assert.deepEqual(game.status(), { state: "win", winner: "w", reason: "king-explosion" });
});

test("castling uses Atomic attacks and promotions still require a piece choice", () => {
  const game = atomic.create(castle);
  assert.equal(turn(game, "e1g1").san, "O-O");
  assert.deepEqual(game.get("f1"), { type: "r", color: "w" });
  const attacked = atomic.create("4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1");
  assert.equal(turn(attacked, "e1g1"), null);
  assert.ok(turn(attacked, "e1c1"));
  for (const promotion of "qrbn") {
    const quiet = atomic.create("7k/P7/8/8/8/8/8/K7 w - - 0 1");
    assert.equal(turn(quiet, "a7a8"), null);
    assert.ok(turn(quiet, "a7a8" + promotion));
    assert.equal(quiet.get("a8").type, promotion);
    const capture = atomic.create("1r5k/P7/8/8/8/8/8/K7 w - - 0 1");
    assert.ok(turn(capture, "a7b8" + promotion));
    assert.equal(capture.get("b8"), null);
  }
  const rights = atomic.create("r3k2r/1p6/8/8/8/8/1R6/4K3 w kq - 0 1");
  assert.ok(turn(rights, "b2b7"));
  assert.equal(rights.fen().split(" ")[2], "k");
});

test("ordinary mate, stalemate, material, fifty moves and repetition use Atomic positions", () => {
  assert.equal(atomic.create(checkmate).status().reason, "checkmate");
  assert.equal(atomic.create(stalemate).status().reason, "stalemate");
  assert.equal(atomic.create("7k/8/8/8/8/8/8/K6R w - - 0 1").status().reason, "insufficient");
  assert.equal(atomic.create("7k/8/8/8/8/8/8/K6Q w - - 100 1").status().reason, "draw");
  const game = atomic.create();
  for (const path of ["g1f3", "g8f6", "f3g1", "f6g8"].concat(["g1f3", "g8f6", "f3g1", "f6g8"])) {
    assert.ok(turn(game, path));
  }
  assert.equal(game.status().reason, "threefold");
  assert.deepEqual(atomic.fromState(game.exportState()).status(), game.status());
  assert.ok(game.undo());
  assert.equal(game.status().state, "ongoing");
  assert.ok(turn(game, "f6g8"));
  assert.equal(game.status().reason, "threefold");
});

test("server flags a timed Atomic game as a draw if the remaining side cannot win", () => {
  const fen = "7k/8/8/8/8/8/8/K6Q w - - 0 1";
  const rules = { variantId: "atomic", rulesVersion: "test", createGame: () => atomic.create(fen),
    cannotWinOnTime: (engine, color) => atomic.create(engine.fen).hasInsufficientMaterial(color) };
  const room = makeRoom("123456", "white", { baseMs: 1000, incrementMs: 0, delayMs: 0 }, "w", rules);
  room.startAt = 1000;
  assert.ok(progress(room, 1000, rules));
  assert.ok(progress(room, 2001, rules));
  assert.deepEqual(room.result, { state: "draw", winner: null, reason: "timeout-insufficient" });
  assert.equal(room.clockState.side, null);
});

const oracleModule = process.env.ICHESS_CHESSOPS_MODULE;
test("chessops oracle agrees on legal moves, check, results and resulting positions", { skip: !oracleModule }, async () => {
  const reference = await import(pathToFileURL(oracleModule));
  const { variant: { Atomic }, fen, makeSquare, parseUci } = reference;
  const setup = input => Atomic.fromSetup(fen.parseFen(input).unwrap()).unwrap();
  const stateFields = value => value.split(" ").filter((_, index) => index !== 3);
  const analyze = (ours, theirs, limited = false) => {
    assert.deepEqual(stateFields(ours.fen()), stateFields(fen.makeFen(theirs.toSetup())), ours.fen());
    assert.equal(ours.in_check(), theirs.isCheck(), ours.fen());
    if (limited) return;
    const expected = [];
    for (const [from, targets] of theirs.allDests()) for (const to of targets) {
      const man = theirs.board.get(from);
      const castle = man.role === "king" && theirs.board.get(to)?.color === man.color;
      const ending = castle ? makeSquare(to > from ? from + 2 : from - 2) : makeSquare(to);
      const path = makeSquare(from) + ending;
      if (man.role === "pawn" && (to < 8 || to > 55)) for (const promotion of "qrbn") expected.push(path + promotion);
      else expected.push(path);
    }
    assert.deepEqual(ours.moves().map(uci).sort(), expected.sort(), ours.fen());
    const outcome = theirs.outcome();
    if (outcome) assert.equal(ours.status().winner, ({ white: "w", black: "b" })[outcome.winner] ?? null, ours.fen());
  };
  for (const position of [blast, ep, winning, nearby, castle, checkmate, stalemate]) {
    const game = atomic.create(position);
    const oracle = setup(position);
    analyze(game, oracle);
    for (const move of game.moves()) {
      const child = oracle.clone();
      child.play(parseUci(uci(move)));
      assert.ok(game.makeMove(move));
      analyze(game, child);
      game.undo();
    }
  }
  let positions = 0;
  for (let seed = 1; seed <= 20; seed++) {
    let random = seed;
    const game = atomic.create();
    const oracle = Atomic.default();
    for (let ply = 0; ply < 110; ply++) {
      analyze(game, oracle);
      positions++;
      if (game.status().state !== "ongoing") break;
      const list = game.moves();
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      const move = list[random % list.length];
      oracle.play(parseUci(uci(move)));
      assert.ok(game.makeMove(move));
    }
  }
  assert.ok(positions > 500);
  console.log(`Compared ${positions} seeded positions plus the explicit fixtures with chessops`);
});
