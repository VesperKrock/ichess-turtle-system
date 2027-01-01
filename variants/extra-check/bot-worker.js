"use strict";

importScripts("fairy/stockfish.js");
importScripts("duck-uci.js");
const engine = Stockfish({ locateFile: file => new URL("fairy/" + file, self.location.href).href });
const variants = { "three-check": "3check", "king-of-the-hill": "kingofthehill", chess960: "chess", "duck-chess": "duck", atomic: "atomic" };
let lastVariant;
let configuredHash;

self.onmessage = async ({ data }) => {
  try {
    const { variant, moves, time, hash, initialFen } = data;
    if (!Object.hasOwn(variants, variant) || !Array.isArray(moves)) throw new Error("Invalid Bot request");
    const duck = variant === "duck-chess";
    const atomic = variant === "atomic";
    const uci = moves.map(duck ? IChessDuckUci.encode : ({ from, to, promotion }) => from + to + (promotion ?? "")).join(" ");
    const chess960 = variant === "chess960";
    if (chess960 && !/^[a-z0-9/]+ w [A-H]{2}[a-h]{2} - 0 1$/i.test(initialFen ?? "")) throw new Error("Invalid Chess960 start");
    if (duck && !/^[pnbrqk1-8*/]+ [wb] (?:-|K?Q?k?q?) (?:-|[a-h][36]) \d+ [1-9]\d*$/i.test(initialFen ?? "")) {
      throw new Error("Invalid Duck Chess start");
    }
    if (atomic && !/^[pnbrqk1-8/]+ [wb] (?:-|K?Q?k?q?) (?:-|[a-h][36]) \d+ [1-9]\d*$/i.test(initialFen ?? "")) {
      throw new Error("Invalid Atomic Chess start");
    }
    const bot = await engine;
    let report;
    const listen = line => {
      if (line.startsWith("info depth ")) {
        const match = /^info depth (\d+).*?\bnodes (\d+)/.exec(line);
        if (match) report = { depth: Number(match[1]), nodes: Number(match[2]) };
      }
      if (!line.startsWith("bestmove ")) return;
      bot.removeMessageListener(listen);
      if (duck) {
        self.postMessage({ move: IChessDuckUci.decode(line), report });
        return;
      }
      const move = /^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?\b/.exec(line);
      self.postMessage({ move: move ? { from: move[1], to: move[2], promotion: move[3] } : null, report });
    };
    bot.addMessageListener(listen);
    if (lastVariant !== variant) {
      bot.postMessage("setoption name UCI_Variant value " + variants[variant]);
      bot.postMessage("setoption name UCI_Chess960 value " + chess960);
      bot.postMessage("setoption name Use NNUE value false");
      bot.postMessage("ucinewgame");
      lastVariant = variant;
    }
    if (configuredHash !== hash) {
      bot.postMessage("setoption name Hash value " + hash);
      configuredHash = hash;
    }
    bot.postMessage((chess960 || duck || atomic ? "position fen " + initialFen : "position startpos") + (uci ? " moves " + uci : ""));
    bot.postMessage("go movetime " + time + " depth 24");
  } catch {
    self.postMessage({ move: null });
  }
};
