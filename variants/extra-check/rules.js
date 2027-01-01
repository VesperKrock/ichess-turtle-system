(function (root) {
  "use strict";

  const names = {
    "three-check": { vi: "Cờ Ba Lần Chiếu", en: "Three-Check Chess" },
    "king-of-the-hill": { vi: "Cờ Vua Lên Đồi", en: "King of the Hill" },
    chess960: { vi: "Chess960", en: "Chess960" },
    "duck-chess": { vi: "Cờ Vịt", en: "Duck Chess" },
    atomic: { vi: "Cờ Nổ", en: "Atomic Chess" }
  };
  const hills = new Set(["d4", "e4", "d5", "e5"]);
  const other = { w: "b", b: "w" };
  const isVariant = id => Object.hasOwn(names, id);
  const isHill = square => hills.has(square);
  const chess960 = () => root.IChess960 ?? (typeof require === "function" ? require("./chess960.mjs").chess960 : null);
  const duckRules = () => root.IChessDuck ?? (typeof require === "function" ? require("./duck.js") : null);
  const atomicRules = () => root.IChessAtomic ?? (typeof require === "function" ? require("./atomic.js") : null);
  const headerPattern = /^\s*\[Variant\s+"([^"\r\n]+)"\]\s*$/im;

  function variantFromText(text) {
    const name = headerPattern.exec(text)?.[1].toLowerCase();
    if (name === "three-check chess" || name === "threecheck" || name === "3check") return "three-check";
    if (name === "king of the hill" || name === "kingofthehill") return "king-of-the-hill";
    if (name === "fischerandom" || name === "fischer random") return "chess960";
    if (name === "duck chess" || name === "duck") return "duck-chess";
    if (name === "atomic chess") return "atomic";
    return isVariant(name) ? name : null;
  }

  function record(id, text, result, setup) {
    if (!isVariant(id)) return text;
    const score = result?.winner === "w" ? "1-0" : result?.winner === "b" ? "0-1" :
      result?.state === "draw" ? "1/2-1/2" : "*";
    const tags = ['[Variant "' + id + '"]', '[Result "' + score + '"]'];
    if (id === "chess960") {
      if (!setup) throw new Error("Missing Chess960 setup for record");
      tags.push('[SetUp "1"]', '[FEN "' + setup.fen + '"]',
        '[Chess960Mode "' + setup.mode + '"]', '[Chess960Position "' + setup.id + '"]');
    }
    if (id === "duck-chess" && typeof setup === "string" && setup !== duckRules().start) {
      tags.push('[SetUp "1"]', '[FEN "' + setup + '"]');
    }
    if (id === "atomic" && typeof setup === "string" && setup !== atomicRules().start) {
      tags.push('[SetUp "1"]', '[FEN "' + setup + '"]');
    }
    if (result?.reason) tags.push('[Termination "' + result.reason + '"]');
    return tags.join("\n") + "\n\n" + text;
  }

  // Keep the Standard Chess object and its legal move/SAN implementation. Track
  // the extra state only on games explicitly created for one of these variants.
  function create(Chess, id, fen) {
    if (!isVariant(id)) throw new Error("Unknown 8×8 variant");
    if (id === "chess960") return chess960().create(fen);
    if (id === "duck-chess") return duckRules().create(fen ?? undefined);
    if (id === "atomic") return atomicRules().create(fen ?? undefined);
    const chess = new Chess();
    if (fen && !chess.load(fen)) throw new Error("Invalid initial FEN");
    const { move, undo, reset, load } = chess;
    let frames = [];
    let counts = new Map();
    const win = (winner, reason, square) => ({ state: "win", winner, reason, ...(square ? { square } : {}) });
    const draw = reason => ({ state: "draw", winner: null, reason });
    const ongoing = { state: "ongoing", winner: null, reason: null };

    function key(lives) {
      const [placement, turn, castling, ep] = chess.fen().split(" ");
      const relevantEp = ep !== "-" && chess.moves({ verbose: true }).some(m => m.flags.includes("e"));
      return [placement, turn, castling, relevantEp ? ep : "-", ...(id === "three-check" ? [lives.w, lives.b] : [])].join(" ");
    }

    function init() {
      const lives = { w: 3, b: 3 };
      const position = key(lives);
      frames = [{ lives, position, result: null, hit: null }];
      counts = new Map([[position, 1]]);
    }

    function status() {
      const frame = frames.at(-1);
      if (frame.result) return frame.result;
      if (chess.in_checkmate()) frame.result = win(other[chess.turn()], "checkmate");
      else if (chess.in_stalemate()) frame.result = draw("stalemate");
      else if (counts.get(frame.position) >= 3) frame.result = draw("threefold");
      else if (id === "three-check" && !/[pqrbn]/i.test(chess.fen().split(" ")[0])) frame.result = draw("insufficient");
      else if (Number(chess.fen().split(" ")[4]) >= 100) frame.result = draw("draw");
      else frame.result = ongoing;
      return frame.result;
    }

    init();
    Object.assign(chess, {
      variantId: id,
      status,
      lives: () => ({ ...frames.at(-1).lives }),
      lastHit: () => frames.at(-1).hit,
      move(input, options) {
        if (status().state !== "ongoing") return null;
        const applied = move(input, options);
        if (!applied) return null;

        const lives = { ...frames.at(-1).lives };
        let result = null;
        let hit = null;
        if (id === "three-check" && chess.in_check()) {
          const color = chess.turn();
          lives[color]--;
          hit = { color, heart: lives[color], ply: frames.length };
          if (lives[color] === 0) result = win(applied.color, "third-check");
        } else if (id === "king-of-the-hill" && applied.piece === "k" && isHill(applied.to)) {
          result = win(applied.color, "hill-win", applied.to);
        }
        const position = key(lives);
        frames.push({ lives, position, result, hit });
        counts.set(position, (counts.get(position) ?? 0) + 1);
        return applied;
      },
      undo() {
        const undone = undo();
        if (undone) {
          const { position } = frames.pop();
          const remaining = counts.get(position) - 1;
          if (remaining) counts.set(position, remaining);
          else counts.delete(position);
        }
        return undone;
      },
      reset() {
        reset();
        init();
      },
      load(input) {
        if (!load(input)) return false;
        init();
        return true;
      },
      makeMove(input) {
        if (!input || !/^[a-h][1-8]$/.test(input.from ?? "") || !/^[a-h][1-8]$/.test(input.to ?? "") ||
            (input.promotion !== undefined && !["q", "r", "b", "n"].includes(input.promotion))) return null;
        const promotion = chess.get(input.from)?.type === "p" && /^[18]$/.test(input.to[1]);
        if (promotion !== Boolean(input.promotion)) return null;
        return chess.move(input);
      },
      undoMove: () => chess.undo(),
      exportState() {
        return { variantId: id, fen: chess.fen(), lives: chess.lives(), moves: chess.history({ verbose: true }) };
      }
    });
    return chess;
  }

  function fromState(Chess, id, state) {
    if (id === "chess960") return chess960().fromState(state);
    if (id === "duck-chess") return duckRules().fromState(state);
    if (id === "atomic") return atomicRules().fromState(state);
    if (state.variantId !== id || !Array.isArray(state.moves)) throw new Error("Invalid variant state");
    const game = create(Chess, id);
    for (const move of state.moves) {
      if (!game.makeMove({ from: move.from, to: move.to, promotion: move.promotion })) throw new Error("Invalid variant move history");
    }
    const lives = game.lives();
    if (game.fen() !== state.fen || lives.w !== state.lives?.w || lives.b !== state.lives?.b) {
      throw new Error("Invalid variant position");
    }
    return game;
  }

  const api = { names, chess960, isVariant, isHill, variantFromText, record, create, fromState };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IChessExtraRules = api;
})(globalThis);
