import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { serveGameplay } from "./serve-gameplay.mjs";
import { historicalTeams } from "../tests/rule-fixtures.mjs";
import { decodeRecord } from "../record.mjs";
import { ONLINE_SEAT_KEY } from "../online/client.mjs";

const mode=process.argv[2];
if (!["staged","staged-bots","deployed","deployed-final","deployed-bots","staged-r3","deployed-r3"].includes(mode)) throw new Error("Choose an explicit Production QA mode");
const site="https://vesperkrock.github.io/ichess-turtle-system/";
const edge="https://wbdegnlpcetjugkqaszn.supabase.co/functions/v1/four-player-online";
const env=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await import(env ? pathToFileURL(env) : "playwright");
const out=process.env.ICHESS_ONLINE_ARTIFACTS ?? fileURLToPath(new URL("./online-evidence/",import.meta.url));
await mkdir(join(out,"screenshots"),{recursive:true});
const staging=mode.startsWith("staged") ? await serveGameplay() : null;
const browser=await chromium.launch({channel:process.env.ICHESS_CHROME_CHANNEL ?? "chrome"});
const root=page=>page.locator("#fourPlayerMount");
const button=(page,action)=>root(page).locator('button[data-action="'+action+'"]');
const table=(page,action)=>root(page).locator('button[data-online="'+action+'"]');
const pop=page=>root(page).locator("#fp-online-dialog");
const piece=(page,square)=>root(page).locator('[data-square="'+square+'"]');
const errors=[];
const results=[];
const traffic=[];
const now=Date.now().toString(36);
let liveCalls=0,failedCalls=0;
const timings=[];
const setup=["i2-i4","b9-d9","f13-f11","m6-k6"];
async function stage(route) {
  const url=new URL(route.request().url());
  if (!url.href.startsWith(site)) return route.continue();
  if (url.pathname.endsWith("/supabase-config.public.js")) {
    return route.fulfill({contentType:"text/javascript",
      body:await readFile(new URL("../../../supabase-config.public.js",import.meta.url),"utf8")});
  }
  if (url.pathname.endsWith("/supabase-config.js")) return route.fulfill({contentType:"text/javascript",body:""});
  const res=await fetch(staging.origin+url.pathname+url.search);
  return route.fulfill({status:res.status,contentType:res.headers.get("content-type") ?? "text/plain",
    body:Buffer.from(await res.arrayBuffer())});
}
async function players(humans=4) {
  const contexts=await Promise.all(Array.from({length:humans},(_,i)=>browser.newContext({viewport:i===2 ? {width:1024,height:768} :
    {width:1440,height:900},permissions:["clipboard-read","clipboard-write"]})));
  if (staging) await Promise.all(contexts.map(context=>context.route(site+"**",stage)));
  const pages=await Promise.all(contexts.map(context=>context.newPage()));
  for (const page of pages) {
    page.on("pageerror",error=>errors.push(error.message));
    page.on("response",async response=>{
      if (response.url()===edge && response.request().method()==="POST") {
        liveCalls++;
        if (response.status()>=500) failedCalls++;
        try {
          const op=response.request().postDataJSON().op;
          const {seat,revision,error,match}=await response.json();
          if (op!=="sync" || error) traffic.push({op,status:response.status(),seat,revision,error,ply:match?.ply});
        } catch {}
      }
    });
  }
  return {contexts,pages};
}
async function start(pages,rules) {
  const [owner,...guests]=pages;
  await owner.goto(site);
  assert.equal(await owner.locator("#appVersion").textContent(),"Phiên bản V3");
  await owner.selectOption("#chessTypeSelect","variants");
  await owner.selectOption("#variantSelect","four-player");
  await owner.click("#applySettingsButton");
  await button(owner,"cancelSetup").first().click();
  await button(owner,"online").click();
  await root(owner).locator("#fp-online-name").fill("QA 4PC "+now);
  await root(owner).locator("#fp-online-time").selectOption("3+2");
  await root(owner).locator("#fp-online-rules").selectOption(rules);
  await table(owner,"create").click();
  await root(owner).locator("#fp-room-id").waitFor();
  const code=(await root(owner).locator("#fp-room-id").textContent()).match(/4PC (\d{6})/)[1];
  assert.equal(await root(owner).locator("#fp-setup").isVisible(),false);
  for (const [i,page] of guests.entries()) {
    await page.goto(site+"?4pcRoom="+code);
    await root(page).locator("#fp-online-name").fill("QA Seat "+(i+2));
    await table(page,"join").click();
    await root(page).locator("#fp-room-id").waitFor();
  }
  if (guests.length) await root(owner).locator("#fp-room-roster li").filter({hasText:"QA Seat "+pages.length}).waitFor();
  for(let seat=pages.length;seat<4;seat++){
    const slot=root(owner).locator('[data-bot-seat="'+seat+'"]');
    await slot.click();
    await slot.filter({hasText:"Bỏ Bot"}).waitFor();
  }
  await Promise.all(pages.map(page=>table(page,"ready").click()));
  await Promise.all(pages.map(page=>root(page).locator(".seat-clock").first().waitFor()));
  assert.equal(await pop(owner).isVisible(),false);
  return code;
}
async function play(pages,pairs,firstSeat = 0) {
  for (const [index,pair] of pairs.entries()) {
    const seat=(firstSeat+index)%4;
    const page=pages[seat];
    const color=["red","blue","yellow","green"][seat];
    await root(page).locator(".seat.active[data-seat="+color+"]").waitFor();
    const [from,to]=pair.split("-");
    const started=performance.now();
    await piece(page,from).click();
    await piece(page,to).click();
    await root(page).locator('[data-move="'+pair+'"]').last().waitFor();
    timings.push(performance.now()-started);
  }
}
async function snapshot(page,code) {
  return page.evaluate(async ({endpoint,key,code})=>{
    const seat=JSON.parse(localStorage.getItem(key));
    if (seat?.code!==code) throw new Error("Lost or changed QA room");
    const response=await fetch(endpoint,{
      method:"POST",headers:{"Content-Type":"application/json",apikey:window.IChessFourPlayerOnlineConfig.publishableKey},
      body:JSON.stringify({op:"sync",token:seat.token,code})
    });
    if (!response.ok) throw new Error("QA room sync failed "+response.status);
    return response.json();
  },{endpoint:edge,key:ONLINE_SEAT_KEY,code});
}
async function ffaFinal({contexts,pages},code) {
  const [red,blue,yellow,green]=pages;
  const initial=await snapshot(red,code);
  const start=Date.now();
  await contexts[0].setOffline(true);
  console.log("FFA four deployed contexts have opened the QA game; waiting for Red's real 3+2 clock.");
  await root(blue).locator(".seat[data-seat=red]").filter({hasText:"Vua tự đi"}).waitFor({timeout:215000});
  const first=await snapshot(blue,code);
  assert.equal(first.match.id,initial.match.id);
  assert.equal(first.match.actions[4].timeout,0);
  assert.ok(first.match.actions[4].from && first.match.actions[4].to);
  assert.equal(first.match.remaining[0],0);
  await contexts[0].setOffline(false);
  await red.reload();
  await root(red).locator(".seat[data-seat=red]").filter({hasText:"Vua tự đi"}).waitFor();
  assert.equal((await snapshot(red,code)).seat,0);
  await red.screenshot({path:join(out,"screenshots","production-deployed-ffa-walking-king-1440x900.png")});

  await play(pages,["b10-d10","g13-g11","m5-k5"],1);
  await root(green).locator(".seat.active[data-seat=blue]").waitFor();
  const second=await snapshot(green,code);
  assert.equal(second.match.ply,9);
  assert.equal(second.match.actions[8].timeout,undefined);
  assert.ok(second.match.actions[8].from && second.match.actions[8].to);
  assert.equal(second.match.turn,1);
  console.log("FFA Red reconnected in the same seat and its king moved again. Waiting for Blue and Yellow's clocks.");
  await Promise.all([0,1,2].map(index=>contexts[index].setOffline(true)));
  await root(green).locator(".seat[data-seat=blue]").filter({hasText:"Vua tự đi"}).waitFor({timeout:215000});
  await root(green).locator("#fp-turn").filter({hasText:"Đã loại ba ghế"}).waitFor({timeout:215000});
  const terminal=await snapshot(green,code);
  assert.equal(terminal.match.id,initial.match.id);
  assert.equal(terminal.match.ply,11);
  assert.equal(terminal.match.result.reason,"lastStanding");
  assert.deepEqual(terminal.match.result.winners,[3]);

  await Promise.all([0,1,2].map(index=>contexts[index].setOffline(false)));
  await Promise.all(pages.map(page=>page.reload()));
  await Promise.all(pages.map(page=>root(page).locator("#fp-turn").filter({hasText:"Đã loại ba ghế"}).waitFor()));
  const resumed=await Promise.all(pages.map(page=>snapshot(page,code)));
  for (const [index,view] of resumed.entries()) {
    assert.equal(view.seat,index);
    assert.equal(view.revision,terminal.revision);
    assert.deepEqual(view.match,terminal.match);
  }
  await button(yellow,"copy").click();
  const copied=await yellow.evaluate(()=>navigator.clipboard.readText());
  const {game}=decodeRecord(copied);
  assert.deepEqual(game.state.result,terminal.match.result);
  assert.deepEqual(game.state.points,[0,0,0,60]);
  const ledger=game.state.ledger;
  assert.equal(new Set(ledger.map(entry=>entry.id)).size,ledger.length);
  assert.equal(new Set(ledger.map(entry=>entry.subject)).size,3);
  assert.ok(ledger.every(entry=>entry.reason==="remainingKing" && entry.seat===3 && entry.delta===20));
  assert.ok(game.frame(5).state.board.every(piece=>!piece || piece.seat!==0 || piece.kind==="k" || piece.dead));
  await yellow.screenshot({path:join(out,"screenshots","production-deployed-ffa-result-1024x768.png")});
  return {plies:game.ply,result:game.state.result.reason,points:game.state.points,
    ledger:ledger.map(({id,seat,delta,reason})=>({id,seat,delta,reason})),
    timeoutSeats:terminal.match.actions.filter(action=>action.timeout!==undefined).map(action=>action.timeout),
    automaticKingMoves:2,reconnectedSeats:resumed.map(view=>view.seat),sameTerminalRevision:true,
    wallSeconds:Math.round((Date.now()-start)/1000)};
}
async function waitSnapshot(page,code,predicate) {
  const until=Date.now()+23000;
  for (;;) {
    const state=await snapshot(page,code);
    if (predicate(state.match)) return state;
    if (Date.now()>=until) throw new Error("Production bot room did not converge");
    await new Promise(resolve=>setTimeout(resolve,350));
  }
}

