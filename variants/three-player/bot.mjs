import { SEATS, CELL_BY_ID } from "./topology.mjs";
import { attackTargets, attacksBySeat, checkingSeats } from "./movement.mjs";
import { legalMoves, playMove } from "./engine.mjs";

export const LEVELS = Object.freeze({
  easy: Object.freeze({ budgetMs: 100, depth: 1, root: 6, branch: 2, leaf: 2, maxNodes: 110 }),
  medium: Object.freeze({ budgetMs: 300, depth: 3, root: 6, branch: 3, leaf: 3, maxNodes: 450 }),
  hard: Object.freeze({ budgetMs: 750, depth: 4, root: 8, branch: 4, leaf: 2, maxNodes: 1350 })
});

const MATERIAL = { p: 100, n: 325, b: 340, r: 515, q: 930, k: 0 };
const WIN = 100000;
const EXPIRED = Symbol("search limit");
const time = () => performance.now();

function center(id) {
  const { row, column } = CELL_BY_ID[id];
  return row * 2 + 4 - Math.abs(column - 3.5);
}

function movePriority(state, move) {
  const type = state.pieces[move.from].type;
  const defender = state.pieces[move.capturedAt];
  const capture = defender && state.activeSeats.includes(defender.seat) ? MATERIAL[defender.type] : defender ? 24 : 0;
  const promotion = move.promotion ? MATERIAL[move.promotion] - MATERIAL.p : 0;
  return capture * 4 + promotion * 3 - (capture ? MATERIAL[type] * .17 : 0) +
    center(move.to) - center(move.from) + (move.kind === "castle" ? 34 : 0);
}

function orderedMoves(state, moves) {
  return moves.map(move => ({ move, priority: movePriority(state, move) }))
    .sort((a, b) => b.priority - a.priority).map(({ move }) => move);
}

export function fallbackMove(state) {
  return orderedMoves(state, legalMoves(state))[0] ?? null;
}

function terminal(state, ply) {
  const { result, activeSeats, eliminations } = state;
  if (!result) return null;
  if (result.kind !== "win") {
    return SEATS.map(seat => activeSeats.includes(seat) ? 0 : -WIN);
  }
  if (state.rulesetId === "first-checkmate") {
    return SEATS.map(seat => seat === result.winner ? WIN - ply : seat === result.loser ? -WIN + ply : 0);
  }
  return SEATS.map(seat => {
    if (seat === result.winner) return WIN - ply;
    return eliminations.findIndex(event => event.seat === seat) === 0 ? -WIN + ply : -WIN / 2 + ply;
  });
}

function positionValues(state, ply) {
  const finished = terminal(state, ply);
  if (finished) return finished;
  const { pieces, activeSeats } = state;
  const maps = Object.fromEntries(activeSeats.map(seat => [seat, attacksBySeat(state, seat)]));
  const strength = Object.fromEntries(activeSeats.map(seat => [seat, 0]));
  const army = Object.entries(pieces).filter(([, piece]) => maps[piece.seat]);
  for (const [id, { seat, type }] of army) {
    const others = activeSeats.filter(other => other !== seat);
    const danger = others.filter(other => maps[other].has(id)).length;
    const defended = maps[seat].has(id);
    const square = CELL_BY_ID[id];
    if (type === "k") {
      const exits = attackTargets(state, id).filter(target => pieces[target]?.seat !== seat);
      const unsafe = exits.filter(target => others.some(other => maps[other].has(target))).length;
      strength[seat] -= danger * 92 + unsafe * 8 + (exits.length && unsafe === exits.length ? 42 : 0);
      if (state.castling[seat].kingSide || state.castling[seat].queenSide) strength[seat] += 15;
      continue;
    }
    strength[seat] += MATERIAL[type] + center(id) * (type === "n" || type === "b" ? 4 : 2);
    if (type === "p") strength[seat] += square.seat === seat ? (square.row - 2) * 9 : 48 + (4 - square.row) * 18;
    if (danger) {
      const risk = defended ? .12 : .30;
      strength[seat] -= MATERIAL[type] * (risk + (danger - 1) * .09);
    }
  }
  for (const seat of activeSeats) {
    for (const square of maps[seat]) {
      const { row, column } = CELL_BY_ID[square];
      if (row === 4 && column >= 2 && column <= 5) strength[seat] += 4;
    }
  }
  return SEATS.map(seat => {
    if (!activeSeats.includes(seat)) return -WIN + ply;
    const rivals = activeSeats.filter(other => other !== seat).map(other => strength[other]);
    const average = rivals.reduce((sum, value) => sum + value, 0) / rivals.length;
    const survival = state.rulesetId === "last-survivor" && activeSeats.length === 2 ? 1300 : 0;
    return survival + strength[seat] - average * .8 - Math.max(...rivals) * .2;
  });
}

