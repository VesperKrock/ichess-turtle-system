import { TwinKings, RULES_VERSION, VARIANT_ID } from "../engine.mjs";
import { clockAt, resetClock, rollbackClock } from "./clock.mjs";

export const OTHER = { w: "b", b: "w" };
export const OFFER_MS = 30_000;
export const COOLDOWN_MS = 60_000;
const START_MS = 3000;

export const twinRules = {
  variantId: VARIANT_ID, rulesVersion: RULES_VERSION, createGame: () => new TwinKings(),
  fromState: state => TwinKings.fromState(state), promotion: ["r", "b", "n", undefined]
};

export function makeRoom(roomCode, owner, control, seat, rules = twinRules, setup) {
  return {
    variantId: rules.variantId, rulesVersion: rules.rulesVersion, roomCode, roomId: crypto.randomUUID(),
    gameNumber: 1, revision: 0, phase: "lobby", engine: rules.createGame(setup).exportState(),
    ...(rules.parseSetup ? { setupHost: owner } : {}),
    seats: { w: null, b: null, [seat]: owner }, ready: { w: false, b: false },
    departed: { w: false, b: false }, startAt: null, control, clockState: resetClock(control),
    result: null, finishedAt: null, offer: null, notice: null, limits: { w: [], b: [] }, delayHistory: [], carry: {},
    receipts: [], completed: []
  };
}

export function seatOf(state, digest) {
  if (state.seats.w === digest) return "w";
  if (state.seats.b === digest) return "b";
  return null;
}

function resolve(state, reason) {
  if (state.offer) state.notice = { kind: state.offer.kind, reason, id: state.offer.id };
  state.offer = null;
}

function finish(state, result, estimate, now) {
  state.phase = "finished";
  state.result = result;
  state.finishedAt = now;
  state.clockState = resetClock(state.control, null, null, estimate.balance);
  resolve(state, result.reason);
}

export function progress(state, now, rules = twinRules) {
  let changed = false;
  if (state.phase === "lobby" && state.startAt !== null && now >= state.startAt) {
    state.phase = "playing";
    state.clockState = resetClock(state.control, state.engine.fen.split(" ")[1], state.startAt);
    state.startAt = null;
    changed = true;
  }
  if (state.phase === "playing") {
    const estimate = clockAt(state.control, state.clockState, now);
    if (estimate.flagged) {
      const winner = OTHER[estimate.side];
      const outcome = rules.cannotWinOnTime?.(state.engine, winner)
        ? { state: "draw", winner: null, reason: "timeout-insufficient" }
        : { state: "win", winner, reason: "timeout" };
      finish(state, outcome, estimate, now);
      return true;
    }
  }
  if (state.offer && now >= state.offer.expiresAt) {
    resolve(state, "expired");
    changed = true;
  }
  return changed;
}

export function snapshot(state, seat, now) {
  const {
    variantId, rulesVersion, roomId, roomCode, gameNumber, revision, phase, engine,
    ready, departed, startAt, clockState, control, result, finishedAt, offer, notice, completed
  } = state;
  return {
    variantId, rulesVersion, roomId, roomCode, gameNumber, revision, phase, engine,
    sideToMove: engine.fen.split(" ")[1], seat, occupied: { w: Boolean(state.seats.w), b: Boolean(state.seats.b) },
    ready, departed, startAt, clockState, control, result, finishedAt,
    ...(state.setupHost ? { canEditSetup: seat != null && state.seats[seat] === state.setupHost &&
      state.phase === "lobby" && startAt === null && !offer } : {}),
    offer: offer && { id: offer.id, kind: offer.kind, by: offer.by, expiresAt: offer.expiresAt,
      plies: offer.plies, swap: offer.swap, ...(offer.control ? { control: offer.control } : {}) },
    notice, completed, serverTime: now, ...(state.names ? { names: { ...state.names } } : {})
  };
}

function resetForRematch(state, swap, rules) {
  state.completed.push({ gameNumber: state.gameNumber, engine: state.engine, result: state.result, finishedAt: state.finishedAt });
  state.completed = state.completed.slice(-4);
  if (swap) {
    [state.seats.w, state.seats.b] = [state.seats.b, state.seats.w];
    if (state.names) [state.names.w, state.names.b] = [state.names.b, state.names.w];
  }
  state.gameNumber++;
  state.phase = "lobby";
  state.ready = { w: false, b: false };
  state.startAt = null;
  state.engine = rules.createGame(state.engine.setup).exportState();
  state.result = null;
  state.finishedAt = null;
  state.delayHistory = [];
  state.carry = {};
  state.limits = { w: [], b: [] };
  state.clockState = resetClock(state.control);
  resolve(state, "accepted");
}

