(function (root) {
  "use strict";

  const files = "abcdefgh";
  const squares = Array.from({ length: 64 }, (_, i) => files[i % 8] + (1 + (i >> 3)));
  const promotions = ["q", "r", "b", "n"];
  const diagonals = [[1,1],[1,-1],[-1,1],[-1,-1]];
  const straights = [[1,0],[-1,0],[0,1],[0,-1]];
  const adjacent = [...diagonals, ...straights];
  const jumps = [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]];
  const vectors = { n: jumps, k: adjacent, b: diagonals, r: straights, q: adjacent };
  const own = (piece, color) => Boolean(piece) && (piece === piece.toUpperCase()) === (color === "w");
  const other = color => color === "w" ? "b" : "w";
  const symbol = (piece, color) => color === "w" ? piece.toUpperCase() : piece;
  const offset = (index, dx, dy) => {
    const x = (index & 7) + dx;
    const y = (index >> 3) + dy;
    return x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1;
  };
  const rightsAt = { a1: "Q", h1: "K", a8: "q", h8: "k" };

  function parse(fen) {
    const [placement, turn, castling, ep, halfmove, fullmove] = fen.split(" ");
    const board = placement.split("/").reverse().flatMap(rank =>
      [...rank].flatMap(piece => /^[1-8]$/.test(piece) ? Array(Number(piece)).fill(null) : [piece]));
    return { board, turn, castling: castling === "-" ? "" : castling, ep, halfmove: Number(halfmove), fullmove: Number(fullmove) };
  }

  function fen(position) {
    const { board, turn, castling, ep, halfmove, fullmove } = position;
    const ranks = Array.from({ length: 8 }, (_, row) => board.slice(56 - 8 * row, 64 - 8 * row)
      .map(piece => piece || ".").join("").replace(/\.+/g, empty => empty.length));
    return [ranks.join("/"), turn, castling || "-", ep, halfmove, fullmove].join(" ");
  }

  function attacked(position, square, color) {
    const board = position.board;
    const target = typeof square === "number" ? square : squares.indexOf(square);
    if (target < 0) return false;
    const pawn = symbol("p", color);
    const behind = color === "w" ? -1 : 1;
    if ([-1, 1].some(dx => board[offset(target, dx, behind)] === pawn)) return true;
    if (jumps.some(([dx, dy]) => board[offset(target, dx, dy)] === symbol("n", color))) return true;
    if (adjacent.some(([dx, dy]) => board[offset(target, dx, dy)] === symbol("k", color))) return true;
    return adjacent.some(([dx, dy]) => {
      for (let next = offset(target, dx, dy); next >= 0; next = offset(next, dx, dy)) {
        const piece = board[next];
        if (!piece) continue;
        return own(piece, color) && (piece.toLowerCase() === "q" || piece.toLowerCase() === (dx && dy ? "b" : "r"));
      }
      return false;
    });
  }

  function advance(position, move) {
    const board = position.board.slice();
    const from = squares.indexOf(move.from), to = squares.indexOf(move.to);
    if (from < 0 || to < 0 || !board[from]) return null;
    const color = move.color;
    const capturedSquare = move.capturedSquare ?? move.to;
    const captureIndex = squares.indexOf(capturedSquare);
    if (move.captured) board[captureIndex] = null;
    board[to] = symbol(move.promotion || move.piece, color);
    board[from] = null;
    if (move.rookFrom) {
      const rook = squares.indexOf(move.rookFrom);
      board[squares.indexOf(move.rookTo)] = board[rook];
      board[rook] = null;
    }
    const castling = [...position.castling].filter(right =>
      !(move.piece === "k" && own(right, color)) &&
      !(move.piece === "r" && right === rightsAt[move.from]) &&
      !(move.captured === "r" && right === rightsAt[capturedSquare]) &&
      !(move.captured === "k" && own(right, other(color)))).join("");
    return { board, turn: other(color), castling, ep: move.flags === "b" ? squares[(from + to) / 2] : "-",
      halfmove: move.piece === "p" || move.captured ? 0 : position.halfmove + 1,
      fullmove: position.fullmove + (color === "b" ? 1 : 0) };
  }

  function moves(position, { color = position.turn, from, safeCastle = true, blocker } = {}) {
    const { board } = position;
    const result = [];
    const enemy = other(color);
    const direction = color === "w" ? 1 : -1;
    const blocked = squares.indexOf(blocker);
    const first = from === undefined ? 0 : squares.indexOf(from);
    if (first < 0) return result;
    for (let index = first; index < (from === undefined ? 64 : first + 1); index++) {
      const token = board[index];
      if (!own(token, color)) continue;
      const piece = token.toLowerCase();
      const add = (to, flags = "n", capture = to, details) => {
        const target = board[capture];
        const move = { from: squares[index], to: squares[to], piece, color, flags,
          ...(target ? { captured: target.toLowerCase(), capturedColor: enemy, capturedSquare: squares[capture] } : {}),
          ...details };
        if (piece === "p" && (to < 8 || to >= 56)) {
          for (const promotion of promotions) result.push({ ...move, promotion, flags: flags + "p" });
        } else result.push(move);
      };
      if (piece === "p") {
        const step = offset(index, 0, direction);
        if (step >= 0 && step !== blocked && !board[step]) {
          add(step);
          const double = index + 16 * direction;
          if ((index >> 3) === (color === "w" ? 1 : 6) && double !== blocked && !board[double]) add(double, "b");
        }
        for (const dx of [-1, 1]) {
          const to = offset(index, dx, direction);
          if (to < 0 || to === blocked) continue;
          if (own(board[to], enemy)) add(to, "c");
          else if (!board[to] && color === position.turn && squares[to] === position.ep &&
              (index >> 3) === (color === "w" ? 4 : 3) && board[to - 8 * direction] === symbol("p", enemy)) {
            add(to, "e", to - 8 * direction);
          }
        }
        continue;
      }
      for (const [dx, dy] of vectors[piece]) {
        for (let to = offset(index, dx, dy); to >= 0; to = offset(to, dx, dy)) {
          if (to === blocked || own(board[to], color)) break;
          add(to, board[to] ? "c" : "n");
          if (board[to] || piece === "n" || piece === "k") break;
        }
      }
      const home = color === "w" ? 0 : 56;
      if (piece !== "k" || index !== home + 4) continue;
      for (const [flag, rook, crossing, to, path] of [
        ["k", home + 7, home + 5, home + 6, [5, 6]],
        ["q", home, home + 3, home + 2, [1, 2, 3]]
      ]) {
        if (!position.castling.includes(rightsAt[squares[rook]]) || board[rook] !== symbol("r", color) ||
            path.some(file => home + file === blocked || board[home + file])) continue;
        const details = { rookFrom: squares[rook], rookTo: squares[crossing] };
        if (safeCastle) {
          if (attacked(position, index, enemy)) continue;
          const transit = board.slice();
          transit[index] = null;
          if (attacked({ board: transit }, crossing, enemy)) continue;
          transit[rook] = null;
          transit[crossing] = symbol("r", color);
          if (attacked({ board: transit }, to, enemy)) continue;
        }
        add(to, flag, to, details);
      }
    }
    return result;
  }

  function san(position, move, kingMarker = false, candidates = moves(position, { color: move.color })) {
    if (move.flags === "k") return "O-O";
    if (move.flags === "q") return "O-O-O";
    const { piece, from, to, captured, promotion } = move;
    const ambiguous = candidates.filter(candidate => candidate.piece === piece && candidate.from !== from && candidate.to === to);
    let origin = "";
    if (piece === "p") origin = captured ? from[0] : "";
    else if (move.forcedKingCapture) origin = from;
    else if (piece !== "k" && ambiguous.length) {
      const sameFile = ambiguous.some(candidate => candidate.from[0] === from[0]);
      const sameRank = ambiguous.some(candidate => candidate.from[1] === from[1]);
      origin = sameFile ? (sameRank ? from : from[1]) : from[0];
    }
    return (piece === "p" ? "" : piece.toUpperCase()) + origin + (captured ? "x" : "") +
      (kingMarker && captured === "k" ? "K" : to) + (promotion ? "=" + promotion.toUpperCase() : "");
  }

  function turtleRecord(text, start) {
    return '[Variant "Turtle1"]\n[SetUp "1"]\n[FEN "' + start + '"]\n\n' + text;
  }

  const api = { squares, promotions, parse, fen, moves, advance, san, attacked, turtleRecord };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IChessCaptureRules = api;
})(globalThis);
