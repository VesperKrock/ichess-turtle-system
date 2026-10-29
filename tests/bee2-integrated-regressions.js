#!/usr/bin/env node
"use strict";

// --baseline retains historical B0; --source-file loads a preserved uncommitted baseline.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");
const { performance } = require("node:perf_hooks");
const ROOT = path.resolve(__dirname, "..");
const { Chess } = require(path.join(ROOT, "chess.js"));
const BASE = "14aaba6761c4eba6897e9179ec056504c1914791";
const SEEDS = [1, 2026, 424242, 305419896, 2882400001];
const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const baseline = process.argv.includes("--baseline");
const sourceFile = (process.argv.find(arg => arg.startsWith("--source-file=")) || "").slice(14);

function snapshot(g) {
  return JSON.stringify({ fen: g.fen(), history: g.history({ verbose: true }), pgn: g.pgn(),
    turn: g.turn(), moves: g.moves().sort(), over: g.game_over(), draw: g.in_draw() });
}
function unchanged(g, fn) {
  const before = snapshot(g);
  try { return fn(); } finally { assert.equal(snapshot(g), before, "FEN/history/PGN/turn/rights/ep/counters mutated"); }
}
function game(fen, history = "") {
  const g = fen ? new Chess(fen) : new Chess();
  if (fen) assert.equal(g.fen(), fen, "exact initial FEN");
  g.fixtureInitialFen = g.fen();
  for (const san of history.split(/\s+/).filter(Boolean)) {
    assert.equal(g.game_over(), false, "history ended before " + san);
    const m = g.move(san);
    assert.ok(m, "illegal fixture " + san);
    assert.equal(m.san, san, "exact check/mate suffix");
  }
  return g;
}
function candidate(g, san) {
  const m = g.moves({ verbose: true }).find(m => m.san === san);
  assert.ok(m, "missing legal " + san);
  return m;
}
function after(g, move, fn) {
  return unchanged(g, () => {
    assert.ok(g.move(move));
    try { return fn(); } finally { g.undo(); }
  });
}
function material(g, color) {
  return g.board().flat().filter(Boolean).reduce((n, p) => n + (p.color === color ? 1 : -1) * VALUES[p.type], 0);
}
function mirror(fen) {
  const a = fen.split(" ");
  a[0] = a[0].split("/").reverse().join("/").replace(/[a-z]/gi,
    p => p === p.toLowerCase() ? p.toUpperCase() : p.toLowerCase());
  a[1] = a[1] === "w" ? "b" : "w";
  a[2] = a[2] === "-" ? "-" : "KQkq".split("").filter(c =>
    a[2].includes(c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase())).join("");
  if (a[3] !== "-") a[3] = a[3][0] + (9 - Number(a[3][1]));
  return a.join(" ");
}
const mirrorHistory = h => h.replace(/[1-8]/g, n => String(9 - Number(n)));