function readQaMatch(code) {
  assert.match(code,/^\d{6}$/);
  const sql=`begin read only; select jsonb_array_length(room#>'{match,actions}') as ply, (room#>>'{match,state,turn}')::int as turn,
    (room#>>'{match,since}')::bigint as since, room#>>'{match,official,reason}' as official,
    room#>>'{match,state,result,reason}' as result, room#>'{match,state,points}' as points
    from four_player_internal.rooms where code='${code}' and room#>>'{match,serverBots}'='true'; commit`;
  const file=join(tmpdir(),"ichess-r3-query-"+process.pid+".sql");
  writeFileSync(file,sql);
  try {
    return JSON.parse(execFileSync(process.env.ICHESS_SUPABASE_CLI,["db","query","--remote=wbdegnlpcetjugkqaszn",
      "--yes","-o","json","--file",file],{encoding:"utf8",stdio:["ignore","pipe","pipe"]})).rows[0];
  } finally { unlinkSync(file); }
}

async function serverBotCanary(rules) {
  const {contexts:[ctx],pages:[page]}=await players(1);
  const code=await start([page],rules);
  assert.equal((await snapshot(page,code)).match.serverBots,true);
  const saved=await ctx.storageState();
  await play([page],[setup[0]]);
  await ctx.close();
  const closedAt=Date.now();
  assert.equal(browser.contexts().length,0);
  let state;
  for(let attempt=0;attempt<5;attempt++) {
    state=readQaMatch(code);
    if (state?.ply===4 && state.turn===0) break;
    await new Promise(resolve=>setTimeout(resolve,1800));
  }
  assert.equal(state.ply,4);
  assert.equal(state.turn,0);
  assert.equal(browser.contexts().length,0);
  const recon=await browser.newContext({storageState:saved,viewport:{width:1440,height:900},
    permissions:["clipboard-read","clipboard-write"]});
  if (staging) await recon.route(site+"**",stage);
  const viewer=await recon.newPage();
  await viewer.goto(site);
  await root(viewer).locator(".seat-clock").nth(3).waitFor();
  const resumed=await snapshot(viewer,code);
  assert.equal(resumed.seat,0);
  assert.equal(resumed.match.ply,4);
  await button(viewer,"copy").click();
  assert.equal(decodeRecord(await viewer.evaluate(()=>navigator.clipboard.readText())).game.ply,4);
  await viewer.screenshot({path:join(out,"screenshots","r3-"+mode+"-"+rules.toLowerCase()+".png")});
  await recon.close();
  const result={rules,committedPlies:state.ply,contextCountDuringRead:0,
    lastCommitAfterClose:state.since>closedAt,lastCommitMinusCloseMs:state.since-closedAt,reconnected:true};
  if (rules==="FFA" && mode==="deployed-r3") {
    console.log("Production QA FFA returned to Red. Waiting for the real clock with zero browser contexts.");
    let closed;
    for(let attempt=0;attempt<18;attempt++) {
      assert.equal(browser.contexts().length,0);
      closed=readQaMatch(code);
      if (closed?.official) break;
      await new Promise(resolve=>setTimeout(resolve,12000));
    }
    assert.equal(closed.official,"humans-eliminated");
    assert.equal(closed.ply,5);
    const witness=await browser.newContext({storageState:saved,viewport:{width:1024,height:768},
      permissions:["clipboard-read","clipboard-write"]});
    const view=await witness.newPage();
    await view.goto(site);
    await root(view).locator("#fp-conclusion").waitFor();
    await view.screenshot({path:join(out,"screenshots","r3-production-ffa-official.png")});
    await button(view,"watchBots").click();
    await root(view).locator("[data-review-ply]").nth(closed.ply).waitFor();
    await button(view,"copy").click();
    const experience=decodeRecord(await view.evaluate(()=>navigator.clipboard.readText()));
    assert.equal(experience.recordKind,"Exhibition");
    assert.ok(experience.game.ply>closed.ply);
    assert.deepEqual(experience.game.frame(closed.ply).state.points,closed.points);
    assert.deepEqual(readQaMatch(code),closed);
    await view.screenshot({path:join(out,"screenshots","r3-production-ffa-exhibition.png")});
    await witness.close();
    Object.assign(result,{official:closed.official,officialPly:closed.ply,officialPoints:closed.points,
      exhibitionPly:experience.game.ply,canonicalStayedFrozen:true});
  }
  return result;
}

