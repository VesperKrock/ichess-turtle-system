import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { TwinKings } from "../twin-kings/engine.mjs";
import { pgHarness } from "./online-pg-harness.mjs";

const deno = process.env.ICHESS_DENO;
const origin = "http://127.0.0.1:8123";
const endpoint = fileURLToPath(new URL("../twin-kings/online/edge-entry.ts", import.meta.url));
const browserKey = "sb_publishable_" + crypto.randomUUID();
const internalKey = "local-service-" + crypto.randomUUID();
const token = () => crypto.randomUUID().replaceAll("-", "").repeat(2);

async function listen(handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return server;
}

function close(server) {
  return new Promise(resolve => server.close(resolve));
}

async function runEdge(bridge, allowAdmission) {
  const reserved = await listen();
  const { port } = reserved.address();
  await close(reserved);
  const url = "http://127.0.0.1:" + port;
  const variables = {
    SUPABASE_URL: bridge, SUPABASE_SERVICE_ROLE_KEY: internalKey,
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ qa: browserKey }), TK_BROWSER_KEY_NAME: "qa",
    TK_ALLOWED_ORIGINS: origin, TK_ACCEPT_NEW_ROOMS: String(allowAdmission), PORT: String(port), TK_LISTEN_HOST: "127.0.0.1"
  };
  const child = spawn(deno, ["run", "--no-config", "--no-lock",
    "--allow-env=" + Object.keys(variables).join(","),
    "--allow-net=" + [new URL(bridge).host, new URL(url).host].join(","), endpoint],
  { env: { ...process.env, ...variables }, windowsHide: true, stdio: "ignore" });
  const stopped = once(child, "exit");
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await stopped;
  };
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(url, { method: "OPTIONS", headers: { Origin: origin }, signal: AbortSignal.timeout(250) });
      if (response.status === 204) return { url, stop };
    } catch {
      if (child.exitCode !== null || child.signalCode !== null) break;
    }
    await wait(45);
  }
  await stop();
  throw new Error("Isolated Deno Edge did not become ready");
}

async function post(url, data, { seat, key = browserKey, requestOrigin = origin } = {}) {
  const headers = { "Content-Type": "application/json", Origin: requestOrigin };
  if (key) headers.apikey = key;
  if (seat) headers["x-tk-seat"] = seat;
  const started = performance.now();
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify({ ...data, rulesVersion: 1 }),
    signal: AbortSignal.timeout(7000) });
  const raw = await response.text();
  return { status: response.status, body: raw ? JSON.parse(raw) : null, bytes: Buffer.byteLength(raw),
    ms: performance.now() - started, allowOrigin: response.headers.get("access-control-allow-origin") };
}

function percentile(rows, ratio) {
  const sorted = rows.map(row => row.ms).sort((a, b) => a - b);
  return Math.round(sorted[Math.ceil(sorted.length * ratio) - 1] * 10) / 10;
}

