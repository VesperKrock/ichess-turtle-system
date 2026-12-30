import { Chess } from "./vendor/chess-mjs/Chess.mjs";
import * as setupModule from "./chess960-setup.js";

const positions = setupModule.default ?? globalThis.IChess960Setup;
const squares = /^[a-h][1-8]$/;
const variantId = "chess960";
const ongoing = Object.freeze({ state: "ongoing", reason: null, winner: null });

function create(input = positions.setup("fixed-king", 518)) {
  const setup = Object.freeze(positions.setup(input.mode, input.id));
  let board;
  let frames;
  let counts;
  let moves;
  let result;

  function positionKey() {
    const key = board.fen().split(" ").slice(0, 4);
    if (key[3] !== "-" && !board.moves({ verbose: true }).some(move => move.flags.includes("e"))) key[3] = "-";
    return key.join(" ");
  }

  function load(fen) {
    const next = new Chess({ chess960: true });
    if (typeof fen !== "string" || !next.load(fen)) return false;
    board = next;
    frames = [positionKey()];
    counts = new Map([[frames[0], 1]]);
    moves = [];
    result = null;
    return true;
  }

  load(setup.fen);

  function status() {
    if (result) return result;
    if (board.in_checkmate()) {
      result = { state: "win", reason: "checkmate", winner: board.turn() === "w" ? "b" : "w" };
    } else {
      const reason = board.in_stalemate() ? "stalemate" : board.insufficient_material() ? "insufficient" :
        counts.get(frames.at(-1)) >= 3 ? "threefold" : Number(board.fen().split(" ")[4]) >= 100 ? "draw" : null;
      result = reason ? { state: "draw", reason, winner: null } : ongoing;
    }
    return result;
  }

  function move(input, options) {
    if (!input || status().state !== "ongoing") return null;
    const played = board.move(input, options);
    if (!played) return null;
    const key = positionKey();
    frames.push(key);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    moves.push(played);
    result = null;
    return { ...played };
  }

  function undo() {
    if (!moves.length) return null;
    board.undo();
    const key = frames.pop();
    const remaining = counts.get(key) - 1;
    if (remaining) counts.set(key, remaining);
    else counts.delete(key);
    result = null;
    return { ...moves.pop() };
  }

  return {
    variantId, setup, status, move, undo, load,
    undoMove: undo,
    reset: () => load(setup.fen),
    board: () => board.board(),
    get: square => board.get(square),
    turn: () => board.turn(),
    fen: () => board.fen(),
    moves: options => board.moves(options),
    history: options => options?.verbose ? moves.map(played => ({ ...played })) : moves.map(played => played.san),
    in_check: () => board.in_check(),
    in_checkmate: () => status().reason === "checkmate",
    in_stalemate: () => status().reason === "stalemate",
    insufficient_material: () => board.insufficient_material(),
    in_threefold_repetition: () => counts.get(frames.at(-1)) >= 3,
    in_draw: () => status().state === "draw",
    game_over: () => status().state !== "ongoing",
    makeMove(input) {
      if (!input || !squares.test(input.from ?? "") || !squares.test(input.to ?? "")) return null;
      const promotion = board.get(input.from)?.type === "p" && /^[18]$/.test(input.to[1]);
      if (promotion ? !["q", "r", "b", "n"].includes(input.promotion) : input.promotion !== undefined) return null;
      return move(input);
    },
    exportState() {
      return { variantId, setup: { ...setup }, fen: board.fen(), moves: moves.map(played => ({ ...played })) };
    }
  };
}

function fromState(state) {
  if (state?.variantId !== variantId || !state.setup || !Array.isArray(state.moves)) throw new Error("Invalid Chess960 state");
  const game = create(state.setup);
  if (state.setup.fen !== game.setup.fen) throw new Error("Invalid Chess960 initial FEN");
  for (const input of state.moves) if (!game.makeMove(input)) throw new Error("Illegal Chess960 move history");
  if (state.fen !== game.fen()) throw new Error("Invalid Chess960 current FEN");
  return game;
}

function fromText(text) {
  const tag = name => new RegExp('^\\s*\\[' + name + '\\s+"([^"\\r\\n]+)"\\]\\s*$', "im").exec(text)?.[1];
  const fen = tag("FEN");
  const id = tag("Chess960Position");
  const mode = tag("Chess960Mode") ?? "full-960";
  if (!fen) throw new Error("Missing Chess960 initial FEN");
  if (id !== undefined && !/^\d{1,3}$/.test(id)) throw new Error("Invalid Chess960 position ID");
  const setup = id === undefined ? positions.fromFen(fen, mode) : positions.setup(mode, Number(id));
  const game = create(setup);
  if (!game.load(fen) || game.fen() !== setup.fen) throw new Error("Mismatched Chess960 setup");
  return setup;
}

export const chess960 = { ...positions, create, fromState, fromText };
globalThis.IChess960 = chess960;
