import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { RULE_VERSION, legalMoves } from "../engine.mjs";
import { newSession } from "../local-session.mjs";
import { PLAYTESTS, composedPosition } from "../playtest-positions.mjs";
import { SEATS } from "../topology.mjs";
import { onlineHTTP, onlineService } from "../online/service.mjs";
import { onlineDatabase } from "../qa/online-pg.mjs";

const tokens = SEATS.map(() => randomBytes(32).toString("hex"));
const rules = "last-survivor";
let now = 1_000_000;
let serial = 1234;
let fixture = null;
let db;
let store;
let service;
let as;

before(async () => {
  ({ db, store, service, as } = await onlineDatabase({
    now: () => now, newCode: () => String(serial++).padStart(6, "0"),
    fixture: (code, rulesetId) => fixture ? { ...fixture(), rulesetId } : null, admission: true, bots: true
  }));
});
after(() => db?.close());

const packet = (type, extras = {}) => ({ type, ruleVersion: RULE_VERSION, actionId: randomUUID(), ...extras });
const action = (room, type, extras) => packet(type, { code: room.code, revision: room.revision, matchId: room.match?.id, ...extras });
const send = (room, actor, type, extras) => service.handle(action(room, type, extras), tokens[actor]);
const read = (room, actor) => service.handle(packet("read", { code: room.code }), tokens[actor]);

async function tickRoom(room) {
  for (let attempt = 0; attempt < 12; attempt++) {
    await Promise.all([service.tick(), service.tick()]);
    const latest = await read(room);
    if (latest.revision > room.revision) return latest;
  }
  assert.fail("scheduler did not commit room " + room.code);
}

async function start(rulesetId = rules, bots = [], setup = null, increment = 2) {
  fixture = setup;
  const createIntent = packet("create", { seat: "white", rulesetId, minutes: 3, increment, bots });
  const credentials = SEATS.map(() => randomBytes(32).toString("hex"));
  tokens.splice(0, 3, ...credentials);
  let room = await service.handle(createIntent, tokens[0]);
  assert.deepEqual(await service.handle(createIntent, tokens[0]), room);
  for (const [index, seat] of SEATS.entries()) {
    if (bots.includes(seat)) continue;
    if (index) room = await send(room, index, "join", { seat });
    room = await send(room, index, "ready", { ready: true });
  }
  return send(room, 0, "start");
}

test("migration denies direct room reads and writes to both browser roles", async () => {
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(as(role, "select * from public.three_player_rooms"), /permission denied/);
    await assert.rejects(as(role, "update public.three_player_rooms set revision=1"), /permission denied/);
  }
  const row = await as("service_role", "select relrowsecurity from pg_class where oid='public.three_player_rooms'::regclass");
  assert.equal(row[0].relrowsecurity, true);
  const closed = onlineService(store);
  await assert.rejects(closed.handle(packet("create", { seat: "white" }), tokens[0]), /admission-closed/);
});

test("three seats, leading zero, host/ready, token authorization, version, and redaction", async () => {
  const room = await start();
  assert.equal(room.code, "001234");
  assert.equal(room.me, undefined);
  assert.equal(room.you, "white");
  const other = await read(room, 1);
  assert.equal(other.you, "red");
  assert.equal((await read(room)).you, null);
  assert.equal(JSON.stringify(other).includes("hash"), false);
  assert.ok(!tokens.some(token => JSON.stringify(other).includes(token)));
  await assert.rejects(send(room, 2, "move", { from: "W-e2", to: "W-e4" }), /not-your-turn/);
  await assert.rejects(service.handle(action(room, "move", { from: "W-e2", to: "W-e4" }),
    randomBytes(32).toString("hex")), /seat-token-required/);
  await assert.rejects(service.handle(packet("read", { code: room.code, ruleVersion: "green-3pc-local-v1" })), /incompatible-rules/);
});