test("real Deno Edge with isolated PostgreSQL and a loopback PostgREST-shaped proxy", { skip: !deno, timeout: 45_000 }, async t => {
  const pg = await pgHarness({ virtual: true });
  const calls = { read: 0, write: 0 };
  const rest = await listen(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      let result;
      if (req.method === "GET" && url.pathname === "/rest/v1/online_rooms") {
        assert.equal(req.headers.apikey, browserKey);
        assert.equal(req.headers.authorization, undefined);
        result = await pg.store.legacyExists(url.searchParams.get("room_code").slice(3)) ? [{}] : [];
      } else if (req.method === "POST") {
        assert.equal(req.headers.apikey, internalKey);
        assert.equal(req.headers.authorization, "Bearer " + internalKey);
        const body = [];
        for await (const chunk of req) body.push(chunk);
        const args = JSON.parse(Buffer.concat(body).toString());
        const { p_code, p_owner, p_state, p_revision, p_scope } = args;
        switch (url.pathname) {
          case "/rest/v1/rpc/tk_room_read": calls.read++; result = await pg.store.read(p_code); break;
          case "/rest/v1/rpc/tk_room_owner": result = await pg.store.owner(p_owner); break;
          case "/rest/v1/rpc/tk_room_create": calls.write++; result = await pg.store.create(p_code, p_owner, p_state); break;
          case "/rest/v1/rpc/tk_room_cas": calls.write++; result = await pg.store.cas(p_code, p_revision, p_state); break;
          case "/rest/v1/rpc/tk_admit": result = await pg.store.admit(p_scope); break;
          default: res.writeHead(404).end(); return;
        }
      } else {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));
    } catch {
      res.writeHead(500).end();
    }
  });
  const bridge = "http://127.0.0.1:" + rest.address().port;
  let edge, draining;
  t.after(async () => {
    await edge?.stop();
    await draining?.stop();
    await close(rest);
    await pg.db.close();
  });
  edge = await runEdge(bridge, true);

  let first;
  async function lobby() {
    const white = token();
    const black = token();
    const opened = await post(edge.url, { op: "create", preset: "10+5", seat: "w" }, { seat: white });
    assert.equal(opened.status, 200);
    const code = opened.body.snapshot.roomCode;
    const joined = await post(edge.url, { op: "join", code, route: "explicit" }, { seat: black });
    assert.equal(joined.body.snapshot.seat, "b");
    return { code, white, black, snapshot: joined.body.snapshot };
  }
  function packet(snapshot, kind, args = {}) {
    return { op: "action", kind, code: snapshot.roomCode, gameNumber: snapshot.gameNumber,
      revision: snapshot.revision, id: crypto.randomUUID(), ...args };
  }
  await t.test("gateway key and origin gates run before DB and do not replace seat authorization", async () => {
    const create = { op: "create", preset: "10+0", seat: "w" };
    assert.equal((await post(edge.url, create, { key: null, seat: token() })).status, 401);
    assert.equal((await post(edge.url, create, { key: "qa-incompatible", seat: token() })).status, 401);
    assert.equal((await post(edge.url, create, { seat: token(), requestOrigin: "http://127.0.0.1:8124" })).status, 403);
    assert.equal((await post(edge.url, create)).status, 401);
    assert.equal(calls.write, 0);
    assert.equal(calls.read, 0);
    first = await lobby();
    const move = packet(first.snapshot, "leave", { confirm: true });
    const foreign = await post(edge.url, move, { seat: token() });
    assert.equal(foreign.body.reason, "not-seated");
    assert.equal(foreign.allowOrigin, origin);
    const secretFields = ["seats", "receipts", "owner_digest"];
    assert.ok(secretFields.every(field => !Object.hasOwn(first.snapshot, field)));
  });

  await t.test("conditional poll still commits clock and revision changes", async () => {
    const firstReady = await post(edge.url, packet(first.snapshot, "ready"), { seat: first.white });
    const secondReady = await post(edge.url, packet(firstReady.body.snapshot, "ready"), { seat: first.black });
    const known = { op: "snapshot", code: first.code, roomId: first.snapshot.roomId, revision: secondReady.body.snapshot.revision };
    const same = await post(edge.url, known, { seat: first.white });
    assert.equal(same.body.unchanged, true);
    assert.equal(same.body.snapshot, undefined);
    pg.advance(3001);
    const active = await post(edge.url, known, { seat: first.white });
    assert.equal(active.body.snapshot.phase, "playing");
    assert.ok(active.body.snapshot.revision > known.revision);
    pg.advance(600100);
    const clocked = await post(edge.url, { ...known, revision: active.body.snapshot.revision }, { seat: first.black });
    assert.equal(clocked.body.snapshot.result.reason, "timeout");
  });

  await t.test("draining rejects new admissions and permits reconnect and rematch for existing seats", async () => {
    draining = await runEdge(bridge, false);
    const existing = await post(draining.url, { op: "snapshot", code: first.code }, { seat: first.white });
    assert.equal(existing.body.snapshot.phase, "finished");
    const create = { op: "create", preset: "10+5", seat: "w" };
    assert.equal((await post(draining.url, create, { seat: token() })).body.reason, "admission-paused");
    assert.equal((await post(draining.url, create, { seat: first.white })).body.snapshot.roomCode, first.code);
    assert.equal((await post(draining.url, { op: "join", code: first.code }, { seat: token() })).body.reason, "admission-paused");
    const offer = await post(draining.url, packet(existing.body.snapshot, "rematch", { swap: true }), { seat: first.white });
    const accepted = await post(draining.url, packet(offer.body.snapshot, "accept", { offerId: offer.body.snapshot.offer.id }),
      { seat: first.black });
    assert.equal(accepted.body.snapshot.gameNumber, 2);
    assert.equal(accepted.body.snapshot.seat, "w");
    assert.equal(accepted.body.snapshot.clockState.balance.w, 600000);
  });

  await t.test("loopback workload compares full and conditional polls with both seats", async t => {
    const rooms = [];
    const board = new TwinKings();
    for (let ply = 0; ply < 32 && board.status().state === "ongoing"; ply++) {
      const legal = board.legalMoves();
      assert.ok(board.makeMove(legal[(ply * 17 + 5) % legal.length]));
    }
    assert.equal(board.status().state, "ongoing");
    assert.equal(board.history().length, 32);
    for (let index = 0; index < 16; index++) {
      const room = await lobby();
      const row = await pg.store.read(room.code);
      const revision = row.state.revision;
      const state = { ...row.state, revision: revision + 1, phase: "playing", engine: board.exportState(),
        clockState: { side: "w", anchor: row.now, balance: { w: 600000, b: 600000 }, used: 0 } };
      assert.ok(await pg.store.cas(room.code, revision, state));
      rooms.push({ ...room, revision: state.revision });
    }
    async function sample(conditional) {
      const rows = [];
      const startReads = calls.read;
      const startWrites = calls.write;
      const start = performance.now();
      for (let round = 0; round < 5; round++) {
        const wave = await Promise.all(rooms.flatMap(room => [room.white, room.black].map(seat =>
          post(edge.url, { op: "snapshot", code: room.code,
            ...(conditional ? { roomId: room.snapshot.roomId, revision: room.revision } : {}) }, { seat }))));
        rows.push(...wave);
        if (round < 4) await wait(Math.max(0, start + (round + 1) * 650 - performance.now()));
      }
      assert.ok(rows.every(row => row.status === 200 && (conditional ? row.body.unchanged : row.body.snapshot?.phase === "playing")));
      return { requests: rows.length, reads: calls.read - startReads, writes: calls.write - startWrites,
        bytes: rows.reduce((sum, row) => sum + row.bytes, 0), p50: percentile(rows, .5), p95: percentile(rows, .95) };
    }
    const full = await sample(false);
    const compact = await sample(true);
    assert.ok(compact.bytes * 4 < full.bytes);
    assert.equal(compact.reads, full.reads);
    assert.equal(compact.writes + full.writes, 0);
    t.diagnostic(JSON.stringify({ rooms: rooms.length, players: rooms.length * 2, waveMs: 650, full, compact }));
  });
});
