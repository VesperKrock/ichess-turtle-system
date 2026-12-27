import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { pgHarness } from "./online-pg-harness.mjs";
import { captureR2Comparison } from "./r2-visual-capture.mjs";

const root = process.env.ICHESS_STANDARD_DEPLOY_ROOT ?? process.env.ICHESS_V2_DEPLOY_ROOT;
const sdkUrl = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
const localKey = "local-v2-browser-fixture";
const probe = '<!doctype html><script src="/sdk.js"></script><script src="/online-supabase.js"></script>';
const sdkTypes = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".mp3": "audio/mpeg" };

async function requestBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function rest(pg, columns, req, url) {
  if (url.pathname === "/rest/v1/rpc/online_snapshot" && req.method === "POST") {
    const { p_room_code } = await requestBody(req);
    return (await pg.as("anon", "select public.online_snapshot($1) as value", [p_room_code]))[0].value;
  }
  if (url.pathname === "/rest/v1/rpc/online_action" && req.method === "POST") {
    const { p_room_code, p_client_id, p_action, p_args } = await requestBody(req);
    return (await pg.as("anon", "select public.online_action($1,$2,$3,$4::jsonb) as value",
      [p_room_code, p_client_id, p_action, JSON.stringify(p_args)]))[0].value;
  }
  if (url.pathname !== "/rest/v1/online_rooms") throw new Error("Unexpected V2 QA endpoint");
  const filters = new Map(url.searchParams);
  assert.equal(filters.get("select"), "*");
  filters.delete("select");
  const quote = key => {
    if (!columns.has(key)) throw new Error("Unexpected V2 QA field");
    return '"' + key + '"';
  };
  const args = [];
  const where = [];
  for (const [column, filter] of filters) {
    const name = "online_rooms." + quote(column);
    if (filter.startsWith("eq.")) {
      args.push(filter.slice(3));
      where.push(name + "::text = $" + args.length + "::text");
    } else if (filter === "is.null") {
      where.push(name + " is null");
    } else if (filter === "in.(waiting,active)" && column === "status") {
      where.push("online_rooms.status in ('waiting','active')");
    } else {
      throw new Error("Unexpected V2 QA filter");
    }
  }
  let rows;
  if (req.method === "GET") {
    assert.ok(where.length);
    rows = await pg.as("anon", "select * from public.online_rooms where " + where.join(" and "), args);
  } else {
    const payload = await requestBody(req);
    const fields = Object.keys(payload).map(quote);
    if (!fields.length) throw new Error("No V2 QA fields");
    args.push(JSON.stringify(payload));
    const source = "jsonb_populate_record(null::public.online_rooms,$" + args.length + "::jsonb) as input";
    if (req.method === "POST") {
      assert.equal(where.length, 0);
      rows = await pg.as("anon", "insert into public.online_rooms (" + fields.join(",") + ") select " +
        fields.join(",") + " from " + source + " returning *", args);
    } else {
      assert.equal(req.method, "PATCH");
      assert.ok(where.length);
      rows = await pg.as("anon", "update public.online_rooms set " + fields.map(field => field + " = input." + field).join(",") +
        " from " + source + " where " + where.join(" and ") + " returning online_rooms.*", args);
    }
  }
  if (req.headers.accept?.includes("application/vnd.pgrst.object+json")) {
    assert.ok(rows.length <= 1);
    return rows[0] ?? null;
  }
  return rows;
}

