import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import { pgHarness } from "./online-pg-harness.mjs";
import { onlineHTTP } from "../twin-kings/online/service.mjs";

const root = process.env.ICHESS_V3_DEPLOY_ROOT ?? fileURLToPath(new URL("../../", import.meta.url));
const production = process.env.ICHESS_TK_PRODUCTION_QA;
const mount = production ? "/ichess-turtle-system/" : process.env.ICHESS_QA_MOUNT ?? "/";
const edge = "https://wbdegnlpcetjugkqaszn.supabase.co/functions/v1/tk-online";
const apiPath = mount + "tk-api";
const evidence = process.env.ICHESS_QA_ARTIFACTS;
const mimes = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".mp3": "audio/mpeg" };
const panel = "#twinKingsOnlinePanel";
const button = (page, command) => page.locator(panel + ' [data-command="' + command + '"]');
const square = (page, name) => page.locator('#twinKingsBoard [data-square="' + name + '"]');
const field = (page, id) => page.locator("#tko" + id);

async function match(page, selector, attribute, value) {
  await page.waitForFunction(([s, a, v]) => document.querySelector(s)?.getAttribute(a) === v,
    [selector, attribute, value]);
}
async function phase(page, value) { await match(page, panel, "data-phase", value); }
async function piece(page, at, value) {
  await match(page, '#twinKingsBoard [data-square="' + at + '"]', "data-piece", value);
}
async function move(page, from, to) { await square(page, from).click(); await square(page, to).click(); }
async function pickSetting(page, id) {
  const node = page.locator(id);
  const menu = page.locator("#settingsPopoverButton");
  if (!await node.isVisible()) await menu.click();
  await node.click();
  if (await menu.getAttribute("aria-expanded") === "true") await menu.click();
}