test("racing writes, retry idempotency, authoritative clock and immutable ruleset", async () => {
  let room = await start();
  const a = action(room, "move", { from: "W-e2", to: "W-e4", rulesetId: "first-checkmate", result: { winner: "white" } });
  const b = action(room, "move", { from: "W-d2", to: "W-d4" });
  now += 1400;
  const results = await Promise.allSettled([service.handle(a, tokens[0]), service.handle(b, tokens[0])]);
  const success = results.find(entry => entry.status === "fulfilled").value;
  assert.equal(results.filter(entry => entry.status === "fulfilled").length, 1);
  assert.match(results.find(entry => entry.status === "rejected").reason.message, /stale-revision/);
  const winning = success.match.position.lastMove.from === a.from ? a : b;
  const retry = await service.handle(winning, tokens[0]);
  assert.equal(retry.revision, success.revision);
  assert.equal(retry.rulesetId, rules);
  assert.equal(retry.match.clock.left.white, 180600);
  assert.equal(retry.match.position.result, null);
  assert.equal(retry.match.actions.length, 1);
  await assert.rejects(service.handle({ ...winning, to: "W-a3" }, tokens[0]), /action-id-reused/);
  room = await read(room, 0);
  assert.equal(room.match.position.turn, "red");
});

for (const mode of ["first-checkmate", rules]) {
  test("Offline and PostgreSQL service parity for " + mode, async () => {
    let room = await start(mode);
    const local = newSession(mode);
    for (let index = 0; index < 12; index++) {
      const actor = SEATS.indexOf(local.state.turn);
      const moves = legalMoves(local.state);
      const move = moves[(3 + index * 7) % moves.length];
      assert.ok(local.play(move));
      room = await send(room, actor, "move", move);
      assert.deepEqual(room.match.position, local.state);
      if (local.state.result) break;
    }
  });
}

test("castling both sides, en passant, and all promotion intents reach the shared engine", async () => {
  for (const to of ["W-g1", "W-c1"]) {
    let room = await start(rules, [], PLAYTESTS.castling.opening);
    room = await send(room, 0, "move", { from: "W-e1", to });
    assert.equal(room.match.position.lastMove.kind, "castle");
  }
  let room = await start(rules, [], PLAYTESTS["en-passant"].opening);
  room = await send(room, 0, "move", { from: "W-b2", to: "W-b4" });
  room = await send(room, 1, "move", { from: "W-a4", to: "W-b3" });
  assert.equal(room.match.position.lastMove.kind, "en-passant");
  assert.equal(room.match.position.pieces["W-b4"], undefined);
  for (const promotion of ["q", "r", "b", "n"]) {
    room = await start(rules, [], PLAYTESTS.promotion.opening);
    await assert.rejects(send(room, 0, "move", { from: "R-b2", to: "R-b1" }), /illegal-move/);
    room = await send(room, 0, "move", { from: "R-b2", to: "R-b1", promotion });
    assert.equal(room.match.position.pieces["R-b1"].type, promotion);
  }
});

test("first-checkmate ends and last-survivor freezes the army without charging the next turn", async () => {
  for (const mode of ["first-checkmate", rules]) {
    let room = await start(mode, [], PLAYTESTS.elimination.opening);
    const previous = room.match.clock.left.black;
    room = await send(room, 1, "move", { from: "W-a2", to: "W-c3" });
    assert.equal(room.match.actions.length, 1);
    assert.equal(room.match.position.eliminations.length, 1);
    assert.equal(room.match.position.eliminations[0].reason, "capturable-king");
    assert.equal(room.match.clock.left.black, previous);
    if (mode === rules) {
      assert.deepEqual(room.match.position.activeSeats, ["red", "black"]);
      assert.equal(room.match.position.turn, "black");
      assert.ok(room.match.position.pieces["W-a1"]);
      await assert.rejects(send(room, 0, "move", { from: "W-a1", to: "W-a2" }), /seat-eliminated/);
    } else {
      assert.equal(room.phase, "finished");
      assert.equal(room.match.position.result.winner, "black");
    }
  }
});

