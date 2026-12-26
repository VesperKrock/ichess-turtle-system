import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { TwinKings } from "../twin-kings/engine.mjs";
import { resetClock } from "../twin-kings/online/clock.mjs";
import { parseLocator } from "../twin-kings/online/client.mjs";
import { pgHarness } from "./online-pg-harness.mjs";

const W = "a".repeat(64);
const B = "b".repeat(64);
const G = "d".repeat(64);
let pg;

before(async () => { pg = await pgHarness({ virtual: true }); });
after(async () => { await pg?.db.close(); });

async function request(input, token) {
  return (await pg.handle({ rulesVersion: 1, ...input }, token)).body;
}

async function lobby(preset = "10+5", custom) {
  const token = crypto.randomUUID().replaceAll("-", "").repeat(2);
  const created = await request({ op: "create", preset, custom, seat: "w" }, token);
  assert.equal(created.ok, true);
  const code = created.snapshot.roomCode;
  const joined = await request({ op: "join", code, seat: "b" }, B);
  assert.equal(joined.ok, true);
  return { code, token, initial: created.snapshot, joined: joined.snapshot };
}

async function read(room, side = "w") {
  const value = await request({ op: "snapshot", code: room.code }, side === "w" ? room.token : B);
  assert.equal(value.ok, true);
  return value.snapshot;
}

function packet(snapshot, kind, fields) {
  return { op: "action", kind, code: snapshot.roomCode, gameNumber: snapshot.gameNumber,
    revision: snapshot.revision, id: crypto.randomUUID(), ...fields };
}

async function action(room, side, kind, fields = {}) {
  return request(packet(await read(room, side), kind, fields), side === "w" ? room.token : B);
}

async function start(room) {
  assert.equal((await action(room, "w", "ready")).ok, true);
  const last = await action(room, "b", "ready");
  assert.equal(last.snapshot.phase, "lobby");
  assert.ok(last.snapshot.startAt);
  pg.advance(3000);
  assert.equal((await read(room)).phase, "playing");
  return room;
}

const move = (room, side, from, to, promotion) => action(room, side, "move", { from, to, promotion });

async function fixture(fen) {
  const room = await start(await lobby());
  const { state, now } = await pg.store.read(room.code);
  const revision = state.revision;
  const game = new TwinKings(fen);
  state.engine = game.exportState();
  state.clockState = resetClock(state.control, game.turn(), now);
  assert.ok(await pg.store.cas(room.code, revision, { ...state, revision: revision + 1 }));
  return room;
}

test("postgres grants, RLS and private state protect seats including public/authenticated clients", async () => {
  const room = await lobby();
  const [, acl] = await Promise.all([
    assert.rejects(pg.as("anon", "select public.tk_room_read($1)", [room.code]), /permission denied/),
    pg.db.query("select relrowsecurity from pg_class where oid = 'twin_kings_online.rooms'::regclass")
  ]);
  assert.equal(acl.rows[0].relrowsecurity, true);
  await assert.rejects(pg.as("authenticated", "select state from twin_kings_online.rooms"), /permission denied/);
  await assert.rejects(pg.as("authenticated", "select public.tk_room_cas('200000', 0, '{}'::jsonb)"), /permission denied/);
  for (const kind of ["move", "leave", "resign", "takeback", "accept"]) {
    const reply = await request(packet(room.joined, kind, { from: "e2", to: "e4", confirm: true }), G);
    assert.deepEqual(reply, { ok: false, reason: "not-seated", snapshot: null });
  }
  assert.equal((await request({ op: "join", code: room.code }, G)).reason, "full");
  const wire = JSON.stringify(await read(room));
  assert.doesNotMatch(wire, /seats|owner_digest|receipts|[0-9a-f]{64}/);
  assert.equal(room.joined.seat, "b");
});

