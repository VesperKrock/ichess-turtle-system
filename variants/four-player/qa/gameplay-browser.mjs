import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { serveGameplay } from "./serve-gameplay.mjs";
import { FourPlayerGame, legalMoves, seededRandom, squareName } from "../engine.mjs";
import { SESSION_KEY, REVIEW_KEY, defaultPlayers, decodeRecord } from "../record.mjs";

const modulePath=process.env.PLAYWRIGHT_MODULE;
const {chromium}=await import(modulePath ? pathToFileURL(modulePath).href : "playwright");
const {server,origin}=await serveGameplay();
const browser=await chromium.launch({channel:process.env.ICHESS_CHROME_CHANNEL ?? "chrome"});
const evidence=process.env.ICHESS_GAMEPLAY_ARTIFACTS ?? fileURLToPath(new URL("./gameplay/",import.meta.url));
const dir=path.join(evidence,"screenshots");
await mkdir(dir,{recursive:true});
const sub="/ichess-turtle-system/";
const qaUrl=origin+sub+"?4pc=1";
const failures=[];
const measurements=[];
const botTimes=[];

function listen(page) {
  page.on("pageerror",error=>failures.push(error.message));
}

async function client(options={}) {
  const context=await browser.newContext({viewport:{width:1440,height:900},
    permissions:["clipboard-read","clipboard-write"],...options});
  await context.route("**/*",route=>route.request().url().startsWith(origin+"/") ? route.continue() : route.abort());
  const page=await context.newPage();
  listen(page);
  page.setDefaultTimeout(8000);
  return page;
}

const game=page=>page.locator("#fourPlayerMount");
const tile=(page,name)=>game(page).locator('[data-square="' + name + '"]');
const button=(page,action)=>game(page).locator('button[data-action="' + action + '"]').first();
async function enter(page) {
  await page.goto(qaUrl);
  await page.locator("#board .square").first().waitFor();
  await page.selectOption("#chessTypeSelect","variants");
  await page.selectOption("#variantSelect","four-player");
  await page.click("#applySettingsButton");
  await tile(page,"h1").waitFor({state:"attached"});
}
async function snap(page,name) {
  const images=page.locator(".fp-piece img");
  await images.evaluateAll(nodes=>Promise.all(nodes.filter(node=>node.getClientRects().length).map(node=>node.decode())));
  await page.screenshot({path:path.join(dir,name+".png"),animations:"disabled"});
}
async function start(page,{rules="FFA",bots=[],names}={}) {
  const dialog=game(page).locator("#fp-setup");
  if (!await dialog.isVisible()) await button(page,"setup").click();
  await dialog.locator("#fp-setup-rules").selectOption(rules);
  for (let seat=0;seat<4;seat++) {
    await dialog.locator("#fp-type-"+seat).selectOption(bots.includes(seat)?"bot":"human");
    if (names) await dialog.locator("#fp-name-"+seat).fill(names[seat]);
  }
  await dialog.locator("button[type=submit]").click();
  await dialog.waitFor({state:"hidden"});
}
async function drag(page,from,to,buttonType="left") {
  const a=await tile(page,from).boundingBox(),b=await tile(page,to).boundingBox();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
  await page.mouse.down({button:buttonType});
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:7});
  await page.mouse.up({button:buttonType});
}
const clickMove=async(page,from,to)=>{await tile(page,from).click();await tile(page,to).click();};
const saved=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),SESSION_KEY);
async function awaitPly(page,ply) {
  await page.waitForFunction(([key,n])=>JSON.parse(localStorage.getItem(key))?.game?.ply===n,[SESSION_KEY,ply]);
}
async function openReplay(page,action) {
  const [review]=await Promise.all([page.context().waitForEvent("page"),action()]);
  listen(review);
  await review.locator("#replayBoard .fp-tile").first().waitFor();
  assert.equal(await review.locator("#replayBoard .fp-tile").count(),160);
  assert.match(review.url(),/\/replay\/\?variant=four-player$/);
  return review;
}

function samplePosition() {
  const random=seededRandom(20);
  const demo=new FourPlayerGame("FFA");
  while (!demo.state.result && demo.ply<210 && !demo.state.live.includes(false)) {
    const moves=legalMoves(demo.state);
    const takes=moves.filter(move=>move.captureAt!==undefined);
    const pool=takes.length && random()<.75 ? takes : moves;
    demo.play(pool[Math.floor(random()*pool.length)]);
  }
  return demo;
}