try {
  const r3=mode.endsWith("-r3");
  const variants=r3 && process.argv[3] ? [process.argv[3]] : mode.startsWith("staged") || mode==="deployed-bots" || r3 ? ["FFA","Teams"] : mode==="deployed-final" ?
    [process.argv[3] ?? "FFA"] : ["FFA"];
  if (!variants.every(rules=>["FFA","Teams"].includes(rules))) throw new Error("Choose FFA or Teams");
  for (const rules of variants) {
    if (r3) {
      const result=await serverBotCanary(rules);
      console.log(JSON.stringify(result));
      results.push(result);
      continue;
    }
    const bots=mode.endsWith("-bots");
    const humans=bots ? (rules==="FFA"?1:2) : 4;
    const {contexts,pages}=await players(humans);
    let hold=bots&&rules==="Teams";
    if (hold) for (const context of contexts) await context.route("**/bot-worker.mjs",route=>hold?route.abort():route.continue());
    const code=await start(pages,rules);
    if (bots) {
      await play(pages,setup.slice(0,humans));
      let controllerHandoff=false;
      if (hold) {
        const initial=await waitSnapshot(pages[0],code,match=>Boolean(match?.botLease));
        const offline=initial.match.botLease.seat;
        await contexts[offline].setOffline(true);
        hold=false;
        await waitSnapshot(pages[1-offline],code,match=>match?.ply>=4);
        await contexts[offline].setOffline(false);
        await pages[offline].reload();
        await root(pages[offline]).locator(".seat-clock").first().waitFor();
        assert.equal((await snapshot(pages[offline],code)).seat,offline);
        controllerHandoff=true;
      }
      const canonical=await waitSnapshot(pages[0],code,match=>match?.ply>=4);
      assert.equal(canonical.match.ply,4);
      assert.equal(canonical.roster.filter(member=>member.type==="bot").length,4-humans);
      assert.ok(canonical.match.actions.every(move=>move.from && move.to && move.timeout===undefined));
      await root(pages[0]).locator("#fp-moves [data-move]").nth(3).waitFor();
      await button(pages[0],"copy").click();
      assert.deepEqual(decodeRecord(await pages[0].evaluate(()=>navigator.clipboard.readText())).game.exportState().moves,canonical.match.actions);
      const [replay]=await Promise.all([pages[0].waitForEvent("popup"),button(pages[0],"review").click()]);
      await replay.locator(".four-player-review .fp-tile").first().waitFor();
      await replay.close();
      await pages[0].screenshot({path:join(out,"screenshots","production-bots-"+rules.toLowerCase()+"-1440x900.png")});
      results.push({rules,contexts:humans,bots:4-humans,plies:canonical.match.ply,controllerHandoff,replay:true});
      await Promise.all(contexts.map(context=>context.close()));
      continue;
    }
    const pairs=rules==="Teams" ? historicalTeams.flatMap(round=>round.split(" ")) : setup;
    await play(pages,pairs);
    const terminal=mode==="deployed-final" && rules==="FFA" ? await ffaFinal({contexts,pages},code) : null;
    await pages[2].reload();
    await root(pages[2]).locator(".seat-clock").first().waitFor();
    await root(pages[2]).locator('[data-move="'+pairs.at(-1)+'"]').last().waitFor();
    await button(pages[2],"copy").click();
    const record=await pages[2].evaluate(()=>navigator.clipboard.readText());
    const decoded=decodeRecord(record);
    assert.equal(decoded.game.ply,terminal?.plies ?? pairs.length);
    if (rules==="Teams") assert.equal(decoded.game.state.result.reason,"checkmate");
    await pages[2].screenshot({path:join(out,"screenshots","production-"+mode+"-"+rules.toLowerCase()+"-1024x768.png")});
    const [review]=await Promise.all([pages[0].waitForEvent("popup"),button(pages[0],"review").click()]);
    if (staging) await review.waitForLoadState();
    await review.locator(".four-player-review .replay-board .fp-tile").first().waitFor();
    if (terminal) {
      await review.locator(".move-row--four").getByText("Hết giờ",{exact:false}).first().waitFor();
      await review.reload();
      await review.locator(".move-row--four").getByText("Hết giờ",{exact:false}).first().waitFor();
      await review.screenshot({path:join(out,"screenshots","production-deployed-ffa-replay-1440x900.png")});
    }
    await review.close();
    results.push({rules,contexts:4,plies:decoded.game.ply,result:decoded.game.state.result?.reason ?? "inProgress",f5:true,replay:true,...terminal});
    await Promise.all(contexts.map(context=>context.close()));
  }
  assert.ok(liveCalls>=(r3?6*variants.length:16));
  assert.equal(failedCalls,0);
  assert.deepEqual(errors,[]);
  timings.sort((a,b)=>a-b);
  const statistics={mode,edge,chrome:browser.version(),results,liveCalls,failedCalls,
    p95ActorMs:timings[Math.ceil(timings.length*.95)-1]};
  const file=mode==="deployed-final" || r3 && process.argv[3] ? mode+"-"+variants[0].toLowerCase() : mode;
  await writeFile(join(out,"production-"+file+".json"),JSON.stringify(statistics,null,2)+"\n");
  console.log(JSON.stringify(statistics));
} catch (error) {
  await writeFile(join(out,"production-"+mode+"-"+(process.argv[3] ?? "qa")+"-diagnostics.json"),JSON.stringify({mode,traffic,errors,failedCalls},null,2)+"\n");
  throw error;
} finally {
  await browser.close();
  if (staging) await new Promise(resolve=>staging.server.close(resolve));
}
