import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createState, applyLegal, seededRandom, resolveMove, legalMoves, positionKey, RULES_VERSION, teamOf } from "../engine.mjs";
import { search } from "../bot.mjs";

const [referenceRoot, mode = "compare"] = process.argv.slice(2);
if (!referenceRoot) throw new Error("Pass the extracted, verified Gameplay review directory.");
const reference = await import(pathToFileURL(resolve(referenceRoot,"variants/four-player/bot.mjs")));
const searchers = { before:reference.search, after:search };
const seeds = [9821,27132,44791];
const maxNodes = 650;
const engines = ["after","random","greedy","tactical"];

function describe(state) {
  const bySeat = [0,0,0,0];
  let gray = 0;
  for (const piece of state.board) {
    if (!piece) continue;
    if (piece.dead) gray++;
    else bySeat[piece.seat]++;
  }
  return { ply:state.ply, points:state.points, live:state.live, pieces:bySeat, gray, quiet:state.quiet,
    repetition:state.repeat[positionKey(state)], legal:legalMoves(state).length, result:state.result };
}

function quantile(values, percentile) {
  return [...values].sort((a,b)=>a-b)[Math.ceil(values.length*percentile)-1];
}

function stats(samples) {
  const wall = samples.map(row=>row.elapsedMs);
  return { moves:samples.length, p50:quantile(wall,.5), p95:quantile(wall,.95),
    p99:quantile(wall,.99), max:Math.max(...wall), budgetStops:samples.filter(row=>row.elapsedMs>=350).length,
    depth:Object.fromEntries([...new Set(samples.map(row=>row.depth))].sort()
      .map(depth=>[depth,samples.filter(row=>row.depth===depth).length])) };
}

function run({rules,seed,roles,cap,options,samples,trace}) {
  const random = seededRandom(seed);
  let state = createState(rules);
  let at192 = null;
  let lastCapture = 0, lastPawn = 0, lastElimination = 0;
  while (!state.result && state.ply < cap) {
    const role = roles[state.turn];
    let move;
    if (state.ply < 8) move = reference.chooseBaseline(state,"random",random);
    else if (Object.hasOwn(searchers,role)) {
      const found = searchers[role](state,options);
      samples[role].push(found);
      move = found.move;
    } else move = reference.chooseBaseline(state,role,random);
    assert.ok(resolveMove(state,move), "Illegal bot move in " + [rules,seed,role,state.ply]);
    const pawn = state.board[move.from].kind === "p";
    const next = applyLegal(state,move);
    state = next.state;
    if (pawn) lastPawn = state.ply;
    if (next.events.some(event=>event.kind==="capture")) lastCapture = state.ply;
    if (next.events.some(event=>event.kind==="eliminated")) lastElimination = state.ply;
    if (trace && state.ply === 192) at192 = { ...describe(state), lastCapture,lastPawn,lastElimination };
  }
  return { at192, lastCapture,lastPawn,lastElimination, ...describe(state) };
}

const samples = {before:[],after:[]};
const cases = [];
if (mode === "diagnose") {
  const previous = JSON.parse(await readFile(resolve(referenceRoot,"variants/four-player/qa/gameplay/bot-benchmark.json"),"utf8"));
  for (const row of previous.results.filter(row=>row.rules==="FFA" && !row.end)) {
    const roles = row.engines.map(role=>role==="search"?"before":role);
    const result = run({rules:"FFA",seed:row.seed,roles,cap:480,options:{budgetMs:30,maxDepth:4},samples,trace:true});
    cases.push({seed:row.seed,rotation:row.rotation,roles,previousScoresAt192:row.points,...result});
  }
} else {
  const budget = {budgetMs:350,maxDepth:4,maxNodes};
  const cap = mode==="quick" ? 120 : 192;
  for (const rules of ["FFA","Teams"]) {
    for (const [index,seed] of (mode==="quick" ? seeds.slice(0,1) : seeds).entries()) {
      for (let seat=0;seat<4;seat++) {
        for (const kind of ["baselinePair","direct"]) {
          if (kind==="direct" && mode==="quick") continue;
          const opponent = rules==="FFA" ? "mixed" : ["random","greedy","tactical"][index];
          const sides = kind==="direct" && rules==="Teams" ? ["after"] : ["before","after"];
          for (const side of sides) {
            const roles = [0,1,2,3].map(i=>{
              if (rules==="Teams") return teamOf(i)===teamOf(seat) ? side : kind==="direct" ? "before" : opponent;
              const role = engines[(i-seat+4)%4];
              if (i===seat) return side;
              return kind==="direct" && i===(seat+2)%4 ? (side==="after" ? "before" : "after") : role;
            });
            const result = run({rules,seed,roles,cap,options:budget,samples});
            const winner = result.result?.winners.includes(seat) ?? null;
            const rank = result.result?.rankings?.[seat]?.rank ?? null;
            cases.push({rules,kind,seed,seat,side,opponent,roles,cap,winner,rank,...result});
          }
        }
      }
    }
  }
}

const ordered = Object.fromEntries(Object.entries(samples).filter(([,items])=>items.length).map(([key,items])=>[key,stats(items)]));
console.log(JSON.stringify({mode,rulesVersion:RULES_VERSION,seeds,maxNodes:mode==="diagnose"?null:maxNodes,
  illegal:0,games:cases.length,stats:ordered,cases},null,2));
