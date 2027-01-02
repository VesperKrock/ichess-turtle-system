import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { RULE_VERSION } from "../engine.mjs";
import { POLYGONS } from "../geometry.mjs";
import { serveManagedPreview } from "./serve-managed.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const pages = process.argv.includes("--pages");
const open = pages || process.argv.includes("--open");
const { origin, server } = pages ? { origin: "https://vesperkrock.github.io/ichess-turtle-system" } :
  process.argv.includes("--running") ? { origin: "http://127.0.0.1:8795" } : await serveManagedPreview();
const site = origin + "/";
const publicConfig = !pages && open ? await readFile(new URL("../../../supabase-config.public.js", import.meta.url)) : null;
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];

async function tap(page, id, touch) {
  const [x, y] = await page.locator('[data-cell="' + id + '"]').evaluate((node, [x, y]) => {
    const point = new DOMPoint(x, y).matrixTransform(node.getScreenCTM());
    return [point.x, point.y];
  }, POLYGONS[id].center);
  await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
}

try {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    if (publicConfig) {
      // The running preview may have cached an older public configuration at startup.
      await context.route(new URL("supabase-config.public.js?v=three-player-r3c", site).href, route =>
        route.fulfill({ body: publicConfig, contentType: "text/javascript" }));
      await context.route(new URL("supabase-config.js", site).href, route =>
        route.fulfill({ status: 204 }));
    }
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      const url = new URL(response.url());
      if (url.origin === new URL(site).origin && response.status() >= 400 &&
          !["/favicon.ico", "/ichess-turtle-system/supabase-config.js"].includes(url.pathname)) {
        errors.push(url.pathname + " " + response.status());
      }
    });
    if (viewport.width > 1000) {
      for (const mode of ["local", "bot", "online"]) {
        // Each mode starts in its own fresh browser storage.
        await page.goto(site);
        await page.evaluate(() => localStorage.clear());
        await page.reload();
        await page.selectOption("#chessTypeSelect", "variants");
        await page.selectOption("#variantSelect", "three-player");
        await page.selectOption("#twinKingsModeSelect", mode);
        await page.locator("#applySettingsButton").click();
        await page.waitForURL(url => url.searchParams.get("3pc") === "1");
        if (mode === "online") await page.locator(".three-player-online").waitFor();
        else {
          await page.locator(".three-player-cell").first().waitFor();
          const roster = await page.locator("[data-controller-seat]").evaluateAll(nodes => nodes.map(node => node.value));
          assert.deepEqual(roster, mode === "local" ? ["human", "human", "human"] : ["human", "bot", "bot"]);
          assert.equal(await page.locator("#threePlayerBotLevel option").count(), 3);
          if (mode === "bot") {
            await tap(page, "W-e2", false);
            await tap(page, "W-e4", false);
            await page.locator('.three-player-history [data-frame="3"]').waitFor({ state: "attached" });
            await page.reload();
            await page.locator('.three-player-history [data-frame="3"]').waitFor({ state: "attached" });
            assert.equal(await page.locator('.three-player-history [data-frame="4"]').count(), 0);
          }
        }
      }
    }
    await page.goto(site);
    await page.evaluate(() => localStorage.clear());
    await page.goto(site + "?3pc=1&seats=human&fixture=promotion");
    await page.locator(".three-player-cell").first().waitFor();
    assert.equal(await page.locator(".three-player-cell").count(), 96);
    assert.equal(await page.locator(".three-player-artwork image").count(), 48);
    assert.equal(await page.locator("#threePlayerDebug,#threePlayerFixture,.three-player-switch:not([hidden])").count(), 0);
    assert.equal(await page.locator("#appTitle").textContent(), "Cờ Vua Truyền Cảm Hứng");
    assert.equal(await page.locator("#appVariantBadge").textContent(), "Cờ Vua 3 Người");
    assert.equal(await page.locator("#threePlayerTheme option").count(), 6);
    await tap(page, "W-e2", viewport.width < 500);
    const selected = page.locator('[data-cell="W-e2"].is-selected');
    assert.equal(await selected.evaluate(node => getComputedStyle(node).outlineStyle), "none");
    assert.equal(await page.locator(".three-player-marks circle:not(.is-capture)").count(), 2);
    await tap(page, "W-e4", viewport.width < 500);
    await page.locator('[data-cell="W-e4"].is-last').waitFor();
    await page.reload();
    await page.locator('[data-cell="W-e4"].is-last').waitFor();
    if (!(await page.locator(".three-player-history").evaluate(node => node.open))) {
      await page.locator(".three-player-history summary").click();
    }
    await page.locator("#threePlayerReplay").click();
    await page.locator("#threePlayerLive").click();
    await page.getByRole("link", { name: "Chơi Online 3PC" }).click();
    await page.locator(".three-player-online").waitFor();
    const result = await page.evaluate(async ({ version, id, token }) => {
      const { endpoint, key } = window.IChessThreePlayerOnline;
      async function send(body, seat) {
        const response = await fetch(endpoint, {
          method: "POST", headers: { apikey: key, "content-type": "application/json",
            ...(seat ? { "x-three-player-seat": seat } : {}) },
          body: JSON.stringify({ ruleVersion: version, ...body })
        });
        return { status: response.status, body: await response.json() };
      }
      // Invalid seat makes this request incapable of creating a room even if admission is open.
      const gate = await send({ type: "create", actionId: id, seat: "invalid",
        rulesetId: "first-checkmate", minutes: 5, increment: 2, bots: [] }, token);
      const read = await send({ type: "read", code: "000000" });
      const wrong = await send({ type: "read", code: "000000", ruleVersion: "green-3pc-local-v1" });
      return { gate, read, wrong };
    }, { version: RULE_VERSION, id: crypto.randomUUID(), token: Array.from(crypto.getRandomValues(new Uint8Array(32)), n =>
      n.toString(16).padStart(2, "0")).join("") });
    assert.deepEqual(result.gate, open ? { status: 400, body: { error: "invalid-settings" } } :
      { status: 503, body: { error: "admission-closed" } });
    assert.deepEqual(result.read, { status: 404, body: { error: "room-not-found" } });
    assert.deepEqual(result.wrong, { status: 400, body: { error: "incompatible-rules" } });
    const board = await page.locator(".three-player-viewport").evaluate(node => ({
      fit: node.clientWidth === node.scrollWidth && node.clientHeight === node.scrollHeight,
      bottom: node.getBoundingClientRect().bottom
    }));
    assert.ok(board.fit && board.bottom <= viewport.height);
    assert.equal(await page.locator('input[name="bot"]:visible').count(), open ? 3 : 0);
    console.log(JSON.stringify({ viewport, edge: "three-player-online", admission: open ? "open" : "closed",
      local: true, browserBot: viewport.width > 1000, f5: true, replay: true, rules: RULE_VERSION }));
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
