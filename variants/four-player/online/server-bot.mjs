import { search } from "../bot.mjs";
import { legalMoves } from "../engine.mjs";
import { advanceClock, botTurn, commitMove, expireTurn } from "./service.mjs";

export async function wakeRoom(store, code, limit=3, choose=search) {
  const stats={moves:0,timeoutEvents:0,conflicts:0,searchMs:0,fallbacks:0};
  for (let step=0; step<limit; step++) {
    const row=await store.read(code);
    const match=row?.room.match;
    if (!match?.serverBots || match.official || row.now<match.wakeAt) break;
    const before=match.actions.length;
    advanceClock(match,row.now,row.room);
    let timeouts=match.actions.length-before;
    let moved=false;
    if (botTurn(row.room)) {
      const state=match.state;
      const remaining=match.remaining[state.turn];
      const started=performance.now();
      let move;
      try { if (remaining>0) move=choose(state,{budgetMs:Math.min(350,remaining),maxNodes:4500}).move; }
      catch { stats.fallbacks++; }
      if (!move && remaining>0) move=legalMoves(state)[0];
      const elapsed=Math.ceil(performance.now()-started);
      stats.searchMs+=elapsed;
      // The Bot pays for computation. Queue time and retries do not burn its clock.
      if (remaining===0 || elapsed>remaining) {
        expireTurn(row.room,match,row.now+remaining);
        timeouts++;
      } else {
        if (!move) throw new Error("4PC Bot has no legal move");
        commitMove(row.room,match,move,row.now+elapsed,elapsed);
        moved=true;
      }
    }
    if (!moved && !timeouts) break;
    if (!await store.cas(code,row.revision,row.room)) { stats.conflicts++; break; }
    stats.moves+=Number(moved);
    stats.timeoutEvents+=timeouts;
    if (!botTurn(row.room)) break;
  }
  return stats;
}

export function botScheduler(store, report) {
  const running=new Set();
  async function wake(code,limit) {
    if (running.has(code)) return;
    running.add(code);
    try { report(await wakeRoom(store,code,limit)); }
    finally { running.delete(code); }
  }
  return {
    wake,
    async tick(ticket) {
      const codes=await store.due(ticket);
      if (!codes) return false;
      for (const code of codes) await wake(code,1);
      return true;
    }
  };
}

export async function handleBotTick(request,scheduler) {
  const ticket=request.headers.get("x-4pc-tick");
  if (request.method!=="POST" || request.headers.has("origin") || !ticket || !/^[a-f0-9]{64}$/.test(ticket)) {
    return new Response(null,{status:403});
  }
  try { return new Response(null,{status:await scheduler.tick(ticket) ? 204 : 403}); }
  catch { return new Response(null,{status:503}); }
}
