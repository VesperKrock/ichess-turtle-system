import { BOARD_ID, CELL_BY_ID, SEATS } from "./topology.mjs";
import { RULESETS } from "./position.mjs";
import { RULE_VERSION, claimDraw, claimableDraw, initialPosition, playMove, positionKey, settlePosition } from "./engine.mjs";

export const LEGACY_LOCAL_KEY = "ichessVariants.three-player.r1.session.v1";
export const LOCAL_KEY = "ichessVariants.three-player.r11.session.v2";

function validOpening(position, rulesetId) {
  if (position?.boardId !== BOARD_ID || position.schemaVersion !== 1 || position.rulesetId !== rulesetId ||
      position.result !== null || position.ply !== 0 || position.lastMove !== null ||
      !Number.isInteger(position.quietPly) || position.quietPly < 0 ||
      !Array.isArray(position.activeSeats) || !Array.isArray(position.eliminations) ||
      !Array.isArray(position.enPassant) || position.enPassant.length || !position.castling ||
      !position.pieces || Array.isArray(position.pieces)) return false;
  const { activeSeats, pieces, castling } = position;
  const ids = new Set();
  if (activeSeats.length < 2 || SEATS.filter(seat => activeSeats.includes(seat)).join() !== activeSeats.join() ||
      !activeSeats.includes(position.turn)) return false;
  for (const [cell, piece] of Object.entries(pieces)) {
    if (!CELL_BY_ID[cell] || !piece || !CELL_BY_ID[piece.id] || ids.has(piece.id) ||
        !SEATS.includes(piece.seat) || !["k", "q", "r", "b", "n", "p"].includes(piece.type) ||
        typeof piece.moved !== "boolean") return false;
    ids.add(piece.id);
  }
  for (const seat of SEATS) {
    if (typeof castling[seat]?.kingSide !== "boolean" || typeof castling[seat]?.queenSide !== "boolean" ||
        (activeSeats.includes(seat) && Object.values(pieces).filter(piece => piece.seat === seat && piece.type === "k").length !== 1)) return false;
  }
  const previous = position.eliminations;
  return previous.length === SEATS.length - activeSeats.length && previous.every(event =>
    SEATS.includes(event.seat) && !activeSeats.includes(event.seat) &&
    SEATS.includes(event.creditedTo) && event.seat !== event.creditedTo);
}

export function newSession(rulesetId = "first-checkmate", customOpening = null) {
  if (!Object.hasOwn(RULESETS, rulesetId)) throw new RangeError("Invalid ruleset");
  if (customOpening && !validOpening(customOpening, rulesetId)) throw new RangeError("Invalid opening");
  const opening = customOpening ? structuredClone(customOpening) : initialPosition(rulesetId);
  const frames = [settlePosition(opening)];
  const keys = [positionKey(frames[0])];
  const actions = [];
  let cursor = 0;
  let review = null;

  function occurrences() {
    return keys.slice(0, cursor + 1).filter(key => key === keys[cursor]).length;
  }

  function commit(action, state) {
    if (review !== null || !state) return false;
    actions.splice(cursor, actions.length - cursor, action);
    frames.splice(cursor + 1, frames.length - cursor - 1, state);
    keys.splice(cursor + 1, keys.length - cursor - 1, positionKey(state));
    cursor++;
    return true;
  }

  function step(delta) {
    if (review !== null || cursor + delta < 0 || cursor + delta >= frames.length) return false;
    cursor += delta;
    return true;
  }

  return {
    get state() { return frames[cursor]; },
    get view() { return frames[review ?? cursor]; },
    get cursor() { return cursor; },
    get review() { return review; },
    get length() { return actions.length; },
    frame(index) { return frames[index] ?? null; },
    play(intent) {
      const state = playMove(frames[cursor], intent);
      return commit(state && { kind: "move", from: intent.from, to: intent.to,
        ...(intent.promotion ? { promotion: intent.promotion } : {}) }, state);
    },
    drawReason() { return claimableDraw(frames[cursor], occurrences()); },
    claim() { return commit({ kind: "draw" }, claimDraw(frames[cursor], occurrences())); },
    undo() { return step(-1); },
    redo() { return step(1); },
    seek(index) {
      if (index !== null && (!Number.isInteger(index) || index < 0 || index > cursor)) return false;
      review = index;
      return true;
    },
    serialize() {
      return { schemaVersion: 1, ruleVersion: RULE_VERSION, rulesetId,
        ...(customOpening ? { opening: structuredClone(opening) } : {}),
        actions: structuredClone(actions), cursor, review };
    }
  };
}

export function restoreSession(serialized) {
  if (!serialized) return null;
  try {
    const data = JSON.parse(serialized);
    if (data?.schemaVersion !== 1 || data.ruleVersion !== RULE_VERSION || !Array.isArray(data.actions) ||
        !Number.isInteger(data.cursor) || data.cursor < 0 || data.cursor > data.actions.length) return null;
    const session = newSession(data.rulesetId, data.opening ?? null);
    for (const action of data.actions) {
      if (!(action.kind === "move" ? session.play(action) : action.kind === "draw" && session.claim())) return null;
    }
    while (session.cursor > data.cursor) session.undo();
    return session.seek(data.review ?? null) ? session : null;
  } catch {
    return null;
  }
}
