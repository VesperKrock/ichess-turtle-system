import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Chess } from "../../chess.js";
import rules from "./rules.js";
import { variantOnlineService, version } from "./online/service.mjs";
import { chess960 } from "./chess960.mjs";

const module = process.env.ICHESS_PGLITE_MODULE;
const { PGlite } = await import(module ? pathToFileURL(module).href : "@electric-sql/pglite");
export const sequences = {
  "three-check": ["e2e4", "d7d5", "f1b5", "c7c6", "b5c6", "b8d7", "c6d7"],
  "king-of-the-hill": ["e2e4", "a7a6", "e1e2", "a6a5", "e2e3", "a5a4", "e3d4"]
};
const white = "a".repeat(64);
const black = "b".repeat(64);
const other = "c".repeat(64);
const moveArgs = path => ({ kind: "move", from: path.slice(0, 2), to: path.slice(2) });
const protocol = (variantId, params) => ({ variantId, rulesVersion: version, ...params });

async function harness() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(await readFile(new URL("../../supabase/migrations/20261229160000_extra_8x8_online.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../../supabase/migrations/20261230131851_chess960_extra_8x8.sql", import.meta.url), "utf8"));
  let now = 1_000_000;
  let nextCode = 769450;

  const as = (role, sql, params = []) => db.transaction(async tx => {
    await tx.exec("set local role " + role);
    return (await tx.query(sql, params)).rows;
  });
  async function rpc(name, args) {
    const parameters = args.map((_, i) => "$" + (i + 1)).join(",");
    const [{ data }] = await as("service_role", "select public.extra8_" + name + "(" + parameters + ") as data", args);
    return data && typeof data === "object" ? { ...data, now } : data;
  }

  const store = {
    read: code => rpc("room_read", [code]),
    owner: digest => rpc("room_owner", [digest]),
    create: (code, digest, state) => rpc("room_create", [code, digest, JSON.stringify(state)]),
    cas: (code, rev, state) => rpc("room_cas", [code, rev, JSON.stringify(state)]),
    admit: scope => rpc("admit", [scope]),
    legacyExists: code => code === "769451"
  };
  const service = variantOnlineService(store, { allocate: () => String(++nextCode) });
  const handle = async (variant, params, credential) => (await service(protocol(variant, params), credential)).body;
  return { db, handle, as, advance: ms => { now += ms; } };
}

