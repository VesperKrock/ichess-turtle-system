import assert from "node:assert/strict";
import { Chess } from "../../chess.js";
import rules from "./rules.js";
import Stockfish from "./fairy/stockfish.js";

const start = performance.now();
const engine = await Stockfish();
const initMs = Math.round(performance.now() - start);
const variantUci = { "three-check": "3check", "king-of-the-hill": "kingofthehill" };
const time = Number(process.env.ICHESS_BENCH_TIME_MS ?? 700);
const nodes = Number(process.env.ICHESS_BENCH_NODES ?? 24000);
const plies = Number(process.env.ICHESS_BENCH_PLIES ?? 100);
const seed = 19286;

function request(commands, end) {
  return new Promise((resolve, reject) => {
    const output = [];
    const started = performance.now();
    const timer = setTimeout(() => {
      engine.removeMessageListener(receive);
      reject(new Error("Fairy-Stockfish timeout"));
    }, 15000);
    function receive(line) {
      output.push(line);
      if (!line.startsWith(end)) return;
      clearTimeout(timer);
      engine.removeMessageListener(receive);
      resolve({ output, line, ms: Math.round(performance.now() - started) });
    }
    engine.addMessageListener(receive);
    commands.forEach(command => engine.postMessage(command));
  });
}

const uci = await request(["uci"], "uciok");
for (const name of Object.values(variantUci)) assert.ok(uci.output.some(line => line.includes("var " + name)));
console.log(JSON.stringify({ initMs, seed, nodes, timeMs: time, maxPlies: plies, node: process.version,
  rssMiB: Math.round(process.memoryUsage().rss / 2 ** 20) }));

const line = game => game.history({ verbose: true }).map(m => m.from + m.to + (m.promotion ?? "")).join(" ");
async function search(variant, position, limit, fresh = false) {
  const query = fresh ? [
    "setoption name UCI_Variant value " + variantUci[variant],
    "setoption name Use NNUE value false",
    "setoption name Hash value 24", "ucinewgame"
  ] : [];
  const reply = await request([...query, position, "go " + limit + " depth 24"], "bestmove ");
  const uciMove = /^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?\b/.exec(reply.line);
  assert.ok(uciMove, reply.line);
  const stats = reply.output.filter(x => x.startsWith("info depth ")).at(-1);
  return { uci: uciMove[1] + uciMove[2] + (uciMove[3] ?? ""),
    move: { from: uciMove[1], to: uciMove[2], promotion: uciMove[3] },
    ms: reply.ms, depth: Number(/\bdepth (\d+)/.exec(stats)?.[1]),
    nodes: Number(/\bnodes (\d+)/.exec(stats)?.[1]) };
}

const fixtures = [
  ["Three-Check wins immediately", "three-check", "e4 d5 Bb5+ c6 Bxc6+ Nd7", null, "third-check"],
  ["Three-Check saves its last life", "three-check", "e4 d5 Bb5+ c6 Bxc6+", null, "defend"],
  ["Three-Check mate", "three-check", "f3 e5 g4", null, "checkmate"],
  ["KOTH wins immediately", "king-of-the-hill", "e4 a6 Ke2 a5 Ke3 a4", null, "hill-win"],
  ["KOTH stops the king", "king-of-the-hill", "", "4k3/7p/4p3/8/4P3/4K3/8/8 b - - 0 1", "defend"],
  ["KOTH mate", "king-of-the-hill", "f3 e5 g4", null, "checkmate"]
];
for (const [name, variant, opening, fen, goal] of fixtures) {
  const game = rules.create(Chess, variant, fen);
  for (const san of opening.split(" ").filter(Boolean)) assert.ok(game.move(san), san);
  const position = fen ? "position fen " + fen : "position startpos moves " + line(game);
  const result = await search(variant, position, "movetime " + time, true);
  assert.ok(game.makeMove(result.move), name + " " + result.uci);
  if (goal === "defend") {
    assert.equal(game.status().state, "ongoing");
    for (const reply of game.moves({ verbose: true })) {
      assert.ok(game.move(reply), reply.san);
      assert.notEqual(game.status().state, "win", name + " allowed " + reply.san + " after " + result.uci);
      game.undo();
    }
  } else {
    assert.equal(game.status().reason, goal, name + " " + result.uci);
  }
  console.log(JSON.stringify({ fixture: name, move: result.uci, depth: result.depth, nodes: result.nodes, ms: result.ms }));
}

for (const variant of Object.keys(variantUci)) {
  const game = rules.create(Chess, variant);
  let random = seed;
  for (let i = 0; i < 4; i++) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const legal = game.moves({ verbose: true });
    assert.ok(game.move(legal[random % legal.length]));
  }
  const opening = line(game);
  const results = [];
  for (let ply = 0; ply < plies && game.status().state === "ongoing"; ply++) {
    const result = await search(variant, "position startpos moves " + line(game), "nodes " + nodes, ply === 0);
    assert.ok(game.makeMove(result.move), result.uci);
    results.push(result);
  }
  const ms = results.map(x => x.ms).sort((a, b) => a - b);
  const averageDepth = results.reduce((sum, value) => sum + value.depth, 0) / results.length;
  console.log(JSON.stringify({ variant, opening, searchedPlies: results.length, outcome: game.status(),
    medianMs: ms[Math.floor(ms.length / 2)], maxMs: ms.at(-1), averageDepth: +averageDepth.toFixed(1),
    rssMiB: Math.round(process.memoryUsage().rss / 2 ** 20), san: game.history() }));
}
