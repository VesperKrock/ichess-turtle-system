import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { defaultPlayers, SESSION_KEY, sessionData } from "../record.mjs";
import { FourPlayerGame } from "../engine.mjs";

const site="https://vesperkrock.github.io/ichess-turtle-system/";
const commit=process.argv[2];
if (!/^[a-f0-9]{40}$/.test(commit ?? "")) throw new Error("Pass the deployed Git SHA");
const out=process.env.ICHESS_ONLINE_ARTIFACTS ?? fileURLToPath(new URL("./online-evidence/",import.meta.url));
await mkdir(join(out,"screenshots"),{recursive:true});
const assets=[
  "index.html","script.js","style.css","board-annotations.js","replay/index.html","replay/replay.js","replay/replay.css",
  "variants/four-player/live.mjs","variants/four-player/live.css","variants/four-player/online/release-config.js",
  "variants/four-player/online/client.mjs","variants/four-player/online/controls.mjs","variants/four-player/engine.mjs",
  "variants/four-player/record.mjs","variants/four-player/layout.css","variants/four-player/presentation.css",
  "variants/four-player/presentation.mjs","variants/four-player/replay-adapter.mjs","variants/twin-kings/online/client.mjs",
  "online-supabase.js","bots/bee3-worker.js"
];
const hash=data=>createHash("sha256").update(data).digest("hex");
const assetChecks=await Promise.all(assets.map(async file=>{
  const response=await fetch(site+file+"?release="+commit);
  assert.equal(response.status,200,file);
  const sha256=hash(Buffer.from(await response.arrayBuffer()));
  const blob=execFileSync("git",["show",commit+":"+file],{encoding:null});
  assert.equal(sha256,hash(blob),file);
  return {file,sha256,status:response.status};
}));
const module=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await import(module ? pathToFileURL(module) : "playwright");
const browser=await chromium.launch({channel:process.env.ICHESS_CHROME_CHANNEL ?? "chrome"});
const errors=new Set(), optional=new Set();
const themes=["classic","ocean","forest","rose","darkWood","iChessRed"];
const root=page=>page.locator("#fourPlayerMount");
const board=page=>root(page).locator("#fp-board");
const action=(page,key)=>root(page).locator('button[data-action="'+key+'"]');
const tile=(page,square)=>board(page).locator('[data-square="'+square+'"]');
const screenshot=(page,label)=>page.screenshot({path:join(out,"screenshots",label+".png")});
const observe=page=>{
  page.on("pageerror",error=>errors.add(error.message));
  page.on("response",response=>{
    if (response.ok() || response.status()===304 || response.url().startsWith("data:")) return;
    const url=new URL(response.url());
    if (url.origin!==new URL(site).origin || response.status()<400) return;
    if (response.status()===404 && /\/(?:supabase-config\.js|favicon\.ico)$/.test(url.pathname)) optional.add(url.pathname);
    else errors.add(response.status()+" "+url.pathname);
  });
  page.on("console",message=>{
    if (message.type()!=="error") return;
    const source=message.location().url;
    if (/\/(?:supabase-config\.js|favicon\.ico)(?:\?|$)/.test(source)) return;
    errors.add(message.text());
  });
  return page;
};
const select=async(page,variant)=>{
  await page.selectOption("#chessTypeSelect","variants");
  await page.selectOption("#variantSelect",variant);
  await page.click("#applySettingsButton");
};
try {
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  const page=observe(await context.newPage());
  await page.goto(site);
  assert.equal(await page.locator("#appVersion").textContent(),"Phiên bản V3");
  await select(page,"four-player");
  await root(page).locator("#fp-type-1").selectOption("bot");
  await root(page).locator("#fp-setup-form button[type=submit]").click();
  assert.equal(await board(page).locator(".fp-tile").count(),160);
  assert.match(await root(page).locator(".app footer").textContent(),/Phiên bản V3/);
  await tile(page,"h4").click({button:"right"});
  assert.equal(await board(page).locator(".annotation-layer circle").count(),1);
  await action(page,"rotate").click();
  assert.equal(await board(page).locator(".annotation-layer circle").count(),1);
  await tile(page,"h2").click();
  await tile(page,"h4").click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key))?.game?.ply===2,SESSION_KEY);
  assert.equal(await board(page).locator(".annotation-layer circle").count(),0);
  assert.ok(Number(await root(page).getAttribute("data-last-bot-ms"))>0);
  assert.equal(await root(page).locator(".seat-clock").count(),0);
  for (const theme of themes) {
    await root(page).locator("#fp-theme").selectOption(theme);
    const identities=await board(page).locator(".fp-piece").evaluateAll(nodes=>new Set(nodes.map(node=>getComputedStyle(node).color)).size);
    assert.equal(identities,4,theme);
  }
  await action(page,"language").click();
  assert.equal(await page.locator("html").getAttribute("lang"),"en");
  assert.match(await root(page).locator("#fp-heading").textContent(),/Four-Player Chess/);
  const dark=await root(page).locator(".four-shell").evaluate(node=>!node.classList.contains("light"));
  await action(page,"light").click();
  assert.equal(await root(page).locator(".four-shell").evaluate(node=>node.classList.contains("light")),dark);
  const normal=(await board(page).boundingBox()).width;
  await action(page,"focus").click();
  assert.ok((await board(page).boundingBox()).width>normal);
  await page.reload();
  await tile(page,"h4").waitFor();
  assert.equal(await action(page,"focus").getAttribute("aria-pressed"),"true");
  await screenshot(page,"production-pages-focus-1440x900");
  await action(page,"focus").click();
  await action(page,"language").click();
  assert.equal(await page.locator("html").getAttribute("lang"),"vi");
  const [replay]=await Promise.all([context.waitForEvent("page"),action(page,"review").click()]);
  observe(replay);
  await replay.locator("#replayBoard .fp-tile").first().waitFor();
  assert.equal(await replay.locator("#replayBoard .fp-tile").count(),160);
  await replay.click("#prevMoveButton");
  assert.match(await replay.locator("#replayStatus").textContent(),/1\s*\/\s*2/);
  await replay.reload();
  await replay.locator("#replayBoard .fp-tile").first().waitFor();
  await replay.close();

  const storageState=await context.storageState();
  const tabletContext=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true,isMobile:true,storageState});
  const tablet=observe(await tabletContext.newPage());
  await tablet.goto(site);
  await tile(tablet,"h4").waitFor();
  const width=(await board(tablet).boundingBox()).width;
  assert.ok(width>=500);
  await tablet.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
    document.documentElement.scrollHeight<=innerHeight+1, null, {timeout:5000});
  await screenshot(tablet,"production-pages-local-1024x768");
  await tabletContext.close();

  const mobileContext=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,storageState});
  const mobile=observe(await mobileContext.newPage());
  await mobile.goto(site);
  await root(mobile).locator(".mobile-gate").waitFor();
  assert.match(await root(mobile).locator(".mobile-gate p").textContent(),/laptop\/PC/);
  assert.equal(await board(mobile).isVisible(),false);
  await screenshot(mobile,"production-pages-mobile-390x844");
  await root(mobile).locator(".mobile-gate [data-action=switch]").click();
  await mobile.locator("body.four-player-chooser #chessTypeSelect").waitFor();
  await mobile.selectOption("#chessTypeSelect","standard");
  await mobile.click("#applySettingsButton");
  await mobile.locator("#board .square").first().waitFor();
  await select(mobile,"twin-kings");
  await mobile.locator("#twinKingsBoard [data-square=e2]").waitFor();

  const ffa=new FourPlayerGame("FFA");
  const plies=[
    "i2-i4","b9-d9","f13-f11","m6-k6",{timeout:0,from:"h1",to:"i2"},
    "b10-d10","g13-g11","m5-k5","i2-i3",{timeout:1,from:"a8",to:"b9"},{timeout:2}
  ];
  for (const ply of plies) {
    if (typeof ply!=="string") assert.ok(ffa.timeout(ply));
    else {
      const [from,to]=ply.split("-");
      assert.ok(ffa.play({from,to}));
    }
  }
  assert.deepEqual(ffa.state.points,[0,0,0,60]);
  const terminal=observe(await browser.newPage({viewport:{width:1440,height:900}}));
  await terminal.addInitScript(({key,data})=>{
    localStorage.setItem(key,JSON.stringify(data));
    localStorage.setItem("ichessVariants.four-player.active.v1","1");
  },{key:SESSION_KEY,data:sessionData({id:crypto.randomUUID(),rotation:0,players:defaultPlayers(),game:ffa})});
  await terminal.goto(site);
  await root(terminal).locator("#fp-moves").getByText("Hết giờ",{exact:true}).waitFor();
  assert.doesNotMatch(await root(terminal).locator("#fp-moves").textContent(),/undefined/);
  await screenshot(terminal,"production-pages-timeout-label-fixture-1440x900");
  await action(terminal,"language").click();
  await root(terminal).locator("#fp-moves").getByText("Timeout",{exact:true}).waitFor();
  await terminal.close();
  assert.deepEqual([...errors],[]);
  const result={commit,chrome:browser.version(),footer:"Phiên bản V3",assetChecks,themes,
    tabletBoardWidth:width,localBot:true,annotation:true,focusF5:true,replayF5:true,languages:["vi","en"],
    timeoutLabelFixture:{plies:ffa.ply,noCoordinatesForLastTimeout:true,vi:"Hết giờ",en:"Timeout"},
    mobile:{fourPlayerRestricted:true,standardBoard:true,twinKingsBoard:true},
    consoleErrors:[...errors],optionalFilesFromBaseline:[...optional]};
  await writeFile(join(out,"pages-assets.json"),JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify({commit,assets:assets.length,themes:themes.length,tablet:width,errors:[...errors],optional:[...optional]}));
} catch (error) {
  await writeFile(join(out,"pages-assets-diagnostics.json"),JSON.stringify({commit,errors:[...errors],optional:[...optional]},null,2)+"\n");
  throw error;
} finally {
  await browser.close();
}
