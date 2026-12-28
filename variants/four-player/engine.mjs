import { RULES_VERSION, SEATS, POLICIES, PIECE_POINTS, enemies, teamOf } from "./rules.mjs";

export { RULES_VERSION, SEATS, teamOf };
export const SIZE = 14;
const FILES = "abcdefghijklmn";
const DIRECTIONS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const KNIGHT = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
const FORWARD = [[0,1],[1,0],[0,-1],[-1,0]];
const IDS = [0,1,2,3];

export function cell(x, y) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE || ((x < 3 || x > 10) && (y < 3 || y > 10))) return -1;
  return y * SIZE + x;
}
export const SQUARES = Object.freeze(Array.from({ length: SIZE ** 2 }, (_, at) => at)
  .filter(at => cell(at % SIZE, Math.floor(at / SIZE)) >= 0));
const VALID = new Set(SQUARES);

export function squareIndex(square) {
  if (typeof square === "number") return VALID.has(square) ? square : -1;
  if (typeof square !== "string" || !/^[a-n](?:[1-9]|1[0-4])$/.test(square)) return -1;
  return cell(FILES.indexOf(square[0]), Number(square.slice(1)) - 1);
}

export function squareName(at) {
  return VALID.has(at) ? FILES[at % SIZE] + (Math.floor(at / SIZE) + 1) : null;
}

export function displayCell(at, quarterTurns = 0) {
  if (!VALID.has(at)) return null;
  let x = at % SIZE;
  let y = Math.floor(at / SIZE);
  for (let i = 0; i < ((quarterTurns % 4) + 4) % 4; i++) [x, y] = [y, SIZE - 1 - x];
  return { col: x, row: SIZE - 1 - y };
}

function fromRed(x, y, seat) {
  for (let i = 0; i < seat; i++) [x, y] = [y, SIZE - 1 - x];
  return cell(x, y);
}

const HOMES = IDS.map(seat => ({
  back: Array.from({ length: 8 }, (_, i) => fromRed(i + 3, 0, seat)),
  pawns: Array.from({ length: 8 }, (_, i) => fromRed(i + 3, 1, seat)),
  kingFile: seat % 2 ? 3 : 4
}));
const pawnRank = [at => Math.floor(at / SIZE) + 1, at => at % SIZE + 1,
  at => SIZE - Math.floor(at / SIZE), at => SIZE - at % SIZE];
const rays = [];
const knightTargets = [];
const pawnTargets = [];
const pawnPushes = [];
for (const at of SQUARES) {
  const x = at % SIZE;
  const y = Math.floor(at / SIZE);
  rays[at] = DIRECTIONS.map(([dx, dy]) => {
    const list = [];
    for (let n = 1, to; (to = cell(x + n * dx, y + n * dy)) >= 0; n++) list.push(to);
    return list;
  });
  knightTargets[at] = KNIGHT.map(([dx, dy]) => cell(x + dx, y + dy)).filter(to => to >= 0);
  pawnTargets[at] = FORWARD.map(([dx, dy]) => [
    cell(x + dx + dy, y + dy + dx), cell(x + dx - dy, y + dy - dx)
  ].filter(to => to >= 0));
  pawnPushes[at] = FORWARD.map(([dx, dy]) => [cell(x + dx,y + dy), cell(x + 2 * dx,y + 2 * dy)]);
}

function placeModern() {
  const placements = {};
  HOMES.forEach(({ back, pawns, kingFile }, seat) => {
    const order = ["r","n","b","q","q","b","n","r"];
    order[kingFile] = "k";
    for (let i = 0; i < 8; i++) {
      placements[squareName(back[i])] = { seat, kind: order[i] };
      placements[squareName(pawns[i])] = { seat, kind: "p" };
    }
  });
  return placements;
}

function ownOriginal(board, square, seat, kind) {
  const piece = board[square];
  return piece && piece.id === square && !piece.moved && !piece.dead && piece.seat === seat && piece.kind === kind;
}

