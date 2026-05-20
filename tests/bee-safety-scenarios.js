#!/usr/bin/env node
/* eslint-disable no-console */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { performance } = require("perf_hooks");

const ROOT = path.resolve(__dirname, "..");
const { Chess } = require(path.join(ROOT, "chess.js"));

function loadSandbox() {
  const sandbox = {
    console,
    Date,
    Math,
    performance,
    setTimeout,
    clearTimeout,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Array,
    Object,
    JSON,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    Chess
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  [
    "bots/bee-vision.js",
    "bots/bee1.js",
    "bots/bee2.js",
    "bots/bee3.js"
  ].forEach((relativePath) => {
    const fullPath = path.join(ROOT, relativePath);
    vm.runInContext(fs.readFileSync(fullPath, "utf8"), sandbox, { filename: relativePath });
  });

  return sandbox;
}

const sandbox = loadSandbox();

function createGame(moves) {
  const game = new Chess();
  (moves || []).forEach((san) => {
    const result = game.move(san, { sloppy: true });
    if (!result) {
      throw new Error(`Cannot apply move ${san} in line: ${(moves || []).join(" ")}`);
    }
  });
  return game;
}

function createGameFromFen(fen) {
  return new Chess(fen);
}

function getMove(game, descriptor) {
  const moves = game.moves({ verbose: true });
  return moves.find((move) => {
    if (descriptor.san && stripSan(move.san) === stripSan(descriptor.san)) return true;
    if (descriptor.from && descriptor.to && move.from === descriptor.from && move.to === descriptor.to) return true;
    return false;
  }) || null;
}

function stripSan(san) {
  return String(san || "").replace(/[+#]?[?!]*$/g, "");
}

function moveLabel(move) {
  if (!move) return "null";
  return move.san || `${move.from || "?"}${move.to || "?"}${move.promotion || ""}`;
}

function isLegalMove(game, move) {
  if (!move) return false;
  return game.moves({ verbose: true }).some((legal) => legal.from === move.from && legal.to === move.to && (legal.promotion || "") === (move.promotion || ""));
}

function chooseBeeMove(botName, game) {
  const color = game.turn();
  const started = performance.now();
  let move = null;
  let source = "";
  let trace = null;

  if (botName === "Bee1") {
    sandbox.Bee1BotContext = { game };
    move = sandbox.Bee1Bot.chooseBee1Move();
    source = "Bee1Bot.chooseBee1Move";
  } else if (botName === "Bee2") {
    move = sandbox.Bee2Bot.chooseBee2Move(game, color);
    source = "Bee2Bot.chooseBee2Move";
  } else if (botName === "Bee3") {
    const result = sandbox.Bee3Bot.selectBee3MoveWithTrace(game, color);
    move = result && result.move;
    source = result && result.source || "Bee3Bot.selectBee3MoveWithTrace";
    trace = result && result.trace || null;
  } else {
    throw new Error(`Unknown bot ${botName}`);
  }

  return {
    botName,
    move,
    source,
    trace,
    elapsedMs: performance.now() - started
  };
}

function opponentHasSan(game, san) {
  return game.moves({ verbose: true }).some((move) => move.san === san);
}

function applyMoveClone(game, move) {
  const clone = new Chess(game.fen());
  const result = clone.move({ from: move.from, to: move.to, promotion: move.promotion || "q" });
  if (!result) throw new Error(`Cannot apply candidate ${moveLabel(move)} from ${game.fen()}`);
  return clone;
}

function validateBee3Move(game, descriptor) {
  const move = getMove(game, descriptor);
  if (!move) return { valid: false, reasons: ["MOVE_NOT_LEGAL"], move: null };
  const cache = new Map();
  const result = sandbox.Bee3Bot.validateFinalBee3Move(game, move, game.turn(), "SCENARIO_TEST", cache);
  return Object.assign({ move }, result);
}

function beeVisionExposure(game, descriptor) {
  const move = getMove(game, descriptor);
  if (!move) return { exposes: false, reason: "MOVE_NOT_LEGAL", move: null };
  return Object.assign({ move }, sandbox.BeeVision.evaluateMoveExposesValuableBehindShield(game, move, game.turn()));
}

function defenderDuty(game, descriptor) {
  const move = getMove(game, descriptor);
  if (!move) return { risk: false, reason: "MOVE_NOT_LEGAL", move: null };
  const cache = new Map();
  return Object.assign({ move }, sandbox.Bee3Bot.evaluateDefenderDutyBeforeMove(game, move, game.turn(), cache));
}

const scenarios = [];
function scenario(name, fn) {
  scenarios.push({ name, fn });
}

function assert(condition, message, details) {
  if (!condition) {
    const error = new Error(message);
    error.details = details;
    throw error;
  }
}

const CHECK_RESPONSE_QG5 = [
  "e4", "e5", "Nf3", "Nc6", "d4", "Nf6", "dxe5", "Nxe4", "Bd3", "d5", "Nc3", "Bf5",
  "Bg5", "f6", "Bxe4", "Bxe4", "Nxe4", "fxg5", "Nexg5", "Bb4+", "c3", "Be7",
  "Ne6", "Qb8", "Nxg7+", "Kf8", "Ne6+", "Kg8", "Qd2", "Qc8", "Qg5+"
];

const DIRECT_RECAPTURE_RXA3 = [
  "e4", "Nc6", "Nf3", "e5", "Bc4", "Bc5", "d3", "Nf6", "Bg5", "O-O", "O-O", "d6",
  "Nc3", "Be6", "Bb3", "Bxb3", "axb3", "Ne7", "Bxf6", "gxf6", "Ne2", "d5", "exd5", "Qxd5",
  "c4", "Qc6", "d4", "exd4", "Nexd4", "Qb6", "Qd3", "a5", "Nf5", "Nxf5", "Qxf5", "a4",
  "Qg4+", "Kh8", "Nh4", "a3", "bxa3", "Rxa3", "Rxa3"
];

const QUEEN_SHIELD = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "O-O", "Nf6", "d3", "O-O", "Bg5", "d5", "exd5"];

const ROOK_SHIELD = [
  "e4", "Nc6", "Nf3", "e5", "Bc4", "Bc5", "O-O", "Nf6", "d3", "O-O", "Bg5", "d6",
  "Nc3", "Be6", "Bb3", "Bxb3", "axb3", "Ne7", "Bxf6", "gxf6", "Ne2", "d5", "exd5", "Qxd5",
  "c4", "Qc6", "d4", "exd4", "Nexd4", "Qb6", "Qd3", "a5", "Rfd1", "a4", "Nf5", "Nxf5",
  "Qxf5", "a3", "bxa3", "Rxa3", "Rxa3", "Bxa3", "Qg4+", "Kh8", "Ra1", "Ra8", "Nh4"
];

const MATE_AWARENESS_BH8 = [
  "e4", "e5", "Nf3", "Nc6", "Bb5", "Bc5", "O-O", "Nge7", "c3", "O-O", "d4", "exd4",
  "cxd4", "Bb4", "a3", "Ba5", "b4", "Bb6", "d5", "Nb8", "d6", "cxd6", "Qxd6", "Re8",
  "Bg5", "Bc7", "Qd4", "Nbc6", "Bxc6", "bxc6", "Nc3", "h6", "Bh4", "f6", "Rad1", "a5",
  "e5", "a4", "exf6", "gxf6", "Bxf6", "Rf8", "Bh8"
];

const UNSAFE_CENTER_BREAK = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "d3", "Nf6", "O-O", "O-O", "Bg5"];
const DEVELOPMENT_RECOVERY = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "O-O", "Nf6", "d3", "O-O", "Bg5"];
const WORST_FEN = "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7";
const DEFENDER_DUTY_FEN = "6k1/8/3r4/5n2/8/6B1/8/6K1 b - - 0 1";
const MATE_NET_DEFENDER_RG8 = [
  "e4", "Nc6", "Nf3", "e5", "Bc4", "Bc5", "d3", "Nf6", "Bg5", "O-O", "O-O", "d6",
  "Nc3", "Be6", "Bb3", "Bxb3", "axb3", "Ne7", "Bxf6", "gxf6", "Ne2", "d5",
  "exd5", "Qxd5", "c4", "Qc6", "d4", "exd4", "Nexd4", "Qb6", "Qd3", "a5",
  "Nf5", "Nxf5", "Qxf5", "a4", "Qg4+", "Kh8", "Nh4", "a3", "bxa3", "Rxa3",
  "Rxa3", "Qb4", "Rfa1", "Qb6", "R3a2", "Qxb3", "Nf5"
];

