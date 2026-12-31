import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { serveGameplay } from "./serve-gameplay.mjs";
import { onlinePg } from "./online-pg.mjs";
import { historicalTeams } from "../tests/rule-fixtures.mjs";
import { ONLINE_SEAT_KEY } from "../online/client.mjs";
import { decodeRecord } from "../record.mjs";

const playwright = process.env.PLAYWRIGHT_MODULE;
const {chromium} = await import(playwright ? pathToFileURL(playwright) : "playwright");
const out=process.env.ICHESS_ONLINE_ARTIFACTS ?? fileURLToPath(new URL("./online-evidence/",import.meta.url));
await mkdir(join(out,"screenshots"),{recursive:true});
const pg=await onlinePg();
const {server,origin}=await serveGameplay(0,pg.http);
const browser=await chromium.launch({channel:process.env.ICHESS_CHROME_CHANNEL ?? "chrome"});
const errors=[];
const timings=[];
const traffic=[];
const runs=[];
const site=origin+"/ichess-turtle-system/";
const api=origin+"/four-player-qa";
const mount=page=>page.locator("#fourPlayerMount");
const control=(page,action)=>mount(page).locator('[data-action="'+action+'"]');
const online=(page,action)=>mount(page).locator('button[data-online="'+action+'"]');
const tile=(page,name)=>mount(page).locator('[data-square="'+name+'"]');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const snap=(page,name)=>page.screenshot({path:join(out,"screenshots",name+".png")});
const readRoom=code=>pg.peek(code);
const expectRoom=async (code,predicate)=>{
  const until=Date.now()+22000;
  while (Date.now()<until) {
    const room=await readRoom(code);
    if (predicate(room?.room)) return room.room;
    await sleep(70);
  }
  throw new Error("Room convergence timed out");
};
const tokenFor=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).token,ONLINE_SEAT_KEY);
async function apiCall(token,params) {
  const response=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token,...params})});
  return {status:response.status,body:await response.json()};
}
async function move(pages,seat,pair,code,ply) {
  const page=pages[seat];
  await mount(page).locator(".seat.active[data-seat="+["red","blue","yellow","green"][seat]+"]").waitFor();
  const [from,to]=pair.split("-");
  const started=performance.now();
  await tile(page,from).click();
  await tile(page,to).click();
  await expectRoom(code,room=>room?.match?.state.ply>=ply);
  await mount(page).locator('[data-move="'+pair+'"]').last().waitFor();
  timings.push({seat,ply,actorMs:performance.now()-started});
}
async function waitText(page,text) {
  await mount(page).locator("#fp-turn").filter({hasText:text}).waitFor();
}
async function clients() {
  const contexts=await Promise.all([0,1,2,3].map(index=>browser.newContext({
    viewport:index===2 ? {width:1024,height:768} : {width:1440,height:900},
    permissions:["clipboard-read","clipboard-write"]
  })));
  const pages=await Promise.all(contexts.map(context=>context.newPage()));
  for (const page of pages) {
    page.on("pageerror",error=>errors.push(error.message));
    page.on("request",request=>{
      if (request.url()===api && request.postData()) traffic.push(request.postData());
    });
  }
  return {contexts,pages};
}
async function lobby(pages,rules) {
  const [owner,...guests]=pages;
  await owner.goto(site+"?4pc=1");
  await owner.selectOption("#chessTypeSelect","variants");
  await owner.selectOption("#variantSelect","four-player");
  await owner.click("#applySettingsButton");
  await control(owner,"cancelSetup").first().click();
  await control(owner,"online").click();
  await mount(owner).locator("#fp-online-name").fill("QA Red");
  await mount(owner).locator("#fp-online-rules").selectOption(rules);
  await mount(owner).locator("#fp-online-time").selectOption("3+2");
  await online(owner,"create").click();
  const line=mount(owner).locator("#fp-room-id");
  await line.waitFor();
  const code=(await line.textContent()).match(/4PC (\d{6})/)[1];
  await online(owner,"invite").click();
  await mount(owner).locator("#fp-online-error").filter({hasText:"Đã sao chép link."}).waitFor();
  const invite=await owner.evaluate(()=>navigator.clipboard.readText());
  assert.equal(new URL(invite).searchParams.get("4pcRoom"),code);
  assert.equal(new URL(invite).searchParams.has("room"),false);
  await online(owner,"ready").click();
  await expectRoom(code,room=>room?.seats[0]?.ready);
  assert.equal((await readRoom(code)).room.match,null);
  for (const [index,guest] of guests.entries()) {
    await guest.goto(invite);
    const input=mount(guest).locator("#fp-online-code");
    await input.waitFor();
    assert.equal(await input.inputValue(),code);
    if (index===0) {
      await input.fill("997711");
      await online(guest,"join").click();
      await mount(guest).locator("#fp-online-error").filter({hasText:"Không tìm thấy bàn 4PC"}).waitFor();
      await input.fill("4PC-"+code);
    }
    await mount(guest).locator("#fp-online-name").fill(["QA Blue","QA Yellow","QA Green"][index]);
    await online(guest,"join").click();
    await mount(guest).locator("#fp-room-id").waitFor();
  }
  await expectRoom(code,room=>room?.seats.every(Boolean));
  assert.equal((await readRoom(code)).room.match,null);
  await mount(owner).locator("#fp-room-roster li").filter({hasText:"QA Green"}).waitFor();
  await snap(owner,"lobby-"+rules.toLowerCase()+"-1440x900");
  await Promise.all(guests.map(guest=>online(guest,"ready").click()));
  const match=(await expectRoom(code,room=>room?.match)).match;
  await Promise.all(pages.map(page=>mount(page).locator(".seat-clock").first().waitFor()));
  for (const page of pages) {
    assert.equal(await mount(page).locator(".seat-clock").count(),4);
    assert.equal(await mount(page).locator("#fp-board [data-square]").count(),160);
  }
  return {code,match};
}
async function timeoutCurrent(code) {
  const row=await readRoom(code);
  const match=row.room.match;
  pg.advance(Math.max(0,match.since+match.remaining[match.state.turn]-row.now+1));
  return expectRoom(code,room=>room.match.state.ply>match.state.ply);
}
async function replay(page,kind,match) {
  await control(page,"copy").click();
  const text=await page.evaluate(()=>navigator.clipboard.readText());
  const decoded=decodeRecord(text);
  assert.deepEqual(decoded.game.state.result,match.state.result);
  assert.deepEqual(decoded.game.state.points,match.state.points);
  const popupPromise=page.waitForEvent("popup");
  await control(page,"review").click();
  const popup=await popupPromise;
  await popup.locator(".four-player-review .replay-board .fp-tile").first().waitFor();
  assert.equal(await popup.locator(".replay-board .fp-tile").count(),160);
  if (kind==="FFA") assert.ok(await popup.locator(".move-row--four").getByText("Hết giờ",{exact:false}).count());
  await snap(popup,"replay-"+kind.toLowerCase()+"-1440x900");
  await popup.reload();
  await popup.locator(".four-player-review .replay-board .fp-tile").first().waitFor();
  await popup.close();
}
try {
  const ffa=await clients();
  const {pages,contexts}=ffa;
  const {code,match}=await lobby(pages,"FFA");
  const setup=["i2-i4","b9-d9","f13-f11","m6-k6"];
  for (const [seat,pair] of setup.entries()) await move(pages,seat,pair,code,seat+1);
  for (const [index,page] of pages.entries()) {
    await page.reload();
    await mount(page).locator(".seat-clock").first().waitFor();
    await waitText(page,"Lượt Đỏ");
    assert.equal((await apiCall(await tokenFor(page),{op:"sync",code})).body.seat,index);
  }
  await snap(pages[0],"ffa-active-1440x900");
  await snap(pages[2],"ffa-active-tablet-1024x768");
  const marked=tile(pages[0],"e4");
  await marked.click({button:"right"});
  assert.ok(await mount(pages[0]).locator(".board-annotations circle").count() ||
    await mount(pages[0]).locator("svg circle").count());
  assert.equal(await mount(pages[2]).locator("svg circle").count(),0);
  const before=await readRoom(code);
  await contexts[0].setOffline(true);
  await pages[0].waitForTimeout(1500);
  const afterDeadline=await timeoutCurrent(code);
  assert.equal(afterDeadline.match.actions[4].timeout,0);
  assert.ok(afterDeadline.match.actions[4].from);
  assert.ok(afterDeadline.match.state.walking[0]);
  assert.ok(afterDeadline.match.state.board.filter(piece=>piece?.seat===0 && piece.kind!=="k").every(piece=>piece.dead));
  assert.ok(afterDeadline.match.since>=before.room.match.since);
  await contexts[0].setOffline(false);
  await pages[0].reload();
  await mount(pages[0]).locator(".seat-clock").first().waitFor();
  await mount(pages[0]).locator(".seat[data-seat=red]").filter({hasText:"Vua tự đi"}).waitFor();
  await snap(pages[0],"ffa-timeout-king-1440x900");
  for (const [index,pair] of ["b10-d10","g13-g11","m5-k5"].entries()) await move(pages,index+1,pair,code,index+6);
  const again=await expectRoom(code,room=>room.match.state.ply===9);
  assert.equal(again.match.state.walking[0],true);
  assert.equal(again.match.actions[8].timeout,undefined);
  assert.ok(again.match.actions[8].from);
  assert.equal(again.match.state.turn,1);
  await timeoutCurrent(code);
  const ended=(await timeoutCurrent(code)).match;
  assert.equal(ended.state.result.reason,"lastStanding");
  assert.ok(ended.state.ledger.some(entry=>entry.reason==="remainingKing"));
  const state=await readRoom(code);
  assert.equal(state.room.match.id,match.id);
  for (const [index,page] of pages.entries()) {
    await page.reload();
    await waitText(page,"Thắng");
    assert.equal((await apiCall(await tokenFor(page),{op:"sync",code})).body.seat,index);
  }
  assert.equal(await mount(pages[2]).locator("#fp-moves").getByText("Hết giờ",{exact:true}).count(),1);
  assert.doesNotMatch(await mount(pages[2]).locator("#fp-moves").textContent(),/undefined/);
  await replay(pages[0],"FFA",ended);
  const stale = await apiCall(await tokenFor(pages[0]),{op:"move",code,revision:state.revision-1,matchId:match.id,
    id:crypto.randomUUID(),move:{from:"i2",to:"i3"}});
  assert.equal(stale.body.error,"stale");
  for (const [index,page] of pages.entries()) {
    await control(page,"online").click();
    if (index>0) await mount(page).locator("#fp-room-roster li").filter({hasText:"Sẵn sàng"}).first().waitFor();
    await online(page,"rematch").click();
    if (index<3) await expectRoom(code,room=>room.seats[index].rematch);
  }
  const rematch=await expectRoom(code,room=>room.match.id!==match.id);
  assert.equal(rematch.match.state.ply,0);
  assert.deepEqual(rematch.seats.map(x=>x.name),["QA Red","QA Blue","QA Yellow","QA Green"]);
  pages[1].once("dialog",dialog=>dialog.accept());
  await control(pages[1],"switch").first().click();
  await pages[1].waitForFunction(() => document.querySelector("#chessTypeSelect").value === "standard");
  assert.equal(await pages[1].locator("#board").isVisible(),true);
  assert.equal(new URL(pages[1].url()).searchParams.has("4pcRoom"),false);
  runs.push({rules:"FFA",moves:ended.state.ply,result:ended.state.result,points:ended.state.points,rematch:true,contexts:4});
  await Promise.all(contexts.map(context=>context.close()));
  pg.resetClock();

  const teams=await clients();
  const teamRoom=await lobby(teams.pages,"Teams");
  const allMoves=historicalTeams.flatMap(round=>round.split(" "));
  for (const [index,pair] of allMoves.entries()) await move(teams.pages,index%4,pair,teamRoom.code,index+1);
  const endedTeams=(await expectRoom(teamRoom.code,room=>room.match?.state.result)).match;
  assert.equal(endedTeams.state.result.reason,"checkmate");
  assert.deepEqual(endedTeams.state.result.winners,[1,3]);
  assert.ok(endedTeams.actions.length===28);
  await waitText(teams.pages[0],"Chiếu bí");
  await snap(teams.pages[0],"teams-checkmate-1440x900");
  await replay(teams.pages[0],"Teams",endedTeams);
  runs.push({rules:"Teams",moves:endedTeams.state.ply,result:endedTeams.state.result,contexts:4});
  await Promise.all(teams.contexts.map(context=>context.close()));
  assert.deepEqual(errors,[]);
  assert.ok(traffic.length>0 && traffic.every(body=>!/"(?:theme|annotation|rotation|boardTheme)":/.test(body)));
  const elapsed=timings.map(row=>row.actorMs).sort((a,b)=>a-b);
  console.log("PASS FFA walking king, final standings, reconnect on four seats, Replay and rematch");
  console.log("PASS Teams completed historical checkmate through the four browser boards");
  console.log("PASS theme/annotation stay on device; no window errors");
  await writeFile(join(out,"online-browser.json"),JSON.stringify({chrome:browser.version(),runs,db:pg.stats,
    httpSentBytes:traffic.reduce((n,body)=>n+Buffer.byteLength(body),0),
    actorP50:elapsed[Math.ceil(elapsed.length*.5)-1],actorP95:elapsed[Math.ceil(elapsed.length*.95)-1],timings,errors},null,2)+"\n");
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
  await pg.close();
}
