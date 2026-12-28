import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { applyTimeout, createState, FourPlayerGame, legalMoves, squareName, timeoutMoves } from "../engine.mjs";
import { decodeRecord, defaultPlayers, encodeRecord } from "../record.mjs";
import { advanceClock } from "../online/service.mjs";
import { onlinePg } from "../qa/online-pg.mjs";
import { cases } from "./rule-fixtures.mjs";

const intent = move=>({from:squareName(move.from),to:squareName(move.to)});
const time = (state,seat)=>state.board[state.kings[seat]];

test("4PC timeout walks only the king, can take gray for zero, and excludes protected squares",()=>{
  const state=createState("FFA",{pieces:{
    f5:"rk",f6:"rp",e5:"bp",g5:"rp",a8:"bk",g14:"yk",n7:"gk",g8:"yr"
  },inactive:[1]});
  const options=timeoutMoves(state).map(intent);
  assert.ok(!options.some(move=>move.to==="f6"));
  assert.ok(options.some(move=>move.to==="e5"));
  assert.ok(!options.some(move=>move.to==="g5"));
  assert.equal(applyTimeout(state,{from:"f5",to:"g5"}),null);
  const frame=applyTimeout(state,{from:"f5",to:"e5"});
  assert.equal(time(frame.state,0).dead,false);
  assert.equal(frame.state.walking[0],true);
  assert.equal(frame.events.find(event=>event.kind==="capture").piece.dead,true);
  assert.deepEqual(frame.state.points,[0,0,0,0]);
  assert.ok(!legalMoves(frame.state,undefined,0).some(move=>move.from!==frame.state.kings[0]));
});

test("clocked FFA mate and walking stalemate settle once without waiting",()=>{
  const stuck=createState("FFA",{pieces:cases.pat.pieces,turn:1});
  assert.deepEqual(timeoutMoves(stuck),[]);
  const pat=applyTimeout(stuck);
  assert.deepEqual(pat.state.points,[10,0,10,10]);
  assert.equal(pat.state.live[1],false);
  assert.equal(pat.state.turn,2);
  assert.equal(new Set(pat.state.ledger.map(entry=>entry.id)).size,3);
  const mated=createState("FFA",{pieces:{...cases.mate.pieces,e11:"rr",d11:"rr"},turn:1});
  const mate=applyTimeout(mated);
  assert.equal(mate.state.live[1],false);
  assert.deepEqual(mate.state.points,[20,0,0,0]);
});

test("Teams timeout terminates for both teams in each orientation with an unscored gray army",()=>{
  for (const turn of [0,1,2,3]) {
    const state=createState("Teams",{turn});
    assert.deepEqual(timeoutMoves(state),[]);
    const frame=applyTimeout(state);
    assert.deepEqual(frame.state.result.winners,turn%2 ? [0,2] : [1,3]);
    assert.equal(frame.state.result.reason,"timeout");
    assert.ok(frame.state.board.filter(piece=>piece?.seat===turn).every(piece=>piece.dead));
    assert.deepEqual(frame.state.ledger,[]);
  }
});

test("clock catch-up is deterministic, final awards are exactly once and Replay regenerates the states",()=>{
  const make=()=>{
    const game=new FourPlayerGame("FFA");
    for (const [from,to] of [["i2","i4"],["b9","d9"],["f13","f11"],["m6","k6"]]) assert.ok(game.play({from,to}));
    return {seed:441,remaining:[1000,1000,1000,1000],since:5000,state:game.state,actions:game.exportState().moves};
  };
  const match=make();
  const other=make();
  assert.equal(advanceClock(match,8000),true);
  assert.equal(advanceClock(other,8000),true);
  assert.deepEqual(match,other);
  assert.deepEqual(match.state.result.winners,[3]);
  assert.equal(match.state.points[3],60);
  assert.equal(match.actions[4].timeout,0);
  assert.ok(match.actions[4].from);
  assert.equal(match.state.ledger.length,3);
  assert.equal(advanceClock(match,100000),false);
  assert.deepEqual(match,other);
  const game=new FourPlayerGame("FFA");
  for (const action of match.actions) assert.ok(action.timeout === undefined ? game.play(action) : game.timeout(action));
  const record=encodeRecord(game,defaultPlayers(),[{annotation:"!?",comment:"Clock"}]);
  const decoded=decodeRecord(record);
  assert.deepEqual(decoded.game.state,match.state);
  assert.equal(decoded.parsed[0].comment,"Clock");
  assert.equal(decoded.game.frame(0).state.walking,undefined);
  assert.deepEqual(FourPlayerGame.importState(game.exportState()).state,match.state);
});