function castleRights(board, seat) {
  const { back, kingFile } = HOMES[seat];
  if (!ownOriginal(board, back[kingFile], seat, "k")) return 0;
  return (ownOriginal(board, back[0], seat, "r") ? 1 : 0) + (ownOriginal(board, back[7], seat, "r") ? 2 : 0);
}

export function positionKey(state) {
  const placement = SQUARES.map(at => {
    const piece = state.board[at];
    return piece ? piece.seat + piece.kind + (piece.dead ? "d" : "") +
      (piece.promoted && state.ruleset === "FFA" ? "p" : "") : "";
  }).join(",");
  const parts = [state.turn, state.live.map(alive => +alive).join(""), IDS.map(seat => castleRights(state.board, seat)).join(""),
    state.ep.map(right => right.target + ":" + right.pawn).sort().join(","), placement];
  if (state.walking) parts.push(state.walking.map(Number).join(""));
  return parts.join("|");
}

/* Custom placements are used in rule fixtures and search benchmarks. Saved games rebuild from Modern. */
export function createState(ruleset = "FFA", { pieces = placeModern(), turn = 0, inactive = [], quiet = [0,0,0,0] } = {}) {
  if (!Object.hasOwn(POLICIES, ruleset) || !IDS.includes(turn) || inactive.includes(turn)) throw new Error("Invalid setup");
  const board = Array(SIZE ** 2).fill(null);
  const kings = [-1,-1,-1,-1];
  for (const [square, value] of Object.entries(pieces)) {
    const at = squareIndex(square);
    const spec = typeof value === "string" ?
      { seat: "rbyg".indexOf(value[0]), kind: value[1], promoted: value.includes("~") } : value;
    if (at < 0 || !IDS.includes(spec.seat) || !Object.hasOwn(PIECE_POINTS, spec.kind)) throw new Error("Invalid piece: " + square);
    const dead = inactive.includes(spec.seat);
    board[at] = { id: at, seat: spec.seat, kind: spec.kind, moved: Boolean(spec.moved), promoted: Boolean(spec.promoted), dead };
    if (spec.kind === "k" && !dead) {
      if (kings[spec.seat] >= 0) throw new Error("Multiple kings for one seat");
      kings[spec.seat] = at;
    }
  }
  const live = IDS.map(seat => !inactive.includes(seat));
  if (live.some((alive, seat) => alive && kings[seat] < 0)) throw new Error("Missing king");
  const state = { rulesVersion: RULES_VERSION, ruleset, board, kings, live, turn, round: 1, ply: 0,
    points: [0,0,0,0], ep: [], quiet: quiet.slice(), ledger: [], result: null, checkSince: {}, repeat: {} };
  updateThreats(state, null);
  state.repeat[positionKey(state)] = 1;
  return state;
}

function hostile(state, board, at, targetSeat) {
  const piece = board[at];
  return piece && !piece.dead && enemies(state.ruleset, piece.seat, targetSeat) ? piece : null;
}

function* attackSources(state, at, seat, board) {
  if (at < 0) return;
  for (const from of knightTargets[at]) {
    const piece = hostile(state, board, from, seat);
    if (piece?.kind === "n") yield { from, piece };
  }
  for (let dir = 0; dir < DIRECTIONS.length; dir++) {
    const diagonal = dir >= 4;
    const ray = rays[at][dir];
    for (let distance = 0; distance < ray.length; distance++) {
      const from = ray[distance];
      if (!board[from]) continue;
      const piece = hostile(state, board, from, seat);
      if (piece && (piece.kind === "q" || piece.kind === (diagonal ? "b" : "r") ||
          (distance === 0 && (piece.kind === "k" ||
            (piece.kind === "p" && pawnTargets[from][piece.seat].includes(at)))))) yield { from, piece };
      break;
    }
  }
}

function attacked(state, at, seat, board = state.board) {
  return !attackSources(state, at, seat, board).next().done;
}

export function checkingPieces(state, seat) {
  return [...attackSources(state, state.kings[seat], seat, state.board)];
}

