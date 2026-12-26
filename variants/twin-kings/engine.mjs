export const VARIANT_ID = "twin-kings";
export const RULES_VERSION = 1;
export const START_FEN = "krnbbnrk/pppppppp/8/8/8/8/PPPPPPPP/KRNBBNRK w - - 0 1";

const FILES = "abcdefgh";
const PROMOTIONS = ["r", "b", "n"];
const ORTHOGONAL = [[-1, 0], [0, -1], [0, 1], [1, 0]];
const DIAGONAL = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const KING_STEPS = [...ORTHOGONAL, ...DIAGONAL];
const KNIGHT_STEPS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];

function opposite(color) {
  return color === "w" ? "b" : "w";
}

function colorOf(piece) {
  return piece === piece.toUpperCase() ? "w" : "b";
}

function pieceOf(type, color) {
  return color === "w" ? type.toUpperCase() : type;
}

function pawnStep(color) {
  return color === "w" ? -1 : 1;
}

function inside(row, file) {
  return row >= 0 && row < 8 && file >= 0 && file < 8;
}

function squareIndex(square) {
  if (typeof square !== "string" || square.length !== 2 || !/^[a-h][1-8]$/.test(square)) return -1;
  return (8 - Number(square[1])) * 8 + FILES.indexOf(square[0]);
}

function squareName(index) {
  return FILES[index % 8] + (8 - Math.floor(index / 8));
}

function requireSquare(square) {
  const index = squareIndex(square);
  if (index === -1) throw new RangeError("Expected a square from a1 to h8");
  return index;
}

function requireColor(color) {
  if (color !== "w" && color !== "b") throw new RangeError("Expected color w or b");
}

function attacked(board, target, byColor) {
  const row = Math.floor(target / 8);
  const file = target % 8;
  const pawnRow = row - pawnStep(byColor);
  for (const pawnFile of [file - 1, file + 1]) {
    if (inside(pawnRow, pawnFile) && board[pawnRow * 8 + pawnFile] === pieceOf("p", byColor)) return true;
  }

  for (const [steps, type] of [[KNIGHT_STEPS, "n"], [KING_STEPS, "k"]]) {
    const attacker = pieceOf(type, byColor);
    for (const [dr, df] of steps) {
      if (inside(row + dr, file + df) && board[(row + dr) * 8 + file + df] === attacker) return true;
    }
  }

  for (const [directions, type] of [[ORTHOGONAL, "r"], [DIAGONAL, "b"]]) {
    const attacker = pieceOf(type, byColor);
    for (const [dr, df] of directions) {
      for (let r = row + dr, f = file + df; inside(r, f); r += dr, f += df) {
        const piece = board[r * 8 + f];
        if (piece === attacker) return true;
        if (piece) break;
      }
    }
  }
  return false;
}

function checkedKings(board, color) {
  const king = pieceOf("k", color);
  const enemy = opposite(color);
  const checks = [];
  for (let square = 0; square < 64; square++) {
    if (board[square] === king && attacked(board, square, enemy)) checks.push(squareName(square));
  }
  return checks;
}

function parseCounter(text, min) {
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) || value < min) {
    throw new Error("Invalid Twin Kings FEN: move counter");
  }
  return value;
}

