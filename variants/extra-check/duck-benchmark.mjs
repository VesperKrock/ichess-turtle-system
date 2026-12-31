import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { cpus } from "node:os";
import engine from "./fairy/stockfish.js";
import duck from "./duck.js";
import uci from "./duck-uci.js";

const initialization = performance.now();
const bot = await engine({ locateFile: file => fileURLToPath(new URL("./fairy/" + file, import.meta.url)) });
const initMs = Math.round(performance.now() - initialization);
const nodes = Number(process.env.ICHESS_DUCK_BENCH_NODES ?? 18000);

function until(pattern, command, report = () => {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      bot.removeMessageListener(listener);
      reject(new Error("Worker timeout for " + command));
    }, 15000);
    function listener(line) {
      report(line);
      if (!pattern.test(line)) return;
      clearTimeout(timer);
      bot.removeMessageListener(listener);
      resolve(line);
    }
    bot.addMessageListener(listener);
    bot.postMessage(command);
  });
}

await until(/^uciok$/, "uci");
bot.postMessage("setoption name UCI_Variant value duck");
bot.postMessage("setoption name UCI_Chess960 value false");
bot.postMessage("setoption name Use NNUE value false");
bot.postMessage("setoption name Hash value 24");
await until(/^readyok$/, "isready");

async function play(game, searchmoves) {
  const moves = game.history({ verbose: true }).map(uci.encode).join(" ");
  bot.postMessage("position fen " + game.initialFen() + (moves ? " moves " + moves : ""));
  let info;
  const start = performance.now();
  const line = await until(/^bestmove /, `go nodes ${nodes}${searchmoves ? " searchmoves " + searchmoves : ""}`, text => {
    const match = /^info depth (\d+).*?\bnodes (\d+)/.exec(text);
    if (match) info = { depth: Number(match[1]), nodes: Number(match[2]) };
  });
  const move = uci.decode(line);
  const draft = game.preview(move);
  assert.ok(draft, `Invalid piece move in ${game.fen()}: ${line}`);
  if (draft.move.captured === "k") delete move.duck;
  const event = game.makeMove(move);
  assert.ok(event, `Invalid compound move in ${game.fen()}: ${line}`);
  return { event, ms: performance.now() - start, ...info, line };
}

console.log(JSON.stringify({ engine: "Fairy-Stockfish b2e693e", initMs, nodes, cpu: cpus()[0].model, threads: 1, node: process.version }));

for (const [name, fen, forced, check] of [
  ["immediate king capture", "7k/7Q/8/8/8/8/8/K7 w - - 0 1", null,
    game => assert.deepEqual(game.status(), { state: "win", winner: "w", reason: "capture-king" })],
  ["defensive blocker selected by search", "4r2k/8/8/8/8/8/P7/4K3 w - - 0 1", "a2a3,a3e2 a2a3,a3g2",
    game => assert.equal(game.duckSquare(), "e2")],
  ["castle through attack", "4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1", "e1g1,g1h1",
    game => { assert.equal(game.get("g1").type, "k"); assert.equal(game.get("f1").type, "r"); }],
  ["en passant and placement on removed pawn square", "7k/8/8/3pP3/8/8/8/4K3 w - d6 0 2", "e5d6,d6d5",
    game => assert.equal(game.duckSquare(), "d5")],
  ["underpromotion", "1r5k/P7/8/8/8/8/8/4K3 w - - 0 1", "a7b8n,b8a7",
    game => assert.equal(game.get("b8").type, "n")]
]) {
  const game = duck.create(fen);
  const result = await play(game, forced);
  check(game);
  console.log(JSON.stringify({ tactic: name, san: result.event.san, ms: Math.round(result.ms), depth: result.depth, nodes: result.nodes }));
}

for (const opening of [["e4@d5", "Nc6@e2"], ["d4@e6", "c5@d2"], ["Nf3@a6", "d5@c3"]]) {
  bot.postMessage("ucinewgame");
  await until(/^readyok$/, "isready");
  const game = duck.create();
  opening.forEach(move => assert.ok(game.move(move)));
  const search = [];
  const cpu = process.cpuUsage();
  const start = performance.now();
  while (game.history().length < 84 && game.status().state === "ongoing") search.push(await play(game));
  assert.ok(search.length >= 12, "self-play was too short to validate repeated search");
  const times = search.map(move => move.ms).sort((a, b) => a - b);
  const usage = process.cpuUsage(cpu);
  const average = key => Number((search.reduce((total, move) => total + (move[key] ?? 0), 0) / search.length).toFixed(1));
  console.log(JSON.stringify({ opening, turns: game.history().length, totalMs: Math.round(performance.now() - start),
    cpuMs: Math.round((usage.user + usage.system) / 1000), rssMiB: Math.round(process.memoryUsage().rss / 1048576),
    p50Ms: Math.round(times[Math.floor(times.length * 0.5)]), p95Ms: Math.round(times[Math.floor(times.length * 0.95)]),
    avgDepth: average("depth"), avgNodes: average("nodes"), result: game.status(), record: game.history().join(" ") }));
}
