import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { serveGameplay } from "./serve-gameplay.mjs";
import { historicalTeams } from "../tests/rule-fixtures.mjs";
import { decodeRecord } from "../record.mjs";

const mode=process.argv[2];
if (!["staged","deployed"].includes(mode)) throw new Error("Choose staged or deployed Production QA explicitly");
const site="https://vesperkrock.github.io/ichess-turtle-system/";
const edge="https://wbdegnlpcetjugkqaszn.supabase.co/functions/v1/four-player-online";
const env=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await import(env ? pathToFileURL(env) : "playwright");
const out=process.env.ICHESS_ONLINE_ARTIFACTS ?? fileURLToPath(new URL("./online-evidence/",import.meta.url));
await mkdir(join(out,"screenshots"),{recursive:true});
const staging=mode==="staged" ? await serveGameplay() : null;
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
async function players() {
  const contexts=await Promise.all([0,1,2,3].map(i=>browser.newContext({viewport:i===2 ? {width:1024,height:768} :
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
  for (const [i,page] of guests.entries()) {
    await page.goto(site+"?4pcRoom="+code);
    await root(page).locator("#fp-online-name").fill("QA Seat "+(i+2));
    await table(page,"join").click();
    await root(page).locator("#fp-room-id").waitFor();
  }
  await root(owner).locator("#fp-room-roster li").filter({hasText:"QA Seat 4"}).waitFor();
  await Promise.all(pages.map(page=>table(page,"ready").click()));
  await Promise.all(pages.map(page=>root(page).locator(".seat-clock").first().waitFor()));
  assert.equal(await pop(owner).isVisible(),false);
}
async function play(pages,pairs) {
  for (const [index,pair] of pairs.entries()) {
    const seat=index%4;
    const page=pages[seat];
    const color=["red","blue","yellow","green"][seat];
    await root(page).locator(".seat.active[data-seat="+color+"]").waitFor();
    const [from,to]=pair.split("-");
    const started=performance.now();
    await piece(page,from).click();
    await piece(page,to).click();
    await root(page).locator("#fp-moves").getByText(pair,{exact:true}).last().waitFor();
    timings.push(performance.now()-started);
  }
}
try {
  for (const rules of (mode==="staged" ? ["FFA","Teams"] : ["FFA"])) {
    const {contexts,pages}=await players();
    await start(pages,rules);
    const pairs=rules==="Teams" ? historicalTeams.flatMap(round=>round.split(" ")) : setup;
    await play(pages,pairs);
    await pages[2].reload();
    await root(pages[2]).locator(".seat-clock").first().waitFor();
    await root(pages[2]).locator("#fp-moves").getByText(pairs.at(-1),{exact:true}).last().waitFor();
    await button(pages[2],"copy").click();
    const record=await pages[2].evaluate(()=>navigator.clipboard.readText());
    const decoded=decodeRecord(record);
    assert.equal(decoded.game.ply,pairs.length);
    if (rules==="Teams") assert.equal(decoded.game.state.result.reason,"checkmate");
    await pages[2].screenshot({path:join(out,"screenshots","production-"+mode+"-"+rules.toLowerCase()+"-1024x768.png")});
    const [review]=await Promise.all([pages[0].waitForEvent("popup"),button(pages[0],"review").click()]);
    if (staging) await review.waitForLoadState();
    await review.locator(".four-player-review .replay-board .fp-tile").first().waitFor();
    await review.close();
    results.push({rules,contexts:4,plies:decoded.game.ply,result:decoded.game.state.result?.reason ?? "inProgress",f5:true,replay:true});
    await Promise.all(contexts.map(context=>context.close()));
  }
  assert.ok(liveCalls>=16);
  assert.equal(failedCalls,0);
  assert.deepEqual(errors,[]);
  timings.sort((a,b)=>a-b);
  const statistics={mode,edge,chrome:browser.version(),results,liveCalls,failedCalls,
    p95ActorMs:timings[Math.ceil(timings.length*.95)-1]};
  await writeFile(join(out,"production-"+mode+".json"),JSON.stringify(statistics,null,2)+"\n");
  console.log(JSON.stringify(statistics));
} catch (error) {
  await writeFile(join(out,"production-"+mode+"-diagnostics.json"),JSON.stringify({mode,traffic,errors,failedCalls},null,2)+"\n");
  throw error;
} finally {
  await browser.close();
  if (staging) await new Promise(resolve=>staging.server.close(resolve));
}
