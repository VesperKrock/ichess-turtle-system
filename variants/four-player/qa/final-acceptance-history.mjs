import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { HISTORY_KEY, SESSION_KEY } from "../record.mjs";
import { serveGameplay } from "./serve-gameplay.mjs";

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE) : "playwright");
const {server,origin}=await serveGameplay();
const evidence=process.env.ICHESS_R3_EVIDENCE;
await mkdir(evidence,{recursive:true});
const browser=await chromium.launch({channel:"chrome"});
const url=origin+"/ichess-turtle-system/?4pc=1";
const errors=[];
const mainEntries=page=>page.evaluate(()=>{
  const key=Object.keys(localStorage).find(name=>/^ichess.*history/i.test(name) && !name.includes("Variants"));
  return key ? JSON.parse(localStorage.getItem(key)) : [];
});
const root=page=>page.locator("#fourPlayerMount");
const action=(page,name)=>root(page).locator('[data-action="'+name+'"]');
const state=(page,key)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const squares=(page,kind,name)=>page.locator(kind+' [data-square="'+name+'"]');
async function open(state) {
  const context=await browser.newContext({viewport:{width:1440,height:900},storageState:state});
  const page=await context.newPage();
  page.on("pageerror",error=>errors.push(error.message));
  page.setDefaultTimeout(8500);
  await page.goto(url);
  return page;
}
async function choose(page,variant) {
  await page.selectOption("#chessTypeSelect","variants");
  await page.selectOption("#variantSelect",variant);
  await page.click("#applySettingsButton");
}
async function move(page,board,from,to) {
  await squares(page,board,from).click();
  await squares(page,board,to).click();
}
async function blockPrivateWrites(page,pattern) {
  await page.evaluate(prefix=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if (key.startsWith(prefix)) throw new DOMException("QA storage full","QuotaExceededError");
      return write.call(this,key,value);
    };
    window.restoreQaStorage=()=>{Storage.prototype.setItem=write;};
  },pattern);
}
try {
  const standard=await open();
  await move(standard,"#board","e2","e4");
  await standard.click("#resetButton");
  await standard.click("#resetButton");
  const saved=await mainEntries(standard);
  assert.equal(saved.length,1);
  assert.equal(saved[0].reason,"unfinished");
  assert.match(saved[0].movesTextEn,/e4/);
  await standard.click("#gameHistoryButton");
  await standard.locator("#gameHistoryList").getByText("Chưa hoàn thành",{exact:false}).waitFor();
  await standard.screenshot({path:join(evidence,"standard-unfinished-history.png")});
  await standard.click("#gameHistoryCloseButton");
  await move(standard,"#board","d2","d4");
  await standard.selectOption("#modeSelect","turtle-newborn");
  await standard.click("#applySettingsButton");
  assert.equal((await mainEntries(standard)).length,2);
  await standard.selectOption("#modeSelect","turtle-3");
  await standard.click("#applySettingsButton");
  await move(standard,"#board","e2","e4");
  await standard.click("#resetButton");
  assert.ok((await mainEntries(standard)).some(entry=>entry.mode==="turtle-3" && entry.plyCount>=1));
  await standard.selectOption("#modeSelect","bee-2");
  await standard.click("#applySettingsButton");
  await move(standard,"#board","e2","e4");
  await standard.click("#resetButton");
  assert.ok((await mainEntries(standard)).some(entry=>entry.mode==="bee-2" && entry.plyCount>=1));
  await standard.selectOption("#modeSelect","local");
  await standard.click("#applySettingsButton");
  await move(standard,"#board","g2","g4");
  const mainKey=await standard.evaluate(()=>Object.keys(localStorage).find(name=>/^ichess.*history/i.test(name) && !name.includes("Variants")));
  await blockPrivateWrites(standard,mainKey);
  await standard.click("#resetButton");
  await standard.locator("#status").getByText("Không lưu được lịch sử",{exact:false}).waitFor();
  assert.equal(await squares(standard,"#board","g4").locator(".piece-image").count(),1);
  await standard.evaluate(()=>window.restoreQaStorage());
  await standard.waitForTimeout(300);
  await standard.reload();
  await squares(standard,"#board","g4").locator(".piece-image").waitFor();
  await standard.context().close();
  console.log("PASS Standard, Turtle and Bee archived before replacement. Failed History writes preserve the board.");

  const twin=await open();
  await choose(twin,"twin-kings");
  await move(twin,"#twinKingsBoard","e2","e4");
  await twin.click("#resetButton");
  await twin.locator("#twinKingsHistoryButton").click();
  const twinEntry=twin.locator("#twinKingsHistoryDialog [data-game-id]");
  assert.equal(await twinEntry.count(),1);
  assert.match(await twinEntry.textContent(),/Chưa hoàn thành/);
  await twin.context().close();
  console.log("PASS Twin Kings snapshots an unfinished game before restart.");

  let four=await open();
  await choose(four,"four-player");
  await root(four).locator("#fp-setup-form button[type=submit]").click();
  await root(four).locator('[data-square="h2"]').click();
  await root(four).locator('[data-square="h4"]').click();
  const first=await state(four,SESSION_KEY);
  assert.equal(first.game.ply,1);
  await action(four,"switch").first().click();
  await four.waitForFunction(() => document.querySelector("#chessTypeSelect").value === "standard");
  assert.equal(await four.locator("#variantField").isHidden(),true);
  await four.reload();
  assert.equal(await four.locator("#variantField").isHidden(),true);
  const archive=await state(four,HISTORY_KEY);
  assert.equal(archive.length,1);
  assert.equal(archive[0].id,first.id);
  assert.equal(archive[0].concluded,false);
  await choose(four,"four-player");
  await root(four).locator("#fp-board .fp-tile").first().waitFor();
  assert.equal((await state(four,SESSION_KEY)).id,first.id);
  await four.reload();
  await root(four).locator("#fp-board .fp-tile").first().waitFor();
  const storage=await four.context().storageState();
  await four.context().close();
  four=await open(storage);
  await root(four).locator("#fp-board .fp-tile").first().waitFor();
  assert.deepEqual((await state(four,SESSION_KEY)).game,first.game);
  await blockPrivateWrites(four,HISTORY_KEY);
  await action(four,"setup").click();
  await root(four).locator("#fp-setup-form button[type=submit]").click();
  await root(four).locator("#fp-setup-error").getByText("Không lưu được dữ liệu 4PC",{exact:false}).waitFor();
  assert.equal((await state(four,SESSION_KEY)).id,first.id);
  await four.evaluate(()=>window.restoreQaStorage());
  await root(four).locator("#fp-setup-form button[type=submit]").click();
  assert.notEqual((await state(four,SESSION_KEY)).id,first.id);
  assert.equal((await state(four,HISTORY_KEY)).length,1);
  await action(four,"history").click();
  await root(four).locator("#fp-history-list button").getByText("Chưa hoàn thành",{exact:false}).waitFor();
  await four.screenshot({path:join(evidence,"four-player-unfinished-history.png")});
  await four.context().close();
  assert.deepEqual(errors,[]);
  console.log("PASS 4PC exit, reopen, F5, tab close, reset, stable ID and a forced save failure.");
} finally {
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