test("room selection is explicit on collision, and create avoids occupied standard codes", async () => {
  const room = await lobby();
  assert.equal((await request({ op: "resolve", code: room.code })).variant, "twin-kings");
  await pg.db.query("insert into public.online_rooms values ($1,'active'), ($2,'active')", [room.code, "777777"]);
  assert.equal((await request({ op: "resolve", code: room.code })).reason, "ambiguous");
  assert.equal((await request({ op: "resolve", code: "777777" })).variant, "standard");
  assert.equal((await request({ op: "resolve", code: "888888" })).reason, "not-found");
  assert.deepEqual(parseLocator("TK-" + room.code), { code: room.code, explicit: true, variant: "twin-kings" });
  assert.deepEqual(parseLocator("STD-" + room.code), { code: room.code, explicit: true, variant: "standard" });
  assert.deepEqual(parseLocator("https://example.invalid/?room=" + room.code), { code: room.code, explicit: true, variant: "standard" });
  assert.equal(parseLocator("https://example.invalid/?room=" + room.code + "&room=123456"), null);
  assert.equal(parseLocator("https://example.invalid/?tk=" + room.code + "&room=123456"), null);
  const taken = String(Number(room.code) + 1);
  await pg.db.query("insert into public.online_rooms values ($1,'waiting')", [taken]);
  assert.notEqual((await lobby()).code, taken);
});

test("a late Standard collision blocks a directory join and preserves explicit Twin Kings entry", async () => {
  const host = "c".repeat(64);
  const opened = await request({ op: "create", preset: "10+0", seat: "w" }, host);
  const code = opened.snapshot.roomCode;
  assert.equal((await request({ op: "resolve", code })).variant, "twin-kings");
  await pg.db.query("insert into public.online_rooms values ($1,'waiting')", [code]);
  assert.equal((await request({ op: "join", code, route: "directory" }, B)).reason, "ambiguous");
  assert.equal((await request({ op: "snapshot", code }, host)).snapshot.occupied.b, false);
  assert.equal((await request({ op: "join", code, route: "explicit" }, B)).snapshot.seat, "b");
});

test("create retry, vacant seat switching, ready and canonical move ACK", async () => {
  const created = await request({ op: "create", preset: "10+5", seat: "w" }, W);
  const code = created.snapshot.roomCode;
  assert.match(code, /^[0-9]{6}$/);
  assert.equal((await request({ op: "create", preset: "10+5", seat: "w" }, W)).snapshot.roomCode, code);
  const swap = await request(packet(created.snapshot, "seat", { seat: "b" }), W);
  assert.equal(swap.snapshot.seat, "b");
  assert.equal((await request({ op: "join", code, seat: "w" }, B)).snapshot.seat, "w");
  const room = { code, token: B };
  // Independently use the credentials assigned after the seat switch.
  const readyW = await request({ op: "snapshot", code }, B);
  assert.equal((await request(packet(readyW.snapshot, "ready"), B)).ok, true);
  const readyB = await request({ op: "snapshot", code }, W);
  assert.equal((await request(packet(readyB.snapshot, "ready"), W)).ok, true);
  pg.advance(4000);
  const start = await read(room);
  const wire = packet(start, "move", { from: "e2", to: "e4", seat: "b", fen: "ignored" });
  const result = await request(wire, B);
  assert.equal(result.ack, wire.id);
  assert.equal(result.snapshot.sideToMove, "b");
  assert.equal(result.snapshot.clockState.balance.w, 604000);
  const duplicate = await request(wire, B);
  assert.equal(duplicate.duplicate, true);
  assert.deepEqual(duplicate.snapshot.engine, result.snapshot.engine);
  assert.equal((await request({ ...wire, to: "e3" }, B)).reason, "id-reused");
});

test("lost lobby leave ACK is recoverable without giving a former seat later snapshots", async () => {
  const room = await lobby();
  const leave = packet(await read(room), "leave");
  assert.equal((await request(leave, room.token)).ack, leave.id);
  assert.deepEqual(await request(leave, room.token), { ok: true, ack: leave.id, duplicate: true, snapshot: null });
  assert.equal((await request({ op: "snapshot", code: room.code }, room.token)).reason, "not-seated");
});

