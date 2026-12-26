import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, test } from "node:test";

const products = [
  { edition: "V3", root: process.env.ICHESS_V3_DEPLOY_ROOT, twin: true },
  { edition: "V2", root: process.env.ICHESS_V2_DEPLOY_ROOT, twin: false }
];
const enabled = products.every(product => product.root);
const artifacts = process.env.ICHESS_QA_ARTIFACTS;
const sdkURL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
const files = new Map();
const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".mp3": "audio/mpeg", ".md": "text/plain", ".txt": "text/plain",
  ".json": "application/json" };
let browser, sdk;

const digest = bytes => createHash("sha256").update(bytes).digest("hex");

before(async () => {
  if (!enabled) return;
  for (const product of products) {
    const manifest = JSON.parse(await readFile(path.join(product.root, "RELEASE-MANIFEST.json"), "utf8"));
    const names = new Set(manifest.files.map(item => item.path));
    assert.equal(names.size, manifest.files.length);
    const actual = (await readdir(product.root, { recursive: true, withFileTypes: true }))
      .filter(entry => entry.isFile()).map(entry => path.relative(product.root, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
    assert.deepEqual(actual.sort(), [...names, "RELEASE-MANIFEST.json"].sort());
    assert.equal(manifest.status, "RELEASE CANDIDATE - NOT LIVE APPROVED");
    assert.equal(names.has("variants/twin-kings/engine.mjs"), product.twin);
    assert.ok(![...names].some(name => /(^|\/)\.|\.zip$|\.(?:sql|ts)$/i.test(name)));
    for (const item of manifest.files) {
      const contents = await readFile(path.join(product.root, item.path));
      assert.equal(contents.length, item.bytes, item.path);
      assert.equal(digest(contents), item.sha256, item.path);
    }
    files.set(product.edition, manifest.files);
  }
  const response = await fetch(sdkURL, { signal: AbortSignal.timeout(12000) });
  assert.equal(response.status, 200);
  sdk = Buffer.from(await response.arrayBuffer());
  const module = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(module ? pathToFileURL(module).href : "playwright");
  browser = await chromium.launch({ channel: process.env.ICHESS_CHROME_CHANNEL || "chrome" });
  if (artifacts) await mkdir(artifacts, { recursive: true });
});
after(async () => browser?.close());

async function serve(product, mount) {
  const server = createServer(async (req, reply) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const relative = decodeURIComponent(url.pathname.slice(mount.length));
    const name = !relative || relative.endsWith("/") ? relative + "index.html" : relative;
    const type = mime[path.extname(name)];
    if (!url.pathname.startsWith(mount) || !type || !/^[A-Za-z0-9_./-]+$/.test(name) || name.split("/").includes("..")) {
      reply.writeHead(404).end();
      return;
    }
    try {
      const bytes = await readFile(path.join(product.root, name));
      reply.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
      reply.end(bytes);
    } catch {
      reply.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return { server, origin: "http://127.0.0.1:" + server.address().port };
}

function boardSquare(page, board, square) {
  return page.locator('#' + board + ' [data-square="' + square + '"]');
}

async function workerMove(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const worker = new Worker("bots/bee3-worker.js");
    const timeout = setTimeout(() => {
      worker.terminate();
      reject(new Error("Bee 3 worker timeout"));
    }, 15000);
    worker.onerror = event => { clearTimeout(timeout); worker.terminate(); reject(new Error(event.message)); };
    worker.onmessage = ({ data }) => {
      if (data.type === "bee3WorkerLoaded") {
        worker.postMessage({ type: "chooseBee3Move", requestId: 1, fen: new window.Chess().fen(), botColor: "w" });
      } else if (data.type === "bee3MoveResult") {
        clearTimeout(timeout);
        worker.terminate();
        resolve(Boolean(!data.error && data.move && new window.Chess().move(data.move)));
      }
    };
  }));
}

for (const product of products) {
  for (const mount of ["/", "/preview/ichess/"]) {
    const location = mount === "/" ? "root" : "subpath";
    test(product.edition + " unpacked release at " + location, { skip: !enabled, timeout: 45_000 }, async t => {
      const { server, origin } = await serve(product, mount);
      t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
      const entryURL = origin + mount;
      for (const item of files.get(product.edition)) {
        const response = await fetch(entryURL + item.path, { signal: AbortSignal.timeout(2500) });
        assert.equal(response.status, 200, item.path);
        assert.equal(response.headers.get("content-type"), mime[path.extname(item.path)]);
        assert.equal(digest(Buffer.from(await response.arrayBuffer())), item.sha256, item.path);
      }

      const viewport = mount === "/" ? { width: 1440, height: 900 } : { width: 390, height: 844 };
      const context = await browser.newContext({ viewport });
      t.after(() => context.close());
      let projectRequests = 0;
      await context.route("**/*", route => {
        const url = route.request().url();
        if (url.startsWith(origin + "/")) return route.continue();
        if (url === sdkURL) return route.fulfill({ status: 200, contentType: "text/javascript", body: sdk });
        if (new URL(url).hostname.endsWith(".supabase.co")) projectRequests++;
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      const missing = [];
      page.on("pageerror", error => errors.push(error.name));
      page.on("response", response => {
        const url = new URL(response.url());
        if (url.origin === origin && !url.pathname.endsWith("/favicon.ico") && !response.ok()) missing.push(url.pathname);
      });
      await page.goto(entryURL);
      await boardSquare(page, "board", "e2").waitFor({ state: "visible" });
      await boardSquare(page, "board", "e2").click();
      await boardSquare(page, "board", "e4").click();
      await page.locator("#board .square.last-move").first().waitFor({ state: "visible" });
      const configuration = await page.evaluate(() => ({
        backend: window.IChessSupabaseOnline.getOnlineBackendMode(),
        available: window.IChessSupabaseOnline.isSupabaseOnlineAvailable(),
        client: Boolean(window.IChessSupabaseOnline.getOnlineSupabaseClient()),
        onlineEnabled: window.IChessTwinOnlineConfig?.enabled
      }));
      if (product.twin) {
        assert.deepEqual(configuration, { backend: "supabase", available: true, client: true, onlineEnabled: false });
        assert.equal(await page.locator('#twinKingsModeSelect option[value="online"]').count(), 0);
        await page.selectOption("#chessTypeSelect", "variants");
        await page.selectOption("#twinKingsModeSelect", "bot");
        await page.selectOption("#twinKingsColorSelect", "b");
        const doing = page.waitForEvent("worker");
        await page.click("#applySettingsButton");
        const worker = await doing;
        assert.equal(worker.url(), entryURL + "variants/twin-kings/bot-worker.mjs");
        await page.locator("#twinKingsBoard .square.last-move").first().waitFor({ state: "visible" });
        if (artifacts) await page.screenshot({ path: path.join(artifacts, "v3-release-" + location + ".png") });
        await page.selectOption("#chessTypeSelect", "standard");
        await page.click("#applySettingsButton");
      } else {
        assert.deepEqual(configuration, { backend: "supabase", available: true, client: true, onlineEnabled: undefined });
        assert.equal(await page.locator("#chessTypeSelect").count(), 0);
        if (artifacts) await page.screenshot({ path: path.join(artifacts, "v2-release-" + location + ".png") });
      }
      assert.equal(await workerMove(page), true);
      await page.locator("#reviewToolLink").click();
      await page.waitForURL(entryURL + "replay/");
      await page.locator("#replayBoard .square").first().waitFor({ state: "visible" });
      await page.fill("#notationInput", "1. e4 e5 2. Nf3 Nc6");
      await page.click("#loadGameButton");
      await page.click("#lastMoveButton");
      assert.ok(await page.locator('#replayBoard [data-square="c6"] img').count());
      assert.deepEqual(errors, []);
      assert.deepEqual(missing, []);
      assert.equal(projectRequests, 0);
      t.diagnostic(product.edition + " " + location + " delivered " + files.get(product.edition).length + " manifest payload files");
    });
  }
}

for (const fault of ["missing-sdk", "placeholder-config"]) {
  test("V3 Standard Online fallback explains " + fault, { skip: !enabled }, async t => {
    const mount = "/preview/ichess/";
    const { server, origin } = await serve(products[0], mount);
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const context = await browser.newContext();
    t.after(() => context.close());
    await context.route("**/*", route => {
      const url = route.request().url();
      if (url === sdkURL && fault !== "missing-sdk") {
        return route.fulfill({ status: 200, contentType: "text/javascript", body: sdk });
      }
      if (url === origin + mount + "supabase-config.public.js" && fault === "placeholder-config") {
        return route.fulfill({ status: 200, contentType: "text/javascript", body:
          'window.IChessOnlineBackendMode="supabase"; window.IChessSupabaseConfig={url:"",publishableKey:""};' });
      }
      return url.startsWith(origin + "/") ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin + mount);
    const status = await page.evaluate(() => window.IChessSupabaseOnline.getSupabaseOnlineStatus());
    assert.equal(status.available, false);
    assert.equal(status.reason, fault);
    await page.selectOption("#modeSelect", "online");
    await page.click("#applySettingsButton");
    await page.getByText(/online mock/i).first().waitFor({ state: "visible" });
    await page.locator("#onlineCreateRoomButton").click();
    await page.locator("#onlineRoomCodeValue").waitFor({ state: "visible" });
    assert.match(await page.locator("#onlineRoomCodeValue").textContent(), /^[0-9]{6}$/);
  });
}
