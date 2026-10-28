#!/usr/bin/env node
/* eslint-disable no-console */
"use strict";

// Local only, no dependencies. Baseline at implementation: d3ab394.
// node tests/turtle3-purposeful-repetition.js --baseline
//   runs the behavioral tests against local HEAD (expected regression failures).
// node tests/turtle3-purposeful-repetition.js --compare
//   also prints local HEAD/working-tree decisions and alternating timing samples.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const { performance } = require("node:perf_hooks");
const ROOT = path.resolve(__dirname, "..");
const { Chess } = require(path.join(ROOT, "chess.js"));
const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const opposite = (color) => color === "w" ? "b" : "w";
const SEEDS = [1, 17, 2026, 424242, 0x12345678, 0x7fffffff, 0xabcdef01, 0xffffffff];
const WIN = ["8/7k/8/8/8/8/8/R5K1 b - - 0 1", "Kh6 Kf1 Kh7 Kg1 Kh6 Kf1 Kh7"];
const LOSE = ["8/7k/8/8/8/8/8/R5K1 w - - 0 1", "Kf1 Kh6 Kg1 Kh7 Kf1 Kh6 Kg1"];
// Both natural regressions: baseline chooses the third identical checking position.
const ROOK_CHECKS = ["8/R6k/8/8/8/8/8/6K1 b - - 0 1", "Kh8 Ra8+ Kh7 Ra7+ Kh8 Ra8+ Kh7"];
const BLACK_CHECKS = ["6k1/8/8/8/8/8/K6r/8 w - - 0 1", "Ka1 Rh1+ Ka2 Rh2+ Ka1 Rh1+ Ka2"];
// White is +3, checked; Rb2 and Qe2+ lose the blocking piece. Kh1 saves the game.
const DRAW_ESCAPE = ["1Rb1Q3/b7/8/8/8/5k2/r7/7K b - - 0 1", "Ra1+ Kh2 Ra2+ Kh1 Ra1+ Kh2 Ra2+"];
const SAFE_ESCAPE = ["1Rb1Q3/8/8/8/5k2/8/r7/7K b - - 0 1", "Ra1+ Kh2 Ra2+ Kh1 Ra1+ Kh2 Ra2+"];
const FAIR_EXCHANGE = ["R1b1Q3/8/1bN5/8/8/1b3k2/r7/7K b - - 0 1", DRAW_ESCAPE[1]];
const FAIR_EXCHANGE_BLACK = ["7k/R7/1B3K2/8/8/1Bn5/8/r1B1q3 w - - 0 1", "Ra8+ Kh7 Ra7+ Kh8 Ra8+ Kh7 Ra7+"];

function createGame(fen, sans = "") {
  const game = fen ? new Chess(fen) : new Chess();
  if (fen) assert.equal(game.fen(), fen, "FEN must load exactly");
  for (const san of sans.split(/\s+/).filter(Boolean)) {
    assert.equal(game.game_over(), false, `fixture already ended before ${san}`);
    const move = game.move(san);
    assert.ok(move, `illegal fixture SAN: ${san}`);
    assert.equal(move.san, san, "chess.js accepts incorrect +/# suffixes; verify exact SAN");
  }
  assert.equal(game.game_over(), false, "fixture must be a live position");
  return game;
}

function snapshot(game) {
  return JSON.stringify({ fen: game.fen(), turn: game.turn(), history: game.history({ verbose: true }),
    pgn: game.pgn(), moves: game.moves().sort() });
}

function unchanged(game, fn) {
  const before = snapshot(game);
  try {
    return fn();
  } finally {
    assert.equal(snapshot(game), before, "FEN/turn/rights/ep/clocks/history/PGN/legal moves changed");
  }
}