function loadBot({ kind = "bee2", original = baseline, disable = "", trace = true, tacticalFlag = false } = {}) {
  const b = { console, Chess, Date, performance, Math: Object.create(Math) };
  b.window = b; b.self = b; b.globalThis = b;
  vm.createContext(b);
  for (const file of ["bee-vision.js", "bee1.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, "bots", file), "utf8"), b, { filename: file });
  }
  if (kind === "bee2") {
    let source = original ? execFileSync("git", ["show", BASE + ":bots/bee2.js"], { cwd: ROOT, encoding: "utf8" }) :
      fs.readFileSync(sourceFile || path.join(ROOT, "bots/bee2.js"), "utf8");
    if (tacticalFlag) source = source.replace("const ENABLE_BEE2_FINAL_TACTICAL_SCORING = false;",
      "const ENABLE_BEE2_FINAL_TACTICAL_SCORING = true;");
    if (disable === "quietPromotionGuard") {
      const changed = source.replace("if (!reply.captured && !reply.promotion) { continue; }",
        "if (!reply.captured) { continue; }");
      assert.notEqual(changed, source, "missing quiet promotion guard"); source = changed;
    } else if (disable) {
      const changed = source.replace(new RegExp("  function " + disable + "\\([^]*?(?=  function )"),
        "  function " + disable + "(){ return 0; }\n\n");
      assert.notEqual(changed, source, "missing ablation anchor " + disable);
      source = changed;
    }
    if (trace) {
      const start = source.indexOf("  function chooseBee2Move(");
      const end = source.indexOf("  function classifyMaterialAdvantage(", start);
      assert.ok(start >= 0 && end > start);
      let root = source.slice(start, end);
      for (const [name, branch] of [["immediateMateMove", "mate"], ["checkResponseMove", "check"],
        ["mateDefenseMove", "mate-defense"], ["directRecaptureMove", "recapture"], ["recoveryMove", "recovery"],
        ["strictRuyMove", "ruy"], ["unitStewardshipMove", "unit"], ["pawnDefenseMove", "pawn"],
        ["openingMove", "opening"], ["advantageMove", "advantage"], ["endgameMove", "endgame"],
        ["verifiedTactic", "verified-tactic"]]) {
        root = root.replace("return " + name + ";", "return (window.branch=" + JSON.stringify(branch) + "," + name + ");");
      }
      root = root.replaceAll("return chooseLeastBadLegalBee2Move(game, botColor, legalMoves);",
        "return (window.branch='fallback',chooseLeastBadLegalBee2Move(game, botColor, legalMoves));")
        .replace("return scoredMoves[0].move;", "return (window.branch='score',scoredMoves[0].move);")
        .replace("return allScoredMoves[0].move;", "return (window.branch='score-low',allScoredMoves[0].move);");
      source = source.slice(0, start) + root + source.slice(end);
    }
    vm.runInContext(source, b, { filename: "bots/bee2.js" });
  }
  b.seed = seed => {
    let state = seed >>> 0;
    b.randomCalls = 0;
    b.Math.random = () => {
      b.randomCalls++; state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      return (state >>> 0) / 4294967296;
    };
  };
  b.select = g => {
    b.Bee1BotContext = { game: g }; b.branch = "";
    return kind === "bee2" ? b.Bee2Bot.chooseBee2Move(g, g.turn()) : b.Bee1Bot.chooseBee1Move();
  };
  b.seed(1);
  return b;
}
if (process.argv.includes("--pilot")) { runPilot(); process.exit(0); }
if (process.argv.includes("--bench")) { runBench(); process.exit(0); }
const bot = loadBot();
function choose(g, b = bot) {
  const move = unchanged(g, () => b.select(g));
  if (!g.game_over()) {
    assert.ok(move, "null in a live game");
    assert.ok(g.moves({ verbose: true }).some(m => m.from === move.from && m.to === move.to &&
      m.promotion === move.promotion), "illegal selected move");
  }
  return move;
}
function safe(g, m) {
  after(g, m, () => {
    if (!g.game_over()) assert.equal(g.moves({ verbose: true }).some(r => r.san.includes("#")), false, "allows mate in one");
  });
}
function allSeeds(g, verify) {
  const rows = []; let failure;
  for (const seed of SEEDS) {
    bot.seed(seed);
    const move = choose(g);
    rows.push({ seed, san: move && move.san, branch: bot.branch, rng: bot.randomCalls });
    try { verify(move); } catch (e) { failure = failure || e; }
  }
  const record = { initialFen: g.fixtureInitialFen, fen: g.fen(), history: g.history(), choices: rows };
  if (process.argv.includes("--audit")) {
    const b1 = loadBot({ kind: "bee1" }); b1.seed(1);
    const m = choose(g, b1); record.bee1 = m && m.san;
  }
  console.log("CASE " + JSON.stringify(record));
  if (failure) throw failure;
}
function exchange(g, san) {
  return unchanged(g, () => bot.Bee2Bot.evaluateBee2SimpleExchangeAfterMove(g, candidate(g, san), g.turn()));
}

let passed = 0, failed = 0;
function test(name, fn) {
  const filter = process.argv.find(arg => arg.startsWith("--filter="));
  if (filter && !name.includes(filter.slice(9))) return;
  try { fn(); passed++; console.log("PASS " + name); }
  catch (e) { failed++; console.error("FAIL " + name + ": " + e.message); }
}

for (const black of [false, true]) {
  const side = black ? "B" : "W", orient = f => black ? mirror(f) : f, hist = h => black ? mirrorHistory(h) : h;
  test("MATE-" + side, () => {
    const g = game(orient("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1"));
    allSeeds(g, m => after(g, m, () => assert.equal(g.in_checkmate(), true)));
  });
  test("KING-SAFETY-" + side, () => {
    const g = game(orient("4r2k/8/8/8/8/8/q4PPP/R5K1 w - - 0 1"));
    allSeeds(g, m => safe(g, m));
  });
  test("FREE-QUEEN-" + side, () => {
    const g = game(orient("7k/8/8/8/8/8/q7/R5K1 w - - 0 1"));
    allSeeds(g, m => { assert.equal(m.captured, "q"); safe(g, m); });
  });
  test("CHECK-CAPTURE-" + side, () => {
    const g = game(orient("k3r2R/8/8/8/8/8/6Pq/7K w - - 0 1"));
    allSeeds(g, m => { assert.equal(m.san, hist("Kxh2")); safe(g, m); });
  });
  test("FORCED-LOSS-" + side, () => {
    const g = game(orient("k3r2R/2b5/8/8/8/8/6Pq/7K w - - 0 1"));
    assert.deepEqual(g.moves(), [hist("Rxh2")]);
    allSeeds(g, m => assert.equal(m.san, hist("Rxh2")));
  });
  test("PHANTOM-PAWN-" + side, () => {
    const fen = orient("7k/8/8/3p1p2/8/8/4PN2/6K1 w - - 0 1"), g = game(fen), before = material(g, g.turn());
    const proof = game(fen, hist("e4 dxe4 Nxe4 fxe4"));
    assert.equal(material(proof, g.turn()), before - 320);
    assert.equal(exchange(g, hist("e4")).safe, false);
    allSeeds(g, m => { assert.notEqual(m.san, hist("e4")); safe(g, m); });
  });
  test("PHANTOM-BISHOP-" + side, () => {
    const fen = orient("3q3k/8/2b5/3p4/2B5/5Q2/8/6K1 w - - 0 1"), g = game(fen), before = material(g, g.turn());
    assert.equal(material(game(fen, hist("Bxd5 Bxd5 Qxd5 Qxd5")), g.turn()), before - 800);
    assert.equal(exchange(g, hist("Bxd5")).safe, false);
    allSeeds(g, m => { assert.notEqual(m.san, hist("Bxd5")); safe(g, m); });
  });
  test("PASSED-PAWN-PURPOSE-" + side, () => {
    const g = game(orient("7k/8/P7/8/8/8/8/R5K1 w - - 0 1")), san = hist("a7");
    const candidates = unchanged(g, () => bot.Bee2Bot.getBee2CandidateMoves(g, g.turn()));
    assert.ok(candidates.some(m => m.san === san), "safe passer discarded as purposeless");
    allSeeds(g, m => { assert.equal(m.san, san); safe(g, m); });
  });
  test("UNSAFE-PASSER-" + side, () => {
    const g = game(orient("8/1k6/8/P7/8/8/8/6KR w - - 0 1"));
    allSeeds(g, m => { assert.notEqual(m.san, hist("a6+")); safe(g, m); });
  });
  test("COMPENSATED-PAWN-" + side, () => {
    const fen = orient("7k/p7/2b2n2/8/2BP4/4N3/P7/6K1 w - - 0 1"), g = game(fen), before = material(g, g.turn());
    for (const [line, gain] of [["d5 Bxd5 Nxd5 Nxd5 Bxd5", 230], ["d5 Nxd5 Bxd5 Bxd5 Nxd5", 220]]) {
      assert.equal(material(game(fen, hist(line)), g.turn()), before + gain);
    }
    assert.equal(exchange(g, hist("d5")).safe, true);
    assert.equal(unchanged(g, () => bot.Bee2Bot.rejectMoveIfViolatesLowerLevels(g, candidate(g, hist("d5")), g.turn())), false);
    allSeeds(g, m => safe(g, m));
  });
  test("WINNING-REPETITION-" + side, () => {
    const g = game(orient("8/R6k/8/8/8/8/8/6K1 b - - 0 1"), hist("Kh8 Ra8+ Kh7 Ra7+ Kh8 Ra8+ Kh7"));
    after(g, candidate(g, hist("Ra7+")), () => assert.equal(g.in_threefold_repetition(), true));
    allSeeds(g, m => { after(g, m, () => assert.equal(g.in_draw(), false)); safe(g, m); });
    const fresh = game(g.fen());
    after(fresh, candidate(fresh, hist("Ra7+")), () => assert.equal(fresh.in_threefold_repetition(), false));
  });
  test("SAVING-REPETITION-" + side, () => {
    const g = game(orient("8/7k/8/8/8/8/8/R5K1 w - - 0 1"), hist("Kf1 Kh6 Kg1 Kh7 Kf1 Kh6 Kg1"));
    assert.ok(material(g, g.turn()) < 0);
    allSeeds(g, m => after(g, m, () => assert.equal(g.in_draw(), true)));
  });
  test("FORCED-DRAW-WHILE-AHEAD-" + side, () => {
    const g = game(orient("1Rb1Q3/b7/8/8/8/5k2/r7/7K b - - 0 1"), hist("Ra1+ Kh2 Ra2+ Kh1 Ra1+ Kh2 Ra2+"));
    allSeeds(g, m => after(g, m, () => assert.equal(g.in_draw(), true)));
  });
  test("FAIR-EXCHANGE-IN-CHECK-" + side, () => {
    const g = game(orient("R1b1Q3/8/1bN5/8/8/1b3k2/r7/7K b - - 0 1"), hist("Ra1+ Kh2 Ra2+ Kh1 Ra1+ Kh2 Ra2+"));
    allSeeds(g, m => { assert.equal(m.san, hist("Rxa2")); safe(g, m); });
  });
  test("STALEMATE-PROMOTION-" + side, () => {
    const g = game(orient("k7/2P5/2K5/8/8/8/8/8 b - - 0 1"), hist("Ka7"));
    after(g, candidate(g, hist("c8=Q")), () => assert.equal(g.in_stalemate(), true));
    allSeeds(g, m => { assert.equal(m.promotion, "r"); after(g, m, () => assert.equal(g.in_draw(), false)); });
  });
  test("QUEEN-PROMOTION-" + side, () => {
    const g = game(orient("7k/P7/8/8/8/8/8/6K1 w - - 0 1"));
    allSeeds(g, m => { assert.equal(m.promotion, "q"); safe(g, m); });
  });
  test("KNIGHT-MATE-PROMOTION-" + side, () => {
    const g = game(orient("8/4Pk2/7K/8/2B5/8/2B5/4R3 b - - 0 1"), hist("Kf6"));
    allSeeds(g, m => { assert.equal(m.promotion, "n"); after(g, m, () => assert.equal(g.in_checkmate(), true)); });
  });
  test("BAITED-ROOK-" + side, () => {
    const g = game(orient("1b5k/r7/8/8/8/8/8/6QK w - - 0 1"));
    allSeeds(g, m => { assert.notEqual(m.san, hist("Qxa7")); safe(g, m); });
  });
  for (const [kind, fen, san] of [
    ["FORK", "8/4k3/5q2/8/8/b1N5/1P1P4/R5K1 w - - 0 1", "Nd5+"],
    ["PIN", "4k3/4q2p/8/8/n7/8/7P/R4K2 w - - 0 1", "Re1"],
    ["SKEWER", "4q3/4k2p/8/8/8/b7/7P/R4K2 w - - 0 1", "Re1+"]
  ]) test("TACTIC-ROOT-" + kind + "-" + side, () => {
    const g = game(orient(fen));
    allSeeds(g, m => { assert.equal(m.san, hist(san)); safe(g, m); });
  });
  test("FREE-ROOK-" + side, () => {
    const g = game(orient("7k/8/8/8/8/8/r7/Q5K1 w - - 0 1"));
    allSeeds(g, m => { assert.equal(m.captured, "r"); safe(g, m); });
  });
  test("PAWN-ATTACKED-KNIGHT-HISTORY-" + side, () => {
    const g = game(orient("7k/8/3p4/8/2N5/1PP5/3P4/6K1 b - - 0 1"), hist("d5"));
    const before = material(g, g.turn());
    allSeeds(g, m => after(g, m, () => {
      for (const reply of g.moves({ verbose: true }).filter(r => r.captured === "n")) {
        after(g, reply, () => assert.ok(material(g, black ? "b" : "w") >= before, "knight lost to pawn"));
      }
    }));
  });
  test("SAFE-CENTRAL-PAWN-" + side, () => {
    const g = game(orient("7k/8/8/3p4/8/8/4PN2/6K1 w - - 0 1"));
    assert.equal(exchange(g, hist("e4")).safe, true);
    allSeeds(g, m => safe(g, m));
  });
  test("EN-PASSANT-EXCHANGE-" + side, () => {
    for (const [fen, expected] of [["7k/8/8/8/3p4/8/4P3/6K1 w - - 0 1", false],
      ["7k/8/8/8/3p4/8/4PK2/8 w - - 0 1", true]]) {
      const g = game(orient(fen));
      assert.equal(exchange(g, hist("e4")).safe, expected);
      allSeeds(g, m => { if (!expected) assert.notEqual(m.san, hist("e4")); safe(g, m); });
    }
  });
  test("ORDINARY-CHECK-IS-NOT-SKEWER-" + side, () => {
    const g = game(orient("7k/8/2b5/8/8/8/P7/R5K1 w - - 0 1"));
    assert.equal(unchanged(g, () => bot.Bee2Bot.rejectMoveIfViolatesLowerLevels(g, candidate(g, hist("Kf1")), g.turn())), false);
    allSeeds(g, m => safe(g, m));
  });
  test("REAL-KING-ROOK-SKEWER-" + side, () => {
    const g = game(orient("7k/8/P1b5/8/8/3KP3/P3R2P/8 w - - 0 1"));
    assert.equal(unchanged(g, () => bot.Bee2Bot.rejectMoveIfViolatesLowerLevels(g, candidate(g, hist("a7")), g.turn())), true);
    allSeeds(g, m => { assert.notEqual(m.san, hist("a7")); safe(g, m); });
  });
  for (const [kind, fen, bad] of [
    ["FORK", "8/4k3/2p2q2/8/8/b1N5/1P1P4/R5K1 w - - 0 1", "Nd5+"],
    ["PIN", "4k3/4q2p/8/8/n7/8/7P/R5K1 w - - 0 1", "Re1"],
    ["SKEWER", "8/4k2p/8/8/8/b7/7P/R4K2 w - - 0 1", "Re1+"]
  ]) test("TACTIC-NEGATIVE-" + kind + "-" + side, () => {
    const g = game(orient(fen));
    allSeeds(g, m => { assert.notEqual(m.san, hist(bad)); safe(g, m); });
  });
  test("RUY-CANNOT-OVERRIDE-FREE-QUEEN-" + side, () => {
    const g = game(orient("r1bqkbnr/pppp1ppp/Q1n5/1B2p3/4P3/5N2/PPPP1PPP/RNB1K2R b KQkq - 3 3"));
    allSeeds(g, m => { assert.equal(m.captured, "q"); safe(g, m); });
  });
  test("CHECK-AVOIDS-UNNECESSARY-DRAW-" + side, () => {
    const g = game(orient("1Rb1Q3/8/8/8/5k2/8/r7/7K b - - 0 1"), hist("Ra1+ Kh2 Ra2+ Kh1 Ra1+ Kh2 Ra2+"));
    allSeeds(g, m => { after(g, m, () => assert.equal(g.in_draw(), false)); safe(g, m); });
  });
  for (const [id, fen] of [
    ["C", "7k/8/P7/8/8/3R4/2p5/6K1 w - - 0 1"],
    ["D", "7k/8/1P6/8/8/4R3/3p4/6K1 w - - 0 1"]
  ]) test("QUIET-PROMOTION-DEFENSE-" + id + "-" + side, () => {
    const g = game(orient(fen)), color = g.turn(), before = material(g, color);
    allSeeds(g, m => after(g, m, () => {
      for (const reply of g.moves({ verbose: true }).filter(r => r.promotion)) after(g, reply, () => {
        let best = material(g, color);
        for (const recapture of g.moves({ verbose: true }).filter(r => r.captured)) {
          best = Math.max(best, after(g, recapture, () => material(g, color)));
        }
        assert.ok(best >= before - 40, "unanswered enemy promotion despite safe defense");
      });
    }));
  });
  test("KING-ACTIVITY-" + side, () => {
    for (const fen of ["7k/p7/8/8/8/8/P7/6K1 w - - 0 1", "7k/p7/8/8/8/7K/P7/8 w - - 0 1"]) {
      const g = game(orient(fen));
      allSeeds(g, m => { assert.equal(m.piece, "k"); safe(g, m); });
      if (!baseline) {
        const off = loadBot({ disable: "evaluateKingCentralization" });
        // Activation is useful planning evidence, not a proof of a forced win.
        assert.notEqual(choose(g).san, choose(g, off).san);
      }
    }
  });
  test("ALL-MATERIAL-CHOICES-LOSE-PRESERVE-QUEEN-" + side, () => {
    const initial = "e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 Nf6 O-O d6 d3 O-O Bg5 Be6 Bb3 Bxb3 cxb3 d5 exd5";
    const start = new Chess().fen();
    for (const g of [game(orient(start), hist(initial)),
      game(orient("3q3k/8/2n2n2/3Pp1B1/8/5N2/8/6K1 b - - 0 1"))]) {
      const color = g.turn(), before = material(g, color);
      allSeeds(g, m => {
        safe(g, m);
        after(g, m, () => {
          // A known available Knight retreat only concedes one pawn.
          // Queen exposure after Nxd5 instead costs 470 cp in the real replay.
          for (const reply of g.moves({ verbose: true }).filter(r => r.captured)) after(g, reply, () => {
            let recovered = material(g, color);
            for (const recap of g.moves({ verbose: true }).filter(r => r.captured && r.to === reply.to)) {
              recovered = Math.max(recovered, after(g, recap, () => material(g, color)));
            }
            assert.ok(recovered >= before - 100, "avoidable larger material loss in all-rejected fallback");
          });
        });
      });
    }
  });
  test("CHEAP-CAPTURE-API-EQUIVALENCE-" + side, () => {
    const fixtures = [
      [null, "e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 Nf6 O-O d6 d3 O-O Bg5 Be6 Bb3 Bxb3 cxb3 d5 exd5 Na5 Nxe5 a6 Qf3"],
      ["7k/8/8/3p1p2/8/8/4PN2/6K1 w - - 0 1", ""],
      ["4k3/4q2p/8/8/n7/8/7P/R4K2 w - - 0 1", ""],
      ["k3r2R/8/8/8/8/8/6Pq/7K w - - 0 1", ""],
      ["7k/8/8/8/3p4/8/4PK2/8 w - - 0 1", "e4"],
      ["r6k/1P6/8/8/8/8/8/6K1 w - - 0 1", ""],
      ["7k/8/8/8/8/8/p7/1R4K1 b - - 0 1", ""]
    ];
    for (const [fen, history] of fixtures) {
      const g = game(orient(fen || new Chess().fen()), hist(history));
      const legal = g.moves({ verbose: true });
      unchanged(g, () => {
        for (const file of "abcdefgh") for (const rank of "12345678") {
          const square = file + rank;
          const expected = legal.filter(m => m.captured && m.to === square)
            .sort((a, b) => VALUES[a.piece] - VALUES[b.piece])[0] || null;
          const actual = bot.Bee2Bot.getCheapestCaptureToSquare(g, square);
          assert.equal(actual && actual.san, expected && expected.san, "capture ordering/legality on " + square);
        }
      });
    }
  });
}

const R2_WHITE_GAME = "e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 Nf6 O-O d6 d3 O-O Be3 Bd7 Bxc5 dxc5 Rb1 Qe7 a3 Be6 Bxe6 fxe6 a4 Nd7 Ra1 a6 Ra2 h6 Ra1 a5 Ra2 h5 Ra1 g6 Ra2 Nb6 Ra1 Nd7 Ra2 Nb6 Ra1 Nd7";
const R2_BLACK_GAME = "c4 e5 e4 Nf6 Nc3 Bc5 Nf3 Nc6 d3 O-O Be3 Bxe3 fxe3 d6 Be2 Be6 O-O a5 Nd2 Ra6 Na4 Ra7 b3 Ra6 a3 Ra7 g3 Ra6 h4 Ra7 Bf3 Ra6 Be2 Ra7 Bf3 Ra6 Be2 Ra7";
for (const black of [false, true]) {
  const side = black ? "B" : "W", orient = f => black ? mirror(f) : f, hist = h => black ? mirrorHistory(h) : h;
  for (const [id, history, ply, allowed] of [
    ["WHITE14", R2_WHITE_GAME, 26, ["Qe1", "Qe2", "Re1", "a5", "b3"]],
    ["WHITE18", R2_WHITE_GAME, 34, ["Nb5"]],
    ["BLACK12", R2_BLACK_GAME, 23, ["b6"]],
    ["BLACK16", R2_BLACK_GAME, 31, ["Bh3"]]
  ]) test("R2-QUIET-" + id + "-" + side, () => {
    const g = game(orient(new Chess().fen()), hist(history.split(" ").slice(0, ply).join(" ")));
    allSeeds(g, m => { assert.ok(allowed.map(hist).includes(m.san), "missed quiet progress: " + m.san); safe(g, m); });
    if (!baseline && !sourceFile) {
      const off = loadBot({ disable: "rankBee2QuietPlans" });
      const m = choose(g, off);
      if (id === "WHITE14" && black) {
        assert.equal(m.san, "a4", "this mirror was already purposeful in R1; do not manufacture a failure");
      } else {
        assert.equal(m.piece, "r", "isolated ablation must recover the original rook tie");
        assert.equal(m.from[0], m.to[0]);
      }
    }
  });
  test("R2-INDEPENDENT-QUIET-PLAN-" + side, () => {
    const fen = orient("r4rk1/1ppnq1pp/p1n1p3/2p1p3/P3P3/1PNP1N2/1P3PPP/2RQ1RK1 w - - 0 14");
    const g = game(fen, hist("Kh1 Kh8 Kg1 h6 Kh1 Kg8 Kg1 h5 Kh1 Kh8 Kg1 g6"));
    allSeeds(g, m => {
      assert.ok(["Qe1", "Qe2", "Re1", "a5"].map(hist).includes(m.san), "independent closed-file shuffle: " + m.san);
      safe(g, m);
    });
  });
  test("R2-QUIET-DEFENSE-MUST-STAY-AVAILABLE-" + side, () => {
    const g = game(orient("r4rk1/1ppnq1pp/p1n1p3/2p1p3/P3P3/3P1N2/R1P1NPPP/2bQ1RK1 w - - 0 14"), hist("Ra1 Bb2"));
    assert.equal(unchanged(g, () => bot.Bee2Bot.rejectMoveIfViolatesLowerLevels(g, candidate(g, hist("Ra2")), g.turn())), false);
    allSeeds(g, m => { assert.equal(m.piece, "r"); assert.equal(m.from, black ? "a8" : "a1"); safe(g, m); });
  });
  test("R2-CONTINUE-SUPPORTED-PAWN-PLAN-" + side, () => {
    const g = game(orient("r4rk1/1ppnq1pp/p1n1p3/2p1p3/P3P3/1PNP1N2/1P3PPP/2RQ1RK1 w - - 0 14"),
      hist("Kh1 Kh8 Kg1 h6 Kh1 Kg8 Kg1 h5 Kh1 Kh8 Kg1 g6 Qe1 Kg8 Qe3 Qd6 Ra1 Ra7"));
    allSeeds(g, m => {
      assert.ok(["a5", "Rfc1"].map(hist).includes(m.san), "cancelled the rook support plan: " + m.san);
      after(g, m, () => assert.equal(g.get(black ? "a8" : "a1").type, "r", "supporting rook left its file"));
      safe(g, m);
    });
  });
  test("R2-TACTICAL-QUIET-RETURN-IS-ALLOWED-" + side, () => {
    const g = game(orient("3q1rk1/rpp2ppp/2np1n2/p3p3/N1P1P2P/3PP1Pb/PP1NB3/R2Q1RK1 b - - 0 10"),
      hist("Kh8 Kh1 Kg8 a3 Kh8 b3 Kg8 h5 Kh8 Kg1 Be6 Bf3"));
    allSeeds(g, m => { assert.equal(m.san, hist("Bh3")); safe(g, m); });
  });
}

test("R2-QUEEN-CHECK-PRIORITY-CONTROL", () => {
  const g = game("7k/p7/8/8/8/8/P3Q3/6K1 b - - 0 1",
    "Kh7 Qe4+ Kh6 Qd4 Kh5 Qc4 Kg5 Qb4 Kf5 Qa4 Ke5 Qd4+ Kf5");
  allSeeds(g, m => { assert.equal(m.san, "Qd5+"); safe(g, m); });
});

test("BLACK-OPENING-PHANTOM-COMPENSATION-FULL-HISTORY", () => {
  const g = game("6k1/4pn2/8/8/3P1P2/8/4P3/7K w - - 0 1", "e4");
  assert.equal(exchange(g, "e5").safe, false);
  allSeeds(g, m => { assert.notEqual(m.san, "e5"); safe(g, m); });
});
test("TERMINAL-DRAWS-AND-MATE", () => {
  for (const fen of ["7k/6Q1/6K1/8/8/8/8/8 b - - 0 1", "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1",
    "7k/8/8/8/8/8/8/R5K1 w - - 100 1", "7k/8/8/8/8/8/8/6K1 w - - 0 1"]) {
    const g = game(fen); assert.equal(g.game_over(), true);
    allSeeds(g, m => assert.equal(m, null));
  }
});
test("OPENINGS-AND-STATE-RESTORATION", () => {
  for (const history of ["", "e4", "e4 e5 Nf3 Nc6 Bb5", "d4 d5", "c4 e5", "e4 a6 e5 d5"]) {
    const g = game(null, history);
    if (history.includes("a6")) assert.equal(g.fen().split(" ")[3], "d6");
    allSeeds(g, m => safe(g, m));
  }
});
test("TACTICAL-FLAG-IS-NOT-AUTOMATICALLY-ENABLED", () => {
  assert.equal(bot.Bee2Bot.ENABLE_BEE2_FINAL_TACTICAL_SCORING, false);
});

test("HISTORY135-OPPONENT-DRAW-AND-CACHE-ISOLATION", () => {
  const text = fs.readFileSync(path.join(ROOT, "tests/bee1-integrated-strength-regressions.js"), "utf8");
  const history = text.match(/const PILOT_REPETITION_HISTORY="([^"]+)"/)[1];
  const g = game(null, history), fresh = game(g.fen());
  const chosen = choose(g);
  after(g, chosen, () => {
    assert.equal(g.in_draw(), false);
    for (const reply of g.moves({ verbose: true })) after(g, reply, () => assert.equal(g.in_draw(), false));
  });
  const isolated = loadBot();
  assert.equal(choose(fresh).san, choose(fresh, isolated).san, "same-FEN history cache leaked between calls");
  if (!baseline) {
    let reads = 0; const native = g.history;
    g.history = function (options) { reads++; return native.call(this, options); };
    let productionReads;
    unchanged(g, () => { reads = 0; bot.select(g); productionReads = reads; });
    g.history = native;
    assert.ok(productionReads <= 2, "root history replay repeated " + productionReads + " times");
    console.log("HISTORY_READS " + productionReads);
  }
});

