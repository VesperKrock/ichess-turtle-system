import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ONLINE_SEAT_KEY } from "../online/client.mjs";
import { decodeRecord, defaultPlayers, sessionData, SESSION_KEY } from "../record.mjs";
import { FourPlayerGame, legalMoves, seededRandom, squareName } from "../engine.mjs";
import { onlinePg } from "./online-pg.mjs";
import { serveGameplay } from "./serve-gameplay.mjs";

const env=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await import(env ? pathToFileURL(env) : "playwright");
const folder=process.env.ICHESS_POLISH_ARTIFACTS ?? fileURLToPath(new URL("./polish-evidence/",import.meta.url));
await mkdir(join(folder,"screenshots"),{recursive:true});
const pg=await onlinePg({allowBots:true});
const {origin,server}=await serveGameplay(0,pg.http);
const browser=await chromium.launch({channel:process.env.ICHESS_CHROME_CHANNEL??"chrome"});
const site=origin+"/ichess-turtle-system/";
const errors=[];
const scans=[];
const suites=[];
const root=page=>page.locator("#fourPlayerMount");
const tile=(page,name)=>root(page).locator('[data-square="'+name+'"]');
const action=(page,key)=>root(page).locator('[data-action="'+key+'"]').first();
const button=(page,key)=>root(page).locator('[data-online="'+key+'"]');
const modal=page=>root(page).locator("#fp-online-dialog");
const shot=(page,file)=>page.screenshot({path:join(folder,"screenshots",file+".png")});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function open(viewport={width:1440,height:900}, touch=false,storageState) {
  const context=await browser.newContext({viewport,permissions:["clipboard-read","clipboard-write"],hasTouch:touch,isMobile:touch,storageState});
  const page=await context.newPage();
  page.on("pageerror",error=>errors.push(error.message));
  return {context,page};
}
async function choose(page,variant="four-player") {
  await page.selectOption("#chessTypeSelect","variants");
  await page.selectOption("#variantSelect",variant);
  await page.click("#applySettingsButton");
}
async function enter(page) {
  await page.goto(site+"?4pc=1");
  await choose(page);
  await root(page).locator("#fp-setup-form").waitFor();
}
async function point(page,name) {
  const bounds=await tile(page,name).boundingBox();
  return [bounds.x+bounds.width/2,bounds.y+bounds.height/2];
}
const localPly=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).game.ply,SESSION_KEY);
async function readRecord(page) {
  await action(page,"copy").click();
  const text=await page.evaluate(()=>navigator.clipboard.readText());
  return {text,...decodeRecord(text)};
}
async function showReplay(page) {
  const [review]=await Promise.all([page.waitForEvent("popup"),action(page,"review").click()]);
  await review.locator(".four-player-review .fp-tile").first().waitFor();
  return review;
}
async function local() {
  const {context,page}=await open();
  await enter(page);
  await root(page).locator("#fp-name-0").fill("QA Red");
  await root(page).locator("#fp-setup-form button[type=submit]").click();
  assert.match(await root(page).locator("#fp-turn").textContent(),/^Lượt Đỏ · Vòng 1/);
  const start=await point(page,"h2"),end=await point(page,"h4");
  const icon=await tile(page,"h2").locator(".fp-piece").boundingBox();
  await page.mouse.move(...start);
  await page.mouse.down();
  await page.mouse.move(...end,{steps:9});
  const ghost=root(page).locator(".floating");
  await ghost.waitFor();
  assert.equal((await ghost.boundingBox()).width,icon.width);
  await page.mouse.down({button:"right"});
  await ghost.waitFor({state:"detached"});
  await page.mouse.up({button:"right"});
  await page.mouse.up();
  assert.equal(await localPly(page),0);
  assert.equal(await root(page).locator(".annotation-layer circle,.annotation-layer line").count(),0);
  await tile(page,"h2").click();
  await tile(page,"h4").click({button:"right"});
  assert.equal(await root(page).locator(".fp-selected,.annotation-layer circle").count(),0);
  await tile(page,"h4").click({button:"right"});
  assert.equal(await root(page).locator(".annotation-layer circle").count(),1);
  await page.mouse.move(...start);await page.mouse.down({button:"right"});await page.mouse.move(...end,{steps:6});await page.mouse.up({button:"right"});
  assert.equal(await root(page).locator(".annotation-layer line").count(),1);
  await action(page,"rotate").click();
  assert.equal(await root(page).locator(".annotation-layer line").count(),1);
  const rotated=await point(page,"h2");
  const board=await root(page).locator("#fp-board").boundingBox();
  await page.mouse.move(...rotated);await page.mouse.down();
  await page.mouse.move(board.x+10,board.y+10,{steps:4});await page.mouse.up();
  assert.equal(await localPly(page),0);
  await page.mouse.move(...rotated);await page.mouse.down();
  await page.mouse.move(...await point(page,"h4"),{steps:7});await page.mouse.up();
  assert.equal(await localPly(page),1);
  assert.equal(await ghost.count(),0);
  assert.equal(await tile(page,"h4").getAttribute("data-piece"),"red:p");
  let record=await readRecord(page);
  assert.match(record.text,/1\. Đ:h4 L:-- V:-- X:--/);
  await action(page,"language").click();
  record=await readRecord(page);
  assert.match(record.text,/1\. R:h4 B:-- Y:-- G:--/);
  const replay=await showReplay(page);
  await replay.locator('[data-annotation="!?"]').click();
  await replay.fill("#moveCommentInput","Polish QA");
  await replay.reload();
  await replay.locator(".four-player-review .fp-tile").first().waitFor();
  assert.equal(await replay.inputValue("#moveCommentInput"),"Polish QA");
  await replay.close();
  await action(page,"language").click();
  await action(page,"online").click();
  await shot(page,"after-modal-create-1440");
  await button(page,"joinTab").click();
  assert.ok(await root(page).locator("#fp-online-code").isVisible());
  assert.equal(await root(page).locator("#fp-online-time").isVisible(),false);
  await button(page,"close").click();
  await shot(page,"after-game-1440");
  const storage=await context.storageState();
  for (const viewport of [{width:1440,height:900},{width:1024,height:768}]) {
    const width=viewport.width;
    const next=await open(viewport,width===1024,storage);
    await next.page.goto(site+"?4pc=1");
    await tile(next.page,"h4").waitFor();
    const field=root(next.page).locator("#fp-board");
    const normal=(await field.boundingBox()).width;
    if (width===1024) {
      await tile(next.page,"b7").tap();await tile(next.page,"d7").tap();
      assert.equal(await localPly(next.page),2);
    }
    await action(next.page,"focus").click();
    assert.ok(await next.page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+1 &&
      document.documentElement.scrollWidth<=innerWidth+1));
    const focus=(await field.boundingBox()).width;
    assert.ok(focus>normal);
    await next.page.reload();
    await tile(next.page,"h4").waitFor();
    assert.equal(await action(next.page,"focus").getAttribute("aria-pressed"),"true");
    await shot(next.page,"after-focus-"+width);
    await action(next.page,"focus").click();
    assert.ok(Math.abs((await field.boundingBox()).width-normal)<1);
    scans.push({width,normal,focus});
    await next.context.close();
  }
  const mobile=await open({width:390,height:844},true,storage);
  await mobile.page.goto(site+"?4pc=1");
  await root(mobile.page).locator(".mobile-gate").waitFor();
  await root(mobile.page).locator(".mobile-gate [data-action=switch]").click();
  await mobile.page.locator("body.four-player-chooser #chessTypeSelect").waitFor();
  assert.equal(await mobile.page.locator("#board").isVisible(),false);
  await shot(mobile.page,"after-choose-mobile");
  await mobile.page.selectOption("#chessTypeSelect","standard");
  await mobile.page.click("#applySettingsButton");
  await mobile.page.locator("#board .square").first().waitFor();
  await choose(mobile.page,"twin-kings");
  await mobile.page.locator("#twinKingsBoard [data-square=e2]").waitFor();
  await mobile.context.close();

  for (const theme of ["classic","ocean","forest","rose","darkWood","iChessRed"]) {
    await root(page).locator("#fp-theme").selectOption(theme);
    await page.evaluate(async()=>{
      const {createState}=await import("./variants/four-player/engine.mjs");
      const {renderCrossBoard}=await import("./variants/four-player/presentation.mjs?v=4pc-polish");
      const state=createState("FFA",{pieces:{h1:"rk",a8:"bk",g14:"yk",n7:"gk",f4:"rq~",h6:"bq~",h9:"yq~",l10:"gq~",f11:"rq"}});
      const board=document.querySelector("#fourPlayerMount").shadowRoot.querySelector("#fp-board");
      renderCrossBoard(board,state,{rotation:1,language:"vi"});
    });
    assert.equal(await root(page).locator(".fp-one-point").count(),4);
    assert.equal(await root(page).locator('.fp-tile[aria-label*="Hậu phong cấp (1 điểm)"]').count(),4);
    assert.equal(await tile(page,"f11").locator(".fp-one-point").count(),0);
    assert.equal(await root(page).locator(".fp-one-point").evaluateAll(nodes=>nodes.filter(n=>n.getBoundingClientRect().width>7).length),4);
    if (theme==="classic" || theme==="iChessRed") await shot(page,"after-promoted-"+theme+"-1440");
  }
  const demo=new FourPlayerGame("FFA"), rng=seededRandom(1);
  let caught;
  while (!demo.state.result && demo.ply<125 && !caught) {
    const state=demo.state;
    const ranked=legalMoves(state).map(move=>({move,value:(move.promotion?30:0)+
      (state.board[move.captureAt]?.promoted?60:move.captureAt!==undefined?3:0)+
      (state.board[move.from].kind==="p"?4:0)+rng()*8})).sort((a,b)=>b.value-a.value);
    const frame=demo.play(ranked[0].move);
    if (frame.events.some(event=>event.kind==="capture"&&event.piece.promoted)) caught=frame;
  }
  assert.ok(caught.events.some(event=>event.reason==="capture"&&event.delta===1));
  assert.ok(demo.undo());
  await page.evaluate(({key,data})=>localStorage.setItem(key,JSON.stringify(data)),{
    key:SESSION_KEY,data:sessionData({id:crypto.randomUUID(),rotation:1,players:defaultPlayers(),game:demo})
  });
  await page.reload();
  await tile(page,squareName(caught.to)).locator(".fp-one-point").waitFor();
  const promotionReview=await showReplay(page);
  assert.ok(await promotionReview.locator(".fp-one-point").count());
  await promotionReview.close();
  await action(page,"redo").click();
  const marker=root(page).locator(".captures .fp-one-point");
  await marker.first().waitFor();
  const card=marker.first().locator("xpath=ancestor::article");
  const points=await card.locator(".seat-points").boundingBox();
  const captured=await card.locator(".captures").boundingBox();
  assert.ok(captured.y>=points.y+points.height);
  await shot(page,"after-promoted-capture-1440");
  await context.close();
}

