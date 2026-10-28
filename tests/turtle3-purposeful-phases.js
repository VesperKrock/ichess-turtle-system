#!/usr/bin/env node
"use strict";

// Local, dependency-free R2 regressions. --baseline reads the approved local HEAD.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const ROOT = path.resolve(__dirname, "..");
const { Chess } = require(path.join(ROOT, "chess.js"));
const SEEDS = [1, 2026, 424242, 305419896, 2882400001];
const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function createGame(fen, history = "") {
  const game = new Chess(fen);
  assert.equal(game.fen(), fen, "fixture FEN must load exactly");
  for (const san of history.split(/\s+/).filter(Boolean)) {
    assert.equal(game.game_over(), false, "fixture ended before " + san);
    const move = game.move(san);
    assert.ok(move, "illegal fixture SAN: " + san);
    assert.equal(move.san, san, "validate exact check/mate suffix, too");
  }
  assert.equal(game.game_over(), false, "decision must be a live position");
  return game;
}

function snapshot(game) {
  return JSON.stringify({ fen: game.fen(), turn: game.turn(), history: game.history({ verbose: true }),
    pgn: game.pgn(), legal: game.moves().sort(), draw: game.in_draw(), over: game.game_over() });
}

function unchanged(game, fn) {
  const before = snapshot(game);
  try { return fn(); }
  finally { assert.equal(snapshot(game), before, "FEN/turn/rights/ep/clocks/history/PGN/draw/legal moves changed"); }
}

function candidate(game, san) {
  const move = game.moves({ verbose: true }).find((item) => item.san === san);
  assert.ok(move, "candidate must be legal: " + san);
  return move;
}

function after(game, move, fn) {
  return unchanged(game, () => {
    assert.ok(game.move(move));
    try { return fn(); } finally { game.undo(); }
  });
}

function loadBot(baseline = false, vision = true) {
  const bot = { console, Chess, Math: Object.create(Math) };
  bot.window = bot;
  bot.globalThis = bot;
  vm.createContext(bot);
  if (vision) vm.runInContext(fs.readFileSync(path.join(ROOT, "bots/bee-vision.js"), "utf8"), bot);
  const source = baseline ? execFileSync("git", ["show", "HEAD:bots/turtle3.js"], { cwd: ROOT, encoding: "utf8" }) :
    fs.readFileSync(path.join(ROOT, "bots/turtle3.js"), "utf8");
  const inspected = source.replace("  window.chooseTurtle3BotMove =", `
  window.helpers = { getTurtle3MaterialBalance, getPostMoveThreatProfile, findImportantPieceDangers, sideHasMateInOne };
  window.chooseTurtle3BotMove =`);
  assert.notEqual(inspected, source, "VM inspection anchor missing");
  vm.runInContext(inspected, bot, { filename: "bots/turtle3.js" });
  bot.bind = (game) => {
    const last = game.history({ verbose: true }).filter((move) => move.color === game.turn()).at(-1) || null;
    bot.Turtle3BotContext = { game, pieceValues: VALUES, oppositeColor: (c) => c === "w" ? "b" : "w",
      getLastBotMove: () => last };
  };
  bot.seed = (initial) => {
    let state = initial >>> 0;
    bot.Math.random = () => {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      return (state >>> 0) / 4294967296;
    };
  };
  return bot;
}

const baseline = process.argv.includes("--baseline");
const bot = loadBot(baseline);
function choose(game, seed, selectedBot = bot) {
  selectedBot.bind(game);
  selectedBot.seed(seed);
  const move = unchanged(game, () => selectedBot.chooseTurtle3BotMove());
  assert.ok(move, "must return a move");
  assert.ok(game.moves({ verbose: true }).some((legal) => legal.from === move.from && legal.to === move.to &&
    legal.promotion === move.promotion), "selected move must be legal");
  return move;
}

function assertSafe(game, move) {
  bot.bind(game);
  const color = game.turn();
  after(game, move, () => {
    assert.equal(bot.helpers.sideHasMateInOne(game), false, "opponent can mate immediately");
    assert.equal(bot.helpers.findImportantPieceDangers(game, color).length, 0, "leaves important material in danger");
  });
}

function decisions(game) {
  const result = SEEDS.map((seed) => ({ seed, move: choose(game, seed) }));
  console.log("  " + result.map(({ seed, move }) => `${seed}:${move.san}`).join(" "));
  return result;
}

// Reflect ranks and swap colors; fixtures have no castling or en-passant rights.
function mirror(fen) {
  const fields = fen.split(" ");
  assert.equal(fields[2] + fields[3], "--");
  fields[0] = fields[0].split("/").reverse().join("/").replace(/[a-z]/gi,
    (piece) => piece === piece.toLowerCase() ? piece.toUpperCase() : piece.toLowerCase());
  fields[1] = fields[1] === "w" ? "b" : "w";
  return fields.join(" ");
}

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("PASS " + name); }
  catch (error) { failed++; console.error("FAIL " + name + ": " + error.message); }
}