["Bee1", "Bee2", "Bee3"].forEach((bot) => {
  scenario(`${bot} check response Qg5+ captures checker`, () => {
    const game = createGame(CHECK_RESPONSE_QG5);
    const result = chooseBeeMove(bot, game);
    assert(isLegalMove(game, result.move), "bot returned illegal/null move", result);
    assert(stripSan(result.move.san) === "Bxg5", `expected Bxg5, got ${moveLabel(result.move)}`, result);
  });
});

["Bee1", "Bee2", "Bee3"].forEach((bot) => {
  scenario(`${bot} direct recapture Rxa3 -> Bxa3`, () => {
    const game = createGame(DIRECT_RECAPTURE_RXA3);
    const result = chooseBeeMove(bot, game);
    assert(isLegalMove(game, result.move), "bot returned illegal/null move", result);
    assert(stripSan(result.move.san) === "Bxa3", `expected Bxa3, got ${moveLabel(result.move)}`, result);
  });
});

["Bee1", "Bee2", "Bee3"].forEach((bot) => {
  scenario(`${bot} queen shield does not choose Nxd5`, () => {
    const game = createGame(QUEEN_SHIELD);
    const result = chooseBeeMove(bot, game);
    assert(isLegalMove(game, result.move), "bot returned illegal/null move", result);
    assert(stripSan(result.move.san) !== "Nxd5", `must not choose Nxd5, got ${moveLabel(result.move)}`, result);
  });
});