function loadBot(baseline = false, vision = true, sourceOverride = null) {
  const sandbox = { console, Chess, Math: Object.create(Math) };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  if (vision) vm.runInContext(fs.readFileSync(path.join(ROOT, "bots/bee-vision.js"), "utf8"), sandbox);
  const source = sourceOverride || (baseline ? execFileSync("git", ["show", "HEAD:bots/turtle3.js"], { cwd: ROOT, encoding: "utf8" }) :
    fs.readFileSync(path.join(ROOT, "bots/turtle3.js"), "utf8"));
  // Inspect private helpers only inside this VM; no production test API or branch overrides.
  const inspected = source.replace("  window.chooseTurtle3BotMove =", `
  window.testHelpers = { getTurtle3MaterialBalance, findImportantPieceDangers, sideHasMateInOne,
    doesPieceAttackSquare, chooseFromScored, getThreatProfile, findThreatenedPieces,
    filter: typeof filterTurtle3AccidentalRepetition === "function" ? filterTurtle3AccidentalRepetition : null,
    counts: typeof getTurtle3RepetitionCounts === "function" ? getTurtle3RepetitionCounts : null };
  window.chooseTurtle3BotMove =`);
  assert.notEqual(inspected, source, "VM instrumentation anchor missing");
  vm.runInContext(inspected, sandbox, { filename: "bots/turtle3.js" });
  sandbox.seed = (initial) => {
    let state = initial >>> 0;
    sandbox.randomCalls = 0;
    sandbox.Math.random = () => {
      sandbox.randomCalls++;
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 4294967296;
    };
  };
  sandbox.bind = (game) => {
    const last = game.history({ verbose: true }).filter((move) => move.color === game.turn()).at(-1) || null;
    sandbox.Turtle3BotContext = { game, pieceValues: VALUES, oppositeColor: opposite, getLastBotMove: () => last };
  };
  return sandbox;
}

function candidate(game, san) {
  const move = game.moves({ verbose: true }).find((item) => item.san === san);
  assert.ok(move, `candidate ${san} must be legal at ${game.fen()}`);
  return move;
}

function afterMove(game, move, fn) {
  return unchanged(game, () => {
    assert.ok(game.move(move));
    try { return fn(); } finally { game.undo(); }
  });
}

function isRepetition(game, move) {
  return afterMove(game, move, () => game.in_threefold_repetition());
}

function choose(bot, game, seed = 1) {
  bot.bind(game);
  bot.seed(seed);
  const move = unchanged(game, () => bot.chooseTurtle3BotMove());
  assert.ok(move, "must return a move");
  assert.ok(game.moves({ verbose: true }).some((legal) => legal.from === move.from && legal.to === move.to &&
    legal.promotion === move.promotion), "selected move must be legal");
  return move;
}

function assertSafe(bot, game, move) {
  const color = game.turn();
  afterMove(game, move, () => {
    assert.equal(bot.testHelpers.sideHasMateInOne(game), false, "allows opponent mate in one");
    assert.equal(bot.testHelpers.findImportantPieceDangers(game, color).length, 0, "leaves an important piece in danger");
  });
}

