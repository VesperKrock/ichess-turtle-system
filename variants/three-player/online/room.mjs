import { RULE_VERSION, adjudicateOnlineForfeit, claimDraw, claimableDraw, initialPosition, playMove, positionKey, settlePosition } from "../engine.mjs";
import { RULESETS } from "../position.mjs";
import { SEATS } from "../topology.mjs";

export const CONTRACT_VERSION = 1;
export const CLOCK_MINUTES = [3, 5, 10, 15];
export const CLOCK_INCREMENTS = [0, 2, 5];
export const BOT_DELAY = 400;

export class RoomError extends Error {
  constructor(code, status = 409) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
export function requireRoom(condition, error, status) {
  if (!condition) throw new RoomError(error, status);
}

export function createRoom(code, hash, settings) {
  const { seat, rulesetId, minutes, increment, bots } = settings;
  requireRoom(SEATS.includes(seat) && Object.hasOwn(RULESETS, rulesetId) &&
    CLOCK_MINUTES.includes(minutes) && CLOCK_INCREMENTS.includes(increment) &&
    Array.isArray(bots) && new Set(bots).size === bots.length &&
    bots.every(bot => SEATS.includes(bot) && bot !== seat), "invalid-settings", 400);
  const seats = Object.fromEntries(SEATS.map(id => [id, id === seat ? { kind: "human", hash, ready: false } :
    bots.includes(id) ? { kind: "bot", ready: true } : null]));
  return { code, revision: 0, version: CONTRACT_VERSION, ruleVersion: RULE_VERSION, phase: "lobby",
    host: seat, seats, rulesetId, minutes, increment, match: null, past: null, receipts: [] };
}

export function seatFor(room, hash) {
  return hash && SEATS.find(seat => room.seats[seat]?.hash === hash) || null;
}

function startMatch(room, now, opening) {
  const position = settlePosition(opening ?? initialPosition(room.rulesetId));
  requireRoom(position.rulesetId === room.rulesetId && !position.result, "position-not-verified");
  room.phase = "playing";
  room.match = { id: crypto.randomUUID(), opening: position, position, actions: [],
    keys: [positionKey(position)], count: 1, rematch: [], offers: [], pause: null,
    clock: { since: now, left: Object.fromEntries(SEATS.map(seat => [seat, room.minutes * 60_000])) } };
}

export function timeLeft(match, now) {
  const { clock, position } = match;
  return { ...clock.left, ...(clock.since === null ? {} : {
    [position.turn]: Math.max(0, clock.left[position.turn] - Math.max(0, now - clock.since))
  }) };
}

export function dueAt(room) {
  if (room.phase !== "playing") return null;
  const { position, clock } = room.match;
  const flagAt = clock.since + clock.left[position.turn];
  return room.seats[position.turn]?.kind === "bot" ? Math.min(flagAt, clock.since + BOT_DELAY) : flagAt;
}

function closeMatch(room) {
  room.match.clock.since = null;
  room.phase = "finished";
}

export function forfeit(room, seat, reason, now) {
  const match = room.match;
  const after = adjudicateOnlineForfeit(match.position, seat, reason);
  requireRoom(after && after.result?.kind !== "pending", "position-not-verified");
  match.clock.left = timeLeft(match, now);
  match.clock.since = now;
  match.position = after;
  match.keys = [positionKey(after)];
  match.count = 1;
  match.offers = [];
  match.actions.push({ kind: "forfeit", seat, reason });
  if (after.result) closeMatch(room);
}

export function settleClock(room, now) {
  if (room.phase !== "playing") return false;
  const { position } = room.match;
  if (timeLeft(room.match, now)[position.turn] > 0) return false;
  forfeit(room, position.turn, "timeout", now);
  return true;
}

function move(room, actor, intent, now) {
  const match = room.match;
  const { position, clock } = match;
  requireRoom(typeof intent.from === "string" && /^[WRB]-[a-h][1-4]$/.test(intent.from) &&
    typeof intent.to === "string" && /^[WRB]-[a-h][1-4]$/.test(intent.to) &&
    (intent.promotion === undefined || ["q", "r", "b", "n"].includes(intent.promotion)), "invalid-move", 400);
  const after = playMove(position, intent);
  requireRoom(after, "illegal-move", 422);
  if (after.result?.kind === "pending") {
    match.clock.left = timeLeft(match, now);
    match.clock.since = null;
    match.pause = { reason: after.result.reason };
    room.phase = "paused";
    return;
  }
  match.clock.left = timeLeft(match, now);
  match.clock.left[actor] += room.increment * 1000;
  clock.since = now;
  match.position = after;
  match.actions.push({ kind: "move", from: intent.from, to: intent.to,
    ...(intent.promotion ? { promotion: intent.promotion } : {}) });
  match.offers = [];
  const key = positionKey(after);
  if (after.quietPly === 0) match.keys = [];
  match.keys.push(key);
  match.count = match.keys.filter(previous => previous === key).length;
  if (after.result) closeMatch(room);
}

function resultDraw(room, now, result, reason) {
  const match = room.match;
  match.clock.left = timeLeft(match, now);
  match.position = { ...match.position, result };
  match.actions.push({ kind: "result", result, reason });
  closeMatch(room);
}

export function applyAction(room, actor, hash, intent, now, opening) {
  const { type } = intent;
  if (type === "join") {
    requireRoom(room.phase === "lobby", "lobby-closed");
    requireRoom(!actor && SEATS.includes(intent.seat) && !room.seats[intent.seat], "seat-unavailable");
    room.seats[intent.seat] = { kind: "human", hash, ready: false };
    return;
  }
  requireRoom(actor, "seat-token-required", 403);
  if (room.phase === "lobby") {
    switch (type) {
      case "ready":
        requireRoom(typeof intent.ready === "boolean", "invalid-ready", 400);
        room.seats[actor].ready = intent.ready;
        return;
      case "start":
        requireRoom(room.host === actor, "host-required", 403);
        requireRoom(SEATS.every(seat => room.seats[seat]?.ready), "seats-not-ready");
        startMatch(room, now, opening);
        return;
      case "leave":
        room.seats[actor] = null;
        if (room.host === actor) {
          room.host = SEATS.find(seat => room.seats[seat]?.kind === "human") ?? null;
          if (!room.host) room.phase = "closed";
        }
        return;
    }
  }
  const match = room.match;
  if (type === "rematch") {
    requireRoom(room.phase === "finished", "match-not-finished");
    if (!match.rematch.includes(actor)) match.rematch.push(actor);
    if (SEATS.every(seat => room.seats[seat]?.kind !== "human" || match.rematch.includes(seat))) {
      room.past = publicMatch(match);
      startMatch(room, now, opening);
    }
    return;
  }
  requireRoom(room.phase === "playing", "match-not-playing");
  requireRoom(match.position.activeSeats.includes(actor), "seat-eliminated", 403);
  if (type === "forfeit") {
    forfeit(room, actor, "forfeit", now);
    return;
  }
  if (type === "draw-offer") {
    if (!match.offers.includes(actor)) match.offers.push(actor);
    if (match.position.activeSeats.every(seat => match.offers.includes(seat))) {
      resultDraw(room, now, { kind: "draw", reason: "agreement",
        scoreBySeat: Object.fromEntries(SEATS.map(seat => [seat, match.position.activeSeats.includes(seat) ? .5 : 0])) });
    }
    return;
  }
  requireRoom(match.position.turn === actor, "not-your-turn", 403);
  if (type === "move") return move(room, actor, intent, now);
  requireRoom(type === "claim", "unsupported-action", 400);
  const after = claimDraw(match.position, match.count);
  requireRoom(after, "draw-not-claimable");
  resultDraw(room, now, after.result, "claim");
}

function publicMatch(match) {
  const { id, opening, position, actions, clock, rematch, offers, pause } = match;
  return { id, opening, position, actions, clock, rematch, offers, pause,
    drawReason: claimableDraw(position, match.count) };
}

export function snapshot(room, hash, now) {
  return {
    code: room.code, revision: room.revision, version: room.version, ruleVersion: room.ruleVersion,
    phase: room.phase, host: room.host, you: seatFor(room, hash),
    rulesetId: room.rulesetId, minutes: room.minutes, increment: room.increment, serverNow: now,
    seats: Object.fromEntries(SEATS.map(seat => {
      const entry = room.seats[seat];
      return [seat, entry ? { kind: entry.kind, ready: entry.ready } : null];
    })),
    match: room.match ? publicMatch(room.match) : null, past: room.past
  };
}