export function search(state, { level = "medium", budgetMs, maxNodes, drawAvailable = false } = {}) {
  const profile = LEVELS[level];
  if (!profile) throw new RangeError("Unknown 3PC bot level");
  const start = time();
  const deadline = start + (budgetMs ?? profile.budgetMs);
  const allowance = maxNodes ?? profile.maxNodes;
  const legal = orderedMoves(state, legalMoves(state));
  const rootSeat = SEATS.indexOf(state.turn);
  let nodes = 0;
  let depth = 0;
  let timeout = false;
  let best = legal[0] ?? null;
  let bestValue = -Infinity;
  let scored = [];
  const forced = legal.length && checkingSeats(state, state.turn).length > 0;

  function visit() {
    if (nodes >= allowance || time() >= deadline) throw EXPIRED;
    nodes++;
  }

  function maxN(position, remaining, ply) {
    visit();
    if (!remaining || position.result) return positionValues(position, ply);
    const seat = SEATS.indexOf(position.turn);
    const legal = orderedMoves(position, legalMoves(position));
    if (!legal.length) return positionValues(position, ply);
    const evasions = checkingSeats(position, position.turn).length > 0;
    const options = evasions ? legal : legal.slice(0, remaining === 1 ? profile.leaf : profile.branch);
    let choice = null;
    for (const move of options) {
      if (time() >= deadline || nodes >= allowance) throw EXPIRED;
      const child = playMove(position, move);
      const value = maxN(child, remaining - 1, ply + 1);
      if (!choice || value[seat] > choice[seat]) choice = value;
      if (choice[seat] >= WIN - ply - 1) break;
    }
    return choice;
  }

  try {
    for (const move of legal) {
      visit();
      const child = playMove(state, move);
      const value = positionValues(child, 1)[rootSeat];
      scored.push({ move, child, value });
      if (value > bestValue) {
        best = move;
        bestValue = value;
      }
      if (value >= WIN - 1) break;
    }
    if ((legal.length > 0 && scored.length === legal.length) || bestValue >= WIN - 1) depth = 1;
    for (let current = 2; current <= profile.depth && bestValue < WIN - 1 && legal.length > 1; current++) {
      scored.sort((a, b) => b.value - a.value);
      const candidates = forced ? scored : scored.slice(0, profile.root);
      const iteration = candidates.map(({ move, child }) => ({
        move, child, value: maxN(child, current - 1, 1)[rootSeat]
      })).sort((a, b) => b.value - a.value);
      scored = iteration;
      best = iteration[0].move;
      bestValue = iteration[0].value;
      depth = current;
    }
  } catch (error) {
    if (error !== EXPIRED) throw error;
    timeout = time() >= deadline;
  }

  const claim = Boolean(best && drawAvailable && scored.length && bestValue < -100);
  return { move: claim ? null : best, claim, nodes, depth, timeout, fallback: Boolean(best && !scored.length),
    elapsedMs: time() - start };
}
