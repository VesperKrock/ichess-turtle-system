import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const root = process.env.ICHESS_V2_DEPLOY_ROOT;
const sdkUrl = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
const mimes = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".mp3": "audio/mpeg" };

test("V2 deployment candidate loads real SDK and Supabase mode on localhost", { skip: !root }, async t => {
  const response = await fetch(sdkUrl, { signal: AbortSignal.timeout(8000) });
  assert.equal(response.status, 200);
  const sdk = Buffer.from(await response.arrayBuffer());
  const server = createServer(async (request, reply) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (!/^[A-Za-z0-9_./-]+$/.test(file) || file.split("/").includes("..") || !mimes[path.extname(file)]) {
      reply.writeHead(404).end();
      return;
    }
    try {
      const bytes = await readFile(path.join(root, file));
      reply.writeHead(200, { "Content-Type": mimes[path.extname(file)], "Cache-Control": "no-store" });
      reply.end(bytes);
    } catch {
      reply.writeHead(404).end();
    }
  });
  await new Promise(resolve => { server.listen(0, "127.0.0.1", resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = "http://127.0.0.1:" + server.address().port;
  const module = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(module ? pathToFileURL(module).href : "playwright");
  const browser = await chromium.launch({ channel: process.env.ICHESS_CHROME_CHANNEL || "chrome" });
  t.after(() => browser.close());
  let remoteDb = 0;
  for (const loadSdk of [true, false]) {
    const context = await browser.newContext();
    await context.route("**/*", route => {
      const url = route.request().url();
      if (url.startsWith(origin + "/")) return route.continue();
      if (url === sdkUrl && loadSdk) return route.fulfill({ status: 200, contentType: "text/javascript", body: sdk });
      if (url.includes(".supabase.co/")) remoteDb++;
      return route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.name));
    await page.goto(origin + "/?tk=123456");
    assert.ok(await page.locator("#board .square").first().isVisible());
    assert.equal(await page.locator("#modeSelect").inputValue(), "local");
    const status = await page.evaluate(() => {
      const adapter = window.IChessSupabaseOnline;
      return { ...adapter.getSupabaseOnlineStatus(),
        client: Boolean(adapter.getOnlineSupabaseClient()),
        versionedConfig: document.querySelector('script[src^="supabase-config.public.js"]').src.includes("?v=phase04-recovery") };
    });
    assert.deepEqual(status, { available: loadSdk, mode: "supabase", reason: loadSdk ? null : "missing-sdk",
      client: loadSdk, versionedConfig: true });
    if (!loadSdk) {
      await page.selectOption("#modeSelect", "online");
      await page.click("#applySettingsButton");
      await page.getByText(/SDK chưa tải được/).first().waitFor({ state: "visible" });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  assert.equal(remoteDb, 0, "Candidate smoke must not use the remote Data API");
});