export function action(state, side, input, now, rules = twinRules) {
  const { kind, id } = input;
  if (state.departed[side]) return "left";
  if (kind === "setup") {
    if (state.seats[side] !== state.setupHost) return "wrong-seat";
    if (state.phase !== "lobby" || state.startAt !== null || state.offer) return "setup-locked";
    const setup = rules.parseSetup?.(input.setup);
    if (!setup) return "input";
    state.engine = rules.createGame(setup).exportState();
    state.ready = { w: false, b: false };
    return null;
  }
  if (kind === "leave" && state.phase === "lobby") {
    state.seats[side] = null;
    if (state.names) state.names[side] = null;
    state.ready = { w: false, b: false };
    state.startAt = null;
    if (!state.seats[OTHER[side]]) state.phase = "closed";
    resolve(state, "left");
    return null;
  }
  if (state.phase === "lobby") {
    if (rules.parseTimeControl && state.startAt === null) {
      if (kind === "time") {
        const control = rules.parseTimeControl(input.control);
        if (!control) return "input";
        if (state.offer) return "offer-pending";
        if (state.seats[OTHER[side]]) {
          state.ready = { w: false, b: false };
          state.offer = { kind, id, by: side, control, expiresAt: now + OFFER_MS };
        } else {
          state.control = control;
          state.clockState = resetClock(control);
        }
        return null;
      }
      if (state.offer?.kind === "time" && ["accept", "decline", "cancel"].includes(kind)) {
        if (input.offerId !== state.offer.id) return "stale-offer";
        if ((kind === "cancel") !== (state.offer.by === side)) return "wrong-seat";
        if (kind === "accept") {
          state.control = state.offer.control;
          state.clockState = resetClock(state.control);
        }
        resolve(state, kind === "accept" ? "accepted" : kind === "cancel" ? "cancelled" : "declined");
        return null;
      }
    }
    if (kind === "seat" && input.seat === OTHER[side] && !state.seats[input.seat]) {
      state.seats[input.seat] = state.seats[side];
      state.seats[side] = null;
      if (state.names) { state.names[input.seat] = state.names[side]; state.names[side] = null; }
      state.ready = { w: false, b: false };
      return null;
    }
    if (kind !== "ready" || !state.seats[OTHER[side]] || state.startAt !== null || state.offer?.kind === "time") return "lobby";
    state.ready[side] = true;
    if (state.ready[OTHER[side]]) state.startAt = now + START_MS;
    return null;
  }
  if (state.phase === "closed") return "closed";

  if (state.phase === "finished") {
    if (kind === "leave") {
      state.departed[side] = true;
      resolve(state, "left");
      return null;
    }
    if (state.departed[OTHER[side]]) return "left";
    if (kind === "rematch") {
      if (state.offer) return "offer-pending";
      state.offer = { kind, id, by: side, swap: input.swap === true, expiresAt: now + OFFER_MS };
      return null;
    }
    if (!["accept", "decline", "cancel"].includes(kind) || state.offer?.id !== input.offerId) return "stale-offer";
    if ((kind === "cancel") !== (state.offer.by === side)) return "wrong-seat";
    if (kind === "accept") resetForRematch(state, state.offer.swap, rules);
    else resolve(state, kind === "cancel" ? "cancelled" : "declined");
    return null;
  }

  const estimate = clockAt(state.control, state.clockState, now);
  if (kind === "leave" || kind === "resign") {
    if (input.confirm !== true) return "confirm";
    if (kind === "leave") state.departed[side] = true;
    finish(state, { state: "win", winner: OTHER[side], reason: kind === "leave" ? "leave-forfeit" : "resign" }, estimate, now);
    return null;
  }
  if (kind === "move") {
    if (estimate.side !== side) return "not-your-turn";
    if (!rules.promotion.includes(input.promotion)) return "illegal-move";
    const game = rules.fromState(state.engine);
    const move = game.makeMove({ from: input.from, to: input.to, promotion: input.promotion,
      ...(rules.compoundMove ? { duck: input.duck } : {}) });
    if (!move) return "illegal-move";
    state.engine = game.exportState();
    state.delayHistory.push(estimate.used);
    estimate.balance[side] += state.control.incrementMs;
    const nextPly = state.engine.moves.length + 1;
    state.clockState = resetClock(state.control, OTHER[side], now, estimate.balance, state.carry[nextPly] ?? 0);
    resolve(state, state.offer?.by === side ? "cancelled" : "declined");
    const result = game.status();
    if (result.state !== "ongoing") finish(state, result, { balance: state.clockState.balance }, now);
    return null;
  }
  if (kind === "draw" || kind === "takeback") {
    if (state.offer) return "offer-pending";
    const offer = { kind, id, by: side, expiresAt: now + OFFER_MS };
    if (kind === "takeback") {
      const prior = state.limits[side];
      if (prior.length >= 2) return "quota";
      if (prior.length && now - prior.at(-1) < COOLDOWN_MS) return "cooldown";
      offer.plies = estimate.side === side ? 2 : 1;
      if (state.engine.moves.at(-offer.plies)?.color !== side) return "no-own-move";
      offer.clock = estimate;
      prior.push(now);
    }
    state.offer = offer;
    return null;
  }
  if (!["accept", "decline", "cancel"].includes(kind) || !state.offer || state.offer.id !== input.offerId) return "stale-offer";
  if ((kind === "cancel") !== (state.offer.by === side)) return "wrong-seat";
  if (kind !== "accept") {
    resolve(state, kind === "cancel" ? "cancelled" : "declined");
    return null;
  }
  if (state.offer.kind === "draw") {
    finish(state, { state: "draw", winner: null, reason: "draw-agreement" }, estimate, now);
    return null;
  }

  const rewind = rollbackClock(state, estimate, side, now);
  if (!rewind) return "clock-rewind";
  const game = rules.fromState(state.engine);
  for (let count = 0; count < state.offer.plies; count++) game.undoMove();
  state.engine = { ...game.exportState(), redo: [] };
  state.delayHistory.length = state.engine.moves.length;
  Object.assign(state, rewind);
  resolve(state, "accepted");
  return null;
}