const bot = loadBot(process.argv.includes("--baseline"));
let passed = 0;
let failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}: ${error.message}`); }
}

test("prompt winning fixture: Kg1 really draws; Ra2 is safe; all seeds avoid drawing", () => {
  const game = createGame(...WIN);
  bot.bind(game);
  assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, "w"), 5);
  assert.equal(isRepetition(game, candidate(game, "Kg1")), true);
  assertSafe(bot, game, candidate(game, "Ra2"));
  for (const seed of SEEDS) assert.equal(isRepetition(game, choose(bot, game, seed)), false);
});

test("prompt losing fixture: Kh7 really draws, material is -5, moves stay legal", () => {
  const game = createGame(...LOSE);
  bot.bind(game);
  assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, "b"), -5);
  assert.equal(isRepetition(game, candidate(game, "Kh7")), true);
  for (const seed of SEEDS) choose(bot, game, seed);
});

for (const [name, fixture, repeated] of [["white", ROOK_CHECKS, "Ra7+"], ["black", BLACK_CHECKS, "Rh2+"]]) {
  test(`REGRESSION ${name} +rook checking cycle: baseline draws, all seeds must escape safely`, () => {
    const game = createGame(...fixture);
    bot.bind(game);
    assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, game.turn()), 5);
    assert.equal(isRepetition(game, candidate(game, repeated)), true);
    for (const seed of SEEDS) {
      const move = choose(bot, game, seed);
      assert.equal(isRepetition(game, move), false, `seed ${seed} selected ${move.san}, third repetition`);
      assertSafe(bot, game, move);
    }
  });
}

test("same board without history: repeated checking move stays available", () => {
  const historical = createGame(...ROOK_CHECKS);
  const fresh = createGame(historical.fen());
  assert.equal(isRepetition(historical, candidate(historical, "Ra7+")), true);
  assert.equal(isRepetition(fresh, candidate(fresh, "Ra7+")), false);
  assert.equal(choose(bot, fresh).san, "Ra7+", "must not invent history from FEN clocks");
});

test("REGRESSION checked +3: keep Kh1 draw when all non-repeating escapes hang queen/rook", () => {
  const game = createGame(...DRAW_ESCAPE);
  bot.bind(game);
  assert.equal(game.in_check(), true);
  assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, "w"), 3);
  assert.deepEqual(game.moves().sort(), ["Kh1", "Qe2+", "Rb2"].sort());
  assert.equal(isRepetition(game, candidate(game, "Kh1")), true);
  for (const san of ["Qe2+", "Rb2"]) {
    afterMove(game, candidate(game, san), () => assert.ok(bot.testHelpers.findImportantPieceDangers(game, "w").length));
  }
  for (const seed of SEEDS) assert.equal(choose(bot, game, seed).san, "Kh1");
});

test("checked +6: escape repetition if a safe king move exists", () => {
  const game = createGame(...SAFE_ESCAPE);
  assert.equal(game.in_check(), true);
  assert.equal(isRepetition(game, candidate(game, "Kh1")), true);
  for (const seed of SEEDS) {
    const move = choose(bot, game, seed);
    assert.equal(isRepetition(game, move), false);
    assertSafe(bot, game, move);
  }
});

if (bot.testHelpers.filter) {
  test("losing and equal positions: a draw remains selectable through the shared filter", () => {
    for (const fixtureFen of [LOSE[0], "r7/7k/8/8/8/8/8/R5K1 w - - 0 1"]) {
      const game = createGame(fixtureFen, LOSE[1]);
      bot.bind(game);
      const balance = bot.testHelpers.getTurtle3MaterialBalance(game, "b");
      assert.ok(balance === -5 || balance === 0);
      const draw = candidate(game, "Kh7");
      const scored = [{ move: draw, score: 100 }, { move: candidate(game, "Kg5"), score: 0 }];
      const filtered = unchanged(game, () => bot.testHelpers.filter(scored, balance));
      assert.equal(filtered, scored, "must retain candidate list when not ahead");
      assert.equal(isRepetition(game, bot.testHelpers.chooseFromScored(filtered, "endgame", balance)), true);
    }
  });

  test("winning guard works with forced scores and retains a sole supplied draw candidate", () => {
    const game = createGame(...WIN);
    bot.bind(game);
    const draw = { move: candidate(game, "Kg1"), score: 100 };
    const safe = { move: candidate(game, "Ra2"), score: 0 };
    const filtered = unchanged(game, () => bot.testHelpers.filter([draw, safe], 5));
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0], safe);
    const onlyDraw = unchanged(game, () => bot.testHelpers.filter([draw], 5));
    assert.equal(onlyDraw.length, 1);
    assert.equal(onlyDraw[0], draw, "restricted candidate fallback must not become empty");
  });

  test("a legal mate remains available even with a real repetition alternative", () => {
    const game = createGame("8/R6k/8/6Q1/8/8/8/2B3K1 b - - 0 1", ROOK_CHECKS[1]);
    bot.bind(game);
    const mate = candidate(game, "Qh6#");
    afterMove(game, mate, () => assert.equal(game.in_checkmate(), true));
    const draw = candidate(game, "Ra7+");
    assert.equal(isRepetition(game, draw), true);
    const filtered = unchanged(game, () => bot.testHelpers.filter([
      { move: draw, score: 100 }, { move: mate, score: 0 }
    ], bot.testHelpers.getTurtle3MaterialBalance(game, "w")));
    assert.equal(filtered[0].move.san, "Qh6#");
    afterMove(game, choose(bot, game), () => assert.equal(game.in_checkmate(), true));
  });

  test("history keys agree with chess.js for every candidate, including rights and en-passant", () => {
    const fixtures = [ROOK_CHECKS,
      ["r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1", "Rh2 Ra7 Rh1 Ra8 Rh2 Ra7 Rh1 Ra8"],
      ["rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3", "Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8"]];
    for (const fixture of fixtures) {
      const game = createGame(...fixture);
      const counts = unchanged(game, () => bot.testHelpers.counts(game));
      for (const move of game.moves({ verbose: true })) {
        afterMove(game, move, () => {
          const key = game.fen().split(" ").slice(0, 4).join(" ");
          assert.equal((counts.get(key) || 0) >= 2, game.in_threefold_repetition(), `${move.san}: wrong repetition key`);
        });
      }
      const fresh = createGame(game.fen());
      const freshCounts = unchanged(fresh, () => bot.testHelpers.counts(fresh));
      assert.equal(freshCounts.size, 1);
      assert.equal(Array.from(freshCounts.values())[0], 1);
      if (fixture !== ROOK_CHECKS) {
        assert.equal(counts.get(game.fen().split(" ").slice(0, 4).join(" ")), 2,
          "initial identical board with different rights/ep must not count as a third occurrence");
      }
    }
  });

  test("history traversal restores state even if inspection throws", () => {
    const game = createGame(...ROOK_CHECKS);
    const originalFen = game.fen;
    const before = snapshot(game);
    let calls = 0;
    game.fen = () => {
      if (++calls === 3) throw new Error("injected read failure");
      return originalFen();
    };
    try { assert.throws(() => bot.testHelpers.counts(game), /injected read failure/); }
    finally { game.fen = originalFen; }
    assert.equal(snapshot(game), before);
  });
} else {
  console.log("NOTE local HEAD lacks the guard; helper-specific tests do not exist there.");
}

test("all candidate evaluations preserve castling rights, en-passant, clocks and history", () => {
  for (const sans of ["e4 a6 e5 d5", "e4 e5 Nf3 Nc6 Bc4 Bc5"]) {
    const game = createGame(null, sans);
    bot.bind(game);
    assert.ok(sans.includes("a6") ? game.fen().includes(" d6 ") : game.moves().includes("O-O"));
    for (const move of game.moves({ verbose: true })) {
      unchanged(game, () => bot.evaluateTurtle3Move(move));
      unchanged(game, () => bot.getTurtle3MoveIntent(move));
    }
    choose(bot, game);
  }
});

for (const [color, fen, capture] of [
  ["white", "7k/8/8/8/8/8/q7/R5K1 w - - 0 1", "Rxa2"],
  ["black", "r5k1/Q7/8/8/8/8/8/7K b - - 0 1", "Rxa7"]]) {
  test(`${color}: capture a hanging queen`, () => {
    const game = createGame(fen);
    assert.equal(choose(bot, game).san, capture);
  });
}

for (const [color, fen] of [
  ["white", "7k/8/8/8/8/3p4/4Q3/6K1 w - - 0 1"],
  ["black", "6k1/4q3/3P4/8/8/8/8/7K b - - 0 1"]]) {
  test(`${color}: save an attacked queen`, () => {
    const game = createGame(fen);
    bot.bind(game);
    assert.ok(bot.testHelpers.findImportantPieceDangers(game, game.turn()).length);
    assertSafe(bot, game, choose(bot, game));
  });
}

test("prevent Scholar mate in one using existing direct safety checks", () => {
  const game = createGame(null, "e4 e5 Nc3 Bc5 d3 Qh4");
  assert.equal(isRepetition(game, candidate(game, "g3")), false);
  afterMove(game, candidate(game, "a3"), () => assert.equal(bot.testHelpers.sideHasMateInOne(game), true));
  for (const seed of SEEDS) assertSafe(bot, game, choose(bot, game, seed));
});

test("opening book still develops both colors", () => {
  assert.equal(choose(bot, createGame(null, "e4 e5")).san, "Nf3");
  assert.equal(choose(bot, createGame(null, "e4 e5 Nf3")).san, "Nc6");
});

test("both colors can castle normally", () => {
  assert.equal(choose(bot, createGame(null, "e4 e5 Nf3 Nc6 Bc4 Bc5")).san, "O-O");
  assert.equal(choose(bot, createGame(null, "e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3")).san, "O-O");
});

test("development with an incidental double attack remains legal and selectable", () => {
  const game = createGame("1nb1kbnr/p1pppppp/8/1r1q4/8/8/PPPPPPPP/RNBQKBNR w KQ - 0 1");
  const move = candidate(game, "Nc3");
  assert.ok(SEEDS.map((seed) => choose(bot, game, seed).san).includes("Nc3"));
  afterMove(game, move, () => {
    assert.equal(bot.testHelpers.doesPieceAttackSquare(game, "c3", "d5"), true);
    assert.equal(bot.testHelpers.doesPieceAttackSquare(game, "c3", "b5"), true);
  });
});

test("mate in one is retained; no-legal-move position returns null", () => {
  const game = createGame("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1");
  const move = choose(bot, game);
  afterMove(game, move, () => assert.equal(game.in_checkmate(), true));
  const ended = new Chess("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1");
  bot.bind(ended);
  assert.equal(unchanged(ended, () => bot.chooseTurtle3BotMove()), null);
});

test("guard works when optional BeeVision is absent", () => {
  const withoutVision = loadBot(process.argv.includes("--baseline"), false);
  const game = createGame(...ROOK_CHECKS);
  assert.equal(isRepetition(game, choose(withoutVision, game)), false);
});

// R1F: real legal replies and measured exchanges, not SAN suffix assumptions.
function matingReplies(game) {
  return unchanged(game, () => game.moves({ verbose: true }).filter((move) => {
    assert.ok(game.move(move));
    try { return game.in_checkmate(); } finally { game.undo(); }
  }).map((move) => move.san));
}

function worstReplyBalance(game, color) {
  return unchanged(game, () => {
    const balances = game.moves({ verbose: true }).map((reply) => {
      assert.ok(game.move(reply));
      try { return bot.testHelpers.getTurtle3MaterialBalance(game, color); } finally { game.undo(); }
    });
    return Math.min(...balances);
  });
}

for (const [id, fen, badSan, matingSan, safeSan] of [
  ["C09", "4r2k/8/8/8/8/8/q4PPP/R5K1 w - - 0 1", "Rxa2", "Re1#", "Rf1"],
  ["C10", "r5k1/Q4ppp/8/8/8/8/8/4R2K b - - 0 1", "Rxa7", "Re8#", "Rf8"]
]) {
  test(`R1F ${id}: capture shortcut cannot override king safety`, () => {
    const game = createGame(fen);
    bot.bind(game);
    afterMove(game, candidate(game, badSan), () => assert.ok(matingReplies(game).includes(matingSan)));
    afterMove(game, candidate(game, safeSan), () => assert.deepEqual(matingReplies(game), []));
    const results = SEEDS.map((seed) => {
      const move = choose(bot, game, seed);
      afterMove(game, move, () => assert.deepEqual(matingReplies(game), [], `seed ${seed}: ${move.san} allows mate`));
      return `${seed}:${move.san}`;
    });
    console.log(`  ${id} ${results.join(" ")}; no legal mating reply`);
  });
}

for (const [name, sans, square, ignoredSan, captureSan, recaptureSan] of [
  ["black G03/G04", "d4 Nc6 d5", "c6", "Nf6", "dxc6", "bxc6"],
  ["white legal analogue", "Nc3 d5 Nb1 d4 Nc3 Nf6", "c3", "Nf3", "dxc3", "bxc3"]
]) {
  test(`R1F ${name}: two pawn defenders do not erase a pawn-for-knight loss`, () => {
    const game = createGame(null, sans);
    bot.bind(game);
    const color = game.turn();
    const before = bot.testHelpers.getTurtle3MaterialBalance(game, color);
    const profile = bot.testHelpers.getThreatProfile(game, { square, piece: game.get(square) }, color);
    assert.equal(profile.attackerCount, 1);
    assert.equal(profile.defenderCount, 2);
    assert.equal(profile.weakestAttackerValue, 1);
    assert.equal(profile.isActuallyInDanger, true, "pawn can win a knight despite both defenders");
    afterMove(game, candidate(game, ignoredSan), () => {
      const pawnCapture = candidate(game, captureSan);
      assert.equal(pawnCapture.captured, "n");
      afterMove(game, pawnCapture, () => afterMove(game, candidate(game, recaptureSan), () => {
        assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, color), before - 2);
      }));
    });
    const results = SEEDS.map((seed) => {
      const move = choose(bot, game, seed);
      assert.equal(move.from, square, `seed ${seed} left the knight behind: ${move.san}`);
      assertSafe(bot, game, move);
      afterMove(game, move, () => assert.ok(worstReplyBalance(game, color) >= before));
      return `${seed}:${move.san}`;
    });
    console.log(`  ${name} ${results.join(" ")}; no immediate material loss`);
  });
}

test("R1F equal-value defended attack is not a bad trade; real exchange is material-neutral", () => {
  const game = createGame("7k/8/4p3/3n4/8/2N5/1P1P4/6K1 w - - 0 1");
  bot.bind(game);
  const profile = bot.testHelpers.getThreatProfile(game, { square: "c3", piece: game.get("c3") }, "w");
  assert.equal(profile.isBadTrade, false);
  assert.equal(profile.isActuallyInDanger, false);
  const before = bot.testHelpers.getTurtle3MaterialBalance(game, "w");
  afterMove(game, candidate(game, "Nxd5"), () => afterMove(game, candidate(game, "exd5"), () => {
    assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, "w"), before);
  }));
});

test("R1F a king cannot capture a protected rook just because its configured value is zero", () => {
  const game = createGame("8/8/8/3k4/4R3/3P4/8/6K1 w - - 0 1");
  bot.bind(game);
  const profile = bot.testHelpers.getThreatProfile(game, { square: "e4", piece: game.get("e4") }, "w");
  assert.equal(profile.attackerCount, 1);
  assert.equal(profile.isActuallyInDanger, false);
  afterMove(game, candidate(game, "Kh1"), () => {
    assert.equal(game.moves({ verbose: true }).some((move) => move.from === "d5" && move.to === "e4"), false);
  });
});

test("R1F winning a hanging queen can compensate for a pawn-attacked knight", () => {
  const game = createGame("7k/q7/8/8/3p4/2N5/1P1P4/R5K1 w - - 0 1");
  bot.bind(game);
  const before = bot.testHelpers.getTurtle3MaterialBalance(game, "w");
  for (const seed of SEEDS) {
    const move = choose(bot, game, seed);
    assert.equal(move.captured, "q", "do not force a knight retreat instead of winning a queen");
    afterMove(game, move, () => {
      assert.deepEqual(matingReplies(game), []);
      afterMove(game, candidate(game, "dxc3"), () => {
        assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, "w"), before + 6);
      });
    });
  }
});

test("R1F mate takes priority over saving a pawn-attacked knight", () => {
  const game = createGame("7k/5Q2/6K1/8/3p4/2N5/1P1P4/8 w - - 0 1");
  bot.bind(game);
  assert.ok(bot.testHelpers.findThreatenedPieces(game, "w", ["n"]).length);
  for (const seed of SEEDS) afterMove(game, choose(bot, game, seed), () => assert.equal(game.in_checkmate(), true));
});

for (const [id, fixture, capture, recapture] of [
  ["C35", FAIR_EXCHANGE, "Rxa2", "Bxa2"], ["C36", FAIR_EXCHANGE_BLACK, "Rxa7", "Bxa7"]
]) {
  test(`R1F ${id}: preserve +3 through a fair exchange instead of threefold`, () => {
    const game = createGame(...fixture);
    bot.bind(game);
    const color = game.turn();
    const before = bot.testHelpers.getTurtle3MaterialBalance(game, color);
    assert.equal(before, 3);
    afterMove(game, candidate(game, capture), () => {
      assert.deepEqual(matingReplies(game), []);
      assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, color), before + 5);
      afterMove(game, candidate(game, recapture), () => assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, color), before));
      assert.ok(worstReplyBalance(game, color) >= before);
    });
    const results = SEEDS.map((seed) => {
      const move = choose(bot, game, seed);
      assert.equal(isRepetition(game, move), false, `seed ${seed}: ${move.san} draws unnecessarily`);
      afterMove(game, move, () => {
        assert.deepEqual(matingReplies(game), []);
        assert.ok(worstReplyBalance(game, color) >= before);
      });
      return `${seed}:${move.san}`;
    });
    console.log(`  ${id} ${results.join(" ")}; ${capture} ${recapture} keeps material +3`);
  });
}

test("R1F a queen-for-rook loss is not a safe escape from repetition", () => {
  const game = createGame("Q1b1R3/8/1bN5/8/8/1b3k2/r7/7K b - - 0 1", DRAW_ESCAPE[1]);
  bot.bind(game);
  const before = bot.testHelpers.getTurtle3MaterialBalance(game, "w");
  assert.equal(before, 3);
  afterMove(game, candidate(game, "Qxa2"), () => afterMove(game, candidate(game, "Bxa2"), () => {
    assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, "w"), before - 4);
  }));
  for (const seed of SEEDS) assert.equal(isRepetition(game, choose(bot, game, seed)), true);
});

test("R1F an equal rook capture with a promoting recapture is still unsafe", () => {
  const game = createGame("1Rb1Q3/8/2N5/2b5/b6P/5k2/p6K/1r6 b - - 0 1", "Rb2+ Kh1 Rb1+ Kh2 Rb2+ Kh1 Rb1+");
  bot.bind(game);
  const before = bot.testHelpers.getTurtle3MaterialBalance(game, "w");
  assert.equal(before, 3);
  afterMove(game, candidate(game, "Rxb1"), () => afterMove(game, candidate(game, "axb1=Q+"), () => {
    assert.equal(bot.testHelpers.getTurtle3MaterialBalance(game, "w"), before - 8);
  }));
  for (const seed of SEEDS) assert.equal(isRepetition(game, choose(bot, game, seed)), true);
});

test("R1F check response: reject checking-piece capture allowing mate if a safe king capture exists", () => {
  const game = createGame("k3r2R/8/8/8/8/8/6Pq/7K w - - 0 1");
  assert.equal(game.in_check(), true);
  assert.deepEqual(game.moves().sort(), ["Kxh2", "Rxh2"].sort());
  afterMove(game, candidate(game, "Rxh2"), () => assert.ok(matingReplies(game).includes("Re1#")));
  afterMove(game, candidate(game, "Kxh2"), () => assert.deepEqual(matingReplies(game), []));
  for (const seed of SEEDS) assert.equal(choose(bot, game, seed).san, "Kxh2");
});

test("R1F forced mate in one on every legal continuation still returns a legal move", () => {
  const game = createGame("k3r2R/2b5/8/8/8/8/6Pq/7K w - - 0 1");
  assert.deepEqual(game.moves(), ["Rxh2"]);
  for (const move of game.moves({ verbose: true })) afterMove(game, move, () => assert.ok(matingReplies(game).length));
  for (const seed of SEEDS) assert.equal(choose(bot, game, seed).san, "Rxh2");
  console.log("  forced case: Rxh2 Re1#; no safe legal alternative exists");
});

test("R1F a terminal 50-move draw has no opponent turn on which to mate", () => {
  const game = createGame("4r2k/8/8/8/8/8/2q2PPP/R5K1 w - - 99 1");
  bot.bind(game);
  const move = candidate(game, "Ra3");
  const safety = {};
  unchanged(game, () => bot.evaluateTurtle3Move(move, safety));
  afterMove(game, move, () => {
    assert.equal(game.in_draw(), true);
    assert.ok(matingReplies(game).includes("Re1#"), "legal-move API alone ignores the draw termination");
  });
  if (Object.hasOwn(safety, "allowsMateInOne")) assert.equal(safety.allowsMateInOne, false);
  const selected = choose(bot, game);
  afterMove(game, selected, () => assert.ok(game.in_draw() || !matingReplies(game).length));
});

test("R1F both colors promote legally and stalemate still returns null", () => {
  for (const fen of ["7k/4P3/8/8/8/8/8/6K1 w - - 0 1", "6k1/8/8/8/8/8/4p3/7K b - - 0 1"]) {
    const game = createGame(fen);
    for (const seed of SEEDS) {
      const move = choose(bot, game, seed);
      assert.ok(move.promotion);
      afterMove(game, move, () => assert.equal(game.get(move.to).type, move.promotion));
    }
  }
  const stalemate = new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  bot.bind(stalemate);
  assert.equal(unchanged(stalemate, () => bot.chooseTurtle3BotMove()), null);
});

test("R1F seeds control the actual candidate RNG and reproduce the same decision", () => {
  const game = createGame(null, "e4 e5 Bc4 Nc6");
  const decisions = SEEDS.map((seed) => {
    const first = choose(bot, game, seed).san;
    assert.ok(bot.randomCalls > 0);
    assert.equal(choose(bot, game, seed).san, first);
    return first;
  });
  assert.ok(new Set(decisions).size > 1);
});

console.log(`\nSummary: ${passed} passed, ${failed} failed (${SEEDS.length} deterministic seeds per repetition case)`);
if (failed) process.exitCode = 1;

if (process.argv.includes("--compare")) {
  const baseline = loadBot(true);
  const working = loadBot();
  console.log("\nBEFORE / AFTER (local HEAD / working tree, seed 1)");
  for (const [name, fixture] of [["prompt winning (control)", WIN], ["prompt losing (control)", LOSE],
    ["white checking cycle", ROOK_CHECKS], ["black checking cycle", BLACK_CHECKS], ["checked +3 draw fallback", DRAW_ESCAPE]]) {
    const game = createGame(...fixture);
    const before = choose(baseline, game);
    const after = choose(working, game);
    console.log(JSON.stringify({ name, fen: fixture[0], sans: fixture[1], currentFen: game.fen(),
      before: before.san, beforeDraw: isRepetition(game, before), after: after.san, afterDraw: isRepetition(game, after) }));
  }
  console.log("\nTIMING: same Node process; alternate order; 3 warmups + 15 measured decisions per version/position");
  const positions = [
    ["opening", [null, "e4 e5 Nf3 Nc6 Bc4 Bc5"]],
    ["middlegame", ["r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 20", ""]],
    ["endgame with real repetition", ROOK_CHECKS]
  ];
  let totalBefore = 0;
  let totalAfter = 0;
  for (const [name, fixture] of positions) {
    const games = [createGame(...fixture), createGame(...fixture)];
    const bots = [baseline, working];
    const times = [[], []];
    for (let round = -3; round < 15; round++) {
      for (const index of (round % 2 ? [1, 0] : [0, 1])) {
        const target = bots[index];
        const game = games[index];
        target.bind(game);
        target.seed(SEEDS[(round + 3) % SEEDS.length]);
        const before = snapshot(game);
        const start = performance.now();
        const move = target.chooseTurtle3BotMove();
        const elapsed = performance.now() - start;
        assert.ok(move);
        assert.equal(snapshot(game), before);
        if (round >= 0) times[index].push(elapsed);
      }
    }
    const stats = times.map((list) => ({ meanMs: list.reduce((a, b) => a + b, 0) / list.length,
      medianMs: [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)], maxMs: Math.max(...list) }));
    totalBefore += stats[0].meanMs;
    totalAfter += stats[1].meanMs;
    console.log(JSON.stringify({ name, before: stats[0], after: stats[1], meanChangePercent: (stats[1].meanMs / stats[0].meanMs - 1) * 100 }));
  }
  console.log(JSON.stringify({ equalPositionWeightMeanMs: { before: totalBefore / positions.length, after: totalAfter / positions.length },
    changePercent: (totalAfter / totalBefore - 1) * 100, note: "Local Node timing; not a browser/phone or Elo measurement." }));
}
