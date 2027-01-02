import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { POLYGONS } from "../three-player/geometry.mjs";
import { chess960 } from "../extra-check/chess960.mjs";
import { serveUxReview } from "./serve-ux-review.mjs";

const { chromium, devices } = await import(process.env.PLAYWRIGHT_MODULE ?
  pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const before = process.argv.includes("--before");
const filter = process.env.ICHESS_UX_FILTER ? new RegExp(process.env.ICHESS_UX_FILTER, "i") : null;
const p6 = process.argv.includes("--p6");
const shotFilter = process.env.ICHESS_UX_SHOTS?.split(",").filter(Boolean);
const stage = before ? "before" : "after";
const out = process.env.ICHESS_UX_EVIDENCE ?? join(tmpdir(), "ichess-v3-ux-review");
const shots = join(out, "screenshots");
await mkdir(shots, { recursive: true });
const server = await serveUxReview();
const browser = await chromium.launch({ channel: "chrome" });
const site = server.origin + "/ichess-turtle-system/";
const rows = [];
const errors = [];
const results = [];
const desktop = { viewport: { width:1440,height:900 } };
const laptop = { viewport: { width:1366,height:768 } };
const tablet = { viewport: { width:1024,height:768 }, hasTouch:true };
const pixel = devices["Pixel 7"];
const iphone = devices["iPhone 13"];
const room = page => page.locator("#onlineRoomModal:not(.hidden)");
const three = (page,id) => page.locator('[data-cell="' + id + '"]');
const square = (page,id,board="#board") => page.locator(board + ' [data-square="' + id + '"]');
const label = page => page.locator("#appVariantBadge");
const themes = ["iChessRed","classic","ocean","forest","rose","darkWood"];

async function open(query="",options=desktop) {
  const context = await browser.newContext({ ...options, permissions:["clipboard-read","clipboard-write"] });
  const page = await context.newPage();
  page.setDefaultTimeout(11000);
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === server.origin && !url.pathname.startsWith("/qa/") && response.status() >= 400) {
      errors.push(response.status() + " " + url.pathname);
    }
  });
  await page.goto(site + query);
  return page;
}

async function save(page,name,variant,theme="classic",appearance="light") {
  if (shotFilter && !shotFilter.includes(name)) return;
  const file = name + "-" + stage + ".png";
  const fullPage = !p6 || !["chess960-room-iphone","3pc-online-lobby-pixel-dark"].includes(name);
  await page.screenshot({ path:join(shots,file), fullPage, animations:"disabled" });
  const viewport = page.viewportSize();
  rows.push({ file,variant,width:viewport.width,height:viewport.height,theme,appearance,stage,scene:name });
}

async function point(page,id,button="left",touch=false) {
  const [x,y] = await three(page,id).evaluate((node,[x,y]) => {
    const p = new DOMPoint(x,y).matrixTransform(node.getScreenCTM());
    return [p.x,p.y];
  },POLYGONS[id].center);
  if (touch) await page.touchscreen.tap(x,y);
  else await page.mouse.click(x,y,{button});
}

async function choose(page,id,mode) {
  await page.selectOption("#chessTypeSelect","variants");
  await page.selectOption("#variantSelect",id);
  await page.selectOption("#twinKingsModeSelect",mode);
}

async function identify(page,expected) {
  if (!before) {
    assert.equal(await label(page).textContent(),expected);
    assert.equal(await page.locator("#appTitle").textContent(),"Cờ Vua Truyền Cảm Hứng");
  }
}

async function boardFits(page) {
  const board = page.locator(".three-player-viewport");
  await board.waitFor();
  assert.equal(await three(page,"W-e2").count(),1);
  assert.equal(await page.locator(".three-player-cell").count(),96);
  assert.ok(await board.evaluate(node => node.scrollHeight === node.clientHeight &&
    node.scrollWidth === node.clientWidth && node.getBoundingClientRect().bottom <= window.innerHeight));
}

