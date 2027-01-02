import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { RULE_VERSION } from "../engine.mjs";
import { serveManagedPreview } from "./serve-managed.mjs";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const { origin, server } = process.argv.includes("--running") ? { origin: "http://127.0.0.1:8795" } : await serveManagedPreview();
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
try {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    if (viewport.width > 1000) {
      for (const mode of ["local", "bot", "online"]) {
        await page.goto(origin);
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
        }
      }
    }
    await page.goto(origin + "/?3pc=1&fixture=promotion");
    await page.locator(".three-player-cell").first().waitFor();
    assert.equal(await page.locator(".three-player-cell").count(), 96);
    assert.equal(await page.locator(".three-player-artwork image").count(), 48);
    assert.equal(await page.locator("#threePlayerDebug,#threePlayerFixture,.three-player-switch:not([hidden])").count(), 0);
    assert.equal(await page.locator("#appTitle").textContent(), "Cờ Vua Truyền Cảm Hứng");
    assert.equal(await page.locator("#appVariantBadge").textContent(), "Cờ Vua 3 Người");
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
    assert.deepEqual(result.gate, { status: 503, body: { error: "admission-closed" } });
    assert.deepEqual(result.read, { status: 404, body: { error: "room-not-found" } });
    assert.deepEqual(result.wrong, { status: 400, body: { error: "incompatible-rules" } });
    const board = await page.locator(".three-player-viewport").evaluate(node => ({
      fit: node.clientWidth === node.scrollWidth && node.clientHeight === node.scrollHeight,
      bottom: node.getBoundingClientRect().bottom
    }));
    assert.ok(board.fit && board.bottom <= viewport.height);
    assert.equal(await page.locator('input[name="bot"]:visible').count(), 0);
    console.log(JSON.stringify({ viewport, edge: "three-player-online", admission: "closed", read: 404, rules: RULE_VERSION }));
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
