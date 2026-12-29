import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createState, resolveMove } from "../engine.mjs";
import { advanceClock, botTurn, onlineService } from "../online/service.mjs";
import { wakeRoom } from "../online/server-bot.mjs";
import { cases } from "./rule-fixtures.mjs";

const tokens=["1","2","3","4"].map(value=>value.repeat(64));
const digest=token=>createHash("sha256").update(token).digest("hex");
function prepared(rules,state,human) {
  const room={code:"425731",rules,control:"3+2",
    seats:tokens.map((token,seat)=>human.includes(seat) ? {digest:digest(token),name:"QA",seen:1000} : {type:"bot",name:"Bot",rematch:true}),
    match:{id:crypto.randomUUID(),state,serverBots:true,since:1000,wakeAt:1000,
      remaining:tokens.map((_,seat)=>human.includes(seat)?50:1000),actions:[],seed:163}};
  let revision=0;
  let now=1000;
  let current=room;
  const store={
    read:async()=>({now,revision,room:structuredClone(current)}),
    cas:async(_code,expected,next)=>{
      if (revision!==expected) return null;
      current=next;
      return {now,revision:++revision,room:structuredClone(current)};
    }
  };
  return {store,room,setTime:value=>{now=value;}};
}

test("a server Bot mates the last human and seals the official ledger before another Bot move",async()=>{
  const {pieces,move:[from,to]}=cases.mate;
  const {store,room}=prepared("FFA",createState("FFA",{pieces}),[1]);
  const choose=state=>({move:resolveMove(state,{from,to})});
  const service=onlineService(store);
  const forged=await service({op:"botClaim",code:room.code,token:tokens[1],revision:0,matchId:room.match.id,
    seat:0,id:crypto.randomUUID()});
  assert.equal(forged.status,409);
  const runs=await Promise.all([wakeRoom(store,room.code,3,choose),wakeRoom(store,room.code,3,choose)]);
  assert.equal(runs.reduce((sum,result)=>sum+result.moves,0),1);
  const {revision, room:saved}=await store.read();
  assert.equal(saved.match.actions.length,1);
  assert.equal(saved.match.official.reason,"humans-eliminated");
  assert.equal(saved.match.state.live[1],false);
  assert.equal(saved.match.state.result,null);
  assert.equal(saved.match.state.points[0],20);
  assert.equal(saved.match.state.ledger.length,1);
  assert.equal(saved.match.wakeAt,undefined);
  assert.equal(botTurn(saved),false);
  const record=await service({op:"record",code:room.code,token:tokens[1],matchId:room.match.id});
  assert.deepEqual(record.body.state,saved.match.state);
  assert.deepEqual(record.body.actions,saved.match.actions);
  assert.deepEqual(record.body.remaining,saved.match.remaining);
  assert.equal(record.body.endedAt,saved.match.official.endedAt);
  assert.equal((await service({op:"record",code:room.code,token:tokens[0],matchId:room.match.id})).status,403);
  await service({op:"rematch",code:room.code,token:tokens[1],revision,matchId:room.match.id,ready:true,id:crypto.randomUUID()});
  const after=await service({op:"record",code:room.code,token:tokens[1],matchId:room.match.id});
  assert.deepEqual(after.body,record.body);
});

test("two expired human clocks settle separately, and the last deadline freezes FFA without future king awards",async()=>{
  const {store,room,setTime}=prepared("FFA",createState("FFA"),[0,1]);
  setTime(1050);
  await wakeRoom(store,room.code);
  const first=(await store.read()).room;
  assert.equal(first.match.official,undefined);
  assert.equal(first.match.state.walking[0],true);
  assert.equal(first.match.state.turn,1);
  setTime(1100);
  await wakeRoom(store,room.code);
  const final=(await store.read()).room;
  assert.equal(final.match.official.endedAt,1100);
  assert.deepEqual(final.match.actions.map(action=>action.timeout),[0,1]);
  assert.deepEqual(final.match.state.points,[0,10,20,20]);
  assert.ok(final.match.state.ledger.every(entry=>entry.reason==="walkingStalemate"));
  assert.equal(final.match.state.result,null);
  assert.equal(advanceClock(final.match,9_000_000,final),false);
});

test("the real result takes priority when losing the final human decides the engine's winner",()=>{
  const state=createState("FFA",{pieces:{d1:"rk",a8:"bk",g14:"yk",n7:"gk"},inactive:[2,3]});
  const {room}=prepared("FFA",state,[0]);
  assert.equal(advanceClock(room.match,1050,room),true);
  assert.equal(room.match.official.reason,"engine");
  assert.equal(room.match.official.allHumansEliminated,true);
  assert.deepEqual(room.match.state.result.winners,[1]);
  assert.equal(room.match.state.points[1],20);
});

test("a waiting Bot pays search time instead of the wall time without clients",async()=>{
  const {store,room,setTime}=prepared("Teams",createState("Teams"),[1,2,3]);
  setTime(20_000);
  await wakeRoom(store,room.code,1);
  const match=(await store.read()).room.match;
  assert.equal(match.actions.length,1);
  assert.equal(match.state.turn,1);
  assert.ok(match.remaining[0]>=2000);
  assert.equal(match.state.result,null);
});

test("a zero-time Bot still loses its team game through the normal timeout rule",async()=>{
  const {store,room}=prepared("Teams",createState("Teams"),[1,2,3]);
  room.match.remaining[0]=0;
  await wakeRoom(store,room.code);
  const {match}=(await store.read()).room;
  assert.equal(match.state.result.reason,"timeout");
  assert.equal(match.state.result.winnerTeam,1);
  assert.deepEqual(match.actions,[{timeout:0}]);
});
