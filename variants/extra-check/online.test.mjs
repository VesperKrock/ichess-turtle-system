import assert from "node:assert/strict";
import { test } from "node:test";
import { Chess } from "../../chess.js";
import rules from "./rules.js";
import { variantOnlineService, version } from "./online/service.mjs";
import { chess960 } from "./chess960.mjs";
import duck from "./duck.js";
import { onlineService } from "../twin-kings/online/service.mjs";
import { createQaPostgres } from "./online/postgres-qa.mjs";
export const sequences = {
  "three-check": ["e2e4", "d7d5", "f1b5", "c7c6", "b5c6", "b8d7", "c6d7"],
  "king-of-the-hill": ["e2e4", "a7a6", "e1e2", "a6a5", "e2e3", "a5a4", "e3d4"]
};
const white = "a".repeat(64);
const black = "b".repeat(64);
const other = "c".repeat(64);
const moveArgs = path => ({ kind: "move", from: path.slice(0, 2), to: path.slice(2) });
const protocol = (variantId, params) => ({ variantId, rulesVersion: version, ...params });

async function harness({ withAtomic = false } = {}) {
  let now = 1_000_000;
  let nextCode = 769450;
  const { db, store, as } = await createQaPostgres({ withAtomic, clock: () => now, legacyExists: code => code === "769451" });
  const service = variantOnlineService(store, { allocate: () => String(++nextCode) });
  const handle = async (variant, params, credential) => (await service(protocol(variant, params), credential)).body;
  return { db, handle, as, store, advance: ms => { now += ms; } };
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

test("Duck Online stores complete turns atomically, with seat clocks and exact idempotence", async () => {
  const h = await harness();
  try {
    const variant = "duck-chess";
    const { act, code, refresh } = await open(h, variant, { type: "increment", baseMinutes: 1, incrementSeconds: 2, delaySeconds: 0 });
    const initial = refresh();
    const read = seat => h.handle(variant, { op: "snapshot", code }, seat).then(reply => reply.snapshot);
    h.advance(400);
    assert.equal((await act(white, moveArgs("e2e4"))).reason, "illegal-move");
    assert.equal((await act(white, { ...moveArgs("e2e4"), duck: "e4" })).reason, "illegal-move");
    const pending = await read(black);
    assert.equal(pending.revision, initial.revision);
    assert.deepEqual(pending.engine, initial.engine);
    assert.equal(pending.clockState.anchor, initial.clockState.anchor);
    assert.equal(pending.clockState.side, "w");
    const { request, snapshot } = await act(white, { ...moveArgs("e2e4"), duck: "e3", winner: "b" });
    assert.equal(snapshot.revision, initial.revision + 1);
    assert.equal(snapshot.sideToMove, "b");
    assert.equal(snapshot.engine.phase, "piece-move");
    assert.equal(snapshot.engine.duck, "e3");
    assert.equal(snapshot.engine.moves[0].san, "e4@e3");
    assert.equal(snapshot.result, null);
    assert.equal(snapshot.clockState.balance.w, 61500);
    assert.equal((await h.handle(variant, request, white)).ok, true);
    assert.equal((await h.handle(variant, { ...request, duck: "e2" }, white)).ok, false);
    assert.equal((await act(black, { ...moveArgs("e7e5"), duck: "e3" })).reason, "illegal-move");
    const competing = ["a3", "b3"].map(duck => h.handle(variant, {
      op: "action", code, id: crypto.randomUUID(), gameNumber: snapshot.gameNumber,
      revision: snapshot.revision, ...moveArgs("e7e5"), duck
    }, black));
    assert.equal((await Promise.all(competing)).filter(reply => reply.ok).length, 1);
    const current = await read(white);
    assert.equal(current.engine.moves.length, 2);
    assert.equal(current.revision, snapshot.revision + 1);
    const dark = await read(black);
    assert.deepEqual(dark.engine, current.engine);
    assert.equal(dark.seat, "b");
    assert.equal((await act(white, { kind: "finish", result: "white-win" })).reason, "input");
    await assert.rejects(h.as("authenticated", "select * from extra_8x8_online.rooms"), /permission denied/i);
    const disabled = variantOnlineService(h.store, { allowDuckAdmission: false });
    assert.equal((await disabled(protocol(variant, { op: "create", seat: "w", preset: "custom", custom: { type: "none" } }), other)).body.ok, false);
    assert.equal((await disabled(protocol(variant, { op: "snapshot", code }), white)).body.ok, true);
    h.advance(70000);
    const flagged = await read(black);
    assert.equal(flagged.result.reason, "timeout");
    assert.equal(flagged.result.winner, "b");
    assert.equal(flagged.engine.moves.length, 2);
  } finally { await h.db.close(); }
});

test("Duck Online ends on king capture before a placement and rebuilds the same canonical result", async () => {
  const h = await harness();
  try {
    const { act, code } = await open(h, "duck-chess");
    const sequence = ["e2e4@a3", "f7f6@b3", "d1h5@c3", "g7g5@a3"];
    for (const [index, turn] of sequence.entries()) {
      const [path, duck] = turn.split("@");
      assert.equal((await act(index % 2 ? black : white, { ...moveArgs(path), duck })).ok, true);
    }
    assert.equal((await act(white, { ...moveArgs("h5e8"), duck: "b3" })).reason, "illegal-move");
    const result = await act(white, moveArgs("h5e8"));
    assert.equal(result.snapshot.phase, "finished");
    assert.deepEqual(result.snapshot.result, { state: "win", winner: "w", reason: "capture-king" });
    assert.equal(result.snapshot.engine.duck, "a3");
    assert.equal(result.snapshot.engine.moves.at(-1).san, "Qxe8");
    assert.deepEqual(rules.fromState(Chess, "duck-chess", result.snapshot.engine).status(), result.snapshot.result);
    assert.deepEqual((await h.handle("duck-chess", { op: "snapshot", code }, black)).snapshot.result, result.snapshot.result);
  } finally { await h.db.close(); }
});

test("Atomic Online derives blast and result from legal moves in a single PostgreSQL commit", async () => {
  const h = await harness({ withAtomic: true });
  try {
    const variant = "atomic";
    const { act, code, refresh } = await open(h, variant, { type: "increment", baseMinutes: 1, incrementSeconds: 2, delaySeconds: 0 });
    assert.equal((await act(white, { ...moveArgs("e1e4"), winner: "w" })).reason, "illegal-move");
    const game = rules.create(Chess, variant);
    for (const [index, path] of ["g1f3", "a7a6", "f3e5", "a6a5"].entries()) {
      const args = moveArgs(path);
      h.advance(200);
      assert.ok(game.makeMove(args));
      assert.equal((await act(index % 2 ? black : white, args)).ok, true);
      assert.equal(refresh().engine.fen, game.fen());
    }
    const previous = refresh();
    h.advance(350);
    const input = moveArgs("e5f7");
    assert.ok(game.makeMove(input));
    const resolved = await act(white, { ...input, winner: "b", explosion: { removed: [] }, fen: previous.engine.fen });
    assert.equal(resolved.ok, true);
    const { state } = await h.store.read(code);
    assert.equal(state.revision, previous.revision + 1);
    assert.equal(state.phase, "finished");
    assert.equal(state.clockState.side, null);
    assert.equal(state.clockState.balance.w, previous.clockState.balance.w - 350 + 2000);
    assert.deepEqual(state.result, { state: "win", winner: "w", reason: "king-explosion" });
    assert.deepEqual(state.engine, JSON.parse(JSON.stringify(game.exportState())));
    assert.equal(state.engine.moves.at(-1).explosion.center, "f7");
    assert.ok(state.engine.moves.at(-1).explosion.removed.some(man => man.square === "e8" && man.type === "k"));
    assert.deepEqual((await h.handle(variant, { op: "snapshot", code }, black)).snapshot.engine, state.engine);
    assert.equal((await h.handle(variant, resolved.request, white)).duplicate, true);
    assert.equal((await h.store.read(code)).state.revision, state.revision);
    assert.equal((await act(white, { kind: "rematch", swap: false })).ok, true);
    assert.equal((await act(black, { kind: "accept", offerId: refresh().offer.id })).ok, true);
    assert.equal(refresh().engine.moves.length, 0);
    assert.equal(refresh().gameNumber, 2);
  } finally { await h.db.close(); }
});

test("the Atomic Edge admission flag excludes new Atomic rooms and preserves existing seats", async () => {
  const h = await harness({ withAtomic: true });
  try {
    const variant = "atomic";
    const { code } = await open(h, variant);
    const pause = variantOnlineService(h.store, { allowAtomicAdmission: false });
    const create = { op: "create", seat: "w", preset: "custom", custom: { type: "none" } };
    assert.equal((await pause(protocol(variant, create), other)).body.reason, "admission-paused");
    assert.equal((await pause(protocol(variant, { op: "snapshot", code }), white)).body.ok, true);
    const legacy = await h.handle("duck-chess", { ...create, name: "Legacy Duck" }, other);
    assert.equal(legacy.snapshot.engine.variantId, "duck-chess");
  } finally { await h.db.close(); }
});

test("Duck Online commits the fowling winner, final position and stopped clock in PostgreSQL", async () => {
  const fen = "K7/PP6/8/8/8/8/8/7k b - - 0 1";
  const fixture = {
    variantId: "duck-chess", rulesVersion: version, compoundMove: true,
    promotion: ["q", "r", "b", "n", undefined], createGame: () => duck.create(fen),
    fromState(state) {
      const game = duck.create(fen);
      for (const move of state.moves) assert.ok(game.makeMove(move));
      assert.equal(game.fen(), state.fen);
      return game;
    }
  };
  const h = await harness();
  try {
    const variant = fixture.variantId;
    const service = onlineService(h.store, { rules: fixture, namedSeats: true,
      allocate: () => "123456", timeControl: () => ({ baseMs: 60000, incrementMs: 0, delayMs: 0 }) });
    const handle = async (id, params, token) => id === variant
      ? (await service(protocol(id, params), token)).body
      : h.handle(id, params, token);
    const { act, code, refresh } = await open({ ...h, handle }, variant);
    const before = refresh();
    assert.equal(before.clockState.side, "b");
    h.advance(100);
    assert.equal((await act(black, moveArgs("h1h2"))).reason, "illegal-move");
    assert.equal((await h.store.read(code)).state.revision, before.revision);

    const turn = { ...moveArgs("h1h2"), duck: "b8" };
    const local = duck.create(fen);
    assert.ok(local.makeMove(turn));
    const committed = await act(black, turn);
    assert.equal(committed.ok, true);
    const { state } = await h.store.read(code);
    assert.equal(state.revision, before.revision + 1);
    assert.equal(state.phase, "finished");
    assert.deepEqual(state.result, { state: "win", winner: "w", reason: "fowling" });
    assert.deepEqual(state.result, local.status());
    assert.deepEqual(state.engine, JSON.parse(JSON.stringify(local.exportState())));
    assert.equal(state.clockState.side, null);
    assert.equal(state.clockState.balance.b, before.clockState.balance.b - 200);
    assert.deepEqual((await handle(variant, { op: "snapshot", code }, white)).snapshot.engine, state.engine);
  } finally { await h.db.close(); }
});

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
