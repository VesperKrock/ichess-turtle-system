import { RULES_VERSION, VARIANT_ID, TwinKings } from "../engine.mjs";

export const SEAT_KEY = "ichessVariants.twin-kings.online-seat.v1";
export const CODE = /^[0-9]{6}$/;
const TOKEN = /^[0-9a-f]{64}$/;

export function getConfig(value, location = globalThis.location) {
  if (!value?.enabled) return null;
  try {
    const url = new URL(value.url, location.href);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.hash || url.search ||
        (url.protocol !== "https:" && !(loopback && url.origin === location.origin))) return null;
    if (!loopback && !/^sb_publishable_[A-Za-z0-9_-]+$/.test(value.publishableKey ?? "")) return null;
    return { url: url.href, key: value.publishableKey };
  } catch {
    return null;
  }
}

function secret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function savedSeat(storage, storageKey = SEAT_KEY) {
  try {
    const seat = JSON.parse(storage.getItem(storageKey));
    if (seat && CODE.test(seat.code) && TOKEN.test(seat.token)) return { code: seat.code, token: seat.token };
  } catch {
    // A stale or unavailable storage entry cannot establish a seat.
  }
  return null;
}

export function parseLocator(value) {
  const entered = String(value).trim();
  if (CODE.test(entered)) return { code: entered, explicit: false };
  const prefixed = /^(TK|STD)-([0-9]{6})$/i.exec(entered);
  if (prefixed) return { code: prefixed[2], explicit: true, variant: prefixed[1].toUpperCase() === "TK" ? VARIANT_ID : "standard" };
  try {
    const url = new URL(entered);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    const twin = url.searchParams.getAll("tk");
    const standard = url.searchParams.getAll("room");
    if (twin.length + standard.length !== 1) return null;
    const code = twin[0] ?? standard[0];
    if (CODE.test(code)) return { code, explicit: true, variant: twin.length ? VARIANT_ID : "standard" };
  } catch {
    // The text can be a room code instead of a complete invite.
  }
  return null;
}

export function pollDelay(phase, failures, hidden, interval = 650) {
  if (failures) return Math.min(5200, interval * 2 ** failures);
  if (hidden) return Math.max(2500, interval);
  if (phase === "lobby") return Math.max(1200, interval);
  if (phase === "finished" || phase === "closed") return Math.max(2200, interval);
  return interval;
}

function forgetSeat(storage, previous, storageKey) {
  const current = savedSeat(storage, storageKey);
  if (current && previous && current.token === previous.token && current.code === previous.code) {
    try { storage.removeItem(storageKey); } catch { /* Keep the session usable with unavailable storage. */ }
  }
}