scenario("Bee3 direct Nxd5 is EXPOSES_VALUABLE_BEHIND_SHIELD", () => {
  const game = createGame(QUEEN_SHIELD);
  const validation = validateBee3Move(game, { san: "Nxd5" });
  const exposure = beeVisionExposure(game, { san: "Nxd5" });
  assert(exposure.exposes, "BeeVision did not detect queen shield exposure", exposure);
  assert(exposure.valuablePiece === "q", `expected exposed queen, got ${exposure.valuablePiece}`, exposure);
  assert(!validation.valid && validation.reasons.includes("EXPOSES_VALUABLE_BEHIND_SHIELD"), "Bee3 validation did not reject Nxd5 as shield exposure", validation);
});

["Bee1", "Bee2", "Bee3"].forEach((bot) => {
  scenario(`${bot} rook shield does not choose Bb4`, () => {
    const game = createGame(ROOK_SHIELD);
    const result = chooseBeeMove(bot, game);
    assert(isLegalMove(game, result.move), "bot returned illegal/null move", result);
    assert(stripSan(result.move.san) !== "Bb4", `must not choose Bb4, got ${moveLabel(result.move)}`, result);
  });
});

scenario("Bee3 direct Bb4 is EXPOSES_VALUABLE_BEHIND_SHIELD", () => {
  const game = createGame(ROOK_SHIELD);
  const validation = validateBee3Move(game, { san: "Bb4" });
  const exposure = beeVisionExposure(game, { san: "Bb4" });
  assert(exposure.exposes, "BeeVision did not detect rook shield exposure", exposure);
  assert(exposure.valuablePiece === "r", `expected exposed rook, got ${exposure.valuablePiece}`, exposure);
  assert(!validation.valid && validation.reasons.includes("EXPOSES_VALUABLE_BEHIND_SHIELD"), "Bee3 validation did not reject Bb4 as shield exposure", validation);
});

scenario("Bee3 mate awareness 22.Bh8 prevents Qg7#", () => {
  const game = createGame(MATE_AWARENESS_BH8);
  const result = chooseBeeMove("Bee3", game);
  assert(isLegalMove(game, result.move), "Bee3 returned illegal/null move", result);
  assert(stripSan(result.move.san) !== "Nd5", `must not choose old bad Nd5, got ${moveLabel(result.move)}`, result);
  const after = applyMoveClone(game, result.move);
  assert(!opponentHasSan(after, "Qg7#"), `Qg7# still legal after ${moveLabel(result.move)}`, result);
});

scenario("Bee3 unsafe center break does not choose d5", () => {
  const game = createGame(UNSAFE_CENTER_BREAK);
  const result = chooseBeeMove("Bee3", game);
  assert(isLegalMove(game, result.move), "Bee3 returned illegal/null move", result);
  assert(stripSan(result.move.san) !== "d5", `must not choose unsafe d5, got ${moveLabel(result.move)}`, result);
});

scenario("Bee3 direct d5 is UNSUPPORTED_CENTER_BREAK", () => {
  const game = createGame(UNSAFE_CENTER_BREAK);
  const validation = validateBee3Move(game, { san: "d5" });
  assert(!validation.valid && validation.reasons.includes("UNSUPPORTED_CENTER_BREAK"), "Bee3 validation did not reject d5 as unsupported center break", validation);
});