test("unverified dual king targets are rejected at setup", async () => {
  await assert.rejects(start(rules, [], () => composedPosition({
    "W-a1": "Wk", "W-d1": "Rk", "B-e1": "Bk", "W-a4": "Br", "W-d4": "Br"
  }, { turn: "black" })), /position-not-verified/);
});

test("three-seat timeout races with a legal intent and preserves distinct loss and draws", async () => {
  let room = await start("first-checkmate");
  const retry = action(room, "move", { from: "W-e2", to: "W-e4" });
  now += 180000;
  await Promise.allSettled([service.tick(), service.tick(), service.handle(retry, tokens[0]), read(room, 1)]);
  room = await read(room, 0);
  assert.equal(room.phase, "finished");
  assert.equal(room.match.clock.left.white, 0);
  assert.equal(room.match.actions.length, 1);
  assert.deepEqual(room.match.position.result, { kind: "draw", reason: "timeout", loser: "white",
    drawnSeats: ["red", "black"], scoreBySeat: { white: 0, red: .5, black: .5 } });
  assert.deepEqual(room.match.position.eliminations.map(event => event.seat), ["white"]);
  assert.equal((await read(room, 0)).you, "white");
});

test("Last Survivor timeout, out-of-turn resign, stopped clocks, persistent reconnect and rematch", async () => {
  let room = await start(rules);
  now += 180000;
  room = await tickRoom(room);
  assert.deepEqual(room.match.position.activeSeats, ["red", "black"]);
  assert.equal(room.match.position.turn, "red");
  assert.equal(room.match.clock.left.white, 0);
  assert.ok(room.match.position.pieces["W-e1"]);
  const resign = action(room, "forfeit");
  const results = await Promise.allSettled([service.handle(resign, tokens[2]), service.handle(resign, tokens[2])]);
  assert.ok(results.some(entry => entry.status === "fulfilled"));
  let finished = await service.handle(resign, tokens[2]);
  assert.equal(finished.match.actions.length, 2);
  assert.equal(finished.match.position.result.winner, "red");
  assert.equal(finished.match.position.result.trigger, "forfeit");
  assert.equal(finished.match.clock.since, null);
  await Promise.all([0, 1, 2].map(actor => send(finished, actor, "rematch")));
  finished = await read(finished);
  assert.equal(finished.phase, "playing");
  assert.equal(finished.past.actions.length, 2);
  assert.notEqual(finished.past.id, finished.match.id);
  assert.equal(finished.match.actions.length, 0);
});

test("expired clock wins a race with resignation and reconnect without eliminating twice", async () => {
  const room = await start();
  now += 180000;
  const resignation = action(room, "forfeit");
  await Promise.allSettled([service.tick(), service.handle(resignation, tokens[2]), read(room, 1)]);
  const latest = (await read(room)).revision === room.revision ? await tickRoom(room) : await read(room);
  assert.deepEqual(latest.match.position.activeSeats, ["red", "black"]);
  assert.deepEqual(latest.match.actions, [{ kind: "forfeit", seat: "white", reason: "timeout" }]);
  await assert.rejects(service.handle(resignation, tokens[2]), /stale-revision/);
  assert.equal((await read(room, 1)).you, "red");
});

