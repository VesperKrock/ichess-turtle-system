(function (root) {
  "use strict";

  const capture = root.IChessCaptureRules ?? (typeof require === "function" ? require("./capture-rules.js") : null);
  const { squares } = capture;
  const variantId = "duck-chess";
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const ongoing = Object.freeze({ state: "ongoing", winner: null, reason: null });
  const valid = /^[a-h][1-8]$/;
  const toPiece = token => token ? { type: token.toLowerCase(), color: token === token.toUpperCase() ? "w" : "b" } : null;

  function parse(fen) {
    if (typeof fen !== "string") return null;
    const fields = fen.split(" ");
    if (fields.length !== 6 || !/^[wb]$/.test(fields[1]) || !/^(?:-|K?Q?k?q?)$/.test(fields[2]) ||
        !/^(?:-|[a-h][36])$/.test(fields[3]) || !/^\d+$/.test(fields[4]) || !/^[1-9]\d*$/.test(fields[5])) return null;
    const ranks = fields[0].split("/");
    if (ranks.length !== 8 || ranks.some(rank => !/^[pnbrqkPNBRQK*1-8]+$/.test(rank) ||
        [...rank].reduce((width, token) => width + (Number(token) || 1), 0) !== 8)) return null;
    const position = capture.parse(fen);
    const at = position.board.indexOf("*");
    if (at !== position.board.lastIndexOf("*") ||
        position.board.filter(token => token === "K").length !== 1 || position.board.filter(token => token === "k").length !== 1) return null;
    if (at >= 0) position.board[at] = null;
    return { ...position, duck: squares[at] ?? null };
  }

  function serialize(position) {
    if (!position.duck) return capture.fen(position);
    const board = position.board.slice();
    board[squares.indexOf(position.duck)] = "*";
    return capture.fen({ ...position, board });
  }

  function pieceMoves(position, square) {
    return capture.moves(position, { from: square, safeCastle: false, blocker: position.duck });
  }

  const placements = (position, prior) => squares.filter((square, i) => square !== prior && !position.board[i]);

  function create(initialFen = start) {
    let initial;
    let position;
    let history;
    let result;

    function load(fen) {
      const next = parse(fen);
      if (!next) return false;
      initial = serialize(next);
      position = next;
      history = [];
      result = null;
      return true;
    }
    if (!load(initialFen)) throw new Error("Invalid Duck Chess position");

    function status() {
      if (result) return result;
      const last = history.at(-1);
      if (last?.move.captured === "k") result = { state: "win", winner: last.move.color, reason: "capture-king" };
      else if (!pieceMoves(position).length) result = { state: "win", winner: position.turn, reason: "fowling" };
      else result = ongoing;
      return result;
    }

    function view(state, turn = state.turn) {
      return {
        variantId,
        get: square => toPiece(state.board[squares.indexOf(square)]),
        board: () => Array.from({ length: 8 }, (_, row) => state.board.slice(56 - row * 8, 64 - row * 8).map(toPiece)),
        fen: () => serialize(state),
        duckSquare: () => state.duck,
        turn: () => turn,
        in_check: () => false
      };
    }

    function prepare(input) {
      if (status().state !== "ongoing" || !input || !valid.test(input.from ?? "") || !valid.test(input.to ?? "")) return null;
      const move = pieceMoves(position, input.from).find(candidate =>
        candidate.to === input.to && candidate.promotion === input.promotion);
      if (!move) return null;
      const next = { ...capture.advance(position, move), duck: position.duck };
      return { move, next };
    }

    function preview(input) {
      const draft = prepare(input);
      if (!draft) return null;
      const { move, next } = draft;
      return { move, targets: move.captured === "k" ? [] : placements(next, position.duck),
        view: view(next, position.turn) };
    }

    function makeMove(input) {
      const draft = prepare(input);
      if (!draft) return null;
      const { move, next } = draft;
      const duckAfter = move.captured === "k" ? position.duck : input.duck;
      if (move.captured === "k") {
        if (input.duck !== undefined && input.duck !== null) return null;
      } else if (!valid.test(duckAfter ?? "") || duckAfter === position.duck || next.board[squares.indexOf(duckAfter)]) {
        return null;
      }
      const san = capture.san(position, move, false, pieceMoves(position));
      const after = { ...next, duck: duckAfter };
      const played = { ...move, duckBefore: position.duck, duckAfter,
        san: san + (move.captured === "k" ? "" : "@" + duckAfter), fenBefore: serialize(position), fenAfter: serialize(after) };
      history.push({ previous: position, move: played });
      position = after;
      result = null;
      return { ...played };
    }

    function move(input) {
      if (typeof input !== "string") return makeMove(input);
      const [san, duck, ...rest] = input.split("@");
      if (rest.length || /[+#]/.test(san)) return null;
      const moves = pieceMoves(position);
      const matches = moves.filter(candidate => capture.san(position, candidate, false, moves) === san.replaceAll("0", "O"));
      return matches.length === 1 ? makeMove({ ...matches[0], duck }) : null;
    }

    function undo() {
      const last = history.pop();
      if (!last) return null;
      position = last.previous;
      result = null;
      return { ...last.move };
    }

    const frame = ({ from, to, promotion, captured, duckAfter }) =>
      ({ from, to, promotion, duck: captured === "k" ? undefined : duckAfter });
    return {
      variantId, status, preview, move, makeMove, undo, undoMove: undo, load,
      reset: () => load(initial),
      get: square => view(position).get(square),
      board: () => view(position).board(),
      duckSquare: () => position.duck,
      turn: () => position.turn,
      fen: () => serialize(position),
      initialFen: () => initial,
      moves: options => pieceMoves(position, options?.square),
      history: options => history.map(entry => options?.verbose ? { ...entry.move } : entry.move.san),
      in_check: () => false,
      in_checkmate: () => false,
      in_stalemate: () => false,
      insufficient_material: () => false,
      in_draw: () => false,
      game_over: () => status().state !== "ongoing",
      exportState() {
        return { variantId, phase: "piece-move", fen: serialize(position), duck: position.duck,
          moves: history.map(({ move: { fenBefore, fenAfter, ...move } }) => ({ ...move, ...frame(move) })) };
      }
    };
  }

  function fromState(state) {
    if (state?.variantId !== variantId || state.phase !== "piece-move" || !Array.isArray(state.moves)) throw new Error("Invalid Duck state");
    const game = create();
    for (const input of state.moves) if (!game.makeMove(input)) throw new Error("Invalid Duck turn history");
    if (game.fen() !== state.fen || game.duckSquare() !== state.duck) throw new Error("Invalid Duck position");
    return game;
  }

  const api = { variantId, start, create, fromState };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.IChessDuck = api;
})(globalThis);