test("concurrent actions, duplicates and stale game or revision cannot diverge", async () => {
  const room = await start(await lobby());
  const view = await read(room);
  const a = packet(view, "move", { from: "e2", to: "e4" });
  const b = packet(view, "move", { from: "d2", to: "d4" });
  const results = await Promise.all([request(a, room.token), request(b, room.token)]);
  assert.equal(results.filter(x => x.ok).length, 1);
  assert.equal(results.find(x => !x.ok).reason, "stale");
  const final = await read(room, "b");
  assert.equal(final.engine.moves.length, 1);
  const wrongTurn = await action(room, "w", "move", { from: "g2", to: "g4" });
  assert.equal(wrongTurn.reason, "not-your-turn");
  assert.equal((await request(packet(final, "move", { gameNumber: 0, from: "e7", to: "e5" }), B)).reason, "stale");
  assert.equal((await pg.handle({ ...a, rulesVersion: 99 }, room.token)).body.reason, "rules-version");
});

test("check two kings, safe evasion, en passant and promotion preserve the same law", async () => {
  const double = await fixture("k6k/8/8/8/K2r4/8/5B2/3K4 w - - 0 1");
  assert.deepEqual(TwinKings.fromState((await read(double)).engine).checkedKings(), ["a4", "d1"]);
  assert.equal((await move(double, "w", "a4", "a3")).reason, "illegal-move");
  assert.equal((await move(double, "w", "f2", "d4")).ok, true);
  assert.deepEqual(TwinKings.fromState((await read(double)).engine).checkedKings(), ["h8"]);
  const ep = await fixture("k6k/8/8/4KPp1/8/8/8/K7 w - g6 0 2");
  assert.equal((await move(ep, "w", "f5", "g6")).snapshot.engine.moves[0].enPassant, true);
  const pinned = await fixture("k6k/8/8/4KPpr/8/8/8/K7 w - g6 0 2");
  assert.equal((await move(pinned, "w", "f5", "g6")).reason, "illegal-move");
  const castle = await fixture("k5k1/8/8/8/8/8/8/K3K2R w - - 0 1");
  assert.equal((await move(castle, "w", "e1", "g1")).reason, "illegal-move");
  for (const type of ["r", "b", "n"]) {
    const room = await fixture("k6k/4P3/8/8/8/8/8/K6K w - - 0 1");
    assert.equal((await move(room, "w", "e7", "e8", "q")).reason, "illegal-move");
    assert.equal((await move(room, "w", "e7", "e8", type)).snapshot.engine.moves[0].promotion, type);
  }
});

test("mate and automatic draws come from the engine on the server", async () => {
  for (const [fen, side, from, to, reason] of [
    ["k7/8/7k/8/8/8/1R6/2R1K2K w - - 99 1", "w", "c1", "a1", "checkmate"],
    ["r1k4k/8/8/8/n7/8/8/K2K4 b - - 99 1", "b", "a4", "c3", "double-king-checkmate"],
    ["1rk2kr1/8/8/8/8/2r5/8/K6K b - - 0 1", "b", "c3", "c2", "stalemate"],
    ["k6k/8/8/8/8/3b4/2K5/7K w - - 0 1", "w", "c2", "d3", "four-kings"]
  ]) {
    const room = await fixture(fen);
    const result = (await move(room, side, from, to)).snapshot;
    assert.equal(result.phase, "finished");
    assert.equal(result.result.reason, reason);
    assert.equal(result.clockState.side, null);
  }
});