function parseFen(fen) {
  if (typeof fen !== "string") throw new TypeError("Twin Kings FEN must be a string");
  const fields = fen.trim().split(/\s+/);
  if (fields.length !== 6) throw new Error("Invalid Twin Kings FEN: expected six fields");
  const [layout, turn, castling, epSquare, half, full] = fields;
  requireColor(turn);
  if (castling !== "-") throw new Error("Invalid Twin Kings FEN: castling is unavailable");

  const ranks = layout.split("/");
  if (ranks.length !== 8) throw new Error("Invalid Twin Kings FEN: expected eight ranks");
  const board = [];
  const counts = new Map();
  for (const rank of ranks) {
    const start = board.length;
    if (/\d\d/.test(rank)) throw new Error("Invalid Twin Kings FEN: consecutive empty counts");
    for (const char of rank) {
      if (/^[1-8]$/.test(char)) {
        for (let n = 0; n < Number(char); n++) board.push(null);
      } else if (/^[prnbkPRNBK]$/.test(char)) {
        if (char.toLowerCase() === "p" && (start === 0 || start === 56)) {
          throw new Error("Invalid Twin Kings FEN: pawn on a promotion rank");
        }
        board.push(char);
        counts.set(char, (counts.get(char) ?? 0) + 1);
      } else {
        throw new Error("Invalid Twin Kings FEN: unsupported piece or empty count");
      }
    }
    if (board.length - start !== 8) throw new Error("Invalid Twin Kings FEN: rank width");
  }

  for (const color of ["w", "b"]) {
    const count = type => counts.get(pieceOf(type, color)) ?? 0;
    if (count("k") !== 2) throw new Error("Invalid Twin Kings FEN: expected two kings per color");
    const minimumPromotions = PROMOTIONS.reduce((total, type) => total + Math.max(0, count(type) - 2), 0);
    if (count("p") + minimumPromotions > 8) throw new Error("Invalid Twin Kings FEN: impossible pawn budget");
  }
  if (checkedKings(board, opposite(turn)).length) {
    throw new Error("Invalid Twin Kings FEN: the side that just moved has a king in check");
  }

  const halfmove = parseCounter(half, 0);
  const fullmove = parseCounter(full, 1);
  const ep = epSquare === "-" ? -1 : requireSquare(epSquare);
  if (ep !== -1) {
    const step = 8 * pawnStep(turn);
    const row = Math.floor(ep / 8);
    if (row !== (turn === "w" ? 2 : 5) || board[ep] || board[ep + step] ||
        board[ep - step] !== pieceOf("p", opposite(turn)) || halfmove !== 0 ||
        (turn === "w" && fullmove === 1)) {
      throw new Error("Invalid Twin Kings FEN: inconsistent en passant target");
    }
  }
  return { board, turn, ep, halfmove, fullmove };
}

function placement(board) {
  const ranks = [];
  for (let row = 0; row < 8; row++) {
    let result = "";
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = board[row * 8 + file];
      if (!piece) {
        empty++;
      } else {
        if (empty) result += empty;
        result += piece;
        empty = 0;
      }
    }
    if (empty) result += empty;
    ranks.push(result);
  }
  return ranks.join("/");
}

function boardMove(board, from, to, promotion = null, captureSquare = to) {
  return { from, to, piece: board[from], promotion, captureSquare, captured: board[captureSquare] };
}

function* pawnMoves(position, from, row, file) {
  const { board, turn, ep } = position;
  const step = pawnStep(turn);
  const nextRow = row + step;
  const forward = nextRow * 8 + file;
  const promotes = nextRow === 0 || nextRow === 7;
  if (!board[forward]) {
    if (promotes) {
      for (const type of PROMOTIONS) yield boardMove(board, from, forward, type);
    } else {
      yield boardMove(board, from, forward);
      const double = forward + step * 8;
      if (row === (turn === "w" ? 6 : 1) && !board[double]) yield boardMove(board, from, double);
    }
  }
  for (const nextFile of [file - 1, file + 1]) {
    if (!inside(nextRow, nextFile)) continue;
    const to = nextRow * 8 + nextFile;
    const target = board[to];
    if (target && colorOf(target) !== turn && target.toLowerCase() !== "k") {
      if (promotes) {
        for (const type of PROMOTIONS) yield boardMove(board, from, to, type);
      } else {
        yield boardMove(board, from, to);
      }
    } else if (to === ep) {
      yield boardMove(board, from, to, null, row * 8 + nextFile);
    }
  }
}