async function observeRoom(code,predicate,timeout=20000) {
  const until=Date.now()+timeout;
  for (;;) {
    const row=await pg.peek(code);
    if (row && predicate(row.room)) return row.room;
    if (Date.now()>=until) throw new Error("QA room did not converge");
    await sleep(80);
  }
}
async function online(rules,humans,handoff=false) {
  const peers=await Promise.all(Array.from({length:humans},()=>open()));
  const host=peers[0].page;
  let hold=handoff;
  try {
    if (handoff) for (const {context} of peers) {
      await context.route("**/bot-worker.mjs",route=>hold ? route.abort() : route.continue());
    }
    await enter(host);
    await action(host,"cancelSetup").click();
    await action(host,"online").click();
    await root(host).locator("#fp-online-rules").selectOption(rules);
    await root(host).locator("#fp-online-time").selectOption("3+2");
    await button(host,"create").click();
    await root(host).locator("#fp-room-id").waitFor();
    const code=(await root(host).locator("#fp-room-id").textContent()).match(/4PC (\d{6})/)[1];
    for (const {page} of peers.slice(1)) {
      await page.goto(site+"?4pcRoom="+code);
      await root(page).locator("#fp-online-code").fill(site+"?4pcRoom="+code);
      await button(page,"join").click();
      await root(page).locator("#fp-room-id").waitFor();
    }
    await observeRoom(code,room=>room.seats.filter(Boolean).length===humans);
    for(let seat=humans;seat<4;seat++) {
      const slot=root(host).locator('[data-bot-seat="'+seat+'"]');
      await slot.click();
      await observeRoom(code,room=>room.seats[seat]?.type==="bot");
      if(seat===humans) {
        await slot.filter({hasText:"Bỏ Bot"}).click();
        await observeRoom(code,room=>room.seats[seat]===null);
        await slot.click();
        await observeRoom(code,room=>room.seats[seat]?.type==="bot");
      }
    }
    if (humans===1&&rules==="FFA") await shot(host,"after-room-three-bots");
    await Promise.all(peers.map(({page})=>button(page,"ready").click()));
    await observeRoom(code,room=>Boolean(room.match));
    const paired=await observeRoom(code,room=>room.match?.state.ply===0);
    await Promise.all(peers.map(({page})=>root(page).locator(".seat-clock").first().waitFor()));
    if (humans>1) {
      const blue=peers[1].page;
      assert.equal(await tile(blue,"a8").evaluate(e=>e.style.gridArea),"14 / 7");
      await action(blue,"rotate").click();
      const manual=await tile(blue,"a8").evaluate(e=>e.style.gridArea);
      await blue.reload();
      await root(blue).locator(".seat-clock").first().waitFor();
      assert.equal(await tile(blue,"a8").evaluate(e=>e.style.gridArea),manual);
    }
    const coordinates=[["i2","i4"],["b9","d9"],["f13","f11"],["m6","k6"]];
    for (const [seat,{page}] of peers.entries()) {
      const [from,to]=coordinates[seat];
      const active=await observeRoom(code,room=>room.match.state.turn===seat);
      await root(page).locator(".seat.active[data-seat="+["red","blue","yellow","green"][seat]+"]").waitFor();
      const started=performance.now();
      await tile(page,from).click();await tile(page,to).click();
      await observeRoom(code,room=>room.match.state.ply>active.match.state.ply);
      scans.push({kind:"ack",rules,humans,ms:Math.round(performance.now()-started)});
    }
    let handoffSeats;
    if (handoff) {
      const claimed=await observeRoom(code,room=>Boolean(room.match.botLease));
      const old=claimed.match.botLease.seat;
      await peers[old].context.setOffline(true);
      hold=false;
      pg.advance(5050);
      const next=await observeRoom(code,room=>room.match.state.ply>=humans+1);
      handoffSeats=[old,1-old];
      assert.ok(next.match.actions[humans].from);
      await peers[old].context.setOffline(false);
      await peers[old].page.reload();
      await root(peers[old].page).locator(".seat-clock").first().waitFor();
      const seat=await peers[old].page.evaluate(key=>JSON.parse(localStorage.getItem(key)).code,ONLINE_SEAT_KEY);
      assert.equal(seat,code);
    }
    const progressed=await observeRoom(code,room=>room.match.state.ply>=4);
    assert.equal(progressed.match.actions.length,4);
    assert.equal(await root(host).locator(".seat-clock").count(),4);
    if (humans===1&&rules==="FFA" || handoff) await shot(host,"after-online-"+rules.toLowerCase()+"-"+humans+"h");
    if (handoff) {
      pg.advance(740000);
      const ended=await observeRoom(code,room=>room.match.state.result);
      await root(host).locator("#fp-turn").filter({hasText:"Hết giờ"}).waitFor();
      const copied=await readRecord(host);
      assert.deepEqual(copied.game.state,ended.match.state);
      const review=await showReplay(host);
      await review.close();
      for (const {page} of peers) {
        await root(page).locator("#fp-turn").filter({hasText:"Hết giờ"}).waitFor();
        await action(page,"online").click();
      }
      await Promise.all(peers.map(({page})=>button(page,"rematch").click()));
      const next=await observeRoom(code,room=>room.match.id!==paired.match.id);
      assert.equal(next.match.state.ply,0);
      assert.equal(next.seats.filter(s=>s.type==="bot").length,4-humans);
    }
    suites.push({rules,humans,bots:4-humans,firstRoundPlies:progressed.match.actions.length,handoff:handoffSeats});
    console.log("PASS "+rules+" "+humans+" human + "+(4-humans)+" Worker bot"+(handoff?" with handoff, timeout, Replay and rematch":""));
  } finally {
    await Promise.all(peers.map(({context})=>context.close()));
    pg.resetClock();
  }
}
try {
  if (process.argv[2]!=="bot") await local();
  if (process.argv[2]!=="ux") {
    for (const rules of ["FFA","Teams"]) for (const humans of [4,3,2,1]) await online(rules,humans,rules==="Teams"&&humans===2);
  }
  assert.deepEqual(errors,[]);
  await writeFile(join(folder,"polish-browser.json"),JSON.stringify({chrome:browser.version(),scans,suites,db:pg.stats},null,2)+"\n");
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
  await pg.close();
}