export function makeTransport(config, {
  storage = globalThis.localStorage,
  interval = 650,
  timeout = 5500,
  onChange = () => {},
  variantId = VARIANT_ID,
  rulesVersion = RULES_VERSION,
  storageKey = SEAT_KEY,
  fromState = value => TwinKings.fromState(value),
  scopeRequests = false
} = {}) {
  let seat = null;
  let entry = null;
  let snapshot = null;
  let boardGame = null;
  let connected = false;
  let busy = false;
  let inFlight = false;
  let parked = null;
  let identity = 0;
  let failures = 0;
  let lastSync = 0;
  let timer = null;
  let controller = null;
  let latency = null;
  let offset = 0;

  function state() {
    return { snapshot, boardGame, connected, busy, latency, serverNow: () => Date.now() + offset };
  }

  function tell() {
    onChange(state());
  }

  async function request(input, token, signal) {
    const started = Date.now();
    const headers = { "Content-Type": "application/json" };
    if (config.key) headers.apikey = config.key;
    if (token) headers["x-tk-seat"] = token;
    try {
      const target = await fetch(config.url, {
        method: "POST", headers, body: JSON.stringify({ ...input, rulesVersion, ...(scopeRequests ? { variantId } : {}) }),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout),
        cache: "no-store", credentials: "omit", redirect: "error"
      });
      const body = await target.json();
      if (typeof body?.ok !== "boolean") return { ok: false, reason: "unavailable" };
      if (input.op === "action" && body.ok &&
          (body.ack !== input.id || (!body.snapshot && !(input.kind === "leave" && body.duplicate === true)))) {
        return { ok: false, reason: "unavailable" };
      }
      return { ...body, elapsed: Date.now() - started };
    } catch {
      return { ok: false, reason: "network" };
    }
  }

  function install(next, elapsed) {
    if (!next || next.variantId !== variantId || next.rulesVersion !== rulesVersion ||
        next.roomCode !== seat?.code || typeof next.roomId !== "string" || !Number.isSafeInteger(next.revision) ||
        next.revision < 0 || !Number.isSafeInteger(next.gameNumber) || next.gameNumber < 1 ||
        !Number.isSafeInteger(next.serverTime) || next.serverTime < 0 ||
        !["lobby", "playing", "finished", "closed"].includes(next.phase) ||
        !["w", "b", null].includes(next.seat) || (snapshot && snapshot.roomId !== next.roomId)) {
      throw new Error("Invalid online snapshot");
    }
    if (snapshot && (next.revision < snapshot.revision ||
        (next.revision === snapshot.revision && next.serverTime < snapshot.serverTime))) return;
    if (!snapshot || next.revision !== snapshot.revision) {
      boardGame = fromState(next.engine);
      if (boardGame.turn() !== next.sideToMove) throw new Error("Online turn mismatch");
    }
    snapshot = next;
    markConnected(next.serverTime, elapsed);
  }

  function markConnected(time, elapsed) {
    offset = time + Math.min(elapsed ?? 0, 2000) / 2 - Date.now();
    connected = true;
    failures = 0;
  }

  function check(value, input) {
    if (value.snapshot) install(value.snapshot, value.elapsed);
    else if (value.ok && value.unchanged === true) {
      if (input.op !== "snapshot" || value.roomId !== input.roomId || value.revision !== input.revision ||
          !Number.isSafeInteger(value.serverTime) || value.serverTime < 0) throw new Error("Invalid unchanged snapshot");
      if (snapshot?.revision === value.revision && value.serverTime >= snapshot.serverTime) {
        snapshot = { ...snapshot, serverTime: value.serverTime };
        markConnected(value.serverTime, value.elapsed);
      }
    } else if (value.ok && !(input.kind === "leave" && value.duplicate === true)) {
      throw new Error("Missing online snapshot");
    } else if (["network", "unavailable", "busy", "not-seated", "not-found", "access"].includes(value.reason) &&
        (input.op !== "snapshot" || snapshot?.revision === input.revision)) {
      connected = false;
      failures++;
    }
  }

  function stop({ forget = false } = {}) {
    identity++;
    clearTimeout(timer);
    controller?.abort();
    controller = null;
    if (forget) forgetSeat(storage, seat, storageKey);
    seat = null;
    snapshot = null;
    boardGame = null;
    connected = false;
    busy = false;
    inFlight = false;
    parked = null;
    lastSync = 0;
    failures = 0;
    latency = null;
    offset = 0;
  }

  function plan(delay) {
    clearTimeout(timer);
    if (seat) timer = setTimeout(sync, delay ?? pollDelay(snapshot?.phase, failures, globalThis.document?.hidden, interval));
  }

  async function sync() {
    if (!seat || busy || inFlight) return;
    inFlight = true;
    const stamp = identity;
    const now = Date.now();
    if (now - lastSync < 220) {
      inFlight = false;
      plan(220);
      return;
    }
    lastSync = now;
    const pending = parked;
    const input = pending?.input ?? { op: "snapshot", code: seat.code, roomId: snapshot.roomId, revision: snapshot.revision };
    const value = await request(input, seat.token, controller.signal);
    if (identity !== stamp) return;
    inFlight = false;
    try {
      check(value, input);
      if (pending && !["network", "unavailable", "busy"].includes(value.reason)) {
        parked = null;
        pending.done(value);
      }
    } catch {
      connected = false;
      failures++;
    }
    tell();
    plan();
  }

  async function connect(op, code, options = {}) {
    if (seat) return { ok: false, reason: "active-seat" };
    const remembered = savedSeat(storage, storageKey);
    if (op === "restore" && !remembered) return { ok: false, reason: "not-found" };
    const lookup = op === "restore" || (op === "join" && remembered?.code === code);
    const entryKey = op + ":" + (code ?? "");
    if (!entry || entry.key !== entryKey) entry = { key: entryKey, token: secret() };
    const token = lookup ? remembered.token : entry.token;
    const wantedCode = lookup ? remembered.code : code;
    const stamp = identity;
    const value = await request({ ...options, op: lookup ? "snapshot" : op, code: wantedCode }, token);
    if (identity !== stamp) return { ok: false, reason: "cancelled" };
    if (!value.ok) {
      if (lookup && ["not-seated", "not-found"].includes(value.reason)) forgetSeat(storage, remembered, storageKey);
      return value;
    }
    seat = { code: value.snapshot?.roomCode, token };
    controller = new AbortController();
    try {
      install(value.snapshot, value.elapsed);
    } catch {
      stop();
      return { ok: false, reason: "unavailable" };
    }
    entry = null;
    try {
      storage.setItem(storageKey, JSON.stringify(seat));
    } catch {
      // Play can continue in this tab without persistence.
    }
    plan();
    return value;
  }

  async function send(kind, args = {}, onRecovered = () => {}) {
    if (!seat || !snapshot || busy || parked || !connected) return { ok: false, reason: "reconnecting" };
    const stamp = identity;
    const input = { ...args, op: "action", code: seat.code, id: crypto.randomUUID(),
      gameNumber: snapshot.gameNumber, revision: snapshot.revision, kind };
    busy = true;
    clearTimeout(timer);
    tell();
    let value = await request(input, seat.token, controller.signal);
    if (stamp !== identity) return { ok: false, reason: "cancelled" };
    latency = value.elapsed ?? null;
    busy = false;
    try {
      check(value, input);
    } catch {
      value = { ok: false, reason: "unavailable" };
      connected = false;
      failures++;
    }
    if (["network", "unavailable", "busy"].includes(value.reason)) {
      parked = { input, done: onRecovered };
    }
    tell();
    plan(connected ? undefined : 420);
    return value;
  }

  return { connect, send, state, stop, sync, resolve: code => request({ op: "resolve", code }) };
}
