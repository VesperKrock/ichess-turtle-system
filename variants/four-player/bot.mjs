import { SQUARES, legalMoves, applyLegal, checkingPieces, teamOf } from "./engine.mjs";

const VALUE = { p: 1, n: 3.1, b: 4.5, r: 5.2, q: 9, k: 0 };
const SEAT_INDEX = [0,1,2,3];
const WIN = 100000;
const EXPIRED = Symbol("deadline");

function evaluate(state) {
  const teams = state.ruleset === "Teams";
  if (state.result) {
    if (teams) return state.result.winnerTeam === null ? 0 : (state.result.winnerTeam === 0 ? WIN - state.ply : -WIN + state.ply);
    return state.result.rankings.map(({rank, points}) => (rank === 1 ? WIN / state.result.winners.length : -1000 * rank) + points);
  }
  const material = [0,0,0,0];
  const pressure = [0,0,0,0];
  for (const at of SQUARES) {
    const piece = state.board[at];
    if (!piece || piece.dead || piece.kind === "k") continue;
    const x = at % 14, y = Math.floor(at / 14);
    const advance = piece.seat === 0 ? y : piece.seat === 1 ? x : piece.seat === 2 ? 13-y : 13-x;
    const center = (13 - Math.abs(x - 6.5) - Math.abs(y - 6.5)) * 0.024;
    material[piece.seat] += VALUE[piece.kind] + center + (piece.kind === "p" ? Math.max(0, advance - 1) * .13 : 0);
  }
  for (const seat of SEAT_INDEX) {
    if (!state.live[seat]) continue;
    const checks = checkingPieces(state, seat);
    const waiting = (seat - state.turn + 4) % 4;
    pressure[seat] = checks.length ? 2.3 + checks.length * 1.45 + waiting * .12 : 0;
  }

  if (teams) {
    const score = (a,b) => material[a] + material[b] - pressure[a] - pressure[b] - Math.max(pressure[a],pressure[b]) * .7;
    return score(0,2) - score(1,3);
  }
  const scores = SEAT_INDEX.map(seat => state.points[seat] * 1.15 + material[seat] * .55 - pressure[seat] +
    (state.live[seat] ? 12 : 0));
  return scores.map((score, seat) => {
    const opponents = scores.filter((_, other) => other !== seat).sort((a,b)=>b-a);
    return score - opponents[0] * .7 - opponents[1] * .18 - opponents[2] * .12;
  });
}

function perspective(state, value) {
  return state.ruleset === "FFA" ? value[state.turn] : teamOf(state.turn) === 0 ? value : -value;
}

function ordering(state, move) {
  const capture = state.board[move.captureAt];
  const piece = state.board[move.from];
  return (capture?.kind === "k" && !capture.dead ? 100 : 0) +
    (capture && !capture.dead ? (capture.promoted && state.ruleset === "FFA" ? 1 : VALUE[capture.kind]) * 8 - VALUE[piece.kind] * .12 : 0) +
    (move.promotion ? VALUE[move.promotion] * 5 : 0) + (move.rookFrom !== undefined ? 2 : 0) +
    (move.double !== undefined ? .4 : 0);
}

export function chooseBaseline(state, strategy = "greedy", random = Math.random) {
  const moves = legalMoves(state);
  if (!moves.length) return null;
  if (strategy === "random") return moves[Math.min(moves.length-1, Math.floor(random() * moves.length))];
  let best = moves[0];
  let score = -Infinity;
  for (const move of moves) {
    const value = strategy === "tactical" ? perspective(state, evaluate(applyLegal(state,move).state)) : ordering(state,move);
    if (value > score) {
      best = move;
      score = value;
    }
  }
  return best;
}

export function search(state, { budgetMs = 350, maxDepth = 5, maxNodes = Infinity, beam = 7 } = {}) {
  const started = performance.now();
  const deadline = started + Math.max(1, budgetMs);
  const moves = legalMoves(state);
  if (!moves.length) return { move:null, depth:0, nodes:0, elapsedMs:performance.now()-started };
  const teams = state.ruleset === "Teams";
  let depth = 0, nodes = 0, best = moves[0];
  let rootOrder = moves.map(move => ({ move, value:ordering(state,move) })).sort((a,b)=>b.value-a.value);
  best = rootOrder[0].move;

  function checkBudget() {
    if (nodes >= maxNodes || performance.now() >= deadline) throw EXPIRED;
    nodes++;
  }

  function visit(node, remaining, extension, alpha, beta) {
    checkBudget();
    if (node.result) return evaluate(node);
    const inCheck = checkingPieces(node,node.turn).length > 0;
    if (remaining <= 0 && (!extension || !inCheck)) return evaluate(node);

    let candidates = legalMoves(node);
    if (!candidates.length) return evaluate(node);
    candidates.sort((a,b)=>ordering(node,b)-ordering(node,a));
    if (!inCheck) candidates = candidates.slice(0,beam);
    let chosen = null;
    for (const move of candidates) {
      const child = applyLegal(node,move).state;
      const result = visit(child, Math.max(0,remaining-1), remaining <= 0 ? extension-1 : extension, alpha, beta);
      if (chosen === null || perspective(node,result) > perspective(node,chosen)) chosen = result;
      if (teams) {
        if (teamOf(node.turn) === 0) alpha = Math.max(alpha,chosen);
        else beta = Math.min(beta,chosen);
        if (alpha >= beta) break;
      }
    }
    return chosen;
  }

  try {
    // Every legal root move is checked for a terminal and a static score before the beam.
    const root = [];
    let bestAtRoot = -Infinity;
    for (const {move} of rootOrder) {
      checkBudget();
      const child = applyLegal(state,move).state;
      const value = perspective(state,evaluate(child));
      root.push({move,child,value});
      if (value > bestAtRoot) {
        // A short deadline can interrupt the first pass before rootOrder is complete.
        bestAtRoot = value;
        best = move;
      }
    }
    rootOrder = root.sort((a,b)=>b.value-a.value);
    best = rootOrder[0].move;
    depth = 1;

    for (let limit=2; limit<=maxDepth; limit++) {
      const candidates = checkingPieces(state,state.turn).length ? rootOrder : rootOrder.slice(0,beam);
      let alpha = -Infinity, beta = Infinity;
      const rated = [];
      for (const entry of candidates) {
        const value = perspective(state,visit(entry.child,limit-1,1,alpha,beta));
        rated.push({...entry,value});
        if (teams && teamOf(state.turn) === 0) alpha = Math.max(alpha,value);
        if (teams && teamOf(state.turn) === 1) beta = Math.min(beta,-value);
      }
      rated.sort((a,b)=>b.value-a.value);
      best = rated[0].move;
      depth = limit;
      rootOrder = rated;
      if (rated[0].value > WIN * .45) break;
    }
  } catch (error) {
    if (error !== EXPIRED) throw error;
  }
  return { move:best, depth, nodes, elapsedMs:performance.now()-started };
}
