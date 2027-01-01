(function (root) {
  "use strict";

  const capture = root.IChessCaptureRules ?? (typeof require === "function" ? require("./capture-rules.js") : null);
  const { squares } = capture;
  const variantId = "atomic";
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const squarePattern = /^[a-h][1-8]$/;
  const other = { w: "b", b: "w" };
  const king = { w: "K", b: "k" };
  const rights = { a1: "Q", h1: "K", a8: "q", h8: "k" };
  const ongoing = Object.freeze({ state: "ongoing", winner: null, reason: null });
  const draw = reason => ({ state: "draw", winner: null, reason });
  const win = (winner, reason) => ({ state: "win", winner, reason });
  const piece = token => token ? { type: token.toLowerCase(), color: token === token.toUpperCase() ? "w" : "b" } : null;
  const adjacent = (a, b) => a !== b && Math.abs((a & 7) - (b & 7)) <= 1 && Math.abs((a >> 3) - (b >> 3)) <= 1;
  const neighbors = squares.map((_, a) => squares.map((__, b) => b).filter(b => adjacent(a, b)));

  function parse(fen) {
    if (typeof fen !== "string") return null;
    const [board, turn, castling, ep, half, full, ...rest] = fen.split(" ");
    if (rest.length || !/^[wb]$/.test(turn) || !/^(?:-|K?Q?k?q?)$/.test(castling) ||
        !/^(?:-|[a-h][36])$/.test(ep) || !/^\d+$/.test(half) || !/^[1-9]\d*$/.test(full)) return null;
    const ranks = board.split("/");
    if (ranks.length !== 8 || ranks.some(rank => !/^[pnbrqkPNBRQK1-8]+$/.test(rank) ||
        [...rank].reduce((width, token) => width + (Number(token) || 1), 0) !== 8) ||
        /p/i.test(ranks[0] + ranks[7])) return null;
    const position = capture.parse(fen);
    for (const color of ["w", "b"]) {
      const first = position.board.indexOf(king[color]);
      if (first !== position.board.lastIndexOf(king[color]) || first < 0 && color !== turn) return null;
    }
    position.castling = position.castling.split("").filter(right => {
      const color = right === right.toUpperCase() ? "w" : "b";
      const row = color === "w" ? 0 : 56;
      const rook = row + (right.toLowerCase() === "k" ? 7 : 0);
      return position.board[row + 4] === king[color] && position.board[rook] === (color === "w" ? "R" : "r");
    }).join("");
    return position;
  }

  function attacked(position, at, color) {
    const attacker = other[color];
    const enemy = position.board.indexOf(king[attacker]);
    return at >= 0 && enemy >= 0 && !adjacent(at, enemy) && capture.attacked(position, at, attacker);
  }

  function apply(position, move, describe = false) {
    const next = capture.advance(position, move);
    if (!move.captured) return { next };
    const at = squares.indexOf(move.to);
    const removed = describe ? [
      { square: move.capturedSquare, type: move.captured, color: move.capturedColor, role: "target" },
      { square: move.to, type: move.piece, color: move.color, role: "mover" }
    ] : null;
    next.board[at] = null;
    for (const index of neighbors[at]) {
      const victim = piece(next.board[index]);
      if (!victim || victim.type === "p") continue;
      const square = squares[index];
      removed?.push({ ...victim, square, role: "collateral" });
      next.board[index] = null;
      if (victim.type === "r" && rights[square]) next.castling = next.castling.replace(rights[square], "");
      if (victim.type === "k") next.castling = next.castling.replace(victim.color === "w" ? /[KQ]/g : /[kq]/g, "");
    }
    const kingExploded = !next.board.includes(king[next.turn]);
    return { next, ...(describe ? { explosion: { center: move.to, removed, kingExploded } } : {}) };
  }

  function legal(position, from) {
    const { turn, board } = position;
    const kingAt = board.indexOf(king[turn]);
    if (kingAt < 0 || !board.includes(king[other[turn]])) return [];
    return capture.moves(position, { from, safeCastle: false }).filter(move => {
      if (move.piece === "k" && move.captured) return false;
      if (move.rookFrom) {
        const transit = board.slice();
        transit[kingAt] = null;
        if (attacked(position, kingAt, turn) || attacked({ board: transit }, squares.indexOf(move.rookTo), turn)) return false;
      }
      const { next } = apply(position, move);
      const own = next.board.indexOf(king[turn]);
      return own >= 0 && !attacked(next, own, turn);
    });
  }

  function materialOf(position) {
    const material = { w: [], b: [] };
    for (const [index, token] of position.board.entries()) {
      const man = piece(token);
      if (man && man.type !== "k") material[man.color].push({ type: man.type, parity: ((index >> 3) + (index & 7)) % 2 });
    }
    return material;
  }

  function cannotMate(material, color) {
    const ours = material[color];
    const theirs = material[other[color]];
    if (!ours.length) return true;
    if (!theirs.length) {
      return ours.length === 1 && /^[nbr]$/.test(ours[0].type) || ours.length === 2 && ours.every(man => man.type === "n");
    }
    return ours.every(man => man.type === "b" && man.parity === ours[0].parity) &&
      theirs.every(man => man.type === "b" && man.parity !== ours[0].parity);
  }

  function create(initialFen = start) {
    let initial, frames, counts;
    const top = () => frames.at(-1);
    const current = () => top().position;
    const inCheck = (position = current()) => attacked(position, position.board.indexOf(king[position.turn]), position.turn);
    const currentMoves = () => top().legal ??= legal(current());
    function insufficient() {
      const material = materialOf(current());
      return cannotMate(material, "w") && cannotMate(material, "b");
    }

    function push(position, move) {
      const fields = capture.fen(position).split(" ");
      const ep = position.ep !== "-" ? legal(position).some(candidate => candidate.flags === "e") : false;
      const key = [fields[0], fields[1], fields[2], ep ? position.ep : "-"].join(" ");
      counts.set(key, (counts.get(key) ?? 0) + 1);
      frames.push({ position, move, key });
    }

    function load(fen) {
      const position = parse(fen);
      if (!position) return false;
      initial = capture.fen(position);
      frames = [];
      counts = new Map();
      push(position, null);
      return true;
    }
    if (!load(initialFen)) throw new Error("Invalid Atomic Chess position");

    function status() {
      const frame = top();
      if (frame.result) return frame.result;
      const { turn, board, halfmove } = current();
      if (!board.includes(king[turn])) frame.result = win(other[turn], "king-explosion");
      else if (!currentMoves().length) frame.result = inCheck() ? win(other[turn], "checkmate") : draw("stalemate");
      else if (insufficient()) frame.result = draw("insufficient");
      else if (counts.get(frame.key) >= 3) frame.result = draw("threefold");
      else if (halfmove >= 100) frame.result = draw("draw");
      else frame.result = ongoing;
      return frame.result;
    }

    function play(played) {
      const position = current();
      const { next, explosion } = apply(position, played, true);
      const san = capture.san(position, played, false, currentMoves());
      const move = { ...played, ...(explosion ? { explosion } : {}), san,
        fenBefore: capture.fen(position), fenAfter: capture.fen(next) };
      push(next, move);
      const result = status();
      if (result.winner) move.san += "#";
      else if (inCheck()) move.san += "+";
      return structuredClone(move);
    }

    function makeMove(input, acceptDefaultPromotion = false) {
      if (!input || !squarePattern.test(input.from ?? "") || !squarePattern.test(input.to ?? "") ||
          status().state !== "ongoing") return null;
      const played = currentMoves().find(move => move.from === input.from && move.to === input.to &&
        (move.promotion === input.promotion || acceptDefaultPromotion && input.promotion === "q" && !move.promotion));
      return played ? play(played) : null;
    }

    function move(input) {
      if (typeof input !== "string") return makeMove(input, true);
      if (status().state !== "ongoing") return null;
      const query = input.replaceAll("0", "O").replace(/[+#]+$/, "");
      const matches = currentMoves().filter(candidate => capture.san(current(), candidate, false, currentMoves()) === query);
      return matches.length === 1 ? play(matches[0]) : null;
    }

    function undo() {
      if (frames.length === 1) return null;
      const { key, move } = frames.pop();
      const remaining = counts.get(key) - 1;
      if (remaining) counts.set(key, remaining);
      else counts.delete(key);
      return structuredClone(move);
    }

    return {
      variantId, status, makeMove, move, undo, undoMove: undo, load, reset: () => load(initial),
      board: () => Array.from({ length: 8 }, (_, row) => current().board.slice(56 - row * 8, 64 - row * 8).map(piece)),
      get: square => piece(current().board[squares.indexOf(square)]),
      turn: () => current().turn, fen: () => capture.fen(current()), initialFen: () => initial,
      moves: options => (options?.square ? currentMoves().filter(move => move.from === options.square) : currentMoves()).map(move => ({ ...move })),
      history: options => frames.slice(1).map(({ move }) => options?.verbose ? structuredClone(move) : move.san),
      in_check: () => inCheck(), isChecked: square => squares.indexOf(square) === current().board.indexOf(king[current().turn]) && inCheck(),
      in_checkmate: () => status().reason === "checkmate", in_stalemate: () => status().reason === "stalemate",
      insufficient_material: insufficient, in_threefold_repetition: () => status().reason === "threefold",
      hasInsufficientMaterial: color => current().board.includes(king[other[color]]) && cannotMate(materialOf(current()), color),
      in_draw: () => status().state === "draw", game_over: () => status().state !== "ongoing",
      exportState() {
        return { variantId, fen: capture.fen(current()), moves: frames.slice(1).map(({ move }) => structuredClone(move)) };
      }
    };
  }

  function fromState(state) {
    if (state?.variantId !== variantId || !Array.isArray(state.moves)) throw new Error("Invalid Atomic state");
    const game = create();
    for (const move of state.moves) if (!game.makeMove(move)) throw new Error("Invalid Atomic move history");
    if (game.fen() !== state.fen) throw new Error("Invalid Atomic position");
    return game;
  }

  const api = { start, create, fromState };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IChessAtomic = api;
})(globalThis);