test("two Chrome clients run the candidate Standard adapter and SDK over isolated PostgreSQL", { skip: !root, timeout: 110_000 }, async t => {
  const pg = await pgHarness({ legacy: true });
  const catalog = await pg.db.query("select column_name from information_schema.columns where table_schema='public' and table_name='online_rooms'");
  const columns = new Set(catalog.rows.map(row => row.column_name));
  const response = await fetch(sdkUrl, { signal: AbortSignal.timeout(8000) });
  assert.equal(response.status, 200);
  const sdk = Buffer.from(await response.arrayBuffer());
  const adapter = await readFile(path.join(root, "online-supabase.js"));
  const visual = process.env.ICHESS_R2_VISUAL === "1";
  const counts = { snapshot: 0, action: 0, tables: 0, wsAttempts: 0, errors: 0, standardCreates: 0, twinCreates: 0 };
  let twinHTTP;
  const browserOverride = 'window.IChessSupabaseConfig={url:location.origin,publishableKey:' +
    JSON.stringify(localKey) + '}; window.IChessOnlineBackendMode="supabase";' +
    (visual ? 'window.IChessTwinOnlineConfig={enabled:true,url:"/ui/tk-api"};' : '');
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    try {
      if (url.pathname === "/") return res.writeHead(200, { "Content-Type": "text/html" }).end(probe);
      if (url.pathname === "/sdk.js") return res.writeHead(200, { "Content-Type": "text/javascript" }).end(sdk);
      if (url.pathname === "/online-supabase.js") return res.writeHead(200, { "Content-Type": "text/javascript" }).end(adapter);
      if (visual && url.pathname === "/ui/tk-api") {
        const body = req.method === "POST" ? await requestBody(req) : undefined;
        if (body?.op === "create") counts.twinCreates++;
        const result = await twinHTTP(new Request(url, { method: req.method, headers: req.headers,
          body: body && JSON.stringify(body) }));
        return res.writeHead(result.status, Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()));
      }
      if (url.pathname.startsWith("/ui/")) {
        const relative = url.pathname.slice("/ui/".length);
        const name = !relative || relative.endsWith("/") ? relative + "index.html" : relative;
        const type = sdkTypes[path.extname(name)];
        if (!type || !/^[A-Za-z0-9_./-]+$/.test(name) || name.split("/").includes("..")) return res.writeHead(404).end();
        const content = name === "supabase-config.js" || name === "supabase-config.public.js" ?
          browserOverride : await readFile(path.join(root, name));
        return res.writeHead(200, { "Content-Type": type }).end(content);
      }
      if (!url.pathname.startsWith("/rest/v1/")) return res.writeHead(404).end();
      if (req.headers.apikey !== localKey) return res.writeHead(401).end();
      if (url.pathname === "/rest/v1/online_rooms" && req.method === "POST") counts.standardCreates++;
      if (url.pathname.endsWith("/online_snapshot")) counts.snapshot++;
      else if (url.pathname.endsWith("/online_action")) counts.action++;
      else counts.tables++;
      const value = await rest(pg, columns, req, url);
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(value));
    } catch (error) {
      counts.errors++;
      res.writeHead(500, { "Content-Type": "application/json" }).end(JSON.stringify({ message: error.message, code: error.code }));
    }
  });
  server.on("upgrade", (_request, socket) => { counts.wsAttempts++; socket.destroy(); });
  const module = process.env.PLAYWRIGHT_MODULE;
  const { chromium } = await import(module ? pathToFileURL(module).href : "playwright");
  const browser = await chromium.launch({ channel: process.env.ICHESS_CHROME_CHANNEL || "chrome" });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
    await pg.db.close();
  });
  const origin = "http://127.0.0.1:" + server.address().port;
  twinHTTP = pg.http([origin]);
  const errors = [];

  async function client(viewport) {
    const context = await browser.newContext({ viewport });
    await context.addInitScript(key => {
      window.IChessSupabaseConfig = { url: location.origin, publishableKey: key };
      window.IChessOnlineBackendMode = "supabase";
    }, localKey);
    await context.route("**/*", route => route.request().url().startsWith(origin + "/") ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.name));
    await page.goto(origin);
    await initialize(page);
    return page;
  }
  async function initialize(page) {
    assert.equal(await page.evaluate(() => {
      window.qaV2 = window.IChessSupabaseOnline.createSupabaseOnlineRoomAdapter();
      return Boolean(window.qaV2);
    }), true);
  }
  async function call(page, method, ...args) {
    return page.evaluate(async ({ method, args }) => {
      try { return await window.qaV2[method](...args); }
      catch (error) { throw new Error(method + ": " + (error.code ?? "") + " " + error.message); }
    }, { method, args });
  }
  async function field(page, name, value) {
    await page.waitForFunction(([name, value]) => window.qaV2?.getSnapshot()?.[name] === value, [name, value], { timeout: 10000 });
  }

  const host = await client({ width: 1440, height: 900 });
  const peer = await client({ width: 390, height: 844 });
  const opened = await call(host, "createRoom", { timeControl: { type: "increment", baseMinutes: 10, incrementSeconds: 5 } });
  const joined = await call(peer, "joinRoom", opened.roomCode);
  assert.equal(opened.localSide, "white");
  assert.equal(joined.localSide, "black");
  await call(host, "markReady");
  await call(peer, "markReady");
  await Promise.all([field(host, "gameStarted", true), field(peer, "gameStarted", true)]);
  const offeredMove = { move: { from: "e2", to: "e4" } };
  const ack = await call(host, "sendMove", offeredMove);
  assert.equal(ack.ok, true);
  assert.equal(ack.snapshot.moves[0].from_square, "e2");
  assert.ok(ack.snapshot.room.white_time_ms <= 605000 && ack.snapshot.room.white_time_ms > 595000);
  await field(peer, "moveCount", 1);
  assert.equal((await call(peer, "getMoves"))[0].to_square, "e4");
  const undo = await call(host, "requestUndo", crypto.randomUUID());
  assert.equal(undo.ok, true);
  await peer.waitForFunction(() => window.qaV2.getSnapshot()?.pendingOffer?.kind === "takeback", undefined, { timeout: 10000 });
  assert.equal((await call(peer, "acceptUndo")).ok, true);
  await field(host, "moveCount", 0);
  assert.equal((await call(host, "sendMove", offeredMove)).ok, true);
  await field(peer, "moveCount", 1);
  await peer.reload();
  await initialize(peer);
  const resumed = await call(peer, "restoreRoom", opened.roomCode);
  assert.equal(resumed.localSide, "black");
  assert.equal(resumed.moveCount, 1);
  assert.equal((await call(peer, "resign")).ok, true);
  await field(host, "status", "finished");
  assert.equal((await call(host, "offerRematch")).ok, true);
  await field(peer, "isRematchOfferFromOpponent", true);
  assert.equal((await call(peer, "acceptRematch")).ok, true);
  await field(host, "gameNumber", 2);
  assert.equal((await call(host, "getSnapshot")).localSide, "black");
  assert.equal((await call(peer, "getSnapshot")).localSide, "white");
  assert.ok(counts.wsAttempts > 0 && counts.snapshot > 8);
  if (process.env.ICHESS_STANDARD_DEPLOY_ROOT) {
    async function uiClient(viewport) {
      const context = await browser.newContext({ viewport });
      await context.route("**/*", route => {
        const url = route.request().url();
        if (url === sdkUrl) return route.fulfill({ status: 200, contentType: "text/javascript", body: sdk });
        return url.startsWith(origin + "/") ? route.continue() : route.abort();
      });
      await context.addInitScript(() => localStorage.setItem("chessTheme", "dark"));
      const page = await context.newPage();
      page.on("pageerror", error => errors.push(error.name));
      await page.goto(origin + "/ui/");
      return page;
    }
    const page = await uiClient({ width: 1440, height: 900 });
    await page.locator("#board .square").first().waitFor({ state: "visible" });
    assert.ok(await page.locator("#variantNotice").isHidden());
    const evidence = process.env.ICHESS_QA_ARTIFACTS;
    if (evidence) await page.screenshot({ path: path.join(evidence, "r2-standard-sidebar-after.png") });
    await page.selectOption("#modeSelect", "online");
    await page.click("#applySettingsButton");
    if (evidence) await page.locator("#onlineEntryPanel .online-entry-card").screenshot({ path: path.join(evidence, "r2-standard-entry-after.png") });
    await page.click("#onlineCreateRoomButton");
    await page.waitForFunction(() => /^[0-9]{6}$/.test(document.querySelector("#onlineRoomCodeValue")?.textContent));
    const code = await page.locator("#onlineRoomCodeValue").textContent();
    assert.equal((await pg.as("anon", "select status from public.online_rooms where room_code = $1", [code]))[0]?.status, "waiting");
    assert.equal(await page.getByText(/online mock/i).filter({ visible: true }).count(), 0);
    if (evidence) {
      await page.addStyleTag({ content: "#onlineRoomCodeValue{visibility:hidden}" });
      await page.locator("#onlineRoomModal .online-room-modal__card").screenshot({ path: path.join(evidence, "r2-standard-room-after.png") });
    }
    const listener = await uiClient({ width: 390, height: 844 });
    await listener.selectOption("#modeSelect", "online");
    await listener.click("#applySettingsButton");
    await listener.click("#onlineShowJoinButton");
    await listener.fill("#onlineJoinCodeInput", code);
    await listener.press("#onlineJoinCodeInput", "Enter");
    await listener.waitForFunction(expected => document.querySelector("#onlineRoomCodeValue")?.textContent === expected, code);
    for (const player of [page, listener]) {
      assert.ok(await player.locator('#board [data-square="d1"].white-piece').isVisible());
      assert.ok(await player.locator("#twinKingsBoard").isHidden());
      await player.context().close();
    }
    if (visual && evidence) await captureR2Comparison({ uiClient, evidence, counts });
  }
  assert.equal(counts.errors, 0);
  assert.deepEqual(errors, []);
  t.diagnostic(JSON.stringify({ ...counts, websocket: "blocked by fixture", runtime: browser.version() }));
});
