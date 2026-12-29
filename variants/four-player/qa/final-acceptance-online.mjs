import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { CLOCK_RULES, FourPlayerGame } from "../engine.mjs";
import { botScheduler, handleBotTick } from "../online/server-bot.mjs";
import { onlineHTTP, onlineService } from "../online/service.mjs";
import { decodeRecord, HISTORY_KEY } from "../record.mjs";
import { serveGameplay } from "./serve-gameplay.mjs";

// Run against a disposable Supabase PostgreSQL container with pg_cron and pg_net enabled.
const {ICHESS_R3_PG,ICHESS_R3_CONTAINER,ICHESS_R3_EVIDENCE,PLAYWRIGHT_MODULE}=process.env;
assert.match(ICHESS_R3_PG??"",/^postgres(?:ql)?:\/\/[^@]+@127\.0\.0\.1:\d+\/postgres$/);
assert.match(ICHESS_R3_CONTAINER??"",/^ichess-r3-[\w-]+$/);
const {default:{Pool}}=await import(pathToFileURL(process.env.ICHESS_R3_PG_MODULE));
const {chromium}=await import(PLAYWRIGHT_MODULE ? pathToFileURL(PLAYWRIGHT_MODULE) : "playwright");
const out=ICHESS_R3_EVIDENCE;
await mkdir(out,{recursive:true});
const db=new Pool({connectionString:ICHESS_R3_PG});
const counts={read:0,head:0,owner:0,create:0,cas:0,due:0,conflicts:0,scheduled:0,requests:0,viewBytes:0};
async function rpc(name,args) {
  counts[name]++;
  const {rows:[{value}]}=await db.query("select public.four_player_room_"+name+"("+
    args.map((_,i)=>"$"+(i+1)).join(",")+") as value",args);
  if (name==="cas" && !value) counts.conflicts++;
  return value;
}
const store={read:code=>rpc("read",[code]),head:(...args)=>rpc("head",args),owner:digest=>rpc("owner",[digest]),
  create:(...args)=>rpc("create",args),cas:(...args)=>rpc("cas",args),due:ticket=>rpc("due",[ticket])};
const activity=[];
const scheduler=botScheduler(store,stats=>activity.push(stats));
const tick=createServer(async (req,res)=>{
  counts.scheduled++;
  const reply=await handleBotTick(new Request("http://localhost/server-tick",{method:req.method,headers:req.headers}),scheduler);
  res.writeHead(reply.status).end();
});
await new Promise(resolve=>tick.listen(0,"0.0.0.0",resolve));
const wakeSql=await readFile(new URL("../online/enable-bot-wake.sql",import.meta.url),"utf8");
const psql=sql=>execFileSync("docker",["exec","-i",ICHESS_R3_CONTAINER,"psql","-U","supabase_admin","-d","postgres","-v","ON_ERROR_STOP=1"],
  {input:sql,encoding:"utf8"});
