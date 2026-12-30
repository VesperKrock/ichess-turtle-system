import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { Chess } from "../../chess.js";
import rules from "./rules.js";
import { variantOnlineService, version } from "./online/service.mjs";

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