function* movesFrom(position, from) {
  const { board, turn } = position;
  const piece = board[from];
  if (!piece || colorOf(piece) !== turn) return;
  const row = Math.floor(from / 8);
  const file = from % 8;
  const type = piece.toLowerCase();
  if (type === "p") {
    yield* pawnMoves(position, from, row, file);
    return;
  }

  const sliding = type === "r" || type === "b";
  const steps = { r: ORTHOGONAL, b: DIAGONAL, n: KNIGHT_STEPS, k: KING_STEPS }[type];
  for (const [dr, df] of steps) {
    for (let r = row + dr, f = file + df; inside(r, f); r += dr, f += df) {
      const to = r * 8 + f;
      const target = board[to];
      if (!target || (colorOf(target) !== turn && target.toLowerCase() !== "k")) {
        yield boardMove(board, from, to);
      }
      if (target || !sliding) break;
    }
  }
}

function* pseudoMoves(position) {
  for (let square = 0; square < 64; square++) yield* movesFrom(position, square);
}

function applyToBoard(board, move) {
  board[move.from] = null;
  board[move.captureSquare] = null;
  board[move.to] = move.promotion ? pieceOf(move.promotion, colorOf(move.piece)) : move.piece;
}

function restoreBoard(board, move) {
  board[move.to] = null;
  board[move.captureSquare] = move.captured;
  board[move.from] = move.piece;
}

function leavesKingsSafe(position, move) {
  const { board, turn } = position;
  applyToBoard(board, move);
  const safe = checkedKings(board, turn).length === 0;
  restoreBoard(board, move);
  return safe;
}

function* legalMoves(position) {
  for (const move of pseudoMoves(position)) {
    if (leavesKingsSafe(position, move)) yield move;
  }
}

function repetitionKey(position) {
  const { board, turn, ep } = position;
  let target = "-";
  if (ep !== -1) {
    for (const move of pseudoMoves(position)) {
      if (move.to === ep && move.captureSquare !== ep && leavesKingsSafe(position, move)) {
        target = squareName(ep);
        break;
      }
    }
  }
  return [placement(board), turn, "-", target].join(" ");
}

function describe(move) {
  const result = {
    from: squareName(move.from),
    to: squareName(move.to),
    piece: move.piece.toLowerCase(),
    color: colorOf(move.piece)
  };
  if (move.promotion) result.promotion = move.promotion;
  if (move.captured) result.captured = move.captured.toLowerCase();
  if (move.captureSquare !== move.to) result.enPassant = true;
  return result;
}

export class TwinKings {
  #position;
  #initialFen;
  #key;
  #repetitions = new Map();
  #history = [];
  #redo = null;

  constructor(fen = START_FEN) {
    this.#position = parseFen(fen);
    this.#initialFen = this.fen();
    this.#key = repetitionKey(this.#position);
    this.#repetitions.set(this.#key, 1);
  }

  static fromState(state) {
    if (state?.variantId !== VARIANT_ID || state.rulesVersion !== RULES_VERSION ||
        typeof state.initialFen !== "string" || typeof state.fen !== "string" ||
        !Array.isArray(state.moves) || !Array.isArray(state.redo)) {
      throw new Error("Invalid or unsupported Twin Kings state");
    }
    const game = new TwinKings(state.initialFen);
    for (const move of state.moves) {
      if (!game.makeMove(move)) throw new Error("Illegal move in Twin Kings history");
    }
    if (game.fen() !== state.fen) throw new Error("Twin Kings history does not match the saved FEN");

    for (const move of state.redo) {
      if (!game.makeMove(move)) throw new Error("Illegal move in Twin Kings redo history");
    }
    for (let n = 0; n < state.redo.length; n++) game.undoMove();
    return game;
  }

  fen() {
    const { board, turn, ep, halfmove, fullmove } = this.#position;
    return [placement(board), turn, "-", ep === -1 ? "-" : squareName(ep), halfmove, fullmove].join(" ");
  }

