import { action, makeRoom, progress, seatOf, snapshot, twinRules } from "./match.mjs";
import { parseClock } from "./clock.mjs";

const CODE = /^[0-9]{6}$/;
const CREDENTIAL = /^[0-9a-f]{64}$/;
const ACTION = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validCode = code => typeof code === "string" && CODE.test(code);
const fail = (reason, status = 409, state = null) => ({ status, body: { ok: false, reason, snapshot: state } });
const ok = data => ({ status: 200, body: { ok: true, ...data } });

function intent(input) {
  const { kind, from, to, promotion, offerId, seat, swap, confirm } = input;
  if (kind === "move") return JSON.stringify(input.variantId === "duck-chess" ? [from, to, promotion, input.duck] : [from, to, promotion]);
  if (["accept", "decline", "cancel"].includes(kind)) return JSON.stringify(offerId ?? null);
  if (kind === "seat") return JSON.stringify(seat ?? null);
  if (kind === "rematch") return String(swap === true);
  if (kind === "time") return JSON.stringify(input.control ?? null);
  if (kind === "setup") return JSON.stringify([input.setup?.mode, input.setup?.id]);
  if (kind === "leave" || kind === "resign") return String(confirm === true);
  return "";
}

async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

function randomCode() {
  let value;
  do { value = crypto.getRandomValues(new Uint32Array(1))[0]; } while (value >= 4294800000);
  return String(100000 + value % 900000);
}

