const FILES = "abcdefgh";
export const PIECE_VALUE = Object.freeze({ p: 100, n: 325, b: 335, r: 525, k: 0 });
const opposite = color => color === "w" ? "b" : "w";
const square = (row, file) => FILES[file] + (8 - row);

export function movePriority(move) {
  const gain = (PIECE_VALUE[move.captured] ?? 0) + (move.promotion ? PIECE_VALUE[move.promotion] - 100 : 0);
  return gain ? 100 + gain * 10 - PIECE_VALUE[move.piece] : 0;
}

export function evaluate(game, status, mobility) {
  const board = game.board();
  const teams = { w: { kings: [], pawns: [], officers: [], total: 0 },
    b: { kings: [], pawns: [], officers: [], total: 0 } };
  let officers = 0;
  for (let row = 0; row < 8; row++) {
    for (let file = 0; file < 8; file++) {
      const piece = board[row][file];
      if (!piece) continue;
      const type = piece.toLowerCase();
      const color = type === piece ? "b" : "w";
      const team = teams[color];
      const center = 7 - Math.abs(3.5 - row) - Math.abs(3.5 - file);
      const unit = { type, row, file };
      if (type === "k") team.kings.push(unit);
      else if (type === "p") {
        team.pawns.push(unit);
        team.total += 100 + center * 2 + (color === "w" ? 6 - row : row - 1) * 4;
      } else {
        team.officers.push(unit);
        team.total += PIECE_VALUE[type] + center * (type === "n" ? 7 : 3);
        officers++;
      }
    }
  }

  for (const color of ["w", "b"]) {
    const team = teams[color];
    const enemy = opposite(color);
    const other = teams[enemy];
    const ahead = (row, pawn) => color === "w" ? row < pawn.row : row > pawn.row;
    const occupiedFiles = new Set(team.pawns.map(pawn => pawn.file));
    team.total -= (team.pawns.length - occupiedFiles.size) * 13;
    for (const pawn of team.pawns) {
      const connected = occupiedFiles.has(pawn.file - 1) || occupiedFiles.has(pawn.file + 1);
      team.total += connected ? 4 : -11;
      if (!other.pawns.some(rival => Math.abs(rival.file - pawn.file) <= 1 && ahead(rival.row, pawn))) {
        const advance = color === "w" ? 6 - pawn.row : pawn.row - 1;
        const front = pawn.row + (color === "w" ? -1 : 1);
        team.total += 14 + advance * advance * (officers <= 4 ? 5 : 3) - (board[front][pawn.file] ? 14 : 0);
      }
    }
    for (const unit of team.officers) {
      const at = square(unit.row, unit.file);
      if (game.isAttacked(at, enemy) && !game.isAttacked(at, color)) {
        team.total -= unit.type === "r" ? 27 : 19;
        if (team.kings.every(king => Math.max(Math.abs(king.row - unit.row), Math.abs(king.file - unit.file)) <= 2)) {
          team.total -= 12;
        }
      }
      if (unit.type === "r") {
        if (!team.pawns.some(pawn => pawn.file === unit.file)) team.total += 12;
        if (team.officers.some(ally => ally !== unit && ally.type === "r" && ally.file === unit.file)) team.total += 9;
      }
    }

    const danger = team.kings.map(({ row, file }) => {
      let threatened = 0;
      let escape = 0;
      for (let r = Math.max(0, row - 1); r <= Math.min(7, row + 1); r++) {
        for (let f = Math.max(0, file - 1); f <= Math.min(7, file + 1); f++) {
          if (r === row && f === file) continue;
          const target = square(r, f);
          if (game.isAttacked(target, enemy)) threatened++;
          else if (!board[r][f]) escape++;
        }
      }
      const checked = color === game.turn() && status.checkedKings.includes(square(row, file));
      const pressure = Math.min(3, other.officers.length);
      return threatened * (pressure ? 9 : 5) + Math.max(0, 3 - escape) * (threatened ? 11 : 3) +
        (checked ? 39 : 0);
    });
    team.total -= Math.max(...danger) * 1.35 + Math.min(...danger) * 0.7;
    if (color === game.turn() && status.checkedKings.length === 2) team.total -= 64;
  }
  const turn = game.turn();
  return Math.round(teams[turn].total - teams[opposite(turn)].total + Math.min(40, mobility) * 2);
}
