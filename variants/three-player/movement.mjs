import { CELL_BY_ID, opposite } from "./topology.mjs";

const allDirections = [0, 1, 2, 3];
const diagonalLinks = (cell, direction) => cell.corners[direction].filter(link => link.sameColor);

function rayDestinations(origin, pieces, diagonal) {
  const destinations = new Set();
  // A directed state records the exit side/corner in the current cell's own frame.
  const pending = allDirections.map(direction => [origin, direction]);
  const visited = new Set();
  while (pending.length) {
    const [id, direction] = pending.pop();
    const key = id + ":" + direction;
    if (visited.has(key)) continue;
    visited.add(key);
    const cell = CELL_BY_ID[id];
    const links = diagonal ? diagonalLinks(cell, direction) : [cell.edges[direction]].filter(Boolean);
    for (const { id: target, entry } of links) {
      if (target === origin) continue;
      destinations.add(target);
      if (!pieces[target]) pending.push([target, opposite(entry)]);
    }
  }
  return destinations;
}

function straight(cell, direction, steps) {
  let link = null;
  for (let step = 0; step < steps; step++) {
    link = cell.edges[direction];
    if (!link) return null;
    cell = CELL_BY_ID[link.id];
    direction = opposite(link.entry);
  }
  return link;
}

function knightDestinations(cell) {
  const destinations = new Set();
  for (const direction of allDirections) {
    for (const length of [1, 2]) {
      const elbow = straight(cell, direction, length);
      if (!elbow) continue;
      for (const side of [(elbow.entry + 1) % 4, (elbow.entry + 3) % 4]) {
        const end = straight(CELL_BY_ID[elbow.id], side, 3 - length);
        if (end && CELL_BY_ID[end.id].color !== cell.color) destinations.add(end.id);
      }
    }
  }
  return destinations;
}

function pawnDirection(cell, seat) {
  return cell.seat === seat ? 2 : 0;
}

function pawnAttacks(cell, seat) {
  const direction = pawnDirection(cell, seat);
  return [direction, (direction + 1) % 4].flatMap(corner =>
    diagonalLinks(cell, corner).map(link => link.id));
}

export function attackTargets(position, from) {
  const { pieces } = position;
  const cell = CELL_BY_ID[from];
  const piece = pieces[from];
  if (!cell || !piece || !position.activeSeats.includes(piece.seat)) return [];
  switch (piece.type) {
    case "r": return [...rayDestinations(from, pieces, false)];
    case "b": return [...rayDestinations(from, pieces, true)];
    case "q": return [...new Set([...rayDestinations(from, pieces, false), ...rayDestinations(from, pieces, true)])];
    case "k": return [...cell.edges.filter(Boolean).map(link => link.id),
      ...allDirections.flatMap(direction => diagonalLinks(cell, direction).map(link => link.id))];
    case "n": return [...knightDestinations(cell)];
    case "p": return pawnAttacks(cell, piece.seat);
    default: return [];
  }
}

export function attacksBySeat(position, seat) {
  return new Set(Object.keys(position.pieces).filter(id => position.pieces[id].seat === seat)
    .flatMap(id => attackTargets(position, id)));
}

export function checkingSeats(position, seat) {
  if (!position.activeSeats.includes(seat)) return [];
  const king = Object.keys(position.pieces).find(id => position.pieces[id].seat === seat && position.pieces[id].type === "k");
  return king ? position.activeSeats.filter(other => other !== seat && attacksBySeat(position, other).has(king)) : [];
}

export function pseudoMoves(position, from) {
  const cell = CELL_BY_ID[from];
  const { pieces, activeSeats } = position;
  const piece = pieces[from];
  if (!cell || !piece || !activeSeats.includes(piece.seat)) return [];
  const capturable = target => target && target.seat !== piece.seat &&
    (target.type !== "k" || !activeSeats.includes(target.seat));
  if (piece.type !== "p") {
    return attackTargets(position, from).filter(id => !pieces[id] || capturable(pieces[id]));
  }

  const targets = attackTargets(position, from).filter(id => capturable(pieces[id]));
  const direction = pawnDirection(cell, piece.seat);
  const one = straight(cell, direction, 1)?.id;
  if (!one || pieces[one]) return targets;
  targets.push(one);
  if (cell.seat === piece.seat && cell.row === 2 && !piece.moved) {
    const two = straight(cell, direction, 2)?.id;
    if (two && !pieces[two]) targets.push(two);
  }
  return targets;
}

export function placeForPreview(position, from, to) {
  const pieces = { ...position.pieces, [to]: { ...position.pieces[from], moved: true } };
  delete pieces[from];
  return { ...position, pieces, lastMove: { from, to } };
}

// Local board inspection only. Turn order and special moves belong to the R1 legal engine.
export function previewMoves(position, from) {
  const piece = position.pieces[from];
  if (!piece) return [];
  return pseudoMoves(position, from).filter(to =>
    checkingSeats(placeForPreview(position, from, to), piece.seat).length === 0);
}