test("takeback 1 ply, expiry, cancellation, decline, quota and cooldown", async () => {
  const room = await start(await lobby());
  pg.advance(5000);
  assert.equal((await move(room, "w", "e2", "e4")).ok, true);
  pg.advance(1000);
  const pending = await action(room, "w", "takeback");
  assert.equal(pending.snapshot.offer.plies, 1);
  pg.advance(2000);
  const accepted = await action(room, "b", "accept", { offerId: pending.snapshot.offer.id });
  assert.equal(accepted.snapshot.engine.moves.length, 0);
  assert.equal(accepted.snapshot.clockState.balance.w, 595000);
  assert.equal(accepted.snapshot.clockState.balance.b, 599000);
  assert.equal((await move(room, "w", "e2", "e4")).ok, true);
  assert.equal((await action(room, "w", "takeback")).reason, "cooldown");
  pg.advance(60_000);
  const second = await action(room, "w", "takeback");
  assert.equal((await action(room, "w", "cancel", { offerId: second.snapshot.offer.id })).ok, true);
  assert.equal((await action(room, "w", "takeback")).reason, "quota");
  const offer = await action(room, "b", "draw");
  assert.equal((await action(room, "w", "decline", { offerId: offer.snapshot.offer.id })).snapshot.notice.reason, "declined");
  await action(room, "b", "draw");
  pg.advance(30_000);
  assert.equal((await read(room)).notice.reason, "expired");
});

test("takeback 2 ply preserves delay carry and rematch resets it", async () => {
  const room = await start(await lobby("custom", { base: 10, mode: "delay", extra: 10 }));
  pg.advance(5000);
  await move(room, "w", "e2", "e4");
  pg.advance(2000);
  await move(room, "b", "e7", "e5");
  pg.advance(4000);
  const offer = await action(room, "w", "takeback");
  assert.equal(offer.snapshot.offer.plies, 2);
  pg.advance(2000);
  const rewind = await action(room, "b", "accept", { offerId: offer.snapshot.offer.id });
  assert.equal(rewind.snapshot.engine.moves.length, 0);
  assert.equal(rewind.snapshot.clockState.used, 10000);
  await action(room, "w", "resign", { confirm: true });
  const again = await action(room, "b", "rematch", { swap: true });
  const newGame = await action(room, "w", "accept", { offerId: again.snapshot.offer.id });
  assert.equal(newGame.snapshot.gameNumber, 2);
  assert.equal(newGame.snapshot.seat, "b");
  assert.equal(newGame.snapshot.clockState.used, 0);
  assert.equal(newGame.snapshot.completed[0].result.reason, "resign");
});

test("server timeout, accepted draw, and explicit leave ACK versus ignored disconnect", async () => {
  const timed = await start(await lobby("60"));
  pg.advance(59_999);
  assert.equal((await read(timed)).phase, "playing");
  pg.advance(1);
  assert.equal((await read(timed)).result.reason, "timeout");
  const draw = await start(await lobby());
  const offer = await action(draw, "w", "draw");
  assert.equal((await action(draw, "b", "accept", { offerId: offer.snapshot.offer.id })).snapshot.result.reason, "draw-agreement");
  const leave = await start(await lobby());
  assert.equal((await action(leave, "w", "leave")).reason, "confirm");
  assert.equal((await read(leave)).phase, "playing");
  pg.advance(2000);
  assert.equal((await read(leave, "b")).phase, "playing");
  const departing = packet(await read(leave), "leave", { confirm: true });
  const acknowledged = await request(departing, leave.token);
  assert.equal(acknowledged.ack, departing.id);
  assert.equal((await request(departing, leave.token)).duplicate, true);
  assert.equal((await read(leave)).departed.w, true);
  assert.equal((await read(leave, "b")).result.reason, "leave-forfeit");
});

test("HTTP accepts configured origin, rejects other origins and oversized body", async () => {
  const serve = pg.http(["https://test.example"]);
  const preflight = await serve(new Request("https://edge.example", { method: "OPTIONS", headers: { Origin: "https://test.example" } }));
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://test.example");
  const blocked = await serve(new Request("https://edge.example", { method: "OPTIONS", headers: { Origin: "https://other.example" } }));
  assert.equal(blocked.status, 403);
  const large = await serve(new Request("https://edge.example", { method: "POST", body: "x".repeat(9000) }));
  assert.equal(large.status, 413);
});