for (const [mode, id, moves] of [
  ["fixed-king", 518, ["e2e4", "a7a6", "g1f3", "a6a5", "f1e2", "a5a4", "e1h1"]],
  ["full-960", 3, ["f1g1", "f8g8"]]
]) {
  test("Chess960 " + mode + " canonical lobby setup, castling, clock, reload and rematch", async () => {
    const h = await harness();
    try {
      const call = (credential, args) => h.handle("chess960", args, credential);
      const createArgs = { op: "create", seat: "w", name: "White", preset: "custom",
        custom: { type: "increment", baseMinutes: 5, incrementSeconds: 3, delaySeconds: 0 } };
      assert.equal((await call(white, { ...createArgs, setup: { mode: "fixed-king", id: 3 } })).reason, "input");
      assert.equal((await call(white, { ...createArgs, setup: { mode, id, fen: "arbitrary" } })).reason, "input");
      let room = (await call(white, { ...createArgs, setup: { mode: "fixed-king", id: 518 } })).snapshot;
      const code = room.roomCode;
      const act = async (credential, args) => {
        const reply = await call(credential, { op: "action", code, gameNumber: room.gameNumber,
          revision: room.revision, id: crypto.randomUUID(), ...args });
        room = reply.snapshot ?? room;
        return reply;
      };
      assert.equal(room.canEditSetup, true);
      assert.equal(room.setupHost, undefined);
      assert.equal((await h.handle("three-check", { op: "join", code }, black)).reason, "not-found");
      assert.equal((await h.handle("king-of-the-hill", { op: "join", code }, black)).reason, "not-found");
      const joined = await call(black, { op: "join", code, seat: "b" });
      assert.equal(joined.snapshot.canEditSetup, false);
      room = joined.snapshot;
      assert.equal((await act(black, { kind: "setup", setup: { mode, id } })).reason, "wrong-seat");
      assert.equal((await act(black, { kind: "ready" })).ok, true);
      assert.equal((await act(white, { kind: "setup", setup: { mode, id } })).ok, true);
      const setup = chess960.setup(mode, id);
      assert.deepEqual(room.engine.setup, setup);
      assert.equal(room.engine.fen, setup.fen);
      assert.deepEqual(room.ready, { w: false, b: false });
      assert.equal((await act(white, { kind: "ready" })).ok, true);
      assert.equal((await act(black, { kind: "ready" })).ok, true);
      assert.equal((await act(white, { kind: "setup", setup: { mode, id } })).reason, "setup-locked");
      h.advance(3100);
      room = (await call(white, { op: "snapshot", code })).snapshot;
      assert.equal(room.phase, "playing");
      assert.equal(await h.as("service_role", "select count(*)::int as n from extra_8x8_online.rooms").then(rows => rows[0].n), 1);
      await assert.rejects(h.as("authenticated", "select * from extra_8x8_online.rooms"), /permission denied/i);
      assert.equal((await act(black, moveArgs("a7a6"))).reason, "not-your-turn");
      assert.equal((await act(white, moveArgs("a1a8"))).reason, "illegal-move");
      const game = chess960.create(setup);
      for (const [i, path] of moves.entries()) {
        h.advance(100);
        const args = moveArgs(path);
        assert.ok(game.makeMove(args));
        assert.equal((await act(i % 2 ? black : white, args)).ok, true, path);
        assert.equal(room.engine.fen, game.fen());
      }
      assert.match(room.engine.moves.at(-1).san, /^O-O/);
      assert.ok(room.clockState.balance.w > 300000);
      assert.deepEqual((await call(black, { op: "snapshot", code })).snapshot.engine, room.engine);
      assert.equal((await act(black, { kind: "resign", confirm: true })).ok, true);
      assert.equal(room.result.winner, "w");
      assert.equal((await act(white, { kind: "rematch", swap: true })).ok, true);
      assert.equal((await act(black, { kind: "accept", offerId: room.offer.id })).ok, true);
      assert.equal(room.gameNumber, 2);
      assert.deepEqual(room.engine.setup, setup);
      assert.equal(room.engine.fen, setup.fen);
      assert.equal(room.canEditSetup, false);
      assert.equal((await call(white, { op: "snapshot", code })).snapshot.canEditSetup, true);
    } finally {
      await h.db.close();
    }
  });
}

async function open(h, variant, time = { type: "none" }) {
  let room;
  const act = async (credential, args) => {
    const request = { op: "action", code: room.roomCode, gameNumber: room.gameNumber,
      revision: room.revision, id: crypto.randomUUID(), ...args };
    const reply = await h.handle(variant, request, credential);
    if (reply.snapshot) room = reply.snapshot;
    return { ...reply, request };
  };
  const created = await h.handle(variant, { op: "create", seat: "w", name: "White", preset: "custom", custom: time }, white);
  assert.equal(created.ok, true);
  assert.notEqual(created.snapshot.roomCode, "769451");
  room = created.snapshot;
  const code = room.roomCode;
  const cross = variant === "three-check" ? "king-of-the-hill" : "three-check";
  assert.equal((await h.handle(cross, { op: "join", code }, black)).reason, "not-found");
  const joined = await h.handle(variant, { op: "join", code, seat: "b", name: "Black", bots: 3 }, black);
  assert.equal(joined.ok, true);
  room = joined.snapshot;
  assert.deepEqual(room.names, { w: "White", b: "Black" });
  assert.deepEqual(room.occupied, { w: true, b: true });
  assert.equal((await h.handle(variant, { op: "join", code }, other)).reason, "full");
  assert.equal((await h.handle(variant, { op: "snapshot", code }, other)).reason, "not-seated");
  assert.equal((await act(white, { kind: "ready" })).ok, true);
  assert.equal((await act(black, { kind: "ready" })).ok, true);
  h.advance(3100);
  room = (await h.handle(variant, { op: "snapshot", code }, white)).snapshot;
  assert.equal(room.phase, "playing");
  return { refresh: () => room, act, code };
}