test(production ? "Twin Kings Chrome desktop and mobile use Supabase Production (" + production + ")" :
  "Chrome desktop and mobile share a Twin Kings room backed by isolated PostgreSQL",
{ timeout: production ? 180_000 : 75_000 }, async t => {
  const pg = production ? null : await pgHarness();
  const origins = new Set();
  const counters = { snapshot: 0, action: 0, leave: 0, serverErrors: 0 };
  let origin = "https://vesperkrock.github.io";
  if (pg) {
    t.after(() => pg.db.close());
    const processHttp = onlineHTTP(pg.handle, origins);
    const server = createServer(async (req, res) => {
    const url = new URL(req.url, origin);
    try {
      if (url.pathname === apiPath) {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks);
        if (req.method === "POST") {
          const input = JSON.parse(body);
          if (Object.hasOwn(counters, input.op)) counters[input.op]++;
          if (input.kind === "leave") counters.leave++;
        }
        const response = await processHttp(new Request(url, { method: req.method, headers: req.headers,
          body: req.method === "POST" ? body : undefined }));
        if (response.status >= 500) counters.serverErrors++;
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      if (!url.pathname.startsWith(mount)) { res.writeHead(404).end(); return; }
      const name = url.pathname === mount ? "index.html" : decodeURIComponent(url.pathname.slice(mount.length));
      const type = mimes[path.extname(name)];
      if (!type || !/^[A-Za-z0-9_./-]+$/.test(name) || name.split("/").includes("..") ||
          (name.includes("/") && !/^(assets|bots|replay|variants\/twin-kings)\//.test(name))) {
        res.writeHead(404).end();
        return;
      }
      const content = name === "supabase-config.public.js" ?
        'window.IChessOnlineBackendMode="mock"; window.IChessTwinOnlineConfig={enabled:true,url:' + JSON.stringify(apiPath) + '};' :
        name === "supabase-config.js" ? "// Local browser fixture." : await readFile(path.join(root, name));
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
      res.end(content);
    } catch {
      counters.serverErrors++;
      res.writeHead(500).end();
    }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    origin = "http://127.0.0.1:" + server.address().port;
    origins.add(origin);
    t.after(() => new Promise(resolve => server.close(resolve)));
  }
  const module = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(module ? pathToFileURL(module).href : "playwright");
  const browser = await chromium.launch({ channel: process.env.ICHESS_CHROME_CHANNEL || "chrome", headless: true });
  t.after(() => browser.close());
  const errors = [];
  const api = production ? edge : origin + apiPath;
  async function client(options) {
    const context = await browser.newContext(options);
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (production && url.origin === "https://wbdegnlpcetjugkqaszn.supabase.co") {
        if (url.href === edge && route.request().method() === "POST") {
          const input = route.request().postDataJSON();
          if (Object.hasOwn(counters, input.op)) counters[input.op]++;
          if (input.kind === "leave") counters.leave++;
        }
        return route.continue();
      }
      if (production && url.origin === "https://cdn.jsdelivr.net") return route.continue();
      if (url.origin !== origin) return route.abort();
      if (production === "preview" && url.pathname.startsWith(mount)) {
        const name = decodeURIComponent(url.pathname.slice(mount.length)) || "index.html";
        if (name === "supabase-config.js") {
          return route.fulfill({ status: 200, contentType: "text/javascript", body: "// Public configuration is loaded separately." });
        }
        const contentType = mimes[path.extname(name)];
        if (!contentType || !/^[A-Za-z0-9_./-]+$/.test(name) || name.split("/").includes("..")) return route.abort();
        return route.fulfill({ contentType, path: path.join(root, name) });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7500);
    page.on("pageerror", error => errors.push(error.message));
    if (production) page.on("response", response => {
      if (response.url() === edge && response.status() >= 500) counters.serverErrors++;
    });
    await page.goto(origin + mount);
    await page.locator("#twinKingsQuickJoin").waitFor();
    return { context, page };
  }
  const { page: white } = await client({ viewport: { width: 1440, height: 900 } });
  const { page: black, context: blackContext } = await client({ viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const metrics = {};
  let code;
  await t.test("Apply keeps the old board until entry, six-digit join routes the mobile player", async () => {
    await white.selectOption("#chessTypeSelect", "variants");
    await white.selectOption("#twinKingsModeSelect", "online");
    assert.ok(await white.locator("#board").isVisible());
    await white.click("#applySettingsButton");
    assert.ok(await white.locator("#board").isVisible());
    await field(white, "Preset").selectOption("10+5");
    await button(white, "create").click();
    await phase(white, "lobby");
    await piece(white, "a1", "K");
    await piece(white, "h8", "k");
    code = (await field(white, "Heading").textContent()).match(/[0-9]{6}/)[0];
    await button(white, "seat").click();
    await match(white, panel, "data-seat", "b");
    await button(white, "seat").click();
    await match(white, panel, "data-seat", "w");
    await pickSetting(black, "#languageButton");
    await pickSetting(black, "#themeButton");
    assert.equal(await black.locator("html").getAttribute("lang"), "en");
    assert.ok(await black.locator("body").evaluate(el => el.classList.contains("dark-theme")));
    await black.click("#twinKingsQuickJoin");
    await field(black, "Code").fill(code);
    await field(black, "Code").press("Enter");
    await phase(black, "lobby");
    await match(black, panel, "data-seat", "b");
    assert.equal(await black.inputValue("#twinKingsModeSelect"), "online");
    await button(white, "ready").click();
    await button(black, "ready").click();
    await Promise.all([phase(white, "playing"), phase(black, "playing")]);
    await white.selectOption("#chessTypeSelect", "standard");
    await white.click("#applySettingsButton");
    assert.ok(await white.locator("#twinKingsBoard").isVisible());
    await white.selectOption("#chessTypeSelect", "variants");
  });
  if (!code) return;
  await t.test("valid and invalid premoves, canonical ACK, paired clocks and two responsive layouts", async () => {
    await move(black, "e7", "e5");
    assert.ok((await square(black, "e5").getAttribute("class")).includes("twin-online-premove"));
    const start = performance.now();
    await move(white, "e2", "e4");
    await piece(white, "e4", "P");
    metrics.ackMs = Number(await white.locator(panel).getAttribute("data-ack-ms"));
    await piece(black, "e4", "P");
    metrics.peerObservedMs = Math.round(performance.now() - start);
    await Promise.all([piece(black, "e5", "p"), piece(white, "e5", "p")]);
    const [a, b] = await Promise.all([white, black].map(page => field(page, "White").getAttribute("data-ms")));
    metrics.clockDeltaMs = Math.abs(Number(a) - Number(b));
    assert.ok(metrics.clockDeltaMs < 900, String(metrics.clockDeltaMs));
    assert.ok(metrics.ackMs >= 0 && metrics.ackMs < 2500);
    const [draft, slot] = await Promise.all([white.locator("#twinKingsBoard").boundingBox(), field(white, "Room").boundingBox()]);
    assert.ok(draft.x < slot.x);
    assert.ok(await black.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (evidence && !production) {
      await mkdir(evidence, { recursive: true });
      await white.screenshot({ path: path.join(evidence, "twin-online-desktop.png") });
      await black.locator(panel).scrollIntoViewIfNeeded();
      await black.screenshot({ path: path.join(evidence, "twin-online-mobile.png"), fullPage: true });
    }
    await move(black, "e5", "e7");
    await move(white, "c1", "b3");
    await piece(black, "b3", "N");
    await match(black, "#tkoMessage", "hidden", null);
    assert.match(await field(black, "Message").textContent(), /Queued move canceled/);
    await piece(black, "e5", "p");
  });
  await t.test("F5 and network loss preserve the seat, followed by an accepted takeback and rematch with swap", async () => {
    const revision = await black.locator(panel).getAttribute("data-revision");
    await black.reload();
    await phase(black, "playing");
    await piece(black, "b3", "N");
    await match(black, panel, "data-revision", revision);
    await blackContext.setOffline(true);
    await match(black, panel, "data-connected", "false");
    await phase(white, "playing");
    await blackContext.setOffline(false);
    await match(black, panel, "data-connected", "true");
    await button(white, "takeback").click();
    await button(black, "accept").click();
    await Promise.all([piece(black, "c1", "N"), piece(white, "c1", "N")]);
    await button(white, "draw").click();
    await button(black, "accept").click();
    await Promise.all([phase(white, "finished"), phase(black, "finished")]);
    assert.match(await black.locator("#status").textContent(), /agreed to a draw/);
    await black.click("#twinKingsHistoryButton");
    const saved = black.locator("#twinKingsSavedGames [data-game-id]");
    assert.equal(await saved.count(), 1);
    await saved.click();
    assert.match(await black.locator("#twinKingsReplayInfo").textContent(), /agreed to a draw/);
    await black.click('[data-twin-replay="live"]');
    await field(black, "Swap").check();
    await button(black, "rematch").click();
    await button(white, "accept").click();
    await Promise.all([phase(white, "lobby"), phase(black, "lobby")]);
    await match(white, panel, "data-seat", "b");
    await match(black, panel, "data-seat", "w");
    assert.match(await field(black, "Heading").textContent(), /Game 2/);
    await button(white, "ready").click();
    await button(black, "ready").click();
    await Promise.all([phase(white, "playing"), phase(black, "playing")]);
  });
  await t.test("cancel leave stays seated, lost leave ACK is retried without changing the result twice", async () => {
    white.once("dialog", dialog => dialog.dismiss());
    await button(white, "leave").click();
    assert.equal(counters.leave, 0);
    let lost = false;
    await white.route(api, async route => {
      if (!lost && route.request().postDataJSON()?.kind === "leave") {
        lost = true;
        if (production) { counters.leave++; counters.action++; }
        const reply = await route.fetch();
        assert.equal(reply.status(), 200);
        await route.abort();
      } else {
        await route.fallback();
      }
    });
    white.once("dialog", dialog => dialog.accept());
    await button(white, "leave").click();
    await white.locator("#board").waitFor({ state: "visible" });
    await phase(black, "finished");
    assert.ok(lost);
    assert.equal(counters.leave, 2);
    assert.match(await black.locator("#status").textContent(), /opponent left/);
    await black.reload();
    await phase(black, "finished");
    assert.match(await black.locator("#status").textContent(), /opponent left/);
    await black.click("#twinKingsHistoryButton");
    assert.equal(await black.locator("#twinKingsSavedGames [data-game-id]").count(), 2);
    if (production) await black.keyboard.press("Escape");
    assert.equal(counters.serverErrors, 0);
    assert.deepEqual(errors, []);
  });
  await t.test("a future Standard code collision is rejected and the Twin Kings invite still routes", async () => {
    await white.selectOption("#chessTypeSelect", "variants");
    await white.selectOption("#twinKingsModeSelect", "online");
    await white.click("#applySettingsButton");
    await button(white, "create").click();
    await phase(white, "lobby");
    const next = (await field(white, "Heading").textContent()).match(/[0-9]{6}/)[0];
    await button(white, "link").click();
    const invitedURL = await field(white, "Invite").inputValue();
    assert.equal(invitedURL, origin + mount + "?tk=" + next);
    let standard;
    if (production) {
      ({ page: standard } = await client({ viewport: { width: 1280, height: 720 } }));
      await standard.evaluate(async roomCode => {
        const originalRandom = Math.random;
        try {
          Math.random = () => (Number(roomCode) + 0.25) / 1000000;
          window.qaCollisionRoom = window.IChessSupabaseOnline.createSupabaseOnlineRoomAdapter();
          const room = await window.qaCollisionRoom.createRoom({ playerName: "QA release V3 collision" });
          if (room.roomCode !== roomCode) throw new Error("Unexpected synthetic collision room");
        } finally { Math.random = originalRandom; }
      }, next);
    } else {
      await pg.db.query("insert into public.online_rooms values ($1,'waiting')", [next]);
    }
    const { page: invited } = await client({ viewport: { width: 1280, height: 720 } });
    await invited.click("#twinKingsQuickJoin");
    await field(invited, "Code").fill(next);
    await field(invited, "Code").press("Enter");
    await invited.getByText(/trùng giữa hai phòng/).waitFor();
    assert.ok(await invited.locator("#board").isVisible());
    if (production) {
      const { page: standardGuest } = await client({ viewport: { width: 1280, height: 720 } });
      await standardGuest.click("#twinKingsQuickJoin");
      await field(standardGuest, "Code").fill("STD-" + next);
      await field(standardGuest, "Code").press("Enter");
      await standardGuest.waitForFunction(expected => document.querySelector("#onlineRoomCodeValue")?.textContent === expected, next);
      assert.ok(await standardGuest.locator("#twinKingsBoard").isHidden());
      await standardGuest.evaluate(async roomCode => {
        const adapter = window.IChessSupabaseOnline.createSupabaseOnlineRoomAdapter();
        await adapter.restoreRoom(roomCode);
        await adapter.leaveRoom();
      }, next);
      await standard.evaluate(() => window.qaCollisionRoom.leaveRoom());
    } else {
      await field(invited, "Code").fill("STD-" + next);
      await field(invited, "Code").press("Enter");
      await invited.getByText(/cờ tiêu chuẩn Online chưa khả dụng/i).waitFor();
      assert.ok(await invited.locator("#board").isVisible());
    }
    await field(invited, "Code").fill("TK-" + next);
    await field(invited, "Code").press("Enter");
    await phase(invited, "lobby");
    await match(invited, panel, "data-seat", "b");
    await button(invited, "leave").click();
    await invited.locator("#board").waitFor({ state: "visible" });
    await invited.goto(origin + mount + "?tk=" + next + "&room=" + next);
    await invited.getByText(/nhập mã sáu số/i).waitFor();
    assert.ok(await invited.locator("#board").isVisible());
    assert.equal(await invited.locator("#modeSelect").inputValue(), "local");
    await invited.goto(invitedURL);
    await phase(invited, "lobby");
    await match(invited, panel, "data-seat", "b");
    assert.equal(new URL(invited.url()).searchParams.has("tk"), false);
    if (production) {
      await button(invited, "leave").click();
      await invited.locator("#board").waitFor({ state: "visible" });
      await button(white, "leave").click();
      await white.locator("#board").waitFor({ state: "visible" });
    }
    assert.deepEqual(errors, []);
  });
  if (production) await t.test("server decides the 60-second clock and keeps a finished game on reconnect", async () => {
    if (await button(black, "leave").isVisible()) {
      await button(black, "leave").click();
      await black.locator("#board").waitFor({ state: "visible" });
    }
    await white.selectOption("#chessTypeSelect", "variants");
    await white.selectOption("#twinKingsModeSelect", "online");
    await white.click("#applySettingsButton");
    await field(white, "Preset").selectOption("60");
    await button(white, "create").click();
    await phase(white, "lobby");
    const awaiting = (await field(white, "Heading").textContent()).match(/[0-9]{6}/)[0];
    await black.click("#twinKingsQuickJoin");
    await field(black, "Code").fill(awaiting);
    await field(black, "Code").press("Enter");
    await phase(black, "lobby");
    await button(white, "ready").click();
    await button(black, "ready").click();
    await phase(black, "playing");
    await move(white, "d2", "d4");
    await piece(black, "d4", "P");
    await black.waitForFunction(() => document.querySelector("#twinKingsOnlinePanel")?.dataset.phase === "finished",
      undefined, { timeout: 72_000 });
    await phase(white, "finished");
    assert.match(await black.locator("#status").textContent(), /time ran out/i);
    await black.reload();
    await phase(black, "finished");
    assert.match(await black.locator("#status").textContent(), /time ran out/i);
    await button(black, "leave").click();
    await button(white, "leave").click();
    await Promise.all([black.locator("#board").waitFor({ state: "visible" }), white.locator("#board").waitFor({ state: "visible" })]);
    assert.equal(counters.serverErrors, 0);
    assert.deepEqual(errors, []);
  });
  t.diagnostic(JSON.stringify({ ...metrics, ...counters, mode: "polling", chrome: browser.version() }));
});
