import { RULE_VERSION, adjudicateOnlineForfeit, playMove } from "../engine.mjs";
import { CONTRACT_VERSION } from "./room.mjs";

const CACHE = "iChess.3pc.online.v1.";
const PENDING = CACHE + "pending";
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte =>
  byte.toString(16).padStart(2, "0")).join("");

function get(storage, key) {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
}
function set(storage, key, value) {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(value));
  } catch {
    // The current page retains the seat capability until closed.
  }
}

export function onlineClient({ endpoint, key, realtime, code: startCode, changed, connection }) {
  let code = startCode;
  let token = code ? get(localStorage, CACHE + code) : null;
  let pending = get(sessionStorage, PENDING);
  if (pending?.code && pending.code !== code) pending = null;
  let current = null;
  let connected = false;
  let busy = false;
  let closed = false;
  let channel = null;
  let channelCode = null;
  let request = null;
  let timer = null;

  function syncChannel() {
    if (!realtime || channelCode === code) return;
    if (channel) realtime.removeChannel(channel);
    channelCode = code;
    channel = code ? realtime.channel("ichess-3pc-" + code).on("broadcast", { event: "revision" }, tick).subscribe() : null;
  }

  function syncUrl() {
    const url = new URL(location.href);
    if (code) url.searchParams.set("room", code);
    else url.searchParams.delete("room");
    window.history.replaceState(null, "", url);
  }

  async function send(body, credential, mutation) {
    if (busy || closed) return;
    busy = true;
    request = new AbortController();
    connection({ connected, busy: Boolean(pending), error: null });
    try {
      const response = await fetch(endpoint, { method: "POST", headers: {
        "Content-Type": "application/json",
        ...(key ? { apikey: key } : {}),
        ...(credential ? { "x-three-player-seat": credential } : {})
      }, body: JSON.stringify({ ...body, ruleVersion: RULE_VERSION }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(4000)]), redirect: "error" });
      const next = await response.json();
      if (closed) return;
      if (!response.ok) {
        const failure = new Error(next.error ?? "network");
        failure.definitive = response.status < 500 || next.error === "admission-closed" || next.error === "bots-disabled";
        throw failure;
      }
      if (next.ruleVersion !== RULE_VERSION || next.version !== CONTRACT_VERSION) {
        const failure = new Error("incompatible-rules");
        failure.definitive = true;
        throw failure;
      }
      if (mutation) {
        pending = null;
        set(sessionStorage, PENDING, null);
      }
      if (current?.code !== next.code || next.revision >= current.revision) {
        const previous = current;
        const sound = connected && Boolean(previous?.match) && previous.match.id === next.match?.id &&
          previous.match.position.ply + 1 === next.match.position.ply;
        token = credential;
        code = next.code;
        current = next;
        if (next.you && token) set(localStorage, CACHE + code, token);
        syncUrl();
        syncChannel();
        changed(next, { sound, fresh: !previous || previous.revision !== next.revision || previous.code !== next.code });
      }
      connected = true;
      connection({ connected, busy: Boolean(pending), error: null });
      return next;
    } catch (error) {
      if (closed) return;
      if (mutation && error.definitive) {
        pending = null;
        set(sessionStorage, PENDING, null);
      }
      if (!error.definitive) connected = false;
      connection({ connected, busy: Boolean(pending), error: error.definitive ? error.message : "network" });
    } finally {
      busy = false;
      request = null;
    }
  }

  function tick() {
    if (pending) {
      const { token: credential, ...action } = pending;
      return send(action, credential, true);
    }
    if (code) return send({ type: "read", code }, token, false);
  }

  function mutate(type, extras = {}) {
    if (pending || closed) return;
    const credential = type === "create" || !token ? newToken() : token;
    const action = { ...extras, type, actionId: crypto.randomUUID(),
      ...(type === "create" ? {} : { code, revision: current?.revision, matchId: current?.match?.id }) };
    pending = { ...action, token: credential };
    set(sessionStorage, PENDING, pending);
    if (busy) {
      connection({ connected, busy: true, error: null });
      return;
    }
    return send(action, credential, true);
  }

  function observe(roomCode) {
    if (busy || pending) return;
    code = roomCode;
    token = get(localStorage, CACHE + code);
    current = null;
    connected = false;
    return tick();
  }

  function exit() {
    if (busy || pending) return false;
    if (code && !current?.you) set(localStorage, CACHE + code, null);
    code = null;
    token = null;
    current = null;
    connected = false;
    syncUrl();
    syncChannel();
    return true;
  }

  timer = setInterval(tick, 1250);
  window.addEventListener("online", tick);
  window.addEventListener("pagehide", () => {
    closed = true;
    request?.abort();
    clearInterval(timer);
    if (channel) realtime.removeChannel(channel);
    channel = null;
    channelCode = null;
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) {
      closed = false;
      busy = false;
      connected = false;
      timer = setInterval(tick, 1250);
      tick();
    }
  });
  return { tick, observe, mutate, exit };
}

export function onlineReplay(match) {
  const frames = [match.opening];
  for (const action of match.actions) {
    const before = frames.at(-1);
    let next = null;
    if (action.kind === "move") next = playMove(before, action);
    if (action.kind === "forfeit") next = adjudicateOnlineForfeit(before, action.seat, action.reason);
    if (action.kind === "result") next = { ...before, result: action.result };
    if (!next) throw new Error("Incompatible 3PC replay");
    frames.push(next);
  }
  return frames;
}