test("EXCEPTION-RESTORES-SIMULATION-STATE", () => {
  const g = game("7k/8/P7/8/8/8/8/R5K1 w - - 0 1"), native = g.moves, undo = g.undo;
  let depth = 0, thrown = false;
  const move = g.move;
  g.move = function (...args) { const m = move.apply(this, args); if (m) depth++; return m; };
  g.undo = function () { const m = undo.call(this); if (m) depth--; return m; };
  g.moves = function (...args) { if (depth >= 1 && !thrown) { thrown = true; throw Error("injected probe"); } return native.apply(this, args); };
  // Snapshot itself may inspect history; inject only inside the selector, restore methods before comparing.
  const before = snapshot(game(g.fen()));
  try { assert.throws(() => bot.select(g), /injected probe/); }
  finally { g.moves = native; g.move = move; g.undo = undo; }
  assert.equal(snapshot(g), before); assert.equal(depth, 0); assert.equal(thrown, true);
  safe(g, choose(g));
});

// B2-R3 BEGIN: old 97 tests above are retained byte-for-byte.
const R3_FIXTURES = [
  {
    "id": "R2-ROOK-LEAD",
    "initialFen": null,
    "history": [
      "e4",
      "e5",
      "Nf3",
      "Nc6",
      "Bb5",
      "a6",
      "Ba4",
      "Nf6",
      "Nc3",
      "d6",
      "O-O",
      "Be7",
      "d4",
      "b5",
      "Bb3",
      "Nxd4",
      "Bd5",
      "Nxd5",
      "exd5",
      "Nxf3+",
      "Qxf3",
      "O-O",
      "Be3",
      "Bb7",
      "a4",
      "bxa4",
      "Rxa4",
      "Bf6",
      "Rb4",
      "Bc8",
      "Ne4",
      "Be7",
      "c3",
      "Bd7",
      "Ng3",
      "Bf6",
      "Nh5",
      "Be7",
      "Bc1",
      "Bf6",
      "Nxf6+",
      "gxf6",
      "Bh6",
      "Re8",
      "Bc1",
      "Kf8",
      "b3",
      "f5",
      "h3",
      "e4",
      "Qg3",
      "Qf6",
      "Bg5",
      "Qg7",
      "h4",
      "f6",
      "Bc1",
      "Qxg3",
      "fxg3",
      "Ke7",
      "Bf4",
      "Kf7",
      "h5",
      "Ke7",
      "h6",
      "Kf7",
      "Bc1",
      "Ke7",
      "Bf4",
      "Kf7",
      "Bc1",
      "Kf8",
      "Bf4",
      "Ke7",
      "Bc1",
      "Kd8",
      "Bf4",
      "Ke7",
      "Bc1",
      "Kd8",
      "Bf4",
      "Kc8",
      "Bc1",
      "e3",
      "Kh2",
      "e2",
      "Rh1",
      "Kd8",
      "Bf4",
      "Ke7",
      "Bc1",
      "Kd8",
      "Bf4",
      "Ke7",
      "Bc1",
      "Kf7",
      "Bf4",
      "e1=Q",
      "Rxe1",
      "Rxe1",
      "Bd2",
      "Re2",
      "Bf4",
      "Ke7",
      "Kh1",
      "Re1+",
      "Kh2",
      "Ke8",
      "Bd2",
      "Re2",
      "Bf4",
      "Ke7",
      "Kh1",
      "Re1+",
      "Kh2",
      "Ke8",
      "Bd2",
      "Re2",
      "Bf4",
      "Kd8",
      "Kh1",
      "Ke7",
      "Kh2",
      "Ke8",
      "Kh1",
      "Ke7",
      "Kh2"
    ]
  },
  {
    "id": "R2-QUEEN-LEAD",
    "initialFen": null,
    "history": [
      "e4",
      "c6",
      "d4",
      "d5",
      "Nc3",
      "dxe4",
      "Nxe4",
      "Bf5",
      "f3",
      "Nf6",
      "Qd3",
      "Nxe4",
      "fxe4",
      "Be6",
      "Nf3",
      "Nd7",
      "d5",
      "cxd5",
      "exd5",
      "Qa5+",
      "Qc3",
      "Qxc3+",
      "bxc3",
      "Bxd5",
      "c4",
      "Bc6",
      "Be2",
      "e5",
      "O-O",
      "e4",
      "Nd4",
      "Ba4",
      "Nb3",
      "Bc5+",
      "Nxc5",
      "Nxc5",
      "Bd1",
      "O-O",
      "Ba3",
      "Rac8",
      "Bxc5",
      "Rxc5",
      "Rb1",
      "b6",
      "Rb4",
      "Bc6",
      "a3",
      "e3",
      "Bf3",
      "Bxf3",
      "gxf3",
      "e2",
      "Rfb1",
      "Rg5+",
      "Kh1",
      "Kh8",
      "f4",
      "Rg6",
      "f5",
      "Rh6",
      "a4",
      "Kg8",
      "c3",
      "Kh8",
      "Kg1",
      "Kg8",
      "Kh1",
      "Kh8",
      "Kg1",
      "Re8",
      "Kh1",
      "Kg8",
      "Kg1",
      "Kf8",
      "Kh1",
      "Ke7",
      "Kg1",
      "Kd6",
      "Kh1",
      "Ke5",
      "Rb5+",
      "Kd6",
      "a5",
      "bxa5",
      "Rb8",
      "Rxb8",
      "Rxb8",
      "Kc5",
      "Rc8+",
      "Rc6",
      "Rxc6+",
      "Kxc6",
      "h4",
      "Kc5",
      "f6",
      "gxf6",
      "Kg1",
      "Kxc4",
      "Kf2",
      "Kd3",
      "c4",
      "a6",
      "c5",
      "h6",
      "Kg3",
      "e1=Q+",
      "Kg4",
      "Qe4+",
      "Kh3",
      "Qf3+",
      "Kh2",
      "Qh5",
      "c6",
      "Qxh4+",
      "Kg1",
      "Qg3+",
      "Kf1",
      "Qf3+",
      "Kg1",
      "Qg3+",
      "Kf1",
      "Qf3+",
      "Kg1",
      "Qg4+",
      "Kf1",
      "Qe2+",
      "Kg1",
      "Qe1+",
      "Kh2",
      "Qf2+",
      "Kh3",
      "Qf3+",
      "Kh4",
      "Qf4+",
      "Kh3",
      "Qf3+",
      "Kh4",
      "Qf4+",
      "Kh3",
      "Qe3+",
      "Kh2",
      "Qf2+",
      "Kh3",
      "Qe3+",
      "Kh2",
      "Qe2+",
      "Kg3",
      "Qe4",
      "c7",
      "Qe3+",
      "Kg4",
      "Qg5+",
      "Kh3",
      "Qh5+",
      "Kg2",
      "Qg4+",
      "Kh1",
      "Qh3+",
      "Kg1",
      "Qg3+",
      "Kh1"
    ]
  }
];
function r3Game(fixture, black) {
  return game(black ? mirror(fixture.initialFen || new Chess().fen()) : fixture.initialFen,
    black ? mirrorHistory(fixture.history.join(" ")) : fixture.history.join(" "));
}
function r3PromotionProof(g, move, color) {
  const initial = material(g, color);
  after(g, move, () => {
    for (const reply of g.moves({ verbose: true })) after(g, reply, () => {
      const promotions = g.moves({ square: move.to, verbose: true }).filter(m => m.promotion);
      assert.ok(promotions.some(p => after(g, p, () => {
        if (g.in_draw()) return false;
        if (g.moves().some(s => s.includes("#"))) return false;
        let floor = material(g, color);
        for (const capture of g.moves({ verbose: true }).filter(m => m.captured || m.promotion)) {
          floor = Math.min(floor, after(g, capture, () => {
            let recovered = material(g, color);
            for (const recap of g.moves({ verbose: true }).filter(m => m.captured && m.to === capture.to)) {
              recovered = Math.max(recovered, after(g, recap, () => material(g, color)));
            }
            return recovered;
          }));
        }
        return floor >= initial + 400;
      })), "every legal reply must leave a safe major promotion");
    });
  });
}
function r3Play(fen, black, disabled = "") {
  const g = game(black ? mirror(fen) : fen), color = g.turn();
  const strong = loadBot({ trace: false, disable: disabled }), defender = loadBot({ kind: "bee1", trace: false });
  strong.seed(1); defender.seed(1);
  while (!g.game_over() && g.history().length < 100) {
    assert.ok(g.move(choose(g, g.turn() === color ? strong : defender)));
  }
  return { g, color };
}
for (const black of [false, true]) {
  const label = black ? "black" : "white";
  for (const [id, fen, push] of [
    ["a-passer", "8/8/P7/8/8/3kp3/8/R5K1 w - - 0 1", "a7"],
    ["c-passer", "8/8/2P5/8/8/3kp3/8/2R3K1 w - - 0 1", "c7"]
  ]) test("R3-PROMOTION-" + id + "-" + label, () => {
    const g = game(black ? mirror(fen) : fen);
    allSeeds(g, m => { assert.equal(m.san, black ? mirrorHistory(push) : push); safe(g, m); r3PromotionProof(g, m, g.turn()); });
    if (!baseline && !sourceFile) assert.notEqual(choose(g, loadBot({ disable: "chooseBee2EndgameGoal" })).san,
      black ? mirrorHistory(push) : push, "causal goal ablation");
  });
  test("R3-URGENT-PASSER-HISTORY-" + label, () => {
    const g = r3Game(R3_FIXTURES.find(f => f.id === "R2-QUEEN-LEAD"), black);
    const target = black ? "c2" : "c7";
    allSeeds(g, m => { assert.equal(m.to, target); assert.equal(m.captured, "p"); safe(g, m); });
    if (!baseline && !sourceFile) assert.notEqual(choose(g, loadBot({ disable: "chooseBee2EndgameGoal" })).to, target);
  });
  test("R3-URGENT-PASSER-INDEPENDENT-" + label, () => {
    const fen = "8/2P2p2/p4p1p/p7/5q2/3k4/8/7K b - - 0 1", g = game(black ? mirror(fen) : fen);
    allSeeds(g, m => { assert.equal(m.to, black ? "c2" : "c7"); assert.equal(m.captured, "p"); safe(g, m); });
  });
  for (const [id, fen] of [
    ["queen", "7k/8/8/8/8/8/5Q2/6K1 w - - 0 1"],
    ["rook", "7k/8/8/8/8/8/8/R5K1 w - - 0 1"],
    ["queen-independent", "7k/8/8/8/8/2K5/3Q4/8 w - - 0 1"],
    ["rook-independent", "k7/8/8/8/8/8/3K3R/8 w - - 0 1"]
  ]) test("R3-MATE-CONVERSION-" + id + "-" + label, () => {
    const { g, color } = r3Play(fen, black);
    assert.ok(g.in_checkmate(), "must finish by real mate within 100 ply, not by material lead");
    assert.notEqual(g.turn(), color);
    if (!baseline && !sourceFile && (id === "queen" || id === "rook")) {
      const old = r3Play(fen, black, "chooseBee2EndgameGoal");
      assert.equal(old.g.in_checkmate() && old.g.turn() !== old.color, false, "causal conversion ablation");
    }
  });
  test("R3-ROOK-ACTIVITY-HISTORY-" + label, () => {
    const g = r3Game(R3_FIXTURES.find(f => f.id === "R2-ROOK-LEAD"), black);
    allSeeds(g, m => { assert.equal(m.from, black ? "c2" : "c7"); assert.equal(m.to, black ? "c4" : "c5"); safe(g, m); });
    if (!baseline && !sourceFile) assert.equal(choose(g, loadBot({ disable: "chooseBee2EndgameGoal" })).piece, "k");
  });
  test("R3-ROOK-ACTIVITY-INDEPENDENT-" + label, () => {
    const fen = "8/2p4k/1r6/8/P7/8/6PP/R4RK1 w - - 0 1", g = game(black ? mirror(fen) : fen);
    allSeeds(g, m => { assert.equal(m.from, black ? "a5" : "a4"); assert.equal(m.to, black ? "a4" : "a5"); safe(g, m); });
  });
  test("R3-PROMOTION-EXCEPTION-UNDO-" + label, () => {
    if (baseline || sourceFile) return;
    const fen = "8/8/P7/8/8/3kp3/8/R5K1 w - - 0 1", g = game(black ? mirror(fen) : fen), moves = g.moves;
    let triggered = false;
    g.moves = function (options) {
      if (options && options.square === (black ? "a2" : "a7")) { triggered = true; throw new Error("R3 proof fault"); }
      return moves.call(g, options);
    };
    try { assert.throws(() => unchanged(g, () => bot.select(g)), /R3 proof fault/); }
    finally { g.moves = moves; }
    assert.ok(triggered); choose(g);
  });
}

