import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { POLYGONS } from "../three-player/geometry.mjs";
import { playMove } from "../three-player/engine.mjs";
import { managedAPI, readRoom } from "../three-player/qa/managed-room.mjs";

if (!process.argv.includes("--pages")) throw new Error("Pass --pages to run the release smoke on Production");
const { chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE ?
  pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const site = "https://vesperkrock.github.io/ichess-turtle-system/";
const browser = await chromium.launch({ channel:"chrome" });
const errors = [];
const cases = [];
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const board = page => page.locator(".three-player-viewport");
const cell = (page,id) => page.locator('[data-cell="' + id + '"]');
const lobby = page => page.locator(".three-player-online-dialog");
const dialog = page => page.locator("#onlineRoomModal:not(.hidden)");
const seat = (page,id) => page.locator('.three-player-online[data-you="' + id + '"]').waitFor({state:"attached"});
const turn = (page,id) => page.locator('.three-player-seats [data-seat="' + id + '"][aria-current="true"]').waitFor();

async function open(query="",mobile=false,storageState) {
  const context = await browser.newContext({ ...(mobile ? devices["iPhone 13"] : {viewport:{width:1440,height:900}}),storageState });
  const page = await context.newPage();
  page.setDefaultTimeout(17000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === new URL(site).origin && response.status() >= 400 &&
      !["/favicon.ico","/ichess-turtle-system/supabase-config.js"].includes(url.pathname)) errors.push(url.pathname);
  });
  await page.goto(site+query);
  return page;
}

async function tap(page,id,mobile) {
  const [x,y] = await cell(page,id).evaluate((node,[x,y]) => {
    const p = new DOMPoint(x,y).matrixTransform(node.getScreenCTM());
    return [p.x,p.y];
  },POLYGONS[id].center);
  await (mobile ? page.touchscreen.tap(x,y) : page.mouse.click(x,y));
}

async function move(page,from,to,mobile=false) {
  await board(page).scrollIntoViewIfNeeded();
  await tap(page,from,mobile);
  await cell(page,to).and(page.locator(".is-target")).waitFor();
  await tap(page,to,mobile);
}

async function fit(page) {
  await board(page).waitFor();
  assert.equal(await page.locator(".three-player-cell").count(),96);
  assert.ok(await board(page).evaluate(node => node.clientWidth===node.scrollWidth &&
    node.clientHeight===node.scrollHeight && node.getBoundingClientRect().bottom<=innerHeight+1));
}

function record(name, details={}) {
  cases.push({name,...details});
  console.log(JSON.stringify(cases.at(-1)));
}

async function snapshotUntil(key,code,predicate) {
  const until = Date.now()+20000;
  do {
    const view = await readRoom(key,code);
    if (predicate(view)) return view;
    await wait(400);
  } while (Date.now() < until);
  throw new Error("Production QA room did not reach the expected state");
}

async function hostRoom(bots) {
  const page = await open("?3pc=1&online=1");
  const { key, endpoint } = await page.evaluate(() => window.IChessThreePlayerOnline);
  for (const id of bots) await page.locator('input[name="bot"][value="'+id+'"]').check();
  await page.locator('[data-form="host"] button').click();
  await seat(page,"white");
  const code = await page.locator("[data-room-code]").textContent();
  assert.match(code,/^\d{6}$/);
  const token = await page.evaluate(code => JSON.parse(localStorage.getItem("iChess.3pc.online.v1."+code)),code);
  return {page,key,endpoint,code,token};
}

async function forfeit(host,view) {
  const result = await managedAPI(host.key,{type:"forfeit",code:host.code,revision:view.revision,
    matchId:view.match.id,actionId:randomUUID()},host.token);
  assert.equal(result.status,200);
  assert.equal(result.body.phase,"finished");
}

