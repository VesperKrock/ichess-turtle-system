import assert from "node:assert/strict";
import { test } from "node:test";
import { FourPlayerGame, legalMoves, seededRandom } from "../engine.mjs";
import { decodeRecord, defaultPlayers, encodeRecord, moveLabel } from "../record.mjs";
import { onlinePg } from "../qa/online-pg.mjs";
import { historicalTeams } from "./rule-fixtures.mjs";

const act = (game,token) => {
  if (typeof token!=="string") return game.timeout(token);
  const [from,to]=token.split("-");
  return game.play({from,to});
};
const terminalFFA=["i2-i4","b9-d9","f13-f11","m6-k6",{timeout:0,from:"h1",to:"i2"},
  "b10-d10","g13-g11","m5-k5","i2-i3",{timeout:1,from:"a8",to:"b9"},{timeout:2}];

test("EN/VI notation, all frames including timeout, notes and terminal ledger round-trip",()=>{
  for (const rules of ["FFA","Teams"]) {
    const game=new FourPlayerGame(rules);
    for (const step of rules==="FFA" ? terminalFFA : historicalTeams.flatMap(round=>round.split(" "))) assert.ok(act(game,step));
    const notes=[{annotation:"!",comment:"Điểm · QA"}];
    for (const lang of ["en","vi"]) {
      const text=encodeRecord(game,defaultPlayers(),notes,true,lang);
      assert.match(text,lang==="vi" ? /1\. Đ:/ : /1\. R:/);
      assert.doesNotMatch(text,/[a-n]\d{1,2}-[a-n]\d{1,2}/);
      const parsed=decodeRecord(text);
      assert.equal(parsed.parsed[0].comment,"Điểm · QA");
      for (let ply=0;ply<=game.ply;ply++) assert.deepEqual(parsed.game.frame(ply).state,game.frame(ply).state);
    }
  }
});

test("short positions use least origin information and capture/promotion symbols",()=>{
  const kings={h1:"rk",a8:"bk",g14:"yk",n7:"gk"};
  const ambiguous=new FourPlayerGame("FFA",{pieces:{...kings,d4:"rn",h4:"rn"}});
  const knight=act(ambiguous,"d4-f5");
  assert.match(moveLabel(ambiguous.frame(0).state,knight),/^Ndf5/);
  assert.match(moveLabel(ambiguous.frame(0).state,knight,"vi"),/^Mdf5/);
  const promote=new FourPlayerGame("FFA",{pieces:{...kings,e7:"rp",f8:"bb"}});
  const queen=act(promote,"e7-f8");
  assert.match(moveLabel(promote.frame(0).state,queen),/^exf8=Q/);
  assert.match(moveLabel(promote.frame(0).state,queen,"vi"),/^exf8=H/);
});

test("seeded short notation keeps a unique replay over varied FFA and Teams captures",()=>{
  for (const rules of ["FFA","Teams"]) {
    const rng=seededRandom(42);
    const game=new FourPlayerGame(rules);
    for (let i=0;i<125&&!game.state.result;i++) {
      const plies=legalMoves(game.state);
      const taking=plies.filter(move=>move.captureAt!==undefined);
      const choices=taking.length ? taking : plies;
      assert.ok(game.play(choices[Math.floor(rng()*choices.length)]));
    }
    for (const lang of ["vi","en"]) {
      const parsed=decodeRecord(encodeRecord(game,defaultPlayers(),[],true,lang));
      assert.deepEqual(parsed.game.history().map(frame=>frame.state),game.history().map(frame=>frame.state));
    }
  }
});

test("Bot slots require the host, the worker lease expires, and CAS fences the old controller",async()=>{
  const pg=await onlinePg({allowBots:true});
  try {
    const token=seat=>String(seat+1).repeat(64);
    const create=await pg.handle({op:"create",token:token(0),rules:"Teams",control:"3+2"});
    const code=create.body.code;
    const send=(player,op,params={})=>pg.handle({op,code,token:token(player),...params});
    await send(1,"join");
    const sync=async player=>(await send(player,"sync")).body;
    async function action(player,op,params={},snapshot) {
      const view=snapshot ?? await sync(player);
      return send(player,op,{revision:view.revision,matchId:view.match?.id??null,id:crypto.randomUUID(),...params});
    }
    assert.equal((await action(1,"botSeat",{seat:2,enabled:true})).status,409);
    assert.equal((await action(0,"botSeat",{seat:1,enabled:true})).status,409);
    for (const seat of [2,3]) assert.equal((await action(0,"botSeat",{seat,enabled:true})).status,200);
    assert.equal((await action(0,"botSeat",{seat:2,enabled:false})).body.roster[2],null);
    assert.equal((await action(0,"botSeat",{seat:2,enabled:true})).body.roster[2].type,"bot");
    await action(0,"ready",{ready:true});
    await action(1,"ready",{ready:true});
    assert.equal((await action(0,"botSeat",{seat:2,enabled:false})).status,409);
    assert.equal((await action(0,"move",{move:{from:"i2",to:"i4"}})).status,200);
    assert.equal((await action(1,"move",{move:{from:"b9",to:"d9"}})).status,200);
    const equal=await sync(0);
    const claims=await Promise.all([0,1].map(player=>action(player,"botClaim",{seat:2},equal)));
    assert.equal(claims.filter(reply=>reply.status===200).length,1);
    const first=claims.findIndex(reply=>reply.status===200);
    const other=1-first;
    const lease=(await sync(first)).match.botLease.id;
    const move={from:"f13",to:"f11"};
    assert.equal((await action(other,"botMove",{seat:2,lease,move})).status,409);
    pg.advance(5001);
    const handoff=await action(other,"botClaim",{seat:2});
    assert.equal(handoff.status,200);
    assert.equal((await action(first,"botMove",{seat:2,lease,move})).status,409);
    const id=crypto.randomUUID();
    const params={id,seat:2,lease:handoff.body.match.botLease.id,move};
    const [ack,retry]=await Promise.all([action(other,"botMove",params,handoff.body),action(other,"botMove",params,handoff.body)]);
    assert.equal(ack.status,200);
    assert.equal(retry.status,200);
    assert.equal(Number(ack.body.duplicate)+Number(retry.body.duplicate),1);
    assert.equal((await sync(other)).match.ply,3);
    pg.advance(190000);
    assert.equal((await sync(other)).match.result.reason,"timeout");
    assert.equal((await action(0,"rematch",{ready:true})).status,200);
    const rematched=await action(1,"rematch",{ready:true});
    assert.equal(rematched.body.match.ply,0);
    assert.deepEqual(rematched.body.roster.map(entry=>entry.type),["human","human","bot","bot"]);
  } finally {await pg.close();}
});