async function p6Dialog(dialog, close, primary) {
  const size = await dialog.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return { fits: rect.x >= 0 && rect.y >= 0 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
      horizontal: node.scrollWidth > node.clientWidth, scrollbar: getComputedStyle(node).scrollbarColor };
  });
  assert.ok(size.fits && !size.horizontal, JSON.stringify(size));
  assert.notEqual(size.scrollbar,"auto");
  const tap = await close.boundingBox();
  assert.ok(tap.width >= 44 && tap.height >= 44);
  const inset = await close.evaluate(node => getComputedStyle(node,"::before").insetBlockStart);
  assert.equal(inset,"8px");
  const action = await primary.boundingBox();
  const card = await dialog.boundingBox();
  assert.ok(action.y >= card.y && action.y + action.height <= card.y + card.height + 1,"Primary action is clipped");
}

async function scenario(name,run) {
  if (filter && !filter.test(name)) return;
  try {
    await run();
    results.push({name,status:"PASS"});
  } catch (error) {
    results.push({name,status:"FAIL",detail:error.message.split("\n").slice(0,7).join("\n")});
    console.log(name + " · " + error.message.split("\n")[0]);
  } finally {
    await Promise.all(browser.contexts().map(context => context.close()));
  }
}

try {
  await scenario("Standard Local and Online golden reference",async () => {
    const page = await open();
    await square(page,"e2").waitFor();
    await identify(page,"Cờ Tiêu Chuẩn");
    await save(page,"standard-local-desktop","Standard");
    await page.selectOption("#modeSelect","online");
    await page.click("#applySettingsButton");
    await page.click("#onlineCreateRoomButton");
    await room(page).waitFor();
    assert.match(await page.locator("#onlineRoomCodeValue").textContent(),/^\d{6}$/);
    await save(page,"standard-online-desktop","Standard");
  });

  await scenario("3PC desktop, history, Focus and F5",async () => {
    const page = await open("?3pc=1&seats=human");
    await boardFits(page);
    await identify(page,"Cờ Vua 3 Người");
    if (p6 && !before) {
      assert.deepEqual(await page.locator(".three-player-panel-group h2").allTextContents(),["Trận đấu","Điều khiển","Tùy chỉnh"]);
      await page.locator(".three-player-empty-history").waitFor();
      assert.equal(await page.locator("#threePlayerReplay").isVisible(),false);
      const move = await page.locator("#threePlayerReset").boundingBox();
      const theme = await page.locator("#threePlayerTheme").boundingBox();
      assert.ok(move.y < theme.y);
    }
    await save(page,"3pc-local-desktop","3PC");
    await point(page,"W-e2");
    await three(page,"W-e4").and(page.locator(".is-target")).waitFor();
    await point(page,"W-e4");
    if (!(await page.locator(".three-player-history").evaluate(node => node.open))) {
      await page.locator(".three-player-history summary").click();
    }
    await page.click("#threePlayerReplay");
    await save(page,"3pc-replay-desktop","3PC");
    await page.click("#threePlayerLive");
    if (!before) {
      const normal = await page.locator(".three-player-viewport").boundingBox();
      await page.click("#threePlayerFocus");
      await boardFits(page);
      if (p6) {
        const focused = await page.locator(".three-player-viewport").boundingBox();
        assert.ok(focused.width > normal.width,"Desktop Focus does not expand the board");
        assert.ok(Math.abs(focused.y-normal.y) <= 4,"The Focus toggle shifts the board vertically");
      }
      await save(page,"3pc-focus-desktop","3PC");
      await page.reload();
      await boardFits(page);
      assert.equal(await page.getAttribute("#threePlayerFocus","aria-pressed"),"true");
      await page.click("#threePlayerFocus");
      await three(page,"W-e4").and(page.locator(".is-last")).waitFor();
      await page.selectOption("#threePlayerTheme","iChessRed");
      await page.click("#threePlayerAppearance");
      await page.click("#threePlayerFocus");
      await save(page,"3pc-focus-wine-dark-desktop","3PC","iChessRed","dark");
    }
  });

  for (const [device,options] of [["pixel",pixel],["iphone",iphone]]) {
    await scenario("3PC touch and responsive " + device,async () => {
      const page = await open("?3pc=1&seats=human",options);
      await boardFits(page);
      if (p6 && !before) {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const title = await page.locator("#appTitle").boundingBox();
        const badge = await label(page).boundingBox();
        assert.ok(badge.y >= title.y + title.height);
      }
      await save(page,"3pc-local-" + device,"3PC");
      await point(page,"W-e2","left",true);
      await three(page,"W-e4").and(page.locator(".is-target")).waitFor();
      if (!before) {
        await page.click("#threePlayerFocus");
        await boardFits(page);
        await save(page,"3pc-focus-" + device,"3PC");
      }
    });
  }

  await scenario("3PC Bot replies and restores history",async () => {
    const page = await open("?3pc=1&play=1",laptop);
    await boardFits(page);
    if (!before) await page.click("#threePlayerFocus");
    await point(page,"W-e2");
    await point(page,"W-e4");
    await page.locator('[data-frame="3"]').waitFor({state:"attached"});
    await page.reload();
    await page.locator('[data-frame="3"]').waitFor({state:"attached"});
    if (!before) await page.click("#threePlayerFocus");
    await save(page,"3pc-bot-laptop","3PC");
  });

  await scenario("3PC Online room, Ready and reconnect",async () => {
    const host = await open("?3pc=1&online=1",laptop);
    if (!before) await host.locator(".three-player-online-dialog[open]").waitFor();
    if (p6 && !before) {
      await p6Dialog(host.locator(".three-player-online-dialog"),host.locator('[data-command="close"]'),
        host.locator('[data-form="host"] button'));
    }
    await save(host,"3pc-online-lobby-laptop","3PC");
    await host.click('[data-form="host"] button');
    await host.locator('[data-room-code]').waitFor();
    const code = await host.locator('[data-room-code]').textContent();
    assert.match(code,/^\d{6}$/);
    if (!before) {
      assert.equal(await host.locator(".three-player-room-seats li").count(),3);
      await host.click('[data-command="copy"]');
      assert.equal(await host.evaluate(() => navigator.clipboard.readText()),code);
      await host.keyboard.press("Escape");
      await host.locator(".three-player-online-dialog:not([open])").waitFor({state:"attached"});
      await host.click("#threePlayerRoom");
      assert.equal(await host.locator("[data-room-code]").textContent(),code);
    }
    const guest = await open("?3pc=1&online=1&room=" + code,iphone);
    if (!before) await guest.locator(".three-player-online-dialog[open]").waitFor();
    await guest.locator('[data-form="join"]').waitFor();
    await guest.click('[data-form="join"] button');
    await guest.click('[data-command="ready"]');
    if (p6 && !before) {
      await p6Dialog(guest.locator(".three-player-online-dialog"),guest.locator('[data-command="close"]'),
        guest.locator('[data-command="ready"]'));
      await guest.locator('[data-command="close"]').tap();
      await guest.locator(".three-player-online-dialog:not([open])").waitFor({state:"attached"});
      await guest.locator("#threePlayerRoom").tap();
      await guest.locator(".three-player-online-dialog[open]").waitFor();
    }
    await save(guest,"3pc-online-ready-iphone","3PC");
    await host.reload();
    if (!before) await host.locator(".three-player-online-dialog[open]").waitFor();
    await host.locator('.three-player-online[data-you="white"]').waitFor();
    await save(host,"3pc-online-reconnect-laptop","3PC");
  });

  await scenario("Chess960 fixed/full, ID and Online board setup",async () => {
    const page = await open("",laptop);
    await choose(page,"chess960","online");
    await page.click("#applySettingsButton");
    await page.click("#onlineCreateRoomButton");
    await room(page).waitFor();
    if (p6 && !before) {
      await p6Dialog(room(page).locator(".online-room-modal__card"),page.locator("#onlineRoomHeaderCloseButton"),
        page.locator("#onlineInviteLinkButton"));
    }
    await save(page,"chess960-room-laptop","Chess960");
    if (!before) {
      const code = await page.locator("#onlineRoomCodeValue").textContent();
      const guest = await open("?variant=chess960&room=" + code,iphone);
      await room(guest).waitFor();
      await page.click("#onlineChess960SetupButton");
      await page.locator("#chess960SetupField").waitFor();
      await page.fill("#chess960Id","134");
      await page.click("#chess960ApplyId");
      assert.match(await page.locator("#chess960IdMessage").textContent(),/Vua cố định/);
      await save(page,"chess960-invalid-fixed-laptop","Chess960");
      await page.selectOption("#chess960SetupMode","full-960");
      await page.fill("#chess960Id","134");
      await page.click("#chess960ApplyId");
      await page.waitForFunction(() => document.querySelector("#chess960Position").textContent.startsWith("#134"));
      await save(page,"chess960-id134-laptop","Chess960");
      const rank = chess960.setup("full-960",134).fen.split("/").at(7).split(" ")[0];
      await guest.waitForFunction(() => document.querySelector("#chess960Position").textContent.startsWith("#134"));
      await guest.click("#onlineChess960SetupButton");
      assert.ok(await guest.locator("#chess960Id").isDisabled());
      assert.equal(await guest.locator("#chess960SetupMode").inputValue(),"full-960");
      assert.deepEqual(await Promise.all([page,guest].map(peer => peer.locator('#board [data-square$="1"] img').evaluateAll(images =>
        images.map(img => img.closest("[data-square]").dataset.square).sort()))),
        [["a1","b1","c1","d1","e1","f1","g1","h1"],["a1","b1","c1","d1","e1","f1","g1","h1"]]);
      for (const [index,piece] of [...rank].entries()) {
        const names = { N:"knight", R:"rook", B:"bishop", Q:"queen", K:"king" };
        const id = "abcdefgh"[index] + "1";
        for (const peer of [page,guest]) assert.match(await square(peer,id).locator("img").getAttribute("src"),new RegExp(names[piece],"i"));
      }
      await guest.reload();
      await guest.waitForFunction(() => document.querySelector("#chess960Position").textContent.startsWith("#134"));
      if (await room(guest).isVisible()) await guest.keyboard.press("Escape");
      await save(guest,"chess960-id134-iphone-online","Chess960");
      await page.click("#chess960BackRoom");
      await room(page).waitFor();
      await page.keyboard.press("Escape");
      assert.equal(await room(page).isVisible(),false);
    }
  });

  if (p6) await scenario("P6 Chess960 mobile room and touch close",async () => {
    const page = await open("",iphone);
    await choose(page,"chess960","online");
    await page.selectOption("#chess960SetupMode","full-960");
    await page.fill("#chess960Id","#134");
    await page.click("#chess960ApplyId");
    await page.waitForFunction(() => document.querySelector("#chess960Position").textContent.startsWith("#134"));
    await page.click("#applySettingsButton");
    await page.selectOption("#onlineTimePresetSelect","15+10");
    await page.click("#onlineCreateRoomButton");
    await room(page).waitFor();
    if (!before) await p6Dialog(room(page).locator(".online-room-modal__card"),page.locator("#onlineRoomHeaderCloseButton"),
      page.locator("#onlineInviteLinkButton"));
    await save(page,"chess960-room-iphone","Chess960");
    const code = await page.locator("#onlineRoomCodeValue").textContent();
    await page.locator("#onlineRoomHeaderCloseButton").tap();
    assert.equal(await room(page).isVisible(),false);
    await page.locator("#chess960BackRoom").tap();
    assert.equal(await page.locator("#onlineRoomCodeValue").textContent(),code);
  });

  if (p6) await scenario("P6 3PC Pixel dark room",async () => {
    const page = await open("?3pc=1&online=1",{...pixel,colorScheme:"dark"});
    const settings = page.locator(".three-player-online-dialog[open]");
    await settings.waitFor();
    assert.ok(await page.locator("body").evaluate(node => node.classList.contains("dark-theme")));
    if (!before) {
      await p6Dialog(settings,page.locator('[data-command="close"]'),page.locator('[data-form="host"] button'));
      const select = await page.locator("#threePlayerRuleset").evaluate(node => {
        const style = getComputedStyle(node);
        return { scheme:style.colorScheme, background:style.backgroundColor };
      });
      assert.equal(select.scheme,"dark");
      assert.notEqual(select.background,"rgb(255, 255, 255)");
    }
    await save(page,"3pc-online-lobby-pixel-dark","3PC","classic","dark");
    await page.locator('[data-command="close"]').tap();
    await page.locator(".three-player-online-dialog:not([open])").waitFor({state:"attached"});
    await page.locator("#threePlayerRoom").tap();
    await settings.waitFor();
  });

  for (const rules of ["FFA","Teams"]) {
    await scenario("4PC Online " + rules + " and Focus",async () => {
      const page = await open("?4pc=1",rules === "FFA" ? desktop : tablet);
      await page.selectOption("#chessTypeSelect","variants");
      await page.selectOption("#variantSelect","four-player");
      await page.click("#applySettingsButton");
      const board = page.locator("#fp-board");
      await board.waitFor();
      await page.locator('#fp-setup [data-action="cancelSetup"]').first().click();
      await page.click('[data-action="online"]');
      await page.selectOption("#fp-online-rules",rules);
      await save(page,"4pc-" + rules.toLowerCase() + "-online","4PC");
      await page.keyboard.press("Escape");
      await page.click('[data-action="focus"]');
      assert.equal(await page.getAttribute('[data-action="focus"]',"aria-pressed"),"true");
      await save(page,"4pc-" + rules.toLowerCase() + "-focus","4PC");
    });
  }

  if (!before) {
    await scenario("Branding across the 8x8 variants",async () => {
      const page = await open("",desktop);
      for (const [id,title] of [["twin-kings","Song Vương"],["three-check","Cờ Ba Lần Chiếu"],
        ["king-of-the-hill","Cờ Vua Lên Đồi"],["duck-chess","Cờ Vịt"],["atomic","Cờ Nổ"]]) {
        await page.goto(site);
        await choose(page,id,"local");
        await page.click("#applySettingsButton");
        await label(page).filter({hasText:title}).waitFor();
        await identify(page,title);
        if (id === "atomic" || id === "duck-chess") await save(page,id + "-local-desktop",title);
        await page.click("#languageButton",{force:true}).catch(async () => {
          await page.click("#settingsPopoverButton");
          await page.click("#languageButton");
        });
        assert.equal(await page.locator("#appTitle").textContent(),"Inspirational Chess");
        if (!await page.locator("#languageButton").isVisible()) await page.click("#settingsPopoverButton");
        await page.click("#languageButton");
      }
    });
    await scenario("3PC client-local notes, touch, zoom and six themes",async () => {
      const page = await open("?3pc=1&seats=human",pixel);
      await boardFits(page);
      await page.check("#threePlayerAnnotate");
      await page.locator(".three-player-viewport").scrollIntoViewIfNeeded();
      await point(page,"W-e2","left",true);
      assert.equal(await page.locator(".three-player-notes circle").count(),1);
      await page.selectOption("#threePlayerNoteKind","arrow");
      await page.locator(".three-player-viewport").scrollIntoViewIfNeeded();
      await point(page,"W-d2","left",true);
      await point(page,"W-d4","left",true);
      const arrow = page.locator(".three-player-notes line");
      assert.equal(await arrow.count(),1);
      assert.equal(Number(await arrow.getAttribute("x1")),POLYGONS["W-d2"].center[0]);
      assert.equal(Number(await arrow.getAttribute("y2")),POLYGONS["W-d4"].center[1]);
      for (const theme of themes) {
        await page.selectOption("#threePlayerTheme",theme);
        assert.equal(await arrow.count(),1);
      }
      await save(page,"3pc-annotations-pixel","3PC","darkWood");
      await page.locator("#threePlayerZoom").fill("200");
      assert.equal(await arrow.count(),1);
      await page.click("#threePlayerFocus");
      assert.equal(await arrow.count(),1);
      await page.click("#threePlayerFocus");
      await page.click("#threePlayerClearNotes");
      assert.equal(await arrow.count(),0);
      await page.reload();
      assert.equal(await page.locator(".three-player-notes circle").count(),0);
      await page.check("#threePlayerAnnotate");
      await page.selectOption("#threePlayerNoteKind","arrow");
      await three(page,"W-e2").focus();
      await page.keyboard.press("Enter");
      await three(page,"W-e4").focus();
      await page.keyboard.press("Enter");
      assert.equal(await arrow.count(),1);
    });

    for (const [id, options, query, board, cells] of [
      ["standard",pixel,"","#board",["e2","e4"]],
      ["four-player",tablet,"?4pc=1","#fp-board",["i2","i4"]]
    ]) {
      await scenario(id + " board notes, pointer and keyboard",async () => {
        const page = await open(query,options);
        if (id === "four-player") {
          await page.selectOption("#chessTypeSelect","variants");
          await page.selectOption("#variantSelect","four-player");
          await page.click("#applySettingsButton");
          await page.locator('#fp-setup [data-action="cancelSetup"]').first().click();
        }
        const tools = page.locator('[data-notes-board="' + id + '"]');
        const center = cell => square(page,cell,board);
        await center(cells[0]).waitFor();
        await center(cells[0]).click({button:"right"});
        assert.equal(await page.locator(board + " .annotation-layer circle").count(),1);
        await tools.locator("[data-note-toggle]").click();
        await tools.locator("[data-note-kind]").selectOption("arrow");
        await center(cells[0]).tap();
        await center(cells[1]).tap();
        assert.equal(await page.locator(board + " .annotation-layer line").count(),1);
        await tools.locator("[data-note-clear]").scrollIntoViewIfNeeded();
        await save(page,id + "-annotations-touch",id === "standard" ? "Standard" : "4PC");
        await tools.locator("[data-note-clear]").click();
        await tools.locator("[data-note-kind]").selectOption("circle");
        await tools.locator("[data-note-focus]").click();
        await page.keyboard.press("Enter");
        assert.equal(await page.locator(board + " .annotation-layer circle").count(),1);
        await page.keyboard.press("Escape");
        assert.equal(await tools.locator("[data-note-toggle]").getAttribute("aria-pressed"),"false");
      });
    }

    for (const rules of ["FFA","Teams"]) {
      await scenario("4PC server Bot with all contexts closed " + rules,async () => {
        const page = await open("?4pc=1");
        await page.selectOption("#chessTypeSelect","variants");
        await page.selectOption("#variantSelect","four-player");
        await page.click("#applySettingsButton");
        await page.locator('#fp-setup [data-action="cancelSetup"]').first().click();
        await page.click('[data-action="online"]');
        await page.fill("#fp-online-name","QA local");
        await page.selectOption("#fp-online-rules",rules);
        await page.click('[data-online="create"]');
        await page.locator("#fp-room-id").waitFor();
        const code = (await page.locator("#fp-room-id").textContent()).match(/\d{6}/)[0];
        for (const seat of [1,2,3]) {
          const bot = page.locator('[data-bot-seat="' + seat + '"]');
          await bot.click();
          await bot.filter({hasText:"Bỏ Bot"}).waitFor();
        }
        await page.click('[data-online="ready"]');
        await page.locator("#fp-board .fp-tile").first().waitFor();
        await page.locator(".seat.active[data-seat=red]").waitFor();
        assert.equal((await server.fourRoom(code)).room.match.serverBots,true);
        await square(page,"i2","#fp-board").click();
        await square(page,"i4","#fp-board").click();
        await page.locator('#fp-moves [data-move="i2-i4"]').waitFor();
        await page.context().close();
        assert.equal(browser.contexts().length,0);
        const pending = await server.fourRoom(code);
        assert.ok(pending.room.match.actions.length < 4);
        let latest = pending;
        for (let i=0; i<45 && latest.room.match.actions.length < 4; i++) {
          await new Promise(resolve => setTimeout(resolve,200));
          latest = await server.fourRoom(code);
        }
        assert.equal(browser.contexts().length,0);
        assert.equal(latest.room.match.actions.length,4);
        assert.equal(latest.room.match.state.turn,0);
      });
    }
  }
} finally {
  const metadata = join(out,"screenshots-" + stage + ".json");
  let packageRows = rows;
  let packageResults = results;
  if (filter) {
    const previous = JSON.parse(await readFile(metadata,"utf8").catch(() => '{"rows":[],"results":[]}'));
    packageRows = previous.rows.filter(old => !rows.some(row => row.file === old.file)).concat(rows);
    packageResults = previous.results.filter(old => !results.some(row => row.name === old.name)).concat(results);
  }
  await writeFile(metadata,JSON.stringify({rows:packageRows,results:packageResults,errors},null,2));
  console.log(JSON.stringify({stage,images:rows.length,results,errors}));
  await browser.close();
  await server.close();
}
assert.deepEqual(errors,[]);
assert.equal(results.filter(row => row.status==="FAIL").length,0);
