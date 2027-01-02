import { RULE_VERSION } from "../engine.mjs";
import { fallbackMove, search } from "../bot.mjs";
import { CONTRACT_VERSION, RoomError, applyAction, createRoom, dueAt, requireRoom, seatFor, settleClock, snapshot, timeLeft } from "./room.mjs";

const TOKEN = /^[0-9a-f]{64}$/;
const CODE = /^\d{6}$/;
const ACTION_ID = /^[0-9a-f-]{36}$/;
const FIELD_NAMES = {
  create: ["seat", "rulesetId", "minutes", "increment", "bots"],
  join: ["seat"], ready: ["ready"], move: ["from", "to", "promotion"],
  start: [], leave: [], rematch: [], claim: [], "draw-offer": [], forfeit: []
};

function allocate() {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
}

async function hashToken(token) {
  requireRoom(typeof token === "string" && TOKEN.test(token), "seat-token-required", 403);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function intentFor(body) {
  requireRoom(Object.hasOwn(FIELD_NAMES, body.type), "unsupported-action", 400);
  return Object.fromEntries([["type", body.type], ...FIELD_NAMES[body.type].map(key => [key, body[key]])]);
}

function verifyRoom(room) {
  requireRoom(room, "room-not-found", 404);
  requireRoom(room.version === CONTRACT_VERSION && room.ruleVersion === RULE_VERSION, "incompatible-rules");
}

export function onlineService(store, options = {}) {
  const { now = Date.now, newCode = allocate, admission = false, bots = false, fixture = () => null } = options;

  async function create(body, hash, intent) {
    requireRoom(admission, "admission-closed", 503);
    requireRoom(!Array.isArray(intent.bots) || !intent.bots.length || bots, "bots-disabled", 503);
    const fingerprint = JSON.stringify(intent);
    for (let attempt = 0; attempt < 8; attempt++) {
      const existing = await store.owner(hash);
      if (existing) {
        verifyRoom(existing);
        requireRoom(existing.receipts.some(entry => entry.hash === hash && entry.id === body.actionId &&
          entry.fingerprint === fingerprint), "creation-key-used");
        return snapshot(existing, hash, now());
      }
      const room = createRoom(newCode(), hash, intent);
      room.receipts.push({ hash, id: body.actionId, fingerprint, revision: 0 });
      if (await store.create(room, hash)) return snapshot(room, hash, now());
    }
    throw new RoomError("room-allocation-busy", 503);
  }

  async function write(room, lease = null) {
    const expected = room.revision++;
    return store.cas(room, expected, dueAt(room), lease);
  }

  async function handle(body, token) {
    requireRoom(body && typeof body === "object" && body.ruleVersion === RULE_VERSION, "incompatible-rules", 400);
    if (body.type !== "read") {
      requireRoom(typeof body.actionId === "string" && ACTION_ID.test(body.actionId), "invalid-action-id", 400);
    }
    const hash = body.type === "read" && !token ? null : await hashToken(token);
    if (body.type === "create") return create(body, hash, intentFor(body));
    requireRoom(typeof body.code === "string" && CODE.test(body.code), "invalid-room-code", 400);
    if (body.type === "read") {
      const room = await store.read(body.code);
      verifyRoom(room);
      return snapshot(room, hash, now());
    }
    const intent = intentFor(body);
    const fingerprint = JSON.stringify([body.revision, body.matchId, intent]);
    for (let attempt = 0; attempt < 4; attempt++) {
      const room = await store.read(body.code);
      verifyRoom(room);
      const receipt = room.receipts.find(item => item.hash === hash && item.id === body.actionId);
      if (receipt) {
        requireRoom(receipt.fingerprint === fingerprint, "action-id-reused");
        return snapshot(room, hash, now());
      }
      // Independent lobby operations and votes on the same finished match can merge.
      const lobbyIntent = room.phase === "lobby" && ["join", "ready"].includes(intent.type);
      const sameRematch = intent.type === "rematch" && room.phase === "finished" && room.match.id === body.matchId;
      const merge = lobbyIntent || sameRematch;
      requireRoom(Number.isInteger(body.revision) && body.revision >= 0 &&
        (body.revision === room.revision || merge && body.revision < room.revision), "stale-revision");
      if (intent.type === "rematch") requireRoom(sameRematch, "rematch-expired");
      const actor = seatFor(room, hash);
      requireRoom(intent.type === "join" || actor, "seat-token-required", 403);
      const at = Math.max(now(), room.match?.clock.since ?? 0);
      const expired = settleClock(room, at);
      if (!expired) {
        applyAction(room, actor, hash, intent, at, fixture(room.code, room.rulesetId));
        const first = room.receipts[0];
        room.receipts = [first, ...room.receipts.slice(1).slice(-95),
          { hash, id: body.actionId, fingerprint, revision: room.revision + 1 }];
      }
      if (!(await write(room))) {
        if (merge) continue;
        break;
      }
      if (expired) throw new RoomError("clock-expired");
      return snapshot(room, hash, now());
    }
    throw new RoomError("stale-revision");
  }

  async function tick() {
    const at = now();
    const results = [];
    for (const { code, revision, lease_attempts: attempts } of await store.due(at, 2)) {
      const lease = crypto.randomUUID();
      const room = await store.lease(code, revision, at, lease, attempts);
      if (!room) continue;
      try {
        verifyRoom(room);
        if (room.phase !== "playing") continue;
        const expired = settleClock(room, at);
        if (!expired && attempts >= 3) {
          room.match.clock.left = timeLeft(room.match, at);
          room.match.clock.since = null;
          room.match.pause = { reason: "bot-recovery" };
          room.phase = "paused";
        } else if (!expired) {
          const { position, count } = room.match;
          if (room.seats[position.turn]?.kind !== "bot") continue;
          let answer;
          try {
            answer = search(position, { level: "medium", budgetMs: 90, maxNodes: 95,
              drawAvailable: count >= 3 || position.quietPly >= position.activeSeats.length * 50 });
          } catch {
            answer = { move: fallbackMove(position) };
          }
          const executedAt = Math.max(now(), at);
          if (!settleClock(room, executedAt)) {
            try {
              applyAction(room, position.turn, null, answer.claim ? { type: "claim" } :
                { type: "move", ...answer.move }, executedAt);
            } catch {
              const move = fallbackMove(position);
              if (move) applyAction(room, position.turn, null, { type: "move", ...move }, executedAt);
              else {
                room.match.pause = { reason: "bot-recovery" };
                room.match.clock.since = null;
                room.phase = "paused";
              }
            }
          }
        }
        if (await write(room, lease)) results.push(code);
      } catch {
        // Lease expiry permits recovery on a transient failure without appending a move.
        results.push(null);
      }
    }
    return results;
  }

  return { handle, tick };
}

export function onlineHTTP(service, origins, browserKey = "") {
  return async request => {
    const origin = request.headers.get("origin");
    const headers = {
      "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type, apikey, x-three-player-seat"
    };
    const result = (body, status) => new Response(JSON.stringify(body), { status, headers });
    if (origin && !origins.has(origin)) return result({ error: "origin-denied" }, 403);
    if (origin) headers["Access-Control-Allow-Origin"] = origin;
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return result({ error: "invalid-method" }, 405);
    if (browserKey && request.headers.get("apikey") !== browserKey) return result({ error: "browser-key-required" }, 403);
    try {
      const reader = request.body?.getReader();
      let size = 0;
      const chunks = [];
      if (!reader) return result({ error: "invalid-json" }, 400);
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 4096) {
          await reader.cancel();
          return result({ error: "request-too-large" }, 413);
        }
        chunks.push(value);
      }
      const raw = await new Blob(chunks).text();
      let body;
      try { body = JSON.parse(raw); } catch { return result({ error: "invalid-json" }, 400); }
      const room = await service.handle(body, request.headers.get("x-three-player-seat"));
      return result(room, 200);
    } catch (error) {
      if (error instanceof RoomError) return result({ error: error.code }, error.status);
      return result({ error: "datastore-unavailable" }, 503);
    }
  };
}