// B2-R3 END

// B2-R3I BEGIN: preserve all 119 existing tests.
const R3I_OWNER = "e4 e5 Nf3 Nc6 Bc4 Bc5 Nc3 Nf6 d3 d6 Be3 Bxe3 fxe3 O-O O-O Be6 Bb3 Bxb3 axb3 d5 exd5 Nxd5 Nxd5 Qxd5 c4 Qd6 Qd2 Nb4 d4 exd4 exd4 Rfe8 c5 Qc6 Qxb4 Re2 Qc4 Re3 Ne5 Qe4 Qxf7+ Kh8 Qf8+ Rxf8 Rxf8#".split(" ");
function r3iGame(ply, black) {
  const history = R3I_OWNER.slice(0, ply - 1).join(" ");
  return game(black ? mirror(new Chess().fen()) : null, black ? mirrorHistory(history) : history);
}
function r3iPlay(g, move, fn) {
  assert.ok(g.move(move));
  try { return fn(); } finally { g.undo(); }
}
// Independent bounded material witness: enumerate every legal same-square continuation.
function r3iExchange(g, square, color) {
  const values = [material(g, color)];
  if (!g.game_over()) for (const capture of g.moves({ verbose: true }).filter(m => m.captured && m.to === square)) {
    values.push(r3iPlay(g, capture, () => r3iExchange(g, square, color)));
  }
  return g.turn() === color ? Math.max(...values) : Math.min(...values);
}
function r3iFloor(g, move, color) {
  return r3iPlay(g, move, () => {
    if (g.in_checkmate()) return Infinity;
    let floor = material(g, color);
    if (!g.game_over()) for (const reply of g.moves({ verbose: true }).filter(m => m.captured || m.promotion)) {
      floor = Math.min(floor, r3iPlay(g, reply, () => r3iExchange(g, reply.to, color)));
    }
    return floor;
  });
}
function r3iBestFloor(g, color) {
  return unchanged(g, () => Math.max(...g.moves({ verbose: true }).map(m => r3iFloor(g, m, color))));
}
function r3iMate(g, attacker, checks) {
  if (g.game_over()) return g.in_checkmate() && g.turn() !== attacker;
  if (!checks) return false;
  return g.moves({ verbose: true }).filter(m => /[+#]/.test(m.san)).some(m => r3iPlay(g, m, () => {
    if (g.in_checkmate()) return true;
    if (g.in_draw() || checks === 1) return false;
    const responses = g.moves({ verbose: true });
    return responses.length > 0 && responses.every(r => r3iPlay(g, r, () => r3iMate(g, attacker, checks - 1)));
  }));
}
for (const black of [false, true]) {
  const label = black ? "mirrored" : "original", orient = fen => black ? mirror(fen) : fen;
  const san = move => black ? mirrorHistory(move) : move;
  test("R3I-OWNER-QUIET-DEFENDER-TRAP-" + label, () => {
    const g = r3iGame(32, black), color = g.turn(), before = material(g, color);
    allSeeds(g, m => {
      safe(g, m);
      after(g, m, () => {
        if (!g.moves().includes(san("c5"))) return;
        after(g, candidate(g, san("c5")), () => {
          assert.ok(r3iBestFloor(g, color) >= before - 40, "quiet pawn must not force loss of the Knight");
        });
      });
    });
    if (!baseline && !sourceFile) {
      const off = choose(g, loadBot({ disable: "hasBee2QuietDefenderTrap" }));
      assert.equal(off.san, san("Rfe8"));
    }
  });
  test("R3I-INDEPENDENT-DEFENDER-TRAP-" + label, () => {
    const g = game(orient("5r1k/3pp3/5q2/2P5/3nPP2/8/3Q2PP/5R1K b - - 0 1")), color = g.turn(), before = material(g, color);
    allSeeds(g, m => after(g, m, () => {
      if (g.moves().includes(san("e5"))) after(g, candidate(g, san("e5")), () => {
        assert.ok(r3iBestFloor(g, color) >= before - 40, "independent Queen/Knight support cut");
      });
    }));
    if (!baseline && !sourceFile) assert.equal(choose(g, loadBot({ disable: "hasBee2QuietDefenderTrap" })).san, black ? "e4" : "Kh7");
  });
  test("R3I-OWNER-CHECKING-MATE3-" + label, () => {
    const g = r3iGame(40, black), color = g.turn();
    after(g, candidate(g, san("Qe4")), () => {
      assert.ok(unchanged(g, () => r3iMate(g, g.turn(), 3)));
      after(g, candidate(g, san("Qxf7+")), () => {
        assert.deepEqual(g.moves(), [san("Kh8")]);
        after(g, candidate(g, san("Kh8")), () => after(g, candidate(g, san("Qf8+")), () => {
          assert.deepEqual(g.moves(), [san("Rxf8")]);
          after(g, candidate(g, san("Rxf8")), () => after(g, candidate(g, san("Rxf8#")), () => assert.ok(g.in_checkmate())));
        }));
      });
    });
    allSeeds(g, m => after(g, m, () => assert.equal(unchanged(g, () => r3iMate(g, g.turn(), 3)), false)));
    if (!baseline && !sourceFile) assert.equal(choose(g, loadBot({ disable: "hasBee2ForcingMate" })).san, black ? "Qe1" : "Qe4");
    assert.equal(color, g.turn());
  });
  test("R3I-INDEPENDENT-CHECKING-MATE3-" + label, () => {
    const g = game(orient("1r3k2/pp2pppp/1q6/1P1N4/1QP5/P2r4/P4PP1/4R1K1 b - - 0 1"));
    allSeeds(g, m => after(g, m, () => assert.equal(unchanged(g, () => r3iMate(g, g.turn(), 3)), false)));
    if (!baseline && !sourceFile) assert.equal(choose(g, loadBot({ disable: "hasBee2ForcingMate" })).san, black ? "Qd1" : "Qd4");
  });
  test("R3I-NB4-IS-NOT-YET-HANGING-" + label, () => {
    const g = r3iGame(28, black), color = g.turn(), before = material(g, color), m = choose(g);
    assert.equal(m.san, san("Nb4"));
    after(g, m, () => after(g, candidate(g, san("c5")), () => {
      assert.ok(r3iFloor(g, candidate(g, san("Qxc5")), color) >= before);
    }));
  });
  test("R3I-AFTER-C5-MATERIAL-LOSS-ALREADY-FORCED-" + label, () => {
    const g = r3iGame(34, black), color = g.turn(), before = material(g, color);
    assert.ok(r3iBestFloor(g, color) <= before - VALUES.n);
    assert.equal(choose(g).san, san("Qc6"), "do not ban a SAN in an already-lost material situation");
  });
  test("R3I-LEGAL-QUEEN-SACRIFICE-RESCUES-DEFENDER-" + label, () => {
    const g = game(orient("5r1k/3pp3/5q2/2P5/3nPP2/8/3Q2PP/R6K b - - 0 1")), color = g.turn(), before = material(g, color), m = candidate(g, san("Kh7"));
    safe(g, choose(g));
    after(g, m, () => after(g, candidate(g, san("e5")), () => {
      assert.equal(choose(g).san, san("Qxf4"));
      after(g, candidate(g, san("Qxf4")), () => after(g, candidate(g, san("Qxf4")), () =>
        after(g, candidate(g, san("Rxf4")), () => assert.equal(material(g, color), before + 100))));
    }));
  });
  test("R3I-BEFORE-NE5-QXF7-IS-NOT-FORCED-" + label, () => {
    const g = r3iGame(39, black);
    after(g, candidate(g, san("Qxf7+")), () => {
      assert.deepEqual(g.moves().sort(), [san("Kh8"), san("Kxf7")].sort());
      after(g, candidate(g, san("Kxf7")), () => assert.equal(g.in_checkmate(), false));
    });
  });
  test("R3I-FORCING-SEARCH-EXCEPTION-UNDO-" + label, () => {
    if (baseline || sourceFile) return;
    const g = r3iGame(40, black), gameOver = g.game_over;
    let triggered = false;
    g.game_over = function () {
      const recursion = (new Error().stack.match(/hasBee2ForcingMate/g) || []).length;
      if (recursion >= 2) { triggered = true; throw new Error("R3I forcing fault"); }
      return gameOver.call(g);
    };
    try { assert.throws(() => unchanged(g, () => bot.select(g)), /R3I forcing fault/); }
    finally { g.game_over = gameOver; }
    assert.ok(triggered); choose(g);
  });
}
// B2-R3I END

