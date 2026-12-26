import { TwinKings } from "../twin-kings/engine.mjs";

export const FENS = {
  singleCheck: "k6k/8/8/8/8/8/r7/K6K w - - 0 1",
  doubleCheck: "k6k/8/8/8/K2r4/8/5B2/3K4 w - - 0 1",
  singleMate: "k7/8/7k/8/8/8/1R6/2R1K2K w - - 99 1",
  doubleMate: "r1k4k/8/8/8/n7/8/8/K2K4 b - - 99 1",
  avoidMate: "r1k4k/8/8/8/n7/8/8/K2K4 w - - 0 1",
  mateTwo: "4n3/4k3/6RK/5K1p/8/5k2/8/6R1 w - - 0 1",
  rook: "k6k/4P3/8/8/8/8/8/K6K w - - 0 1",
  bishop: "8/4P3/2k3k1/8/8/8/8/K6K w - - 0 1",
  knight: "8/4P3/3k1k2/8/8/8/8/K6K w - - 0 1",
  enPassant: "k6k/8/8/4KPp1/8/8/8/K7 w - g6 0 2",
  pinnedEP: "k6k/8/8/4KPpr/8/8/8/K7 w - g6 0 2",
  drawToSave: "k6k/rr6/8/8/8/8/6P1/3K3K w - - 99 1"
};

export const PROMOTION_MATES = ["r", "b", "n"].map((type, index) => ({
  name: ["rook", "bishop", "knight"][index],
  move: "e7e8" + type,
  reason: "double-king-checkmate"
}));

export function afterMove(game, move, run) {
  if (!game.makeMove(move)) throw new Error("Illegal fixture move");
  try {
    return run(game);
  } finally {
    game.unmakeMove();
  }
}

export function allowsMate(game, move) {
  return afterMove(game, move, next => next.status().state === "ongoing" &&
    next.legalMoves().some(reply => afterMove(next, reply, position => position.status().state === "win")));
}

// Comparison player takes immediate mates and checks, then prioritizes material
// and discounts the opponent's most valuable available capture on the next turn.
export function tacticalBaseline(game) {
  const value = { p: 100, r: 525, n: 325, b: 335, k: 0 };
  let best;
  let high = -Infinity;
  for (const move of game.legalMoves()) {
    const score = afterMove(game, move, next => {
      const status = next.status();
      if (status.state === "win") return 100_000;
      if (status.state === "draw") return 0;
      const gain = (value[move.captured] ?? 0) + (move.promotion ? value[move.promotion] - 100 : 0);
      const reply = Math.max(0, ...next.legalMoves().map(candidate => value[candidate.captured] ?? 0));
      return gain - reply + status.checkedKings.length * 28;
    });
    if (score > high) {
      high = score;
      best = move;
    }
  }
  return best;
}

export function position(name, coordinates = []) {
  const game = new TwinKings(FENS[name]);
  for (const key of coordinates) {
    if (!game.makeMove({ from: key.slice(0, 2), to: key.slice(2, 4), promotion: key[4] })) throw new Error(key);
  }
  return game;
}
