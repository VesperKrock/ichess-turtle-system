import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const site = "https://vesperkrock.github.io/ichess-turtle-system/";
const enabled = process.env.ICHESS_PAGES_LIVE_QA === "1";
const evidence = process.env.ICHESS_QA_ARTIFACTS;
const square = (page, board, cell) => page.locator("#" + board + ' [data-square="' + cell + '"]');

test("deployed Pages footer, legacy bots, Twin Kings local and Bot, F5 and replay", { skip: !enabled, timeout: 65_000 }, async t => {
  const module = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(module ? pathToFileURL(module).href : "playwright");
  const browser = await chromium.launch({ channel: process.env.ICHESS_CHROME_CHANNEL || "chrome" });
  t.after(() => browser.close());
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  const network = [];
  for (const page of [desktop, mobile]) {
    page.on("pageerror", error => errors.push(error.name));
    page.on("response", response => {
      const url = new URL(response.url());
      if (url.origin === new URL(site).origin && !response.ok() &&
          !["supabase-config.js", "favicon.ico"].some(suffix => url.pathname.endsWith("/" + suffix))) {
        network.push(response.status());
      }
    });
    await page.goto(site);
    assert.equal(await page.locator("#appVersion").textContent(), "Phiên bản V3");
    assert.ok(await page.locator("#appVersion").isVisible());
    assert.equal(await page.locator("#authorCredit + #appVersion").count(), 1);
    const config = await page.evaluate(() => ({
      standardMode: window.IChessSupabaseOnline?.getOnlineBackendMode(),
      client: Boolean(window.IChessSupabaseOnline?.getOnlineSupabaseClient()),
      twinOnline: window.IChessTwinOnlineConfig?.enabled
    }));
    assert.deepEqual(config, { standardMode: "supabase", client: true, twinOnline: true });
  }
  for (const mode of ["turtle-newborn", "bee-1"]) {
    await desktop.selectOption("#modeSelect", mode);
    await desktop.selectOption("#playerColorSelect", "w");
    await desktop.click("#applySettingsButton");
    assert.ok(await desktop.locator("#onlineEntryPanel, #tkoEntryDialog, #tkoRoomDialog, #tkoInfoButton").evaluateAll(
      nodes => nodes.every(node => node.getClientRects().length === 0)));
    await square(desktop, "board", "e2").click();
    await square(desktop, "board", "e4").click();
    await desktop.locator("#board .last-move.black-piece").first().waitFor({ state: "visible" });
  }
  await mobile.selectOption("#chessTypeSelect", "variants");
  await mobile.selectOption("#twinKingsModeSelect", "local");
  await mobile.click("#applySettingsButton");
  assert.equal(await mobile.locator("#twinKingsQuickJoin").count(), 0);
  assert.ok(await mobile.locator("#tkoInfoButton").isHidden());
  await square(mobile, "twinKingsBoard", "e2").tap();
  await square(mobile, "twinKingsBoard", "e4").tap();
  await mobile.reload();
  await mobile.locator('#twinKingsBoard [data-square="e4"][data-piece="P"]').waitFor({ state: "visible" });
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const opened = mobile.waitForEvent("popup");
  await mobile.locator("#reviewToolLink").click();
  const review = await opened;
  await review.locator("#replayStatus").getByText(/Song Vương|Twin Kings/).waitFor();
  assert.match(await review.inputValue("#notationInput"), /^TK\n1\. e4/);
  assert.ok(await review.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await review.click("#lastMoveButton");
  assert.ok(await review.locator('#replayBoard [data-square="e4"] img[src$="white-pawn.png"]').isVisible());
  if (evidence) {
    await review.click("#inputCollapseButton");
    await review.screenshot({ path: path.join(evidence, "live-twin-replay-mobile.png"), fullPage: true });
    await review.setViewportSize({ width: 1440, height: 900 });
    await review.screenshot({ path: path.join(evidence, "live-twin-replay-desktop.png"), fullPage: true });
  }
  await review.close();
  await mobile.selectOption("#twinKingsModeSelect", "bot");
  await mobile.selectOption("#twinKingsColorSelect", "b");
  const startingWorker = mobile.waitForEvent("worker");
  await mobile.click("#applySettingsButton");
  const worker = await startingWorker;
  assert.equal(worker.url(), site + "variants/twin-kings/bot-worker.mjs");
  assert.ok(await mobile.locator("#tkoInfoButton").isHidden());
  assert.ok(await mobile.locator("#tkoEntryDialog, #tkoRoomDialog").evaluateAll(
    nodes => nodes.every(node => !node.open)));
  await mobile.locator("#twinKingsBoard .last-move.white-piece").first().waitFor({ state: "visible" });
  await desktop.click("#reviewToolLink");
  await desktop.waitForURL(site + "replay/");
  await desktop.locator("#replayBoard .square").first().waitFor({ state: "visible" });
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  t.diagnostic("Checked V3 footer and production assets on Chrome " + browser.version());
});