console.log("Bee2 integrated " + (baseline ? "BASE " + BASE : sourceFile ? "source-file " + path.basename(sourceFile) : "working tree") + ": " + passed + "/" +
  (passed + failed) + " passed; " + failed + " failed; seeds=" + SEEDS.join(","));
process.exitCode = failed ? 1 : 0;

function runPilot() {
  const crypto = require("node:crypto");
  const b1bytes = fs.readFileSync(path.join(ROOT, "bots/bee1.js"));
  assert.equal(crypto.createHash("sha256").update(b1bytes).digest("hex"),
    "45d7cc0de8fb2c1416e7f193415b53b2d84b2aa83e7509993f0f3be6ed555b8f", "Bee1 must remain committed baseline");
  const b2source = baseline ? execFileSync("git", ["show", BASE + ":bots/bee2.js"], { cwd: ROOT }) :
    fs.readFileSync(path.join(ROOT, "bots/bee2.js"));
  const revision = crypto.createHash("sha256").update(b2source).digest("hex");
  const smoke = process.argv.includes("--smoke");
  const starts = [
    ["open", 1, "e4 e5 Nf3 Nc6"], ["queen-pawn", 1, "d4 d5 Nf3 Nf6"], ["flank", 1, "c4 e5"],
    ["open", 2026, "e4 e5 Nf3 Nc6 Bc4 Bc5"], ["queen-pawn", 2026, "d4 d5 c4 e6"],
    ["flank", 2026, "c4 c5 g3 g6"]
  ];
  let jobs = (smoke ? starts.slice(0, 1) : starts).flatMap(([family, seed, history]) =>
    ["w", "b"].map(color => ({ family, seed, history, color })));
  if (process.argv.includes("--remaining")) jobs = jobs.slice(2);
  const cap = smoke ? 180 : 720, perGame = 90, cpuStart = process.cpuUsage(), wallStart = performance.now();
  const cpu = () => { const u = process.cpuUsage(cpuStart); return (u.user + u.system) / 1e6; };
  const results = [];
  console.log("PILOT_SETTINGS " + JSON.stringify({ revision, baseline, jobs, maxPlies: 160,
    totalCPUSeconds: cap, perGameCPUSeconds: perGame,
    note: "Two fixed opening variants per family; seeds are documented, not independent games when RNG is unused." }));
  for (const job of jobs) {
    if (cpu() >= cap) break;
    const g = game(null, job.history), b2 = loadBot({ original: baseline, trace: false });
    const b1 = loadBot({ kind: "bee1", trace: false }); b1.seed(job.seed); b2.seed(job.seed);
    const start = cpu(), times = { bee2: [], bee1: [] }, concerns = [], slowMoves = [];
    let lastB2;
    while (!g.game_over() && g.history().length < 160 && cpu() - start < perGame && cpu() < cap) {
      const isB2 = g.turn() === job.color, b = isB2 ? b2 : b1;
      const fen = g.fen(), history = g.history(), before = material(g, job.color);
      const mates = g.moves().filter(s => s.includes("#"));
      const t = performance.now(), move = choose(g, b), ms = performance.now() - t;
      times[isB2 ? "bee2" : "bee1"].push(ms);
      if (isB2) {
        lastB2 = { fen, history, san: move.san, before, ms };
        if (ms >= 1000) slowMoves.push(lastB2);
        if (mates.length && !move.san.includes("#")) concerns.push({ kind: "MISSED_MATE", ...lastB2, mates });
      }
      assert.ok(g.move(move));
      if (isB2 && !g.game_over()) {
        const matingReplies = g.moves().filter(s => s.includes("#"));
        if (matingReplies.length) concerns.push({ kind: "ALLOWED_MATE", ...lastB2, matingReplies });
      }
      if (!isB2 && move.captured && VALUES[move.captured] >= 320 && lastB2) {
        let recovered = material(g, job.color);
        if (!g.game_over()) for (const recapture of g.moves({ verbose: true }).filter(m => m.captured && m.to === move.to)) {
          recovered = Math.max(recovered, after(g, recapture, () => material(g, job.color)));
        }
        if (recovered < lastB2.before - 100) concerns.push({ kind: "MATERIAL_REVIEW", ...lastB2,
          reply: move.san, recovered, note: "May be forced or compensated elsewhere; requires causal review." });
      }
      if (g.history().length % 40 === 0) console.log("PROGRESS " + JSON.stringify({ ...job,
        plies: g.history().length, last: move.san, balance: material(g, job.color), totalCPU: cpu() }));
    }
    let reason = g.in_checkmate() ? "CHECKMATE" : g.in_stalemate() ? "STALEMATE" :
      g.insufficient_material() ? "INSUFFICIENT" : g.in_threefold_repetition() ? "THREEFOLD" :
      g.in_draw() ? "FIFTY_MOVE" : cpu() >= cap ? "TOTAL_CPU_CAP" : cpu() - start >= perGame ? "GAME_CPU_CAP" : "PLY_CAP";
    const outcome = g.in_checkmate() ? (g.turn() === job.color ? "L" : "W") : g.game_over() ? "D" : "U";
    const pgn = g.pgn(), verified = new Chess(); assert.ok(verified.load_pgn(pgn)); assert.equal(verified.fen(), g.fen());
    const stats = a => { const s = [...a].sort((x, y) => x - y); return { count: s.length,
      median: s[Math.floor(s.length / 2)] || 0, p95: s[Math.ceil(s.length * .95) - 1] || 0, max: s.at(-1) || 0 }; };
    const result = { ...job, revision, outcome, reason, plies: g.history().length, finalFen: g.fen(), pgn,
      balance: material(g, job.color), cpuSeconds: cpu() - start, timing: { bee2: stats(times.bee2), bee1: stats(times.bee1) },
      rng: { bee2: b2.randomCalls, bee1: b1.randomCalls }, concerns, slowMoves };
    results.push(result); console.log("GAME " + JSON.stringify(result));
  }
  console.log("PILOT_COMPLETE " + JSON.stringify({ revision, games: results.length,
    counts: results.reduce((a, r) => (a[r.outcome]++, a), { W: 0, D: 0, L: 0, U: 0 }),
    cpuSeconds: cpu(), wallSeconds: (performance.now() - wallStart) / 1000 }));
}