try {
  for (const mobile of [false,true]) {
    const page = await open("?3pc=1&seats=human",mobile);
    await fit(page);
    assert.equal(await page.locator(".three-player-artwork image").count(),48);
    assert.deepEqual(await page.locator(".three-player-panel-group h2").allTextContents(),["Trận đấu","Điều khiển","Tùy chỉnh"]);
    await page.click("#threePlayerFocus");
    await fit(page);
    await move(page,"W-e2","W-e4",mobile);
    await page.reload();
    assert.equal(await page.getAttribute("#threePlayerFocus","aria-pressed"),"true");
    await cell(page,"W-e4").and(page.locator(".is-last")).waitFor();
    await page.click("#threePlayerFocus");
    await page.click("#threePlayerReplay");
    await page.click("#threePlayerLive");
    await page.context().close();
  }
  const localBot = await open("?3pc=1&play=1");
  await move(localBot,"W-e2","W-e4");
  await localBot.locator('[data-frame="3"]').waitFor();
  await localBot.context().close();
  record("3PC Local and Offline Bot, Focus, F5 and Replay",{desktop:true,mobile:true});

  const host = await hostRoom([]);
  const guests = [];
  for (const [i,id] of ["red","black"].entries()) {
    const page = await open("?3pc=1&online=1&room="+host.code,i===1);
    await page.selectOption('[data-form="join"] select',id);
    await page.click('[data-form="join"] button');
    await seat(page,id);
    await page.click('[data-command="ready"]');
    guests.push(page);
  }
  await host.page.click('[data-command="ready"]');
  await host.page.click('[data-command="start"]');
  await lobby(host.page).waitFor({state:"hidden"});
  await turn(host.page,"white");
  await move(host.page,"W-e2","W-e4");
  await turn(guests[0],"red");
  await move(guests[0],"R-e2","R-e4");
  await lobby(guests[1]).waitFor({state:"hidden"});
  await turn(guests[1],"black");
  await move(guests[1],"B-e2","B-e4",true);
  const humanGame = await snapshotUntil(host.key,host.code,v=>v.match?.actions.length===3);
  await guests[1].reload();
  await seat(guests[1],"black");
  await lobby(guests[1]).waitFor({state:"hidden"});
  await guests[1].click("#threePlayerFocus");
  assert.equal(await guests[1].locator(".three-player-focus-seats time:visible").count(),3);
  await forfeit(host,humanGame);
  await Promise.all([host.page,...guests].map(page=>page.context().close()));
  record("3PC Online, three human turns and mobile reconnect",{plies:3});

  const bot = await hostRoom(["red","black"]);
  await bot.page.click('[data-command="ready"]');
  await bot.page.click('[data-command="start"]');
  await lobby(bot.page).waitFor({state:"hidden"});
  const opening = await readRoom(bot.key,bot.code,bot.token);
  const saved = await bot.page.context().storageState();
  let page = bot.page;
  let settled;
  let pending;
  for (const [round,file] of ["e","d","c"].entries()) {
    const acknowledged = page.waitForResponse(response => response.url()===bot.endpoint &&
      response.request().method()==="POST" && response.request().postDataJSON().type==="move");
    await move(page,"W-"+file+"2","W-"+file+"4");
    assert.equal((await acknowledged).status(),200);
    await page.context().close();
    assert.equal(browser.contexts().length,0);
    const target = (round+1)*3;
    pending = await readRoom(bot.key,bot.code);
    settled = await snapshotUntil(bot.key,bot.code,v=>v.match.actions.length===target);
    if (pending.match.actions.length < target) break;
    if (round < 2) {
      page = await open("?3pc=1&online=1&room="+bot.code,false,saved);
      await seat(page,"white");
      await lobby(page).waitFor({state:"hidden"});
    }
  }
  assert.equal(browser.contexts().length,0);
  assert.ok(pending.revision < settled.revision);
  assert.equal(settled.revision,opening.revision+settled.match.actions.length);
  let position = opening.match.opening;
  for (const intent of settled.match.actions) {
    position = playMove(position,intent);
    assert.ok(position);
  }
  assert.deepEqual(position,settled.match.position);
  await forfeit(bot,settled);
  record("3PC server Bot progresses after all Chrome contexts close",
    {pendingRevision:pending.revision,committedRevision:settled.revision,plies:settled.match.actions.length});

  const chess = await open("",true);
  await chess.selectOption("#chessTypeSelect","variants");
  await chess.selectOption("#variantSelect","chess960");
  await chess.selectOption("#twinKingsModeSelect","online");
  await chess.selectOption("#chess960SetupMode","full-960");
  await chess.fill("#chess960Id","#134");
  await chess.tap("#chess960ApplyId");
  await chess.waitForFunction(() => document.querySelector("#chess960Position").textContent.startsWith("#134"));
  await chess.tap("#applySettingsButton");
  await chess.tap("#onlineCreateRoomButton");
  await dialog(chess).waitFor();
  const close = await chess.locator("#onlineRoomHeaderCloseButton").boundingBox();
  assert.ok(close.width >= 44 && close.height >= 44);
  const code = await chess.locator("#onlineRoomCodeValue").textContent();
  await chess.tap("#onlineRoomHeaderCloseButton");
  await chess.tap("#chess960BackRoom");
  assert.equal(await chess.locator("#onlineRoomCodeValue").textContent(),code);
  await chess.reload();
  await chess.waitForFunction(() => document.querySelector("#chess960Position").textContent.startsWith("#134"));
  if (!await dialog(chess).isVisible()) await chess.tap("#chess960BackRoom");
  await chess.tap("#onlineModalLeaveButton");
  await chess.context().close();
  record("Chess960 #134, modal touch and F5 on Production",{mobile:true});
  assert.deepEqual(errors,[]);
} finally {
  if (process.env.ICHESS_P6_LIVE_RESULTS) await writeFile(process.env.ICHESS_P6_LIVE_RESULTS,JSON.stringify({cases,errors},null,2)+"\n");
  await browser.close();
}