  board() {
    return Array.from({ length: 8 }, (_, row) => this.#position.board.slice(row * 8, row * 8 + 8));
  }

  turn() {
    return this.#position.turn;
  }

  checkedKings(color = this.turn()) {
    requireColor(color);
    return checkedKings(this.#position.board, color);
  }

  isAttacked(square, byColor) {
    requireColor(byColor);
    return attacked(this.#position.board, requireSquare(square), byColor);
  }

  pseudoLegalMoves() {
    return Array.from(pseudoMoves(this.#position), describe);
  }

  legalMoves() {
    return Array.from(legalMoves(this.#position), describe);
  }

  positionKey() {
    return this.#key;
  }

  repetitionCount() {
    return this.#repetitions.get(this.#key);
  }

  history() {
    return this.#history.map(entry => describe(entry.move));
  }

  exportState() {
    const redo = [];
    for (let node = this.#redo; node; node = node.next) redo.push(describe(node.move));
    return {
      variantId: VARIANT_ID,
      rulesVersion: RULES_VERSION,
      initialFen: this.#initialFen,
      fen: this.fen(),
      moves: this.history(),
      redo
    };
  }

  status() {
    const checks = this.checkedKings();
    if (legalMoves(this.#position).next().done) {
      if (!checks.length) return { state: "draw", reason: "stalemate", winner: null, checkedKings: checks };
      return {
        state: "win",
        reason: checks.length === 2 ? "double-king-checkmate" : "checkmate",
        winner: opposite(this.turn()),
        checkedKings: checks
      };
    }
    const reason = this.#drawReason();
    return { state: reason ? "draw" : "ongoing", reason, winner: null, checkedKings: checks };
  }

  makeMove(input) {
    const from = squareIndex(input?.from);
    const to = squareIndex(input?.to);
    const promotion = input?.promotion ?? null;
    if (from === -1 || to === -1 || (promotion !== null && !PROMOTIONS.includes(promotion))) return null;
    if (this.#drawReason()) return null;
    for (const move of movesFrom(this.#position, from)) {
      if (move.to === to && move.promotion === promotion && leavesKingsSafe(this.#position, move)) {
        return this.#commit(move, null);
      }
    }
    return null;
  }

  // Unmake restores the redo cursor that existed before the move, which is useful for search.
  unmakeMove() {
    const entry = this.#rollback();
    if (!entry) return null;
    this.#redo = entry.redoBefore;
    return describe(entry.move);
  }

  undoMove() {
    const entry = this.#rollback();
    if (!entry) return null;
    this.#redo = { move: entry.move, next: this.#redo };
    return describe(entry.move);
  }

  redoMove() {
    return this.#redo ? this.#commit(this.#redo.move, this.#redo.next) : null;
  }

  #drawReason() {
    const { board, halfmove } = this.#position;
    if (board.every(piece => !piece || piece.toLowerCase() === "k")) return "four-kings";
    if (this.repetitionCount() >= 3) return "threefold-repetition";
    if (halfmove >= 100) return "fifty-move-rule";
    return null;
  }

  #commit(move, nextRedo) {
    const { board, turn, ep, halfmove, fullmove } = this.#position;
    if (turn === "b" && fullmove === Number.MAX_SAFE_INTEGER) throw new RangeError("Fullmove counter limit");
    this.#history.push({ move, turn, ep, halfmove, fullmove, key: this.#key, redoBefore: this.#redo });
    applyToBoard(board, move);
    const pawn = move.piece.toLowerCase() === "p";
    this.#position.ep = pawn && Math.abs(move.to - move.from) === 16 ? (move.to + move.from) / 2 : -1;
    this.#position.halfmove = pawn || move.captured ? 0 : halfmove + 1;
    this.#position.fullmove = turn === "b" ? fullmove + 1 : fullmove;
    this.#position.turn = opposite(turn);
    this.#key = repetitionKey(this.#position);
    this.#repetitions.set(this.#key, (this.#repetitions.get(this.#key) ?? 0) + 1);
    this.#redo = nextRedo;
    return describe(move);
  }

  #rollback() {
    const entry = this.#history.pop();
    if (!entry) return null;
    const count = this.repetitionCount();
    if (count === 1) this.#repetitions.delete(this.#key);
    else this.#repetitions.set(this.#key, count - 1);
    restoreBoard(this.#position.board, entry.move);
    this.#position.turn = entry.turn;
    this.#position.ep = entry.ep;
    this.#position.halfmove = entry.halfmove;
    this.#position.fullmove = entry.fullmove;
    this.#key = entry.key;
    return entry;
  }
}
