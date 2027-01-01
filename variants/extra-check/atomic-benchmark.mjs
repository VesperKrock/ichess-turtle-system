import assert from "node:assert/strict";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import engine from "./fairy/stockfish.js";
import atomic from "./atomic.js";

const begin = performance.now();
const bot = await engine({ locateFile: file => fileURLToPath(new URL("./fairy/" + file, import.meta.url)) });
const initMs = Math.round(performance.now() - begin);
const nodes = 12000;
const uci = move => move.from + move.to + (move.promotion ?? "");

function command(input, end) {
  return new Promise((resolve, reject) => {
    const lines = [];
    const timer = setTimeout(() => {
      bot.removeMessageListener(listener);
      reject(Error("UCI reply timeout for " + input));
    }, 12000);
    function listener(line) {
      lines.push(line);
      if (!end.test(line)) return;
      clearTimeout(timer);
      bot.removeMessageListener(listener);
      resolve(lines);
    }
    bot.addMessageListener(listener);
    bot.postMessage(input);
  });
}

const options = await command("uci", /^uciok$/);
assert.ok(options.some(line => line.startsWith("option name UCI_Variant") && /\bvar atomic\b/.test(line)));
bot.postMessage("setoption name UCI_Variant value atomic");
bot.postMessage("setoption name UCI_Chess960 value false");
bot.postMessage("setoption name Use NNUE value false");
bot.postMessage("setoption name Hash value 24");
await command("isready", /^readyok$/);
console.log(JSON.stringify({ atomicAdvertised: true, initMs, cpu: cpus()[0].model, threads: 1, nodes, hashMiB: 24 }));

async function search(game, forced = "") {
  const moves = game.history({ verbose: true }).map(uci).join(" ");
  bot.postMessage("position fen " + game.initialFen() + (moves ? " moves " + moves : ""));
  const at = performance.now();
  const lines = await command(`go nodes ${nodes}${forced ? " searchmoves " + forced : ""}`, /^bestmove /);
  const ms = performance.now() - at;
  const match = /^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?\b/.exec(lines.at(-1));
  assert.ok(match, lines.at(-1));
  const [, from, to, promotion] = match;
  const move = game.makeMove({ from, to, promotion });
  assert.ok(move, `WASM proposed an illegal move ${from}${to} in ${game.fen()}`);
  const report = lines.map(line => /^info depth (\d+).*?\bnodes (\d+)/.exec(line)).filter(Boolean).at(-1);
  return { move, ms, depth: Number(report?.[1] ?? 0), nodes: Number(report?.[2] ?? 0) };
}

for (const fixture of [
  { name: "win by explosion despite direct check", fen: "4r3/7k/7p/8/8/7R/8/4K3 w - - 0 1",
    verify: (game, move) => { assert.equal(uci(move), "h3h6"); assert.equal(game.status().reason, "king-explosion"); } },
  { name: "en passant target", fen: "7k/2r1n3/2n1B3/3pP3/2R5/8/8/K7 w - d6 0 1", forced: "e5d6",
    verify: (game, move) => { assert.equal(move.explosion.center, "d6"); assert.equal(game.get("c4").type, "r"); } },
  { name: "castling", fen: "4k2r/8/8/8/8/8/8/R3K2R w KQk - 0 1", forced: "e1g1",
    verify: (game, move) => { assert.equal(game.get("f1").type, "r"); assert.equal(move.san, "O-O"); } },
  { name: "underpromotion", fen: "7k/P7/8/8/8/8/8/K7 w - - 0 1", forced: "a7a8n",
    verify: game => assert.equal(game.get("a8").type, "n") }
]) {
  const game = atomic.create(fixture.fen);
  const result = await search(game, fixture.forced);
  fixture.verify(game, result.move);
  console.log(JSON.stringify({ tactic: fixture.name, san: result.move.san, ms: Math.round(result.ms), depth: result.depth }));
}

for (const opening of [["Nf3", "f6"], ["e4", "Nc6"], ["d4", "d5"]]) {
  bot.postMessage("ucinewgame");
  await command("isready", /^readyok$/);
  const game = atomic.create();
  for (const move of opening) assert.ok(game.move(move));
  const searches = [];
  while (game.status().state === "ongoing" && searches.length < 80) searches.push(await search(game));
  assert.ok(searches.length >= 12, "Self-play was too short");
  const times = searches.map(result => result.ms).sort((a, b) => a - b);
  const quantile = p => Math.round(times[Math.floor(times.length * p)]);
  console.log(JSON.stringify({ opening, plies: game.history().length, p50Ms: quantile(.5), p95Ms: quantile(.95),
    meanDepth: Number((searches.reduce((sum, result) => sum + result.depth, 0) / searches.length).toFixed(1)),
    result: game.status(), moves: game.history() }));
}