function canTake(state, piece, target) {
  return target && enemies(state.ruleset, piece.seat, target.seat) &&
    (target.kind !== "k" || target.dead || POLICIES[state.ruleset].royalCapture);
}

function* castleMoves(state, from, seat) {
  const { back, kingFile } = HOMES[seat];
  const rights = castleRights(state.board, seat);
  if (!rights || from !== back[kingFile] || attacked(state, from, seat)) return;
  for (const [bit, side, rookFile] of [[1,-1,0], [2,1,7]]) {
    if (!(rights & bit)) continue;
    const corridor = back.slice(Math.min(kingFile, rookFile) + 1, Math.max(kingFile, rookFile));
    if (corridor.some(at => state.board[at])) continue;
    const rookTo = back[kingFile + side];
    const board = state.board.slice();
    board[rookTo] = board[from];
    board[from] = null;
    if (!attacked(state, rookTo, seat, board)) {
      yield { from, to: back[kingFile + 2 * side], rookFrom: back[rookFile], rookTo };
    }
  }
}

function* pseudoMoves(state, from, piece) {
  const { board } = state;
  const { seat, kind } = piece;
  if (kind === "p") {
    const [one, two] = pawnPushes[from][seat];
    const candidates = [];
    if (one >= 0 && !board[one]) {
      candidates.push({ from, to: one });
      if (two >= 0 && !board[two] && pawnRank[seat](from) === 2 && !piece.moved) {
        candidates.push({ from, to: two, double: one });
      }
    }
    for (const to of pawnTargets[from][seat]) {
      if (canTake(state, piece, board[to])) candidates.push({ from, to, captureAt: to });
      if (board[to]) continue;
      for (const right of state.ep) {
        const target = board[right.pawn];
        if (right.target === to && target?.id === right.id && target.kind === "p" && !target.dead && canTake(state, piece, target)) {
          candidates.push({ from, to, captureAt: right.pawn });
        }
      }
    }
    for (const move of candidates) {
      if (pawnRank[seat](move.to) !== POLICIES[state.ruleset].promotionRank) yield move;
      else for (const promotion of POLICIES[state.ruleset].promotions) yield { ...move, promotion };
    }
    return;
  }
  if (kind === "n") {
    for (const to of knightTargets[from]) {
      if (!board[to]) yield { from, to };
      else if (canTake(state, piece, board[to])) yield { from, to, captureAt: to };
    }
    return;
  }
  for (let dir = 0; dir < DIRECTIONS.length; dir++) {
    if ((kind === "b" && dir < 4) || (kind === "r" && dir >= 4)) continue;
    for (const to of rays[from][dir]) {
      if (!board[to]) yield { from, to };
      else if (canTake(state, piece, board[to])) yield { from, to, captureAt: to };
      if (kind === "k" || board[to]) break;
    }
  }
  if (kind === "k") yield* castleMoves(state, from, seat);
}

function shiftPieces(board, move, update) {
  const piece = board[move.from];
  if (move.captureAt !== undefined) board[move.captureAt] = null;
  board[move.from] = null;
  board[move.to] = update ? { ...piece, moved: true, kind: move.promotion || piece.kind,
    promoted: Boolean(move.promotion) || piece.promoted } : piece;
  if (move.rookFrom !== undefined) {
    board[move.rookTo] = { ...board[move.rookFrom], moved: true };
    board[move.rookFrom] = null;
  }
}

function* enumerateLegal(state, seat, origin) {
  if (state.result || !state.live[seat]) return;
  for (const from of origin == null ? SQUARES : [squareIndex(origin)]) {
    const piece = state.board[from];
    if (!piece || piece.dead || piece.seat !== seat) continue;
    for (const move of pseudoMoves(state, from, piece)) {
      const board = state.board.slice();
      shiftPieces(board, move, false);
      const king = piece.kind === "k" ? move.to : state.kings[seat];
      // Capturing a royal neutralizes the captured army before computing the destination's threats.
      const captured = state.board[move.captureAt];
      if (captured?.kind === "k" && !captured.dead && !state.walking?.[seat]) freezeArmy(board, captured.seat);
      if (!attacked(state, king, seat, board)) yield move;
    }
  }
}

