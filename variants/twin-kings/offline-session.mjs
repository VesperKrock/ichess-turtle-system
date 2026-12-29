import { RULES_VERSION, TwinKings, VARIANT_ID } from "./engine.mjs";

export const SESSION_KEY = "ichessVariants.twin-kings.session.v1";
export const HISTORY_PREFIX = "ichessVariants.twin-kings.history.v1:";
const RECOVERY_PREFIX = "ichessVariants.twin-kings.recovery.v1:";
const SERVER_RESULTS = { timeout: "win", resign: "win", "leave-forfeit": "win", "draw-agreement": "draw" };

export function newSession(flipped, { mode = "local", playerColor = "w" } = {}) {
  const human = mode === "bot" ? (playerColor === "random" ? (Math.random() < 0.5 ? "w" : "b") : playerColor) : null;
  return {
    gameId: crypto.randomUUID(),
    flipped: flipped ?? (human === "b"),
    finishedAt: null,
    settings: null,
    mode,
    playerColor: human,
    botColor: human ? (human === "w" ? "b" : "w") : null,
    game: new TwinKings()
  };
}

export function decodeSession(raw) {
  const data = JSON.parse(raw);
  if (data?.variantId !== VARIANT_ID || data.rulesVersion !== RULES_VERSION ||
      data.schemaVersion !== 1 || typeof data.gameId !== "string" || !data.gameId ||
      typeof data.flipped !== "boolean" || !["playing", "finished"].includes(data.phase)) {
    throw new Error("Invalid Twin Kings offline session");
  }
  const game = TwinKings.fromState(data.engine);
  const engineResult = game.status();
  const result = data.mode === "online" ? data.result : null;
  if (data.mode === "online" && (!result ||
      (engineResult.state === "ongoing"
        ? !Object.hasOwn(SERVER_RESULTS, result.reason) || SERVER_RESULTS[result.reason] !== result.state ||
          (result.state === "win" ? !["w", "b"].includes(result.winner) : result.winner !== null)
        : ["state", "reason", "winner"].some(key => result[key] !== engineResult[key])))) {
    throw new Error("Invalid Twin Kings Online result");
  }
  const finished = Boolean(result) || engineResult.state !== "ongoing";
  if (finished !== (data.phase === "finished") ||
      (finished ? typeof data.finishedAt !== "string" || !Number.isFinite(Date.parse(data.finishedAt))
        : data.finishedAt !== null)) {
    throw new Error("Twin Kings session state does not match the game");
  }
  const settings = data.settings ?? null;
  if (settings && (typeof settings.soundEnabled !== "boolean" || typeof settings.showLegalMoves !== "boolean")) {
    throw new Error("Invalid Twin Kings preferences");
  }
  const mode = data.mode ?? "local";
  const playerColor = data.playerColor ?? null;
  const botColor = data.botColor ?? null;
  const validColors = ["local", "online"].includes(mode) ? playerColor === null && botColor === null :
    mode === "bot" && ["w", "b"].includes(playerColor) && botColor === (playerColor === "w" ? "b" : "w");
  if (!validColors) throw new Error("Invalid Twin Kings match settings");
  return { gameId: data.gameId, flipped: data.flipped, finishedAt: data.finishedAt, settings, game,
    mode, playerColor, botColor, result };
}

export function archiveOnline(storage, snapshot) {
  for (const entry of snapshot.result ? [...snapshot.completed, snapshot] : snapshot.completed) {
    const gameId = snapshot.roomId + ":" + entry.gameNumber;
    const key = HISTORY_PREFIX + gameId;
    if (storage.getItem(key) !== null) continue;
    const raw = JSON.stringify({
      schemaVersion: 1, variantId: VARIANT_ID, rulesVersion: RULES_VERSION,
      phase: "finished", gameId, mode: "online", flipped: false, engine: entry.engine,
      finishedAt: new Date(entry.finishedAt).toISOString(), result: entry.result,
      winner: entry.result.winner, reason: entry.result.reason
    });
    decodeSession(raw);
    storage.setItem(key, raw);
  }
}

function encodeSession(session) {
  const status = session.game.status();
  const finished = status.state !== "ongoing";
  if (finished && !session.finishedAt) session.finishedAt = new Date().toISOString();
  return JSON.stringify({
    schemaVersion: 1,
    variantId: VARIANT_ID,
    rulesVersion: RULES_VERSION,
    gameId: session.gameId,
    phase: finished ? "finished" : "playing",
    flipped: session.flipped,
    settings: session.settings,
    mode: session.mode,
    playerColor: session.playerColor,
    botColor: session.botColor,
    finishedAt: session.finishedAt,
    reason: status.reason,
    winner: status.winner,
    engine: session.game.exportState()
  });
}

export function saveSession(storage, session) {
  const raw = encodeSession(session);
  storage.setItem(SESSION_KEY, raw);
  if (session.finishedAt) storage.setItem(HISTORY_PREFIX + session.gameId, raw);
}

export function restoreSession(storage) {
  const raw = storage.getItem(SESSION_KEY);
  if (raw === null) return null;
  const session = decodeSession(raw);
  if (session.mode === "online") throw new Error("Online games use their own session storage");
  if (!session.finishedAt) return session;
  storage.setItem(HISTORY_PREFIX + session.gameId, encodeSession(session));
  if (storage.getItem(SESSION_KEY) === raw) storage.removeItem(SESSION_KEY);
  return null;
}

export function retireSession(storage, session) {
  archiveSession(storage, session);
  const raw = storage.getItem(SESSION_KEY);
  if (raw && JSON.parse(raw)?.gameId === session.gameId && storage.getItem(SESSION_KEY) === raw) {
    storage.removeItem(SESSION_KEY);
  }
}

export function archiveSession(storage, session) {
  if (!session.game.history().length) return;
  const data=JSON.parse(encodeSession(session));
  data.archivedAt=new Date().toISOString();
  storage.setItem(HISTORY_PREFIX+session.gameId,JSON.stringify(data));
}

export function preserveUnreadableSession(storage) {
  const raw = storage.getItem(SESSION_KEY);
  if (raw === null) return;
  try {
    decodeSession(raw);
  } catch {
    storage.setItem(RECOVERY_PREFIX + crypto.randomUUID(), raw);
  }
}

export function savedGames(storage) {
  const entries = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(HISTORY_PREFIX)) continue;
    try {
      const entry = JSON.parse(storage.getItem(key));
      if (entry?.schemaVersion === 1 && entry.variantId === VARIANT_ID &&
          entry.rulesVersion === RULES_VERSION &&
          key === HISTORY_PREFIX + entry.gameId && Number.isFinite(Date.parse(entry.finishedAt ?? entry.archivedAt))) {
        entries.push(entry);
      }
    } catch {
      // Keep unreadable records for recovery without blocking the other games.
    }
  }
  return entries.sort((a, b) => Date.parse(b.finishedAt ?? b.archivedAt) - Date.parse(a.finishedAt ?? a.archivedAt));
}
