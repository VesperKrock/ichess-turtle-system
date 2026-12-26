import { TwinKings } from "./engine.mjs";
import { evaluate, movePriority } from "./bot-evaluation.mjs";

export const BOT_BUDGET_MS = 1050;
const MATE = 100_000;
const LIMIT = Symbol("search budget reached");

export function moveKey(move) {
  return move.from + move.to + (move.promotion ?? "");
}

export function legalFallback(moves) {
  return moves.reduce((best, move) => !best || movePriority(move) > movePriority(best) ? move : best, null);
}

export function searchMove(state, {
  budgetMs = BOT_BUDGET_MS,
  maxNodes = 200_000,
  useTable = true,
  onBest = () => {}
} = {}) {
  const started = performance.now();
  const deadline = started + budgetMs;
  const game = TwinKings.fromState({ ...state, redo: [] });
  const opening = game.status();
  const legal = opening.state === "ongoing" ? game.legalMoves() : [];
  let move = legalFallback(legal);
  let score = null;
  let depth = 0;
  let nodes = 0;
  let forced = false;
  // Use transpositions only for ordering. Bounds would also need the full draw history.
  const ordering = useTable ? new Map() : null;

  function checkpoint() {
    if (nodes >= maxNodes || performance.now() >= deadline) throw LIMIT;
  }

  function enter() {
    if ((nodes & 7) === 0 || nodes >= maxNodes) checkpoint();
    nodes++;
  }

  function terminal(status, ply) {
    return status.state === "win" ? -MATE + ply : 0;
  }

  function ordered(moves, hint) {
    return moves.map(candidate => ({
      candidate,
      rank: (hint === moveKey(candidate) ? MATE : 0) + movePriority(candidate)
    })).sort((a, b) => b.rank - a.rank).map(entry => entry.candidate);
  }

  function play(candidate, evaluateChild) {
    if (!game.makeMove(candidate)) throw new Error("Search received an illegal move");
    try {
      return -evaluateChild();
    } finally {
      game.unmakeMove();
    }
  }

  function leaf(ply) {
    enter();
    const status = game.status();
    return status.state === "ongoing" ? evaluate(game, status, game.legalMoves().length) : terminal(status, ply);
  }

  function visit(remaining, alpha, beta, ply, quietDepth = 2) {
    enter();
    const status = game.status();
    if (status.state !== "ongoing") return terminal(status, ply);
    const legal = game.legalMoves();
    const inCheck = status.checkedKings.length > 0;
    const quiet = remaining <= 0;
    let best = -Infinity;
    let candidates = legal;
    if (quiet && !inCheck) {
      best = evaluate(game, status, legal.length);
      if (best >= beta || quietDepth <= 0) return best;
      alpha = Math.max(alpha, best);
      candidates = legal.filter(candidate => candidate.captured || candidate.promotion);
    }

    const key = quiet || !ordering ? null : game.positionKey();
    let bestMove;
    for (const candidate of ordered(candidates, key ? ordering.get(key) : null)) {
      const value = play(candidate, () => quiet && quietDepth <= 0
        ? leaf(ply + 1)
        : visit(remaining - 1, -beta, -alpha, ply + 1, quiet ? quietDepth - 1 : quietDepth));
      if (value > best) {
        best = value;
        bestMove = candidate;
      }
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    if (key && bestMove && ordering.size < 40_000) ordering.set(key, moveKey(bestMove));
    return best;
  }

  if (legal.length === 1) {
    forced = true;
  } else if (move) {
    try {
      // Only replace the published move when the complete root iteration finishes.
      for (let iteration = 1; ; iteration++) {
        let bestScore = -Infinity;
        let next;
        for (const candidate of ordered(legal, moveKey(move))) {
          checkpoint();
          const value = play(candidate, () => visit(iteration - 1, -Infinity, -bestScore, 1));
          if (value > bestScore) {
            bestScore = value;
            next = candidate;
          }
        }
        move = next;
        score = bestScore === 0 ? 0 : bestScore;
        depth = iteration;
        onBest({ move, score, depth, nodes });
        if (score >= MATE - depth) break;
      }
    } catch (error) {
      if (error !== LIMIT) throw error;
    }
  }
  return { move, score, depth, nodes, elapsedMs: performance.now() - started,
    fallback: Boolean(move && !depth && !forced), forced };
}
