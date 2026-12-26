import assert from "node:assert/strict";
import { test } from "node:test";
import { TwinKings } from "../twin-kings/engine.mjs";
import { makeTransport, pollDelay, savedSeat, SEAT_KEY } from "../twin-kings/online/client.mjs";

const roomCode = "234567";
const roomId = "local-transport-fixture";
const baseTime = 2_000_000;
const engine = new TwinKings().exportState();
const initial = { variantId: "twin-kings", rulesVersion: 1, phase: "playing", seat: "w", sideToMove: "w",
  engine, roomCode, roomId, revision: 1, gameNumber: 1, serverTime: baseTime };
const config = { url: "http://127.0.0.1/isolated" };
const response = result => new Response(JSON.stringify(result));

function fixture(t, handle, storage = new Map()) {
  t.mock.method(globalThis, "fetch", (_url, input) => handle(JSON.parse(input.body)));
  const transport = makeTransport(config, {
    storage: {
      getItem: key => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    interval: 3000
  });
  t.after(() => transport.stop());
  return transport;
}

test("conditional polling updates time and reuses the installed board", async t => {
  const transport = fixture(t, input => {
    if (input.op === "create") return response({ ok: true, snapshot: initial });
    assert.equal(input.roomId, roomId);
    assert.equal(input.revision, 1);
    return response({ ok: true, unchanged: true, roomId, revision: 1, serverTime: baseTime + 100 });
  });
  await transport.connect("create");
  const board = transport.state().boardGame;
  await transport.sync();
  assert.equal(transport.state().boardGame, board);
  assert.equal(transport.state().snapshot.serverTime, baseTime + 100);
  assert.equal(transport.state().connected, true);
  assert.ok(Math.abs(transport.state().serverNow() - (baseTime + 100)) < 100);
});

test("lower-time higher revision wins over a pending old poll", async t => {
  let resolvePoll;
  const paused = new Promise(resolve => { resolvePoll = resolve; });
  const game = new TwinKings();
  game.makeMove({ from: "e2", to: "e4" });
  const next = { ...initial, revision: 2, serverTime: baseTime - 100, engine: game.exportState(), sideToMove: "b" };
  const transport = fixture(t, input => {
    if (input.op === "create") return response({ ok: true, snapshot: initial });
    if (input.op === "snapshot") return paused;
    return response({ ok: true, ack: input.id, snapshot: next });
  });
  await transport.connect("create");
  const poll = transport.sync();
  assert.equal((await transport.send("move", { from: "e2", to: "e4" })).ok, true);
  resolvePoll(response({ ok: true, unchanged: true, roomId, revision: 1, serverTime: baseTime + 200 }));
  await poll;
  assert.equal(transport.state().snapshot.revision, 2);
  assert.equal(transport.state().boardGame.turn(), "b");
});

test("malformed leave ACK cannot detach a seat and retry keeps the action ID", async t => {
  let id;
  let recovered = false;
  const transport = fixture(t, input => {
    if (input.op === "create") return response({ ok: true, snapshot: initial });
    if (!id) {
      id = input.id;
      return response({ ok: true, ack: id, snapshot: { ...initial, roomId: "wrong-room" } });
    }
    assert.equal(input.id, id);
    return response({ ok: true, ack: id, duplicate: true, snapshot: { ...initial, revision: 2,
      phase: "finished", departed: { w: true, b: false } } });
  });
  await transport.connect("create");
  const lost = await transport.send("leave", { confirm: true }, value => { recovered = value.ok; });
  assert.equal(lost.ok, false);
  assert.equal(transport.state().snapshot.phase, "playing");
  assert.equal(recovered, false);
  await transport.sync();
  assert.equal(recovered, true);
  assert.equal(transport.state().snapshot.departed.w, true);
});

test("definitively invalid remembered seats expire while uncertain restores preserve them", async t => {
  const memory = new Map([[SEAT_KEY, JSON.stringify({ code: roomCode, token: "e".repeat(64) })]]);
  let reason = "unavailable";
  const transport = fixture(t, () => response({ ok: false, reason }), memory);
  const storage = { getItem: key => memory.get(key) };
  assert.equal((await transport.connect("restore")).reason, "unavailable");
  assert.ok(savedSeat(storage));
  reason = "not-seated";
  assert.equal((await transport.connect("restore")).reason, "not-seated");
  assert.equal(savedSeat(storage), null);
});

test("polling keeps the active interval and backs off in quiet phases", () => {
  assert.equal(pollDelay("playing", 0, false), 650);
  assert.equal(pollDelay("lobby", 0, false), 1200);
  assert.equal(pollDelay("finished", 0, false), 2200);
  assert.equal(pollDelay("playing", 0, true), 2500);
  assert.equal(pollDelay("playing", 5, false), 5200);
});
