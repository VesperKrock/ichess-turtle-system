import assert from "node:assert/strict";
import Stockfish from "./fairy/stockfish.js";
import { chess960 } from "./chess960.mjs";

const now = () => Math.round(performance.now());
const started = now();
const engine = await Stockfish();
const initMs = now() - started;
const nodes = Number(process.env.ICHESS_960_BENCH_NODES ?? 16000);
const plies = Number(process.env.ICHESS_960_BENCH_PLIES ?? 64);

function request(commands, end) {
  return new Promise((resolve, reject) => {
    const lines = [];
    const begin = now();
    const timer = setTimeout(() => {
      engine.removeMessageListener(receive);
      reject(new Error("Chess960 engine timeout"));
    }, 15000);
    function receive(line) {
      lines.push(line);
      if (!line.startsWith(end)) return;
      clearTimeout(timer);
      engine.removeMessageListener(receive);
      resolve({ lines, line, ms: now() - begin });
    }
    engine.addMessageListener(receive);
    commands.forEach(command => engine.postMessage(command));
  });
}

const uci = await request(["uci"], "uciok");
assert.ok(uci.lines.some(line => line.startsWith("option name UCI_Chess960")));
await request(["setoption name UCI_Variant value chess", "setoption name UCI_Chess960 value true",
  "setoption name Use NNUE value false", "setoption name Hash value 24", "isready"], "readyok");

async function search(position, args) {
  const response = await request(["position fen " + position, "go " + args], "bestmove ");
  const match = /^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?\b/.exec(response.line);
  assert.ok(match, response.line);
  const info = response.lines.filter(line => line.startsWith("info depth ")).at(-1) ?? "";
  return { move: { from: match[1], to: match[2], promotion: match[3] }, ms: response.ms,
    depth: Number(/\bdepth (\d+)/.exec(info)?.[1]), nodes: Number(/\bnodes (\d+)/.exec(info)?.[1]) };
}

for (const [name, fen, target, expect] of [
  ["ordinary mate", "6k1/5ppp/8/8/8/8/6PP/R5K1 w - - 0 1", "", "checkmate"],
  ["stationary king", "4k3/8/8/8/8/8/8/6KR w H - 0 1", "g1h1", "O-O"],
  ["stationary rook", "4k3/8/8/8/8/8/8/4KR2 w F - 0 1", "e1f1", "O-O"],
  ["swap king and rook", chess960.setup("full-960", 3).fen, "f1g1", "O-O"]
]) {
  const game = chess960.create();
  assert.ok(game.load(fen));
  const reply = await search(fen, "movetime 700 depth 24" + (target ? " searchmoves " + target : ""));
  const played = game.makeMove(reply.move);
  assert.ok(played, name);
  assert.equal(target ? played.san : game.status().reason, expect);
  console.log(JSON.stringify({ fixture: name, ...reply, san: played.san }));
}

const seed = 19286;
for (const mode of ["fixed-king", "full-960"]) {
  let random = seed;
  const ids = chess960.ids(mode);
  const setup = chess960.setup(mode, ids[random % ids.length]);
  const game = chess960.create(setup);
  for (let i = 0; i < 4; i++) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const moves = game.moves({ verbose: true });
    assert.ok(game.move(moves[random % moves.length]));
  }
  await request(["ucinewgame", "isready"], "readyok");
  const samples = [];
  while (samples.length < plies && game.status().state === "ongoing") {
    const line = game.history({ verbose: true }).map(move => move.from + move.to + (move.promotion ?? "")).join(" ");
    const reply = await search(setup.fen + " moves " + line, "nodes " + nodes + " depth 24");
    assert.ok(game.makeMove(reply.move), JSON.stringify({ setup, reply, line }));
    samples.push(reply);
  }
  const ms = samples.map(sample => sample.ms).sort((a, b) => a - b);
  console.log(JSON.stringify({ mode, id: setup.id, seed, nodes, initMs, searchedPlies: samples.length,
    medianMs: ms[Math.floor(ms.length / 2)], maxMs: ms.at(-1),
    averageDepth: +(samples.reduce((sum, sample) => sum + sample.depth, 0) / samples.length).toFixed(1),
    rssMiB: Math.round(process.memoryUsage().rss / 2 ** 20), result: game.status(), san: game.history() }));
}