test("lobby readiness, host transfer, and agreement among live seats only", async () => {
  tokens.splice(0, 3, ...SEATS.map(() => randomBytes(32).toString("hex")));
  let room = await service.handle(packet("create", { seat: "white", rulesetId: rules, minutes: 5, increment: 0, bots: [] }), tokens[0]);
  await assert.rejects(send(room, 0, "start"), /seats-not-ready/);
  await assert.rejects(send(room, 1, "join", { seat: "white" }), /seat-unavailable/);
  room = await send(room, 1, "join", { seat: "red" });
  await assert.rejects(send(room, 1, "start"), /host-required/);
  room = await send(room, 0, "leave");
  assert.equal(room.host, "red");
  assert.equal(room.seats.white, null);
  room = await send(room, 0, "join", { seat: "white" });
  room = await send(room, 2, "join", { seat: "black" });
  for (let index = 0; index < 3; index++) room = await send(room, index, "ready", { ready: true });
  room = await send(room, 1, "start");
  room = await send(room, 1, "forfeit");
  await assert.rejects(send(room, 1, "draw-offer"), /seat-eliminated/);
  room = await send(room, 2, "draw-offer");
  room = await send(room, 0, "draw-offer");
  assert.equal(room.phase, "finished");
  assert.equal(room.match.position.result.reason, "agreement");
});

test("server lease claims at most one Bot move per revision", async () => {
  let room = await start(rules, ["red", "black"]);
  room = await send(room, 0, "move", { from: "W-e2", to: "W-e4" });
  now += 410;
  room = await tickRoom(room);
  assert.equal(room.match.actions.length, 2);
  assert.equal(room.match.position.turn, "black");
  now += 410;
  await Promise.all([service.tick(), service.tick()]);
  room = await read(room);
  assert.equal(room.match.actions.length, 3);
  assert.equal(room.match.position.turn, "white");
});

test("expired Bot lease can be reclaimed with stale write rejected", async () => {
  let room = await start(rules, ["red"]);
  room = await send(room, 0, "move", { from: "W-e2", to: "W-e4" });
  now += 410;
  const lease = randomUUID();
  const stranded = await store.lease(room.code, room.revision, now, lease);
  assert.equal(stranded.revision, room.revision);
  assert.equal(await store.lease(room.code, room.revision, now, randomUUID()), undefined);
  now += 5001;
  const latest = await tickRoom(room);
  assert.equal(latest.match.actions.length, 2);
  assert.ok(!(await store.cas({ ...stranded, revision: stranded.revision + 1 }, stranded.revision, null, lease)));
});

test("Bot recovery stops search after three abandoned jobs at the same revision", async () => {
  let room = await start(rules, ["red"]);
  room = await send(room, 0, "move", { from: "W-e2", to: "W-e4" });
  now += 410;
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.ok(await store.lease(room.code, room.revision, now, randomUUID(), attempt));
    now += 5001;
  }
  const latest = await tickRoom(room);
  assert.equal(latest.phase, "paused");
  assert.equal(latest.match.pause.reason, "bot-recovery");
  assert.equal(latest.match.actions.length, 1);
  assert.equal(latest.match.clock.since, null);
});

test("HTTP origin and body limits, spectator snapshot without seat credentials", async () => {
  const room = await start();
  const http = onlineHTTP(service, new Set(["http://127.0.0.1"]));
  const request = (body, origin) => new Request("http://127.0.0.1/api", {
    method: "POST", headers: { Origin: origin }, body: JSON.stringify(body)
  });
  assert.equal((await http(request(packet("read", { code: room.code }), "https://example.com"))).status, 403);
  assert.equal((await http(request("0".repeat(4100), "http://127.0.0.1"))).status, 413);
  const response = await http(request(packet("read", { code: room.code }), "http://127.0.0.1"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.json()).you, null);
});

test("read-only audit and emergency rollback preserve the database snapshot", async () => {
  const room = await start();
  const { readFile } = await import("node:fs/promises");
  const sql = file => readFile(new URL("../online/" + file, import.meta.url), "utf8");
  await db.exec(await sql("audit.sql"));
  const before = (await db.query("select room from public.three_player_rooms where code=$1", [room.code])).rows[0];
  await db.exec(await sql("rollback.sql"));
  await assert.rejects(store.read(room.code), /permission denied/);
  const after = (await db.query("select room from public.three_player_rooms where code=$1", [room.code])).rows[0];
  assert.deepEqual(after, before);
  await db.exec("grant select, insert, update on public.three_player_rooms to service_role");
  assert.equal((await read(room, 0)).you, "white");
});
