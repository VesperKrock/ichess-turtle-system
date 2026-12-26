import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const site = "https://vesperkrock.github.io/ichess-turtle-system/";
const projectUrl = "https://wbdegnlpcetjugkqaszn.supabase.co";
const enabled = process.env.ICHESS_STANDARD_LIVE_QA === "1";

test("Standard Online on Vesper Krock Pages and Supabase Production", { skip: !enabled, timeout: 90_000 }, async t => {
  const module = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(module ? pathToFileURL(module).href : "playwright");
  const browser = await chromium.launch({ channel: process.env.ICHESS_CHROME_CHANNEL || "chrome" });
  t.after(() => browser.close());
  const peers = [];
  const diagnostics = [];
  let ownedRoom = null;
  let joined = false;

  async function init(page) {
    const result = await page.evaluate(() => {
      const library = window.IChessSupabaseOnline;
      const config = library?.getSupabaseOnlineConfig();
      window.qaStandard = library?.createSupabaseOnlineRoomAdapter();
      return { mode: library?.getOnlineBackendMode(), url: config?.url, adapter: Boolean(window.qaStandard) };
    });
    assert.deepEqual(result, { mode: "supabase", url: projectUrl, adapter: true });
  }
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    page.on("pageerror", error => diagnostics.push(error.name));
    await page.goto(site);
    await init(page);
    peers.push(page);
  }
  const [host, guest] = peers;
  const call = (page, action, ...args) => page.evaluate(async ({ action, args }) => {
    try { return await window.qaStandard[action](...args); }
    catch (error) { throw new Error(action + " failed (" + (error.reason ?? error.code ?? "unknown") + ")"); }
  }, { action, args });
  const match = (page, field, value) => page.waitForFunction(([field, value]) =>
    window.qaStandard?.getSnapshot()?.[field] === value, [field, value], { timeout: 15000 });
  try {
    const lobby = await call(host, "createRoom", {
      playerName: "QA release V3 A", timeControl: { type: "increment", baseMinutes: 10, incrementSeconds: 5 }
    });
    assert.match(lobby.roomCode, /^[0-9]{6}$/);
    ownedRoom = lobby.roomCode;
    assert.equal(lobby.localSide, "white");
    const connected = await call(guest, "joinRoom", ownedRoom, { playerName: "QA release V3 B" });
    joined = true;
    assert.equal(connected.localSide, "black");
    t.diagnostic("Production lobby created and joined with two independent Chrome contexts.");
    await call(host, "markReady");
    await call(guest, "markReady");
    await Promise.all([match(host, "gameStarted", true), match(guest, "gameStarted", true)]);
    const send = (page, from, to) => call(page, "sendMove", { move: { from, to } });
    const opened = await send(host, "e2", "e4");
    assert.equal(opened.ok, true);
    assert.equal(opened.snapshot.moves[0].to_square, "e4");
    assert.ok(opened.snapshot.room.white_time_ms > 590000 && opened.snapshot.room.white_time_ms <= 605000);
    await match(guest, "moveCount", 1);
    assert.equal((await send(guest, "e7", "e5")).ok, true);
    await match(host, "moveCount", 2);
    assert.equal((await call(guest, "requestUndo", crypto.randomUUID())).ok, true);
    await host.waitForFunction(() => window.qaStandard.getSnapshot()?.pendingOffer?.kind === "takeback");
    assert.equal((await call(host, "acceptUndo")).ok, true);
    await match(guest, "moveCount", 1);
    await guest.reload();
    await init(guest);
    const restored = await call(guest, "restoreRoom", ownedRoom);
    assert.equal(restored.localSide, "black");
    assert.equal(restored.moveCount, 1);
    assert.equal((await call(guest, "resign")).ok, true);
    await match(host, "status", "finished");
    assert.equal((await call(host, "offerRematch")).ok, true);
    await match(guest, "isRematchOfferFromOpponent", true);
    assert.equal((await call(guest, "acceptRematch")).ok, true);
    await match(host, "gameNumber", 2);
    assert.equal((await call(host, "getSnapshot")).localSide, "black");
    assert.deepEqual(diagnostics, []);
    t.diagnostic("Move ACK both ways, Fischer clock, takeback, F5, resignation and rematch passed.");
  } finally {
    if (ownedRoom) {
      // Leave through the two QA adapters. Never delete Standard Online rows.
      const seats = joined ? [guest, host] : [host];
      let failures = 0;
      for (const page of seats) {
        try {
          const snapshot = await call(page, "getSnapshot");
          if (snapshot?.roomCode === ownedRoom && snapshot.localSide) await call(page, "leaveRoom");
        } catch {
          failures++;
        }
      }
      t.diagnostic(failures ? "QA room leave was not fully confirmed. Retained rows." : "QA room cleanup used the normal leave action. No rows deleted.");
    }
  }
});
