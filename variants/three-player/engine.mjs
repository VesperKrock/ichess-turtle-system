import { CELLS, CELL_BY_ID, SEATS, cellId } from "./topology.mjs";
import { initialPosition, PROMOTIONS } from "./position.mjs";
import { attackTargets, checkingSeats, pseudoMoves } from "./movement.mjs";

export const RULE_VERSION = "green-3pc-local-v2";
export { initialPosition, checkingSeats };
const CASTLES = {
  kingSide: { rook: 7, open: [5, 6], through: 5, kingTo: 6, rookTo: 5 },
  queenSide: { rook: 0, open: [1, 2, 3], through: 3, kingTo: 2, rookTo: 3 }
};

export function nextSeat(seat, activeSeats) {
  const index = SEATS.indexOf(seat);
  for (let step = 1; step <= SEATS.length; step++) {
    const candidate = SEATS[(index + step) % SEATS.length];
    if (activeSeats.includes(candidate)) return candidate;
  }
  return null;
}

function orderedOpponents(seat, activeSeats) {
  const first = nextSeat(seat, activeSeats);
  const second = nextSeat(first, activeSeats);
  return [first, second].filter(other => other !== seat);
}

function piecesAfter(position, { from, to, promotion, capturedAt, rookFrom, rookTo }) {
  const { pieces } = position;
  const piece = pieces[from];
  const next = { ...pieces };
  delete next[from];
  if (capturedAt) delete next[capturedAt];
  next[to] = { ...piece, moved: true, type: promotion || piece.type };
  if (rookFrom) {
    delete next[rookFrom];
    next[rookTo] = { ...pieces[rookFrom], moved: true };
  }
  return next;
}

function isSafe(position, move, seat) {
  return checkingSeats({ ...position, pieces: piecesAfter(position, move) }, seat).length === 0;
}

function addPawnMove(moves, piece, move) {
  const cell = CELL_BY_ID[move.to];
  if (cell.seat !== piece.seat && cell.row === 1) {
    for (const promotion of PROMOTIONS) moves.push({ ...move, promotion });
  } else {
    moves.push(move);
  }
}

function castleMoves(position, from, piece) {
  const { pieces, castling } = position;
  const sector = SEATS.indexOf(piece.seat);
  const home = column => cellId(sector, 1, column);
  if (from !== home(4) || piece.id !== from || piece.moved || checkingSeats(position, piece.seat).length) return [];

  const moves = [];
  for (const [side, lane] of Object.entries(CASTLES)) {
    const rookFrom = home(lane.rook);
    const rook = pieces[rookFrom];
    if (!castling[piece.seat]?.[side] || rook?.id !== rookFrom || rook.type !== "r" ||
        rook.seat !== piece.seat || rook.moved || lane.open.some(column => pieces[home(column)])) continue;
    const through = { from, to: home(lane.through) };
    if (!isSafe(position, through, piece.seat)) continue;
    moves.push({ from, to: home(lane.kingTo), kind: "castle", side, rookFrom, rookTo: home(lane.rookTo) });
  }
  return moves;
}

function enPassantMoves(position, from, piece) {
  const attacks = attackTargets(position, from);
  return position.enPassant.filter(right => {
    const victim = position.pieces[right.pawnAt];
    return right.expiresAfterPly === position.ply + 1 && right.eligibleSeats.includes(piece.seat) &&
      victim?.id === right.pawnId && victim.type === "p" && victim.seat !== piece.seat &&
      position.activeSeats.includes(victim.seat) && !position.pieces[right.through] && attacks.includes(right.through);
  }).map(right => ({ from, to: right.through, capturedAt: right.pawnAt, kind: "en-passant" }));
}

function candidates(position, from) {
  const piece = position.pieces[from];
  const moves = [];
  for (const to of pseudoMoves(position, from)) {
    const move = { from, to, ...(position.pieces[to] ? { capturedAt: to } : {}) };
    if (piece.type === "p") addPawnMove(moves, piece, move);
    else moves.push(move);
  }
  if (piece.type === "p") moves.push(...enPassantMoves(position, from, piece));
  if (piece.type === "k") moves.push(...castleMoves(position, from, piece));
  return moves;
}

