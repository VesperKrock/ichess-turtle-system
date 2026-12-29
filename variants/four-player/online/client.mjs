import { CLOCK_RULES, FourPlayerGame, RULES_VERSION } from "../engine.mjs";

export const ONLINE_SEAT_KEY = "ichessVariants.four-player.onlineSeat.v1";
export const ONLINE_ROTATION_KEY = "ichessVariants.four-player.onlineRotation.v1";
const codePattern = /^[0-9]{6}$/;
const tokenPattern = /^[0-9a-f]{64}$/;

export function onlineConfig(input, location = globalThis.location) {
  if (!input?.enabled) return null;
  try {
    const url = new URL(input.url,location.href);
    const local = ["localhost","127.0.0.1","[::1]"].includes(url.hostname) && url.origin === location.origin;
    if (url.username || url.password || url.hash || url.search || (!local && (url.protocol !== "https:" ||
        !/^sb_publishable_[A-Za-z0-9_-]+$/.test(input.publishableKey ?? "")))) return null;
    return {url:url.href,key:input.publishableKey};
  } catch { return null; }
}

function storedSeat() {
  try {
    const value = JSON.parse(localStorage.getItem(ONLINE_SEAT_KEY));
    return tokenPattern.test(value?.token ?? "") && codePattern.test(value?.code ?? "") ? value : null;
  } catch { return null; }
}

function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),value=>value.toString(16).padStart(2,"0")).join("");
}

export function openOnlineClient(config, {change,error}) {
  let seat = storedSeat();
  let view = null;
  let game = null;
  let anchor = 0;
  let revision = -1;
  let timeout;
  let active = false;
  let closed = false;
  let queue = Promise.resolve();
  let pollQueued = false;
  const writeSeat = value => {
    seat = value;
    try {
      if (value) localStorage.setItem(ONLINE_SEAT_KEY,JSON.stringify(value));
      else localStorage.removeItem(ONLINE_SEAT_KEY);
    } catch { error("storage"); }
  };
  function clearView() {
    view = null;
    game = null;
    revision = -1;
  }
  function poll() {
    clearTimeout(timeout);
    if (!active || closed || !seat || pollQueued) return;
    timeout = setTimeout(()=>{
      pollQueued = true;
      send("sync").finally(()=>{pollQueued=false;poll();});
    },view?.match && !view.match.result && !view.match.official ? 1000 : 2300);
  }
  function absorb(data, before) {
    if (data.variant !== "4PC" || data.revision < revision) return;
    anchor = (performance.now()+before)/2 - data.now;
    if (!data.roster) return;
    if (data.match) {
      const match = data.match;
      if (match.rulesVersion !== RULES_VERSION || match.clockRules !== CLOCK_RULES) throw new Error("version");
      if (match.fromPly !== (match.id === view?.match?.id ? game.ply : 0)) throw new Error("history");
      if (match.id !== view?.match?.id) {
        game = new FourPlayerGame(data.rules);
        game.clockRules = CLOCK_RULES;
      }
      for (const action of match.actions) {
        if (!(action.timeout === undefined ? game.play(action) : game.timeout(action))) throw new Error("history");
      }
      const result = game.state.result;
      if (game.ply !== match.ply || game.state.turn !== match.turn ||
          result?.reason !== match.result?.reason || result?.winnerTeam !== match.result?.winnerTeam ||
          result?.winners.join() !== match.result?.winners.join()) throw new Error("history");
    }
    revision = data.revision;
    view = data;
    change(view,game);
  }
  function send(op, params = {}) {
    const intentRevision = revision;
    const intentMatch = view?.match?.id ?? null;
    const background=op==="botClaim" || op==="botMove";
    const task = async () => {
      if (closed || !active || (!seat && !["create","join"].includes(op))) return false;
      const admission = ["create","join"].includes(op);
      const code = params.code ?? seat?.code;
      const token = admission ? (seat?.code === code && seat?.token || params.token || newToken()) : seat.token;
      if (op === "join" && !codePattern.test(code ?? "")) { error("code"); return false; }
      const sync = op === "sync";
      const body = {op,token,code,revision:sync ? revision : intentRevision,
        matchId:sync ? (view?.match?.id ?? null) : intentMatch,fromPly:game?.ply,
        ...(op === "sync" || admission ? {} : {id:crypto.randomUUID()}),...params};
      const before = performance.now();
      const headers = {"Content-Type":"application/json"};
      if (config.key) headers.apikey=config.key;
      try {
        const response = await fetch(config.url,{method:"POST",headers,body:JSON.stringify(body),
          signal:AbortSignal.timeout(6500),cache:"no-store",redirect:"error"});
        const data = await response.json();
        if (closed || !active) return false;
        if (admission && response.ok) {
          if (seat?.code !== data.code) clearView();
          writeSeat({code:data.code,token});
        }
        if (op === "leave" && response.ok) {
          writeSeat(null);
          clearView();
          change(null,null);
          return true;
        }
        absorb(data,before);
        if (!response.ok) {
          if (op === "sync" && [403,404].includes(response.status)) {
            writeSeat(null);
            clearView();
            change(null,null);
          }
          if (!background) error(data.error ?? "network");
          return false;
        }
        if (!background) error("");
        return true;
      } catch (problem) {
        if (problem.message === "history") clearView();
        if (!background) error(["history","version"].includes(problem.message) ? problem.message : "network");
        return false;
      } finally { poll(); }
    };
    const result = queue.then(task,task);
    queue = result.catch(()=>{});
    return result;
  }
  return {
    get seat() { return seat; },
    get view() { return view; },
    get time() { return performance.now()-anchor; },
    send,
    enable() { active=true; poll(); },
    disable() { active=false; clearTimeout(timeout); },
    close() { closed=true; clearTimeout(timeout); }
  };
}