scenario("Bee3 development recovery avoids rook shuffle", () => {
  const game = createGame(DEVELOPMENT_RECOVERY);
  const result = chooseBeeMove("Bee3", game);
  assert(isLegalMove(game, result.move), "Bee3 returned illegal/null move", result);
  assert(!["Ra7", "Ra8"].includes(stripSan(result.move.san)), `must not choose rook shuffle, got ${moveLabel(result.move)}`, result);
});

scenario("Bee3 defender duty flags knight abandon", () => {
  const game = createGameFromFen(DEFENDER_DUTY_FEN);
  const riskyMoves = ["Nh6", "Ng7", "Ne7"];
  const availableRisky = riskyMoves.map((san) => ({ san, duty: defenderDuty(game, { san }) })).filter((item) => item.duty.move);
  assert(availableRisky.length > 0, "no defender-duty candidate legal in fixture", { fen: game.fen(), moves: game.moves() });
  availableRisky.forEach((item) => {
    assert(item.duty.risk || item.duty.severity >= 600 || item.duty.penalty >= 600, `expected defender-duty risk for ${item.san}`, item.duty);
  });
  const captureDuty = defenderDuty(game, { san: "Nxg3" });
  if (captureDuty.move) {
    assert(!captureDuty.hardReject, "purposeful capture Nxg3 should not be hard rejected only for defender duty", captureDuty);
  }
});

scenario("Bee3 mate-net defender stability flags Rg8", () => {
  const game = createGame(MATE_NET_DEFENDER_RG8);
  const rg8 = getMove(game, { san: "Rg8" });
  assert(rg8, "Rg8 is not legal in mate-net fixture", { fen: game.fen(), moves: game.moves() });
  const threats = sandbox.Bee3Bot.findOpponentMateInOneThreats(game, game.turn());
  assert(threats.some((move) => move.san === "Qg7#"), "expected Qg7# mate threat before defense", {
    threats: threats.map(moveLabel),
    fen: game.fen()
  });
  const stability = sandbox.Bee3Bot.evaluateBee3MateNetDefenderStability(game, rg8, game.turn(), new Map());
  assert(stability.unstable && stability.reason === "UNSTABLE_MATE_DEFENDER", "expected Rg8 to be flagged as unstable mate defender", {
    move: rg8,
    reason: stability.reason,
    reply: stability.reply ? moveLabel(stability.reply) : null,
    mateThreatsAfterReply: (stability.mateThreatsAfterReply || []).map(moveLabel),
    defenders: stability.defenders
  });
});

scenario("Bee3 worst FEN returns legal move under 10000ms", () => {
  const game = createGameFromFen(WORST_FEN);
  const result = chooseBeeMove("Bee3", game);
  assert(isLegalMove(game, result.move), "Bee3 returned illegal/null move", result);
  assert(result.elapsedMs < 10000, `expected under 10000ms, got ${result.elapsedMs.toFixed(2)}ms`, result);
});

["Bee1", "Bee2", "Bee3"].forEach((bot) => {
  scenario(`${bot} opening smoke after e4`, () => {
    const game = createGame(["e4"]);
    const result = chooseBeeMove(bot, game);
    assert(isLegalMove(game, result.move), "bot returned illegal/null move", result);
  });
});

scenario("Bee3 opening smoke after e4 e5 Nf3 Nc6 Bc4", () => {
  const game = createGame(["e4", "e5", "Nf3", "Nc6", "Bc4"]);
  const result = chooseBeeMove("Bee3", game);
  assert(isLegalMove(game, result.move), "Bee3 returned illegal/null move", result);
});

async function main() {
  console.log("BEE SAFETY SCENARIOS\n");
  let passed = 0;
  let failed = 0;
  const failures = [];

  for (const item of scenarios) {
    try {
      await item.fn();
      passed += 1;
      console.log(`PASS ${item.name}`);
    } catch (error) {
      failed += 1;
      failures.push({ name: item.name, error });
      console.log(`FAIL ${item.name}`);
      console.log(`  expected: ${error.message}`);
      if (error.details) {
        const detail = Object.assign({}, error.details);
        if (detail.move) detail.move = moveLabel(detail.move);
        if (detail.trace && detail.trace.move) detail.trace.move = moveLabel(detail.trace.move);
        console.log(`  actual: ${JSON.stringify(detail, null, 2)}`);
      }
    }
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
