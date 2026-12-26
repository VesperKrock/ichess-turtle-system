// Test oracle: a1-based coordinates, exhaustive destinations and attacks traced from the attacker.
const FILES = "abcdefgh";

function file(square) {
  return square & 7;
}

function rank(square) {
  return square >> 3;
}

function name(square) {
  return FILES[file(square)] + (rank(square) + 1);
}

function index(square) {
  return FILES.indexOf(square[0]) + (Number(square[1]) - 1) * 8;
}

function white(piece) {
  return piece === piece.toUpperCase();
}

export function referencePosition(fen) {
  const [placement, turn, , enPassant] = fen.split(" ");
  const cells = placement.split("/").reverse().flatMap(rankText =>
    [...rankText].flatMap(char => /\d/.test(char) ? Array(Number(char)).fill(".") : [char])
  );
  return { cells, whiteToMove: turn === "w", enPassant: enPassant === "-" ? -1 : index(enPassant) };
}

function controls(board, from, to) {
  const piece = board[from];
  const x = file(to) - file(from);
  const y = rank(to) - rank(from);
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (from === to) return false;

  switch (piece.toLowerCase()) {
    case "p": return ax === 1 && y === (white(piece) ? 1 : -1);
    case "n": return ax * ay === 2;
    case "k": return Math.max(ax, ay) === 1;
    case "r": if (x !== 0 && y !== 0) return false; break;
    case "b": if (ax !== ay) return false; break;
    default: return false;
  }

  const step = Math.sign(x) + 8 * Math.sign(y);
  for (let between = from + step; between !== to; between += step) {
    if (board[between] !== ".") return false;
  }
  return true;
}

function ownKingsSafe(cells, whiteToMove) {
  const king = whiteToMove ? "K" : "k";
  const kings = cells.flatMap((piece, square) => piece === king ? [square] : []);
  for (let source = 0; source < 64; source++) {
    const piece = cells[source];
    if (piece !== "." && white(piece) !== whiteToMove && kings.some(square => controls(cells, source, square))) {
      return false;
    }
  }
  return true;
}

export function referenceMoves(position) {
  const { cells, whiteToMove, enPassant } = position;
  const push = whiteToMove ? 8 : -8;
  const result = [];
  for (let from = 0; from < 64; from++) {
    const mover = cells[from];
    if (mover === "." || white(mover) !== whiteToMove) continue;
    const pawn = mover.toLowerCase() === "p";
    for (let to = 0; to < 64; to++) {
      const target = cells[to];
      if (target.toLowerCase() === "k" || (target !== "." && white(target) === whiteToMove)) continue;

      let capture = to;
      let nextEp = -1;
      if (pawn && file(from) === file(to)) {
        if (target !== ".") continue;
        if (to - from !== push) {
          if (to - from !== 2 * push || rank(from) !== (whiteToMove ? 1 : 6) || cells[from + push] !== ".") continue;
          nextEp = from + push;
        }
      } else {
        if (!controls(cells, from, to)) continue;
        if (pawn && target === ".") {
          if (to !== enPassant) continue;
          capture = to - push;
          if (cells[capture] !== (whiteToMove ? "p" : "P")) continue;
        }
      }

      const next = cells.slice();
      next[from] = ".";
      next[capture] = ".";
      next[to] = mover;
      if (!ownKingsSafe(next, whiteToMove)) continue;
      const promotions = pawn && (rank(to) === 0 || rank(to) === 7) ? ["b", "n", "r"] : [""];
      for (const promotion of promotions) {
        const promoted = next.slice();
        if (promotion) promoted[to] = whiteToMove ? promotion.toUpperCase() : promotion;
        result.push({
          key: name(from) + name(to) + promotion,
          position: { cells: promoted, whiteToMove: !whiteToMove, enPassant: nextEp }
        });
      }
    }
  }
  return result;
}
