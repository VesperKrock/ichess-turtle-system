import { performance } from "node:perf_hooks";
import { createState, applyLegal, seededRandom, resolveMove, RULES_VERSION, teamOf } from "../engine.mjs";
import { chooseBaseline, search } from "../bot.mjs";

const seeds = [9821,27132,44791];
const budgetMs = Number(process.argv[2] ?? 30);
const plyCap = Number(process.argv[3] ?? 80);
const results = [];
const elapsed = [];
const depths = [];
for (const rules of ["FFA","Teams"]) {
  for (const seed of seeds) {
    for (const opponent of rules === "Teams" ? ["random","greedy","tactical"] : ["mixed"]) {
      for (let rotation=0;rotation<4;rotation++) {
        const rand = seededRandom(seed);
        let state = createState(rules);
        const engines = Array.from({length:4},(_,seat)=>["search","random","greedy","tactical"][(seat-rotation+4)%4]);
        if (rules === "Teams") {
          for (let seat=0;seat<4;seat++) engines[seat]=teamOf(seat)===teamOf(rotation) ? "search" : opponent;
        }
        // Seed the first two rounds, then use the same rotated algorithm assignments.
        let used = 0;
        while (!state.result && state.ply < plyCap) {
          let move;
          if (state.ply < 8) move = chooseBaseline(state,"random",rand);
          else if (engines[state.turn] === "search") {
            const result = search(state,{budgetMs,maxDepth:4});
            elapsed.push(result.elapsedMs);
            depths.push(result.depth);
            used++;
            move = result.move;
          } else move = chooseBaseline(state,engines[state.turn],rand);
          if (!move || !resolveMove(state,move)) throw new Error("Illegal benchmark move");
          state = applyLegal(state,move).state;
        }
        results.push({rules,seed,opponent,rotation,engines,plies:state.ply,end:state.result,points:state.points,
          searchRank:state.result?.rankings?.[rotation]?.rank ?? null,
          searchTeamWin:rules === "Teams" && state.result ? state.result.winnerTeam === teamOf(rotation) : null,used});
      }
    }
  }
}
const percentile = (samples, fraction) => [...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*fraction)-1];
console.log(JSON.stringify({ rulesVersion:RULES_VERSION, node:process.version, budgetMs, plyCap, seeds, games:results.length,
  completed:results.filter(row=>row.end).length, censored:results.filter(row=>!row.end).length, illegal:0,
  runtimeMs:Math.round(performance.now()), searchMoves:elapsed.length, latencyMs:{
    p50:percentile(elapsed,.5),p95:percentile(elapsed,.95),p99:percentile(elapsed,.99),max:Math.max(...elapsed)},
  depth: Object.fromEntries([...new Set(depths)].sort().map(depth=>[depth,depths.filter(x=>x===depth).length])),
  results }, null, 2));