try {
  console.log("Chrome " + browser.version() + " | loopback game/replay QA");
  const page=await client();
  await page.goto(origin+sub);
  assert.equal(await page.locator('#variantSelect option[value="four-player"]').count(),0);
  await enter(page);
  await snap(page,"setup-1440x900");
  await start(page,{names:["Minh","An","Linh","Vy"]});
  assert.equal(await game(page).locator(".fp-tile").count(),160);
  assert.equal(await game(page).locator(".clock").count(),0);
  await tile(page,"h4").click({button:"right"});
  await drag(page,"h2","h4","right");
  assert.equal(await game(page).locator(".annotation-layer circle").count(),1);
  assert.equal(await game(page).locator(".annotation-layer line").count(),1);
  await button(page,"rotate").click();
  assert.equal(await game(page).locator(".annotation-layer circle").count(),1);
  assert.equal(await tile(page,"h1").evaluate(element=>element.style.gridArea),"8 / 1");
  for (let i=0;i<3;i++) await button(page,"rotate").click();
  await snap(page,"annotation-1440x900");
  await clickMove(page,"h2","h4");
  await awaitPly(page,1);
  assert.equal(await game(page).locator(".annotation-layer line").count(),0);
  await drag(page,"b7","d7");
  await awaitPly(page,2);
  await clickMove(page,"h13","h11");
  await clickMove(page,"m8","k8");
  await awaitPly(page,4);
  const before=await saved(page);
  await tile(page,"i5").click({button:"right"});
  await button(page,"focus").click();
  await page.reload();
  await tile(page,"h4").waitFor();
  assert.equal(await button(page,"focus").getAttribute("aria-pressed"),"true");
  assert.equal(await button(page,"review").isVisible(),false);
  assert.equal(await game(page).locator(".annotation-layer circle").count(),0);
  assert.deepEqual((await saved(page)).game,before.game);
  await button(page,"focus").click();
  await button(page,"undo").click();
  await awaitPly(page,3);
  assert.equal(await tile(page,"m8").getAttribute("data-piece"),"green:p");
  await button(page,"redo").click();
  await awaitPly(page,4);
  assert.deepEqual((await saved(page)).game,before.game);
  console.log("PASS local QA gate, 160 tiles, all-human moves from 4 directions, drag, annotation, flip, Undo/Redo, F5 and Focus");
  for (const key of ["classic","ocean","forest","rose","darkWood","iChessRed"]) {
    await game(page).locator("#fp-theme").selectOption(key);
    assert.equal(await game(page).locator("#fp-theme").inputValue(),key);
    assert.equal(new Set(await game(page).locator(".fp-board .fp-piece").evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).color))).size,4);
    await snap(page,"theme-"+key+"-1440x900");
  }
  await button(page,"language").click();
  assert.equal(await page.locator("html").getAttribute("lang"),"en");
  assert.match(await game(page).locator("#fp-heading").textContent(),/Four-Player Chess/);
  await snap(page,"english-light-1440x900");
  await button(page,"light").click();
  await snap(page,"english-dark-1440x900");
  await button(page,"language").click();

  await button(page,"copy").click();
  const text=await page.evaluate(()=>navigator.clipboard.readText());
  assert.deepEqual(decodeRecord(text).game.exportState(),before.game);
  const review=await openReplay(page,()=>button(page,"review").click());
  assert.equal(await review.locator("#notationInput").isVisible(),false);
  await review.click("#prevMoveButton");
  assert.match(await review.locator("#replayStatus").textContent(),/3\s*\/\s*4/);
  await review.click('[data-annotation="!?"]');
  await review.fill("#moveCommentInput","Kiểm tra biên bản bốn ghế.");
  await review.click("#copyWithCommentsButton");
  const annotated=await review.evaluate(()=>navigator.clipboard.readText());
  const parsed=decodeRecord(annotated);
  assert.equal(parsed.parsed[2].annotation,"!?");
  assert.equal(parsed.parsed[2].comment,"Kiểm tra biên bản bốn ghế.");
  await review.reload();
  await review.locator("#replayBoard .fp-tile").first().waitFor();
  assert.equal(await review.inputValue("#moveCommentInput"),"Kiểm tra biên bản bốn ghế.");
  await snap(review,"replay-4pc-1440x900");
  const paste=await page.context().newPage();
  await paste.goto(origin+sub+"replay/");
  await paste.fill("#notationInput",annotated);
  await paste.click("#loadGameButton");
  await paste.locator("#replayBoard .fp-tile").first().waitFor();
  await paste.click("#lastMoveButton");
  assert.match(await paste.locator("#replayStatus").textContent(),/4\s*\/\s*4/);
  if (!await paste.locator("#notationInput").isVisible()) await paste.click("#inputCollapseButton");
  await paste.fill("#notationInput","1. e4 e5");
  await paste.click("#loadGameButton");
  await paste.locator("#replayBoard > .square").first().waitFor();
  assert.equal(await paste.locator("#replayBoard > .square").count(),64);
  await paste.close();
  await review.close();
  console.log("PASS 4PC Copy -> Replay + navigation, grade/comments, F5, copy with notes and Standard Replay route");

  for (const [rules,bots,after] of [["FFA",[1],2],["Teams",[1,3],2],["Teams",[2,3],4],["FFA",[1,2,3],4]]) {
    await start(page,{rules,bots});
    await clickMove(page,"h2","h4");
    if (rules==="Teams" && bots.includes(2)) await clickMove(page,"b7","d7");
    await awaitPly(page,after);
    const ms=Number(await game(page).getAttribute("data-last-bot-ms"));
    const depth=Number(await game(page).getAttribute("data-last-bot-depth"));
    assert.ok(ms>0 && ms<1100 && depth>=1);
    botTimes.push({rules,humans:4-bots.length,elapsedMs:ms,depth});
    if (rules==="Teams") {
      if (!bots.includes(2)) await clickMove(page,"h13","h11");
      await awaitPly(page,4);
      assert.equal(await game(page).getAttribute("data-bot-fallbacks"),null);
      await snap(page,bots.includes(2) ? "teams-mixed-partners-1440x900" : "teams-bots-1440x900");
    }
  }
  await button(page,"undo").click();
  await awaitPly(page,3);
  await button(page,"resume").waitFor();
  await page.reload();
  await button(page,"resume").waitFor();
  assert.equal((await saved(page)).game.ply,3);
  await button(page,"redo").click();
  await awaitPly(page,4);
  await button(page,"history").click();
  assert.ok(await game(page).locator("#fp-history-list button").count()>=3);
  const archived=await openReplay(page,()=>game(page).locator("#fp-history-list button").first().click());
  await archived.close();
  await button(page,"closeHistory").click();
  console.log("PASS 1/2/3 Bot seats, real FFA and Teams Workers, and opening archived games in Replay");

  const legacySession = await readFile(new URL("../tests/fixtures/gameplay-v1-session.json",import.meta.url),"utf8");
  await page.evaluate(([key,raw])=>localStorage.setItem(key,raw),[SESSION_KEY,legacySession]);
  await page.reload();
  await awaitPly(page,3);
  await tile(page,"h1").waitFor();
  assert.equal(await tile(page,"h1").evaluate(element=>element.style.gridArea),"1 / 7");
  assert.equal(await game(page).locator('.seat[data-seat=red] .seat-name').textContent(),"Người Đỏ");
  await button(page,"redo").click();
  await awaitPly(page,4);
  const oldRecord = await readFile(new URL("../tests/fixtures/gameplay-v1-record.txt",import.meta.url),"utf8");
  const legacyReview = await page.context().newPage();
  await legacyReview.addInitScript(([key,text])=>{
    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key,JSON.stringify({text,ply:3,rotation:2,language:"vi"}));
  },[REVIEW_KEY,oldRecord]);
  await legacyReview.goto(origin+sub+"replay/?variant=four-player");
  await legacyReview.locator("#replayBoard .fp-tile").first().waitFor();
  assert.equal(await legacyReview.inputValue("#moveCommentInput"),"Ghi chú từ Gameplay\nGiữ dòng thứ hai.");
  assert.equal(await legacyReview.locator("#notationInput").isVisible(),false);
  await legacyReview.click("#inputCollapseButton");
  assert.match(await legacyReview.inputValue("#notationInput"),/\[RulesVersion "ichess-4pc-offline\/1"\]/);
  await legacyReview.reload();
  await legacyReview.locator("#replayBoard .fp-tile").first().waitFor();
  assert.equal(await legacyReview.inputValue("#moveCommentInput"),"Ghi chú từ Gameplay\nGiữ dòng thứ hai.");
  await legacyReview.close();
  console.log("PASS Gameplay ZIP v1 saved game, Undo/Redo, 4PC Replay notes and toggled technical notation survive F5");

  const demo=samplePosition();
  assert.ok(demo.history().some(frame=>frame.events.some(e=>e.kind==="capture")));
  await page.evaluate(([key,data])=>localStorage.setItem(key,JSON.stringify(data)),[SESSION_KEY,{
    id:"01234567-89ab-4def-8123-0123456789ab",rotation:0,players:defaultPlayers(),game:demo.exportState()
  }]);
  await page.reload();
  await game(page).locator(".fp-board img").first().waitFor();
  await snap(page,"ffa-captures-1440x900");
  assert.ok(demo.state.live.includes(false));
  assert.ok(await game(page).locator(".fp-board .dead").count()>0);
  await snap(page,"ffa-elimination-1440x900");
  await game(page).locator("#fp-theme").selectOption("classic");
  const initialStorage=await page.context().storageState();
  for (const [width,height] of [[1920,1080],[1440,900],[1366,768],[1280,720],[1024,768]]) {
    const viewport={width,height};
    const target=await client({viewport,storageState:initialStorage,
      ...(width===1024 ? {isMobile:true,hasTouch:true} : {})});
    await target.goto(qaUrl);
    const board=game(target).locator("#fp-board");
    await board.waitFor();
    const normal=await board.boundingBox();
    const documentSize=()=>target.evaluate(()=>({w:document.documentElement.scrollWidth,h:document.documentElement.scrollHeight}));
    assert.ok(normal.width>=500 && Math.abs(normal.height-normal.width)<2);
    const full=await documentSize();
    assert.ok(full.w<=width && full.h<=height+1,JSON.stringify(full));
    await snap(target,"gameplay-"+width+"x"+height);
    await button(target,"focus").click();
    const focus=await board.boundingBox();
    assert.ok(focus.width>normal.width);
    assert.ok((await documentSize()).h<=height+1);
    await snap(target,"focus-"+width+"x"+height);
    measurements.push({width,height,board:normal.width,focus:focus.width});
    if (width===1280 || width===1024) {
      await button(target,"focus").click();
      const view=await openReplay(target,()=>button(target,"review").click());
      const inputPanel=await view.locator("#inputPanel").boundingBox();
      const inputToggle=await view.locator("#inputCollapseButton").boundingBox();
      assert.ok(inputToggle.x+inputToggle.width<=inputPanel.x+inputPanel.width);
      await snap(view,"replay-4pc-"+width+"x"+height);
      await view.close();
    }
    if (width===1024) {
      const step=legalMoves(demo.state)[0];
      await tile(target,squareName(step.from)).tap();
      await tile(target,squareName(step.to)).tap();
      await awaitPly(target,demo.ply+1);
    }
    await target.context().close();
  }
  const mobile=await client({viewport:{width:390,height:844},isMobile:true,hasTouch:true,storageState:initialStorage});
  await mobile.goto(qaUrl);
  await game(mobile).locator(".mobile-gate").waitFor();
  assert.equal(await game(mobile).locator("#fp-board").isVisible(),false);
  assert.match(await game(mobile).locator(".mobile-gate p").textContent(),/laptop\/PC/);
  await snap(mobile,"mobile-390x844");
  await game(mobile).locator(".mobile-gate [data-action=switch]").click();
  await mobile.locator("body.four-player-chooser #chessTypeSelect").waitFor();
  await mobile.selectOption("#chessTypeSelect","standard");
  await mobile.click("#applySettingsButton");
  await mobile.locator("#board .square").first().waitFor();
  await mobile.context().close();
  await button(page,"switch").click();
  await page.locator("body.four-player-chooser #chessTypeSelect").waitFor();
  await page.selectOption("#chessTypeSelect","standard");
  await page.click("#applySettingsButton");
  await page.locator("#board .square").first().waitFor();
  await page.selectOption("#chessTypeSelect","variants");
  await page.selectOption("#variantSelect","twin-kings");
  await page.click("#applySettingsButton");
  const twin=page.locator("#twinKingsBoard");
  await twin.locator('[data-square="e2"]').click();
  await twin.locator('[data-square="e4"]').click();
  assert.equal(await twin.locator('[data-square="e4"]').getAttribute("data-piece"),"P");
  await page.selectOption("#variantSelect","four-player");
  await page.click("#applySettingsButton");
  await tile(page,"h1").waitFor();
  await button(page,"switch").click();
  await page.locator("body.four-player-chooser #chessTypeSelect").waitFor();
  await page.selectOption("#variantSelect","twin-kings");
  assert.equal(await twin.isVisible(),false);
  await page.click("#applySettingsButton");
  await twin.locator('[data-square="e4"]').waitFor();
  assert.equal(await twin.locator('[data-square="e4"]').getAttribute("data-piece"),"P");
  console.log("PASS switching Standard → Song Vương → 4PC → Song Vương preserves the ongoing Song Vương match");
  assert.deepEqual(failures,[]);
  await writeFile(path.join(evidence,"browser-metrics.json"),JSON.stringify({browser:browser.version(),measurements,botTimes},null,2));
  console.log("PASS six themes, four colors, localized/light controls, all approved viewports and scoped mobile gate");
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