test("seat claims, grants, CAS, stale/duplicate intents, clock settlement and rematch in PostgreSQL",async()=>{
  const pg=await onlinePg();
  try {
    const token=i=>String(i+1).repeat(64);
    const call=(op,seat,params={})=>pg.handle({op,token:token(seat),...params});
    const init=await call("create",0,{rules:"Teams",control:"3+2"});
    assert.equal(init.status,200);
    const code=init.body.code;
    await pg.db.exec("create table public.online_rooms(room_code text primary key); create table public.tk_qa_rooms(code text primary key)");
    await pg.db.query("insert into public.online_rooms values($1)",[code]);
    await pg.db.query("insert into public.tk_qa_rooms values($1)",[code]);
    assert.equal((await pg.db.query("select room_code from public.online_rooms")).rows[0].room_code,code);
    assert.equal((await call("create",0,{rules:"Teams",control:"3+2"})).body.code,code);
    assert.equal((await call("join",1,{code:"123456"})).status,404);
    await assert.rejects(pg.as("anon","select public.four_player_room_read($1)",[code]),/permission denied/);
    await assert.rejects(pg.as("authenticated","select room from four_player_internal.rooms"),/permission denied/);
    await Promise.all([1,2,3].map(seat=>call("join",seat,{code})));
    const get=seat=>call("sync",seat,{code});
    assert.equal((await get(4)).status,403);
    assert.equal((await call("join",4,{code})).body.error,"full");
    async function action(op,i,params={}) {
      const {body}=await get(i);
      return call(op,i,{code,revision:body.revision,matchId:body.match?.id ?? null,id:crypto.randomUUID(),...params});
    }
    for (const seat of [0,1,2]) assert.equal((await action("ready",seat,{ready:true})).body.match,null);
    assert.ok((await action("ready",3,{ready:true})).body.match);
    const {body:playing}=await get(0);
    const common={code,revision:playing.revision,matchId:playing.match.id};
    assert.equal((await call("move",1,{...common,id:crypto.randomUUID(),move:{from:"h2",to:"h4"}})).body.error,"action");
    assert.equal((await call("move",0,{...common,id:crypto.randomUUID(),move:{from:"h2",to:"a1"}})).body.error,"illegal");
    const id=crypto.randomUUID();
    const request={...common,id,move:{from:"h2",to:"h4"}};
    const first=await Promise.all([call("move",0,request),call("move",0,request)]);
    assert.deepEqual(first.map(out=>out.status),[200,200]);
    assert.equal(first.filter(out=>out.body.duplicate).length,1);
    assert.equal((await get(0)).body.match.ply,1);
    assert.equal((await call("move",0,{...common,id:crypto.randomUUID(),move:{from:"d2",to:"d4"}})).body.error,"stale");
    pg.advance(185000);
    const [one,two]=await Promise.all([get(0),get(2)]);
    assert.equal(one.body.revision,two.body.revision);
    assert.equal(one.body.match.result.reason,"timeout");
    assert.equal(one.body.match.result.winnerTeam,0);
    assert.equal(one.body.match.ply,2);
    assert.equal(one.body.match.actions[1].timeout,1);
    for (const seat of [0,1,2,3]) await action("rematch",seat,{ready:true});
    assert.notEqual((await get(0)).body.match.id,playing.match.id);
    assert.equal((await get(0)).body.match.ply,0);
    assert.ok(pg.stats.dbCASConflicts>0);
    assert.equal((await pg.db.query("select code from public.tk_qa_rooms")).rows[0].code,code);
    pg.resetClock();
    const waiting=await call("create",4,{rules:"FFA",control:"5+0"});
    const waitingCode=waiting.body.code;
    assert.equal((await call("join",5,{code:waitingCode})).body.seat,1);
    pg.advance(121000);
    const replacement=await call("join",6,{code:waitingCode});
    assert.equal(replacement.body.seat,0);
    assert.equal(replacement.body.roster[1],null);
    assert.equal((await call("sync",5,{code:waitingCode})).status,403);
    await pg.db.exec(await readFile(new URL("../online/rollback.sql",import.meta.url),"utf8"));
    await assert.rejects(pg.as("service_role","select public.four_player_room_read($1)",[code]),/permission denied/);
    assert.equal((await pg.db.query("select count(*)::integer as count from four_player_internal.rooms")).rows[0].count,2);
  } finally {await pg.close();}
});