export function legalMoves(state, origin, seat = state.turn) {
  return [...enumerateLegal(state, seat, origin)];
}

function freezeArmy(board, seat, keepKing = false) {
  for (const at of SQUARES) {
    const piece = board[at];
    if (piece && piece.seat === seat && !piece.dead && !(keepKing && piece.kind === "k")) board[at] = { ...piece, dead: true };
  }
}

function eliminate(state, seat, events, reason) {
  freezeArmy(state.board, seat);
  state.live[seat] = false;
  state.kings[seat] = -1;
  state.ep = state.ep.filter(right => right.seat !== seat);
  state.quiet.fill(0);
  events.push({ kind: "eliminated", seat, reason });
}

function addPoints(state, events, reason, seat, delta, subject) {
  if (!POLICIES[state.ruleset].score || !delta) return;
  const id = [state.ply, reason, seat, subject ?? ""].join(":");
  if (state.ledger.some(entry => entry.id === id)) return;
  const entry = { id, ply: state.ply, reason, seat, delta, subject };
  state.points[seat] += delta;
  state.ledger.push(entry);
  events.push({ kind: "points", ...entry });
}

function updateThreats(state, previous, events = [], score = true) {
  const now = {};
  const newly = new Map();
  for (const seat of IDS) {
    for (const { piece } of checkingPieces(state, seat)) {
      const id = seat + ":" + piece.id;
      now[id] = previous?.checkSince[id] ?? state.ply;
      if (previous && !(id in previous.checkSince) && piece.seat === previous.turn) {
        if (!newly.has(seat)) newly.set(seat, []);
        newly.get(seat).push(piece.kind);
      }
    }
  }
  state.checkSince = now;
  if (score && newly.size > 1) {
    const queenTable = [...newly.values()].some(kinds => kinds.every(kind => kind === "q"));
    addPoints(state, events, "multiCheck", previous.turn, newly.size === 2 ? (queenTable ? 1 : 5) : (queenTable ? 5 : 20));
  }
}

function finish(state, events, reason, winnerTeam = null, rewardDraw = false) {
  if (rewardDraw) {
    for (const seat of IDS.filter(seat => state.live[seat] && !state.walking?.[seat])) addPoints(state, events, "drawAward", seat, 10, reason);
  }
  const ranked = state.points.map((points, seat) => ({ seat, points, rank: 1 + state.points.filter(other => other > points).length }));
  state.result = { reason, winnerTeam, winners: state.ruleset === "FFA" ? ranked.filter(row => row.rank === 1).map(row => row.seat) :
    IDS.filter(seat => teamOf(seat) === winnerTeam), rankings: state.ruleset === "FFA" ? ranked : null };
  events.push({ kind: "result", reason });
}

function finishStanding(state, events) {
  const remaining = IDS.filter(seat => state.live[seat] && !state.walking?.[seat]);
  if (remaining.length !== 1) return false;
  if (state.walking) {
    for (const seat of IDS.filter(seat => state.live[seat] && state.walking[seat])) {
      addPoints(state, events, "remainingKing", remaining[0], 20, state.board[state.kings[seat]].id);
      eliminate(state, seat, events, "lastStanding");
    }
  }
  finish(state, events, "lastStanding");
  return true;
}

function resolveNoMove(state, seat, events) {
  const checks = checkingPieces(state, seat);
  const reason = checks.length ? "checkmate" : "stalemate";
  const royal = state.board[state.kings[seat]];
  if (state.ruleset === "Teams") {
    if (checks.length) eliminate(state, seat, events, reason);
    finish(state, events, reason, checks.length ? 1 - teamOf(seat) : null);
    return true;
  }
  if (checks.length) {
    checks.sort((a,b) => (state.checkSince[seat + ":" + b.piece.id] ?? 0) -
      (state.checkSince[seat + ":" + a.piece.id] ?? 0) || a.piece.seat - b.piece.seat);
    addPoints(state, events, "mate", checks[0].piece.seat, 20, royal.id);
  } else if (state.walking?.[seat]) {
    for (const other of IDS.filter(other => state.live[other] && !state.walking[other])) {
      addPoints(state, events, "walkingStalemate", other, 10, royal.id);
    }
  } else addPoints(state, events, "selfStalemate", seat, 20, royal.id);
  eliminate(state, seat, events, reason);
  return finishStanding(state, events);
}