for (const black of [false, true]) {
  const color = black ? "black" : "white";
  const orient = (fen) => black ? mirror(fen) : fen;
  test(`${color}: winning pawn must not be donated for an advance bonus`, () => {
    const game = createGame(orient("7k/8/4p3/8/3P4/p7/P7/R5K1 w - - 0 1"),
      black ? "Kf8 Kh2 Kg8 Kh1" : "Kf1 Kh7 Kg1 Kh8");
    bot.bind(game);
    const us = game.turn(), before = bot.helpers.getTurtle3MaterialBalance(game, us);
    const bad = candidate(game, black ? "d4" : "d5");
    assert.equal(before, 5);
    after(game, bad, () => after(game, candidate(game, black ? "exd4" : "exd5"), () => {
      assert.equal(bot.helpers.getTurtle3MaterialBalance(game, us), before - 1);
    }));
    const moves = decisions(game);
    for (const { seed, move } of moves) {
      assert.equal(move.piece, "k", `seed ${seed} should activate the safe king, chose ${move.san}`);
      assertSafe(game, move);
      after(game, move, () => {
        for (const reply of game.moves({ verbose: true })) after(game, reply, () => {
          assert.ok(bot.helpers.getTurtle3MaterialBalance(game, us) >= before, "immediate uncompensated loss");
        });
      });
    }
  });

  test(`${color}: a protected pawn advance still receives its existing bonus`, () => {
    const game = createGame(orient("7k/8/4p3/8/3PK3/p7/P7/R7 w - - 0 1"));
    bot.bind(game);
    const us = game.turn(), before = bot.helpers.getTurtle3MaterialBalance(game, us);
    const push = candidate(game, black ? "d4" : "d5");
    assert.equal(unchanged(game, () => bot.evaluateTurtle3Move(push)), 82);
    after(game, push, () => after(game, candidate(game, black ? "exd4+" : "exd5+"), () => {
      after(game, candidate(game, black ? "Kxd4" : "Kxd5"), () => {
        assert.equal(bot.helpers.getTurtle3MaterialBalance(game, us), before, "equal pawn exchange");
      });
    }));
  });

  test(`${color}: a safe passed pawn keeps advancing`, () => {
    const game = createGame(orient("7k/8/P7/8/8/8/8/R5K1 w - - 0 1"));
    for (const { move } of decisions(game)) {
      assert.equal(move.san, black ? "a2" : "a7");
      assertSafe(game, move);
    }
  });

  test(`${color}: avoid stalemate promotion when a safe rook promotion exists`, () => {
    const game = createGame(orient("k7/2P5/2K5/8/8/8/8/8 b - - 0 1"), black ? "Ka2" : "Ka7");
    after(game, candidate(game, black ? "c1=Q" : "c8=Q"), () => assert.equal(game.in_stalemate(), true));
    const rook = candidate(game, black ? "c1=R" : "c8=R");
    assertSafe(game, rook);
    after(game, rook, () => assert.equal(game.in_draw(), false));
    for (const { seed, move } of decisions(game)) {
      assert.equal(move.promotion, "r", `seed ${seed}: ${move.san} wastes a winning promotion`);
      after(game, move, () => assert.equal(game.in_draw(), false));
      assertSafe(game, move);
    }
  });

  test(`${color}: knight underpromotion checkmate retains first priority`, () => {
    const game = createGame(orient("8/4Pk2/7K/8/2B5/8/2B5/4R3 b - - 0 1"), black ? "Kf3" : "Kf6");
    for (const promotion of ["Q", "R", "B"]) {
      after(game, candidate(game, (black ? "e1=" : "e8=") + promotion), () => assert.equal(game.in_draw(), true));
    }
    for (const { move } of decisions(game)) {
      assert.equal(move.promotion, "n");
      after(game, move, () => assert.equal(game.in_checkmate(), true));
    }
  });
}

test("scoring preserves castling, en-passant, counters and genuine history", () => {
  const game = createGame("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "e4 a6 e5 d5");
  assert.equal(game.fen().split(" ")[3], "d6");
  candidate(game, "exd6");
  bot.bind(game);
  for (const move of game.moves({ verbose: true })) {
    unchanged(game, () => bot.evaluateTurtle3Move(move, {}));
    unchanged(game, () => bot.getTurtle3MoveIntent(move));
  }
  for (const seed of SEEDS) choose(game, seed);
});

test("promotion repair also works without optional BeeVision", () => {
  const withoutVision = loadBot(baseline, false);
  const game = createGame("k7/2P5/2K5/8/8/8/8/8 b - - 0 1", "Ka7");
  for (const seed of SEEDS) {
    const move = choose(game, seed, withoutVision);
    assert.equal(move.promotion, "r");
    after(game, move, () => assert.equal(game.in_draw(), false));
  }
});

console.log(`Turtle 3 phases ${baseline ? "HEAD baseline" : "working tree"}: ${passed}/${passed + failed} passed; ${failed} failed; seeds=${SEEDS.join(",")}`);
process.exitCode = failed ? 1 : 0;