export function onlineService(store, { allocate = randomCode, allowAdmission = true, rules = twinRules,
  timeControl = parseClock, namedSeats = false } = {}) {
  const playerName = input => typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  const matches = state => state.variantId === rules.variantId;
  async function create(input, owner) {
    const control = timeControl(input.preset, input.custom);
    const setup = rules.parseSetup?.(input.setup);
    if (!control || !["w", "b"].includes(input.seat) || rules.parseSetup && !setup) return fail("input", 400);
    const existing = await store.owner(owner);
    if (existing) return matches(existing.state) ? ok({ snapshot: snapshot(existing.state, seatOf(existing.state, owner), existing.now) }) : fail("variant");
    if (!allowAdmission) return fail("admission-paused", 503);
    if (!await store.admit("create")) return fail("rate-limit", 429);
    for (let attempt = 0; attempt < 8; attempt++) {
      const code = allocate();
      if (await store.legacyExists(code)) continue;
      const room = makeRoom(code, owner, control, input.seat, rules, setup);
      if (namedSeats) room.names = { w: null, b: null, [input.seat]: playerName(input) };
      const made = await store.create(code, owner, room);
      if (made) return ok({ snapshot: snapshot(made.state, input.seat, made.now) });
      const prior = await store.owner(owner);
      if (prior) return matches(prior.state) ? ok({ snapshot: snapshot(prior.state, seatOf(prior.state, owner), prior.now) }) : fail("variant");
    }
    return fail("code-unavailable", 503);
  }

  async function resolveCode(code) {
    if (!await store.admit("resolve")) return fail("rate-limit", 429);
    const [twin, standard] = await Promise.all([store.read(code), store.legacyExists(code)]);
    const exists = twin && matches(twin.state) && twin.state.phase !== "closed";
    if (exists && standard) return fail("ambiguous");
    if (!exists && !standard) return fail("not-found", 404);
    return ok({ variant: exists ? rules.variantId : "standard" });
  }

  async function seated(input, owner) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const row = await store.read(input.code);
      if (!row || !matches(row.state)) return fail("not-found", 404);
      const { state, now } = row;
      const side = seatOf(state, owner);
      const known = input.op === "action" && state.receipts.find(receipt =>
        receipt.id === input.id && receipt.owner === owner);
      if (known && (side || known.kind === "leave")) {
        if (known.revision !== input.revision || known.gameNumber !== input.gameNumber ||
            known.kind !== input.kind || known.intent !== intent(input)) {
          return fail("id-reused");
        }
        return ok({ ack: input.id, duplicate: true, snapshot: side ? snapshot(state, side, now) : null });
      }
      if (!side) {
        if (input.op !== "join") return fail("not-seated", 403);
        if (!allowAdmission) return fail("admission-paused", 503);
        if (state.phase !== "lobby") return fail("closed");
        const preferred = input.seat === "w" ? "w" : "b";
        const vacancy = !state.seats[preferred] ? preferred : !state.seats[preferred === "w" ? "b" : "w"] ?
          (preferred === "w" ? "b" : "w") : null;
        if (!vacancy) return fail("full");
        if (!await store.admit("join")) return fail("rate-limit", 429);
        if (input.route === "directory" && await store.legacyExists(input.code)) return fail("ambiguous");
        state.seats[vacancy] = owner;
        if (state.names) state.names[vacancy] = playerName(input);
        const saved = await store.cas(input.code, state.revision++, state);
        if (!saved) continue;
        return ok({ snapshot: snapshot(saved.state, vacancy, saved.now) });
      }

      if (progress(state, now, rules)) {
        const changed = await store.cas(input.code, state.revision++, state);
        if (!changed) continue;
        if (input.op === "action") return fail("stale", 409, snapshot(changed.state, side, changed.now));
        return ok({ snapshot: snapshot(changed.state, side, changed.now) });
      }
      if (input.op === "snapshot" && input.roomId === state.roomId && input.revision === state.revision) {
        return ok({ unchanged: true, roomId: state.roomId, revision: state.revision, serverTime: now });
      }
      if (input.op !== "action") return ok({ snapshot: snapshot(state, side, now) });
      if (input.gameNumber !== state.gameNumber || input.revision !== state.revision) {
        return fail("stale", 409, snapshot(state, side, now));
      }
      const latest = state.receipts.filter(receipt => receipt.owner === owner && now - receipt.at < 10_000);
      if (latest.length >= 32) return fail("rate-limit", 429);
      const error = action(state, side, input, now, rules);
      if (error) return fail(error);
      state.receipts = [...state.receipts.slice(-255), { id: input.id, owner, kind: input.kind,
        gameNumber: input.gameNumber, revision: input.revision, intent: intent(input), at: now }];
      const saved = await store.cas(input.code, state.revision++, state);
      if (!saved) continue;
      return ok({ ack: input.id, snapshot: snapshot(saved.state, seatOf(saved.state, owner), saved.now) });
    }
    return fail("busy", 503);
  }

  return async function handle(input, credential) {
    if (!input || input.rulesVersion !== rules.rulesVersion) return fail("rules-version", 400);
    if (input.op === "resolve") return validCode(input.code) ? resolveCode(input.code) : fail("input", 400);
    if (typeof credential !== "string" || !CREDENTIAL.test(credential)) return fail("credential", 401);
    const owner = await digest(credential);
    if (input.op === "create") return create(input, owner);
    if (!validCode(input.code) || !["join", "snapshot", "action"].includes(input.op)) return fail("input", 400);
    if (input.op === "action" && (typeof input.id !== "string" || !ACTION.test(input.id) ||
        !Number.isSafeInteger(input.revision) || !Number.isSafeInteger(input.gameNumber) ||
        !["ready", "seat", "move", "draw", "takeback", "accept", "decline", "cancel", "resign", "leave", "rematch",
          ...(rules.parseTimeControl ? ["time"] : []), ...(rules.parseSetup ? ["setup"] : [])].includes(input.kind))) {
      return fail("input", 400);
    }
    return seated(input, owner);
  };
}

export function onlineHTTP(handle, origins, browserKey) {
  return async function process(request) {
    const origin = request.headers.get("origin");
    const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin" };
    if (origin) {
      if (!origins.has(origin)) return new Response(null, { status: 403, headers });
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Headers"] = "apikey, content-type, x-tk-seat";
      headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return new Response(null, { status: 405, headers });
    if (browserKey && request.headers.get("apikey") !== browserKey) {
      return new Response(JSON.stringify({ ok: false, reason: "access" }), { status: 401, headers });
    }
    let body;
    try {
      const reader = request.body?.getReader();
      const decoder = new TextDecoder();
      let text = "";
      let length = 0;
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 8192) {
          await reader.cancel();
          return new Response(JSON.stringify({ ok: false, reason: "input" }), { status: 413, headers });
        }
        text += decoder.decode(value, { stream: true });
      }
      body = JSON.parse(text + decoder.decode());
    } catch {
      return new Response(JSON.stringify({ ok: false, reason: "input" }), { status: 400, headers });
    }
    try {
      const result = await handle(body, request.headers.get("x-tk-seat"));
      return new Response(JSON.stringify(result.body), { status: result.status, headers });
    } catch {
      return new Response(JSON.stringify({ ok: false, reason: "unavailable" }), { status: 503, headers });
    }
  };
}