function resolveTurn(state, previousSeat, events) {
  for (let offset = 1; offset <= 4; offset++) {
    const seat = (previousSeat + offset) % 4;
    if (!state.live[seat]) continue;
    state.turn = seat;
    state.ep = state.ep.filter(right => right.seat !== seat);
    if (!enumerateLegal(state, seat).next().done) break;

    if (resolveNoMove(state, seat, events)) return;
  }
  if (state.turn <= previousSeat) state.round++;
  const key = positionKey(state);
  state.repeat[key] = (state.repeat[key] ?? 0) + 1;
  const onlyKings = SQUARES.every(at => !state.board[at] || (state.board[at].kind === "k" && !state.board[at].dead));
  const fifty = state.live.every((alive, seat) => !alive || state.quiet[seat] >= 50);
  const draw = state.repeat[key] >= 3 ? "repetition" : fifty ? "fiftyMoves" : onlyKings ? "insufficient" : null;
  if (draw) finish(state, events, draw, null, true);
}

// Intended for controllers/search that already obtained the move from legalMoves.
export function applyLegal(state, move) {
  const piece = state.board[move.from];
  const captured = state.board[move.captureAt] ?? null;
  const next = { ...state, board: state.board.slice(), kings: state.kings.slice(),
    live: state.live.slice(), points: state.points.slice(), quiet: state.quiet.slice(),
    ledger: state.ledger.slice(), repeat: { ...state.repeat }, ply: state.ply + 1,
    ep: state.ep.filter(right => right.pawn !== move.captureAt && right.pawn !== move.from) };
  const events = [];
  shiftPieces(next.board, move, true);
  if (piece.kind === "k") next.kings[piece.seat] = move.to;
  if (move.double !== undefined) next.ep.push({ target: move.double, pawn: move.to, seat: piece.seat, id: piece.id });
  if (captured || piece.kind === "p") next.quiet.fill(0);
  else next.quiet[piece.seat]++;
  if (captured) {
    events.push({ kind: "capture", piece: captured });
    addPoints(next, events, "capture", piece.seat, captured.dead ? 0 : captured.promoted ? 1 : PIECE_POINTS[captured.kind], captured.id);
    if (captured.kind === "k" && !captured.dead) eliminate(next, captured.seat, events, "kingCaptured");
  }
  updateThreats(next, state, events);
  if (!finishStanding(next, events)) resolveTurn(next, state.turn, events);
  return { state: next, from: move.from, to: move.to, promotion: move.promotion,
    seat: state.turn, round: state.round, events };
}

export const CLOCK_RULES = "ichess-4pc-clock/1";

function enterTimeout(state) {
  if (state.result || !state.live[state.turn] || state.walking?.[state.turn]) return null;
  const next = { ...state, board: state.board.slice(), live: state.live.slice(), kings: state.kings.slice(),
    points: state.points.slice(), ledger: state.ledger.slice(), quiet: [0,0,0,0], repeat: {},
    ep: state.ep.filter(right => right.seat !== state.turn) };
  if (state.ruleset === "FFA") {
    next.walking = [...(state.walking ?? [false,false,false,false])];
    next.walking[state.turn] = true;
    freezeArmy(next.board, state.turn, true);
    updateThreats(next,state,[],false);
  }
  return next;
}

export function timeoutMoves(state) {
  const next = enterTimeout(state);
  if (!next?.walking || IDS.filter(seat=>next.live[seat] && !next.walking[seat]).length === 1) return [];
  return legalMoves(next);
}