function legalFrom(position, from) {
  const piece = position.pieces[from];
  if (piece?.seat !== position.turn || !position.activeSeats.includes(position.turn)) return [];
  return candidates(position, from).filter(move => isSafe(position, move, piece.seat));
}

export function legalMoves(position, from) {
  if (position.result) return [];
  if (from) return legalFrom(position, from);
  return Object.keys(position.pieces).flatMap(id => legalFrom(position, id));
}

function removeRights(rights, piece) {
  if (!piece) return;
  const sector = SEATS.indexOf(piece.seat);
  if (piece.id === cellId(sector, 1, 4) && piece.type === "k") {
    rights[piece.seat] = { kingSide: false, queenSide: false };
  }
  for (const [side, { rook }] of Object.entries(CASTLES)) {
    if (piece.id === cellId(sector, 1, rook) && piece.type === "r") rights[piece.seat][side] = false;
  }
}

function rightsAfterMove(position, move, mover, captured) {
  const castling = Object.fromEntries(SEATS.map(seat => [seat, { ...position.castling[seat] }]));
  removeRights(castling, mover);
  removeRights(castling, captured);
  const start = CELL_BY_ID[move.from];
  const end = CELL_BY_ID[move.to];
  const enPassant = [];
  if (mover.type === "p" && start.seat === mover.seat && end.seat === mover.seat &&
      start.column === end.column && end.row === start.row + 2) {
    enPassant.push({
      pawnId: mover.id, pawnAt: end.id, through: start.edges[2].id, offeredAtPly: position.ply + 1,
      eligibleSeats: [nextSeat(mover.seat, position.activeSeats)], expiresAfterPly: position.ply + 2
    });
  }
  return { castling, enPassant };
}

function draw(position, reason) {
  return { ...position, result: {
    kind: "draw", reason, scoreBySeat: Object.fromEntries(SEATS.map(seat => [seat,
      position.activeSeats.includes(seat) ? .5 : 0]))
  } };
}

function resolveDefeat(position, seat, creditedTo, checking, reason) {
  const eliminated = { seat, creditedTo, checkingSeats: checking, ply: position.ply, reason };
  const eliminations = [...position.eliminations, eliminated];
  if (position.rulesetId === "first-checkmate") {
    const third = SEATS.find(other => other !== seat && other !== creditedTo);
    return { ...position, eliminations, result: { kind: "win", reason, winner: creditedTo, loser: seat,
      third, scoreBySeat: { [creditedTo]: 1, [seat]: 0, [third]: .5 } } };
  }
  const activeSeats = position.activeSeats.filter(other => other !== seat);
  const turn = position.turn === seat ? nextSeat(seat, activeSeats) : position.turn;
  const result = activeSeats.length === 1 ? {
    kind: "win", reason: "last-survivor", winner: turn, placements: [turn, ...eliminations.map(item => item.seat).reverse()]
  } : null;
  return { ...position, activeSeats, turn, result, eliminations, quietPly: 0,
    castling: { ...position.castling, [seat]: { kingSide: false, queenSide: false } },
    enPassant: position.enPassant.filter(right => {
      const piece = position.pieces[right.pawnAt];
      return piece?.seat !== seat && right.eligibleSeats.includes(turn);
    }) };
}

function immediateKingTargets(position) {
  const { pieces, turn, activeSeats } = position;
  const kings = Object.keys(pieces).filter(id => pieces[id].type === "k" &&
    pieces[id].seat !== turn && activeSeats.includes(pieces[id].seat));
  const own = Object.keys(pieces).filter(id => pieces[id].seat === turn);
  const threatened = new Set();
  for (const from of own) {
    const attacks = attackTargets(position, from);
    for (const to of kings) {
      if (attacks.includes(to) && isSafe(position, { from, to, capturedAt: to }, turn)) threatened.add(pieces[to].seat);
    }
  }
  return SEATS.filter(seat => threatened.has(seat));
}