const activeContexts=new Set();
const consoleErrors=[];
const evidence=[];
let moveWake=false;
const handle=onlineService(store,{allowBots:true,serverBots:true,seed:()=>7821,wake:code=>{
  if (moveWake) scheduler.wake(code).catch(error=>consoleErrors.push(error.message));
}});
const {server,origin}=await serveGameplay(0,async (request,source)=>{
  const reply=await onlineHTTP(handle,new Set([source]))(request);
  counts.requests++;
  counts.viewBytes+=(await reply.clone().arrayBuffer()).byteLength;
  return reply;
});
const browser=await chromium.launch({channel:"chrome"});
const site=origin+"/ichess-turtle-system/?4pc=1";
const root=page=>page.locator("#fourPlayerMount");
const button=(page,key)=>root(page).locator('[data-online="'+key+'"]');
const action=(page,key)=>root(page).locator('[data-action="'+key+'"]');
const tile=(page,key)=>root(page).locator('[data-square="'+key+'"]');
const colors=["red","blue","yellow","green"];
const moves=[["i2","i4"],["b9","d9"],["f13","f11"],["m6","k6"]];
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function eventually(read,predicate) {
  for(let attempt=0;attempt<145;attempt++) {
    const data=await read();
    if (predicate(data)) return data;
    await wait(175);
  }
  throw new Error("Room did not converge during bounded QA");
}
async function open(storageState,viewport={width:1440,height:900}) {
  const ctx=await browser.newContext({storageState,viewport,permissions:["clipboard-read","clipboard-write"]});
  activeContexts.add(ctx);
  const page=await ctx.newPage();
  page.on("pageerror",error=>consoleErrors.push(error.message));
  await page.goto(site);
  return {page,ctx};
}
async function closeClients() {
  for(const context of activeContexts) await context.close();
  activeContexts.clear();
  assert.equal(browser.contexts().length,0);
}
async function start(rules,humanSeats) {
  const peers=[];
  async function enter(client) {
    const page=client.page;
    await page.selectOption("#chessTypeSelect","variants");
    await page.selectOption("#variantSelect","four-player");
    await page.click("#applySettingsButton");
    await action(page,"cancelSetup").first().click();
    await action(page,"online").click();
  }
  const host=await open();
  await enter(host);
  await root(host.page).locator("#fp-online-rules").selectOption(rules);
  await button(host.page,"create").click();
  await root(host.page).locator("#fp-room-id").waitFor();
  const code=(await root(host.page).locator("#fp-room-id").textContent()).match(/\d{6}/)[0];
  peers[0]=host;
  for(let seat=1;seat<4;seat++) {
    if(!humanSeats.includes(seat)) {
      const bot=root(host.page).locator('[data-bot-seat="'+seat+'"]');
      await bot.click();
      await bot.filter({hasText:/Bỏ Bot/}).waitFor();
      continue;
    }
    const client=await open();
    await enter(client);
    await button(client.page,"joinTab").click();
    await root(client.page).locator("#fp-online-code").fill(code);
    await button(client.page,"join").click();
    await root(client.page).locator("#fp-room-id").waitFor();
    peers[seat]=client;
  }
  for(const {page} of peers.filter(Boolean)) await button(page,"ready").click();
  await eventually(()=>store.read(code),row=>row?.room.match);
  return {host,peers,code};
}
async function play(page,seat,ply,code) {
  await root(page).locator('.seat.active[data-seat="'+colors[seat]+'"]').waitFor();
  await tile(page,moves[seat][0]).click();
  await tile(page,moves[seat][1]).click();
  await eventually(()=>store.read(code),row=>row.room.match.actions.length>=ply);
}
async function shortenHumanClock(code) {
  const row=await store.read(code);
  const match=row.room.match;
  assert.equal(row.room.seats[match.state.turn].type,undefined);
  match.remaining[match.state.turn]=800;
  match.since=row.now;
  match.wakeAt=row.now+800;
  assert.ok(await store.cas(code,row.revision,row.room));
  return row.now+800;
}
try {
  psql(wakeSql.replace(/https:\/\/[^']+\/server-tick/,"http://host.docker.internal:"+tick.address().port+"/server-tick"));
  assert.equal((await fetch("http://127.0.0.1:"+tick.address().port,{method:"POST"})).status,403);
  assert.equal((await fetch("http://127.0.0.1:"+tick.address().port,{method:"POST",headers:{"x-4pc-tick":"0".repeat(64)}})).status,403);
  for (const [rules,seats] of [["FFA",[0]],["FFA",[0,1]],["FFA",[0,1,2]],["Teams",[0]],["Teams",[0,2]],["Teams",[0,1]],["Teams",[0,1,2]]]) {
    const {host,peers,code}=await start(rules,seats);
    let played=0;
    while(seats.includes(played)) {
      await play(peers[played].page,played,played+1,code);
      played++;
    }
    const saved=await host.ctx.storageState();
    const secondHuman=seats.length>1 ? await peers[seats[1]].ctx.storageState() : null;
    await closeClients();
    const closed=await store.read(code);
    const reached=await eventually(()=>store.read(code),row=>seats.includes(row.room.match.state.turn) &&
      row.room.match.actions.length>played);
    assert.equal(browser.contexts().length,0);
    const {match}=reached.room;
    assert.ok(match.actions.length>closed.room.match.actions.length,"Bot committed after the last context closed");
    assert.equal(match.official,undefined);
    const reconstructed=FourPlayerGame.importState({rulesVersion:match.state.rulesVersion,ruleset:rules,
      clockRules:CLOCK_RULES,ply:match.actions.length,moves:match.actions});
    assert.deepEqual(reconstructed.state,match.state);
    const report={rules,humanSeats:seats,pliesAtClose:closed.room.match.actions.length,pliesWithNoBrowser:match.actions.length,
      waiting:match.state.turn,reconnected:false};
    if (seats.length===1) {
      const now=await open(saved);
      await root(now.page).locator(".seat-clock").nth(3).waitFor();
      await now.page.reload();
      await root(now.page).locator(".seat-clock").nth(3).waitFor();
      report.reconnected=true;
      // The human can move after reconnecting. Using the board here also verifies the old lease API is unused.
      await tile(now.page,"h2").click();await tile(now.page,"h4").click();
      await eventually(()=>store.read(code),row=>row.room.match.actions.length>=5);
      await closeClients();
      await eventually(()=>store.read(code),row=>row.room.match.state.turn===0 && row.room.match.actions.length>=8);
      const due=await shortenHumanClock(code);
      const terminal=await eventually(()=>store.read(code),row=>row.room.match.official);
      assert.equal(terminal.room.match.official.endedAt,due);
      assert.equal(terminal.room.match.remaining[0],0);
      assert.equal(terminal.room.match.actions.at(-1).timeout,0);
      assert.equal(terminal.room.match.state.result?.reason,rules==="Teams"?"timeout":undefined);
      report.official=terminal.room.match.official.reason;
      report.endedAt=due;
      const viewer=await open(saved,{width:1024,height:768});
      await root(viewer.page).locator(".seat-clock").nth(3).waitFor();
      if (rules==="FFA") {
        const modal=root(viewer.page).locator("#fp-conclusion");
        await modal.waitFor();
        await viewer.page.screenshot({path:join(out,"ffa-conclusion-tablet.png")});
        const history=()=>viewer.page.evaluate(key=>JSON.parse(localStorage.getItem(key)),HISTORY_KEY);
        const baseline=(await history()).find(entry=>entry.id===match.id);
        assert.equal(baseline.game.ply,terminal.room.match.actions.length);
        assert.deepEqual(baseline.game.moves,terminal.room.match.actions);
        await action(viewer.page,"watchBots").click();
        const rows=root(viewer.page).locator("[data-review-ply]");
        await rows.nth(baseline.game.ply+1).waitFor();
        await viewer.page.screenshot({path:join(out,"ffa-exhibition-tablet.png")});
        await action(viewer.page,"copy").click();
        const text=await viewer.page.evaluate(()=>navigator.clipboard.readText());
        const exported=decodeRecord(text);
        assert.equal(exported.recordKind,"Exhibition");
        assert.ok(exported.game.ply>baseline.game.ply);
        assert.deepEqual(exported.game.frame(baseline.game.ply).state,terminal.room.match.state);
        const [review]=await Promise.all([viewer.page.waitForEvent("popup"),action(viewer.page,"review").click()]);
        await review.locator("#replayBoard .fp-tile").first().waitFor();
        assert.equal(await review.locator("#replayBoard .fp-tile").count(),160);
        await review.close();
        assert.deepEqual((await history()).find(entry=>entry.id===match.id),baseline);
        assert.deepEqual((await store.read(code)).room.match,terminal.room.match);
        await action(viewer.page,"endViewing").click();
        assert.equal(await rows.count(),baseline.game.ply);
        await action(viewer.page,"copy").click();
        const official=decodeRecord(await viewer.page.evaluate(()=>navigator.clipboard.readText()));
        assert.equal(official.recordKind,"Official");
        assert.deepEqual(official.game.state,terminal.room.match.state);
        report.exhibitionPlies=exported.game.ply-baseline.game.ply;
      } else assert.equal(await root(viewer.page).locator("#fp-conclusion").isVisible(),false);
      await closeClients();
    } else if (rules==="FFA" && seats.length===2) {
      const firstDeadline=await shortenHumanClock(code);
      const first=await eventually(()=>store.read(code),row=>row.room.match.state.turn===1 &&
        row.room.match.actions.at(-1).timeout===0);
      assert.equal(first.room.match.official,undefined);
      assert.equal(first.room.match.since,firstDeadline);
      const finalDeadline=await shortenHumanClock(code);
      const final=await eventually(()=>store.read(code),row=>row.room.match.official);
      assert.equal(final.room.match.official.endedAt,finalDeadline);
      assert.equal(browser.contexts().length,0);
      const watch=await open(saved);
      const finish=await open(secondHuman);
      for (const {page} of [watch,finish]) await root(page).locator("#fp-conclusion").waitFor();
      await action(watch.page,"watchBots").click();
      await action(finish.page,"finishOfficial").click();
      await root(watch.page).locator("[data-review-ply]").nth(final.room.match.actions.length).waitFor();
      assert.equal(await root(finish.page).locator("[data-review-ply]").count(),final.room.match.actions.length);
      await finish.ctx.close();
      activeContexts.delete(finish.ctx);
      await root(watch.page).locator("[data-review-ply]").nth(final.room.match.actions.length+1).waitFor();
      assert.deepEqual((await store.read(code)).room.match,final.room.match);
      await closeClients();
      report.twoViewersIndependent=true;
    }
    evidence.push(report);
    console.log(JSON.stringify(report));
  }
  moveWake=true;
  const online=await start("Teams",[0,2]);
  await play(online.host.page,0,1,online.code);
  await online.host.ctx.setOffline(true);
  await online.host.ctx.close();
  activeContexts.delete(online.host.ctx);
  await root(online.peers[2].page).locator('.seat.active[data-seat="yellow"]').waitFor();
  assert.equal((await store.read(online.code)).room.match.actions.length,2);
  console.log("PASS another connected human sees the server Bot after the host disconnects");
  await closeClients();
  assert.deepEqual(consoleErrors,[]);
  const report={chrome:browser.version(),counts,activity,evidence};
  await writeFile(join(out,"zero-browser.json"),JSON.stringify(report,null,2));
} finally {
  await browser.close();
  psql("select cron.unschedule('ichess-four-player-bot-wake');");
  await new Promise(resolve=>server.close(resolve));
  await new Promise(resolve=>tick.close(resolve));
  await db.end();
}