for (const variant of Object.keys(sequences)) {
  test(variant + " uses private seats, CAS, server validation, resume and rematch", async () => {
    const h = await harness();
    try {
      await assert.rejects(h.as("anon", "select * from extra_8x8_online.rooms"), /permission denied/i);
      await assert.rejects(h.as("authenticated", "select public.extra8_room_read('123456')"), /permission denied/i);
      await assert.rejects(h.as("anon", "select public.extra8_room_cas('123456',0,'{}')"), /permission denied/i);
      const { act, code, refresh } = await open(h, variant, { type: "increment", baseMinutes: 10, incrementSeconds: 5, delaySeconds: 0 });
      assert.equal((await act(black, moveArgs("e7e5"))).reason, "not-your-turn");
      assert.equal((await act(white, moveArgs("e1e4"))).reason, "illegal-move");
      assert.equal((await act(white, { kind: "finish", result: "white-win" })).reason, "input");

      const local = rules.create(Chess, variant);
      let turn = white;
      for (const path of sequences[variant]) {
        const { from, to } = moveArgs(path);
        assert.ok(local.makeMove({ from, to }));
        h.advance(200);
        const result = await act(turn, { ...moveArgs(path), checkCount: { w: 0, b: 0 }, result: "black-win", winner: "b" });
        assert.equal(result.ok, true, path);
        assert.equal(result.snapshot.engine.fen, local.fen());
        assert.deepEqual(result.snapshot.engine.lives, local.lives());
        const duplicate = await h.handle(variant, result.request, turn);
        assert.equal(duplicate.duplicate, true);
        turn = turn === white ? black : white;
      }

      assert.deepEqual(refresh().result, local.status());
      assert.equal(refresh().clockState.side, null);
      assert.ok(refresh().clockState.balance.w > 600000);
      assert.equal((await act(turn, moveArgs("a4a3"))).ok, false);
      const resumed = await h.handle(variant, { op: "snapshot", code }, black);
      assert.equal(resumed.snapshot.seat, "b");
      assert.deepEqual(resumed.snapshot.result, local.status());
      assert.equal((await act(white, { kind: "rematch", swap: true })).ok, true);
      assert.equal((await act(black, { kind: "accept", offerId: refresh().offer.id })).ok, true);
      assert.equal(refresh().gameNumber, 2);
      assert.equal(refresh().completed[0].result.reason, local.status().reason);
      assert.deepEqual(refresh().engine.lives, { w: 3, b: 3 });
    } finally {
      await h.db.close();
    }
  });
}

test("Delay clock is authoritative and untimed games retain alternation", async () => {
  const h = await harness();
  try {
    const room = await open(h, "three-check", { type: "delay", baseMinutes: 0, delaySeconds: 10, incrementSeconds: 0 });
    h.advance(10_500);
    assert.equal((await room.act(white, moveArgs("e2e4"))).reason, "stale");
    assert.deepEqual(room.refresh().result, { state: "win", winner: "b", reason: "timeout" });
    assert.equal(room.refresh().engine.moves.length, 0);
    const untimed = await harness();
    try {
      const room = await open(untimed, "king-of-the-hill");
      untimed.advance(1_000_000);
      assert.equal((await room.act(white, moveArgs("e2e4"))).ok, true);
      assert.equal((await room.act(black, moveArgs("a7a6"))).ok, true);
    } finally {
      await untimed.db.close();
    }
  } finally {
    await h.db.close();
  }
});