function adjudicate(position, verifiedMove) {
  let current = position;
  while (!current.result) {
    const capturable = immediateKingTargets(current);
    if (capturable.length) {
      // A legal move protects the mover's king. At most one other opponent
      // remains as a target for the next seat. Imported openings lack that proof.
      if (!verifiedMove || capturable.length > 1) {
        const reason = capturable.length > 1 ? "multiple-king-targets" : "unverified-king-position";
        return { ...current, result: { kind: "pending", reason,
          actor: current.turn, victims: capturable } };
      }
      current = resolveDefeat(current, capturable[0], current.turn, [current.turn], "capturable-king");
      continue;
    }
    const mateCandidate = current.turn;
    if (!Object.keys(current.pieces).some(id => legalFrom(current, id).length)) {
      const checking = checkingSeats(current, mateCandidate);
      if (!checking.length) return draw(current, "stalemate");
      const creditedTo = orderedOpponents(mateCandidate, current.activeSeats).find(seat => checking.includes(seat));
      current = resolveDefeat(current, mateCandidate, creditedTo, checking, "checkmate");
      continue;
    }
    if (Object.values(current.pieces).every(piece => piece.type === "k" || !current.activeSeats.includes(piece.seat))) {
      return draw(current, "insufficient-material");
    }
    break;
  }
  return current;
}

// Server-only administrative transition. Local chess moves keep their existing rules.
export function adjudicateOnlineForfeit(position, seat, reason) {
  if (position.result || !position.activeSeats.includes(seat) || !["timeout", "forfeit"].includes(reason)) return null;
  const survivors = position.activeSeats.filter(other => other !== seat);
  if (position.rulesetId === "last-survivor") {
    const next = resolveDefeat(position, seat, null, [], reason);
    // The position and removal come from the server's verified sequence.
    return next.result ? { ...next, result: { ...next.result, trigger: reason } } : adjudicate(next, true);
  }
  const defeat = { seat, creditedTo: null, checkingSeats: [], ply: position.ply, reason };
  const scoreBySeat = Object.fromEntries(SEATS.map(other => [other, other === seat ? 0 : survivors.length === 1 ? 1 : .5]));
  const result = survivors.length === 1 ? { kind: "win", reason, loser: seat, winner: survivors[0], scoreBySeat } :
    { kind: "draw", reason, loser: seat, drawnSeats: survivors, scoreBySeat };
  return { ...position, result, eliminations: [...position.eliminations, defeat] };
}

export function settlePosition(position) {
  return adjudicate(position, false);
}

export function playMove(position, intent) {
  if (!intent || !CELL_BY_ID[intent.from] || !CELL_BY_ID[intent.to]) return null;
  const move = legalMoves(position, intent.from).find(candidate =>
    candidate.to === intent.to && candidate.promotion === intent.promotion);
  if (!move) return null;
  const mover = position.pieces[move.from];
  const captured = move.capturedAt ? position.pieces[move.capturedAt] : null;
  const turn = nextSeat(mover.seat, position.activeSeats);
  return adjudicate({
    ...position, ...rightsAfterMove(position, move, mover, captured), turn, ply: position.ply + 1,
    quietPly: mover.type === "p" || captured ? 0 : position.quietPly + 1,
    pieces: piecesAfter(position, move),
    lastMove: { ...move, seat: mover.seat, pieceId: mover.id, pieceType: mover.type,
      ...(captured ? { captured: { ...captured } } : {}) }
  }, true);
}

export function positionKey(position) {
  const pieces = CELLS.flatMap(({ id }) => {
    const piece = position.pieces[id];
    return piece ? [[id, piece.seat, piece.type]] : [];
  });
  const rights = position.activeSeats.map(seat => Object.keys(CASTLES).map(side => Boolean(position.castling[seat]?.[side])));
  const ep = Object.keys(position.pieces).flatMap(from => {
    const pawn = position.pieces[from];
    if (pawn.seat !== position.turn || pawn.type !== "p") return [];
    return enPassantMoves(position, from, pawn).filter(move => isSafe(position, move, pawn.seat))
      .map(({ to, capturedAt }) => [from, to, capturedAt]);
  }).sort((a, b) => a.join().localeCompare(b.join()));
  return JSON.stringify([position.rulesetId, position.turn, position.activeSeats, pieces, rights, ep]);
}

export function claimableDraw(position, occurrences) {
  if (position.result) return null;
  if (occurrences >= 3) return "threefold-repetition";
  if (position.quietPly >= position.activeSeats.length * 50) return "fifty-rounds";
  return null;
}

export function claimDraw(position, occurrences) {
  const reason = claimableDraw(position, occurrences);
  return reason ? draw(position, reason) : null;
}