function runBench() {
  const fixtureText = fs.readFileSync(path.join(ROOT, "tests/bee1-integrated-strength-regressions.js"), "utf8");
  const history = fixtureText.match(/const PILOT_REPETITION_HISTORY="([^"]+)"/)[1];
  const bots = [loadBot({ kind: "bee1", trace: false }), loadBot({ original: true, trace: false }),
    loadBot({ original: false, trace: false })];
  const fixtures = [
    ["opening", game(null, "e4 e5 Nf3 Nc6")],
    ["dense", game(null, "e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 O-O Nc3 d6")],
    ["high-branch", game("r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7")],
    ["trade", game("3q3k/8/2b5/3p4/2B5/5Q2/8/6K1 w - - 0 1")],
    ["history135", game(null, history)],
    ["winning-endgame", game("7k/8/P7/8/8/8/8/R5K1 w - - 0 1")]
  ];
  console.log("BENCH_ENV " + JSON.stringify({ node: process.version, cpu: require("node:os").cpus()[0].model,
    samples: 7, warmups: 2, order: "rotate Bee1/original Bee2/revised Bee2; selector only", first: "reused VMs; not OS-cold" }));
  for (const [name, g] of fixtures) {
    const rows = [[], [], []];
    for (let i = -2; i < 7; i++) for (let offset = 0; offset < 3; offset++) {
      const index = (i + 3 + offset) % 3, b = bots[index]; b.seed(1);
      let ms;
      const move = unchanged(g, () => { const t = performance.now(), m = b.select(g); ms = performance.now() - t; return m; });
      assert.ok(move); candidate(g, move.san);
      if (i >= 0) rows[index].push({ ms, san: move.san });
    }
    const stats = a => { const s = a.map(r => r.ms).sort((x, y) => x - y); return { median: s[3], p95: s[6],
      max: s[6], choices: [...new Set(a.map(r => r.san))] }; };
    console.log("BENCH " + JSON.stringify({ name, fen: g.fen(), plies: g.history().length, legal: g.moves().length,
      bee1: stats(rows[0]), original: stats(rows[1]), revised: stats(rows[2]) }));
  }
}