export function applyTimeout(state, intent = null) {
  const next = enterTimeout(state);
  if (!next) return null;
  const {turn:seat,round} = state;
  const events = [{ kind:"timeout", seat }];
  const noFrame = { state:next, seat, round, timeout:seat, events };
  next.ply++;
  if (state.ruleset === "Teams") {
    if (intent) return null;
    eliminate(next,seat,events,"timeout");
    finish(next,events,"timeout",1-teamOf(seat));
    return noFrame;
  }
  if (finishStanding(next,events)) return intent ? null : noFrame;
  const move = intent && resolveMove(next,intent);
  if (move) {
    next.ply--;
    const frame = applyLegal(next,move);
    return { ...frame, timeout:seat, events:[...events,...frame.events] };
  }
  if (intent || legalMoves(next).length) return null;
  if (!resolveNoMove(next,seat,events)) resolveTurn(next,seat,events);
  return noFrame;
}

export function resolveMove(state, intent) {
  const from = squareIndex(intent?.from);
  const to = squareIndex(intent?.to);
  if (from < 0 || to < 0) return null;
  const options = legalMoves(state, from).filter(move => move.to === to);
  return options.find(move => move.promotion === (intent.promotion || undefined)) ??
    (!intent.promotion && options.length === 1 ? options[0] : null);
}

export class FourPlayerGame {
  #frames;
  #index = 0;

  constructor(ruleset = "FFA", setup) {
    this.#frames = [{ state: createState(ruleset, setup) }];
  }

  get state() { return this.#frames[this.#index].state; }
  get ply() { return this.#index; }
  get length() { return this.#frames.length - 1; }
  frame(ply = this.ply) { return this.#frames[ply]; }
  history(all = false) { return this.#frames.slice(1, (all ? this.length : this.ply) + 1); }

  play(intent) {
    const move = resolveMove(this.state, intent);
    if (!move) return null;
    const frame = applyLegal(this.state, move);
    this.#frames.splice(++this.#index, this.#frames.length, frame);
    return frame;
  }

  timeout(intent) {
    if (intent?.timeout !== this.state.turn) return null;
    const frame = applyTimeout(this.state, intent.from !== undefined ? intent : null);
    if (!frame) return null;
    this.clockRules = CLOCK_RULES;
    this.#frames.splice(++this.#index, this.#frames.length, frame);
    return frame;
  }

  seek(ply) {
    if (!Number.isInteger(ply) || ply < 0 || ply > this.length) return false;
    this.#index = ply;
    return true;
  }

  undo() { return this.seek(this.ply - 1); }
  redo() { return this.seek(this.ply + 1); }

  exportState() {
    return { rulesVersion: RULES_VERSION, ruleset: this.state.ruleset, ply: this.ply,
      ...(this.clockRules ? { clockRules:this.clockRules } : {}),
      moves: this.history(true).map(({ from, to, promotion, timeout }) => ({
        ...(from === undefined ? {} : { from:squareName(from), to:squareName(to), ...(promotion ? { promotion } : {}) }),
        ...(timeout === undefined ? {} : { timeout })
      })) };
  }

  static importState(data) {
    if (data?.rulesVersion !== RULES_VERSION || !Object.hasOwn(POLICIES, data.ruleset) ||
        (data.clockRules !== undefined && data.clockRules !== CLOCK_RULES) ||
        !Array.isArray(data.moves) || data.moves.length > 10000) throw new Error("Unsupported 4PC save");
    const game = new FourPlayerGame(data.ruleset);
    if (data.clockRules) game.clockRules = data.clockRules;
    for (const move of data.moves) {
      const frame = move?.timeout === undefined ? game.play(move) : data.clockRules === CLOCK_RULES && game.timeout(move);
      if (!frame) throw new Error("Illegal move in 4PC save at ply " + (game.ply + 1));
    }
    if (!game.seek(data.ply)) throw new Error("Invalid 4PC ply");
    return game;
  }
}

export function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
