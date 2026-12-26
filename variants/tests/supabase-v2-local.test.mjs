import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { pgHarness } from "./online-pg-harness.mjs";

let pg;
const room = "700001";
const white = "isolated-white";
const black = "isolated-black";
const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
before(async () => { pg = await pgHarness({ legacy: true }); });
after(async () => pg?.db.close());

async function snapshot(code, role = "anon") {
  return (await pg.as(role, "select public.online_snapshot($1) as data", [code]))[0].data;
}
async function action(code, seat, kind, args = {}, role = "anon") {
  return (await pg.as(role, "select public.online_action($1,$2,$3,$4::jsonb) as data",
    [code, seat, kind, JSON.stringify(args)]))[0].data;
}

test("legacy SQL exposes exact V2 signatures and protects offer and delay rows", async () => {
  const rows = await pg.db.query(`
    select proname, proargnames, provolatile,
      has_function_privilege('anon', oid, 'execute') as anon_exec,
      has_function_privilege('authenticated', oid, 'execute') as auth_exec
    from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('online_snapshot','online_action') order by proname
  `);
  assert.deepEqual(rows.rows.map(r => [r.proname, r.proargnames, r.anon_exec, r.auth_exec]), [
    ["online_action", ["p_room_code", "p_client_id", "p_action", "p_args"], true, true],
    ["online_snapshot", ["p_room_code"], true, true]
  ]);
  assert.notEqual(rows.rows[1].provolatile, "v");
  await assert.rejects(pg.as("anon", "select * from public.online_offers"), { code: "42501" });
  await assert.rejects(pg.as("authenticated", "select * from public.online_replay_delays"), { code: "42501" });
  const publication = await pg.db.query("select tablename from pg_publication_tables where pubname='supabase_realtime'");
  assert.ok(publication.rows.some(r => r.tablename === "online_rooms"));
  assert.equal(await snapshot("799999"), null);
  assert.deepEqual(await action(null, null, "contract-check"), { ok: false, reason: "room-not-found" });
});

test("read-only catalog checklist runs on the isolated SQL and reports exact exposure", async () => {
  const sql = await readFile(new URL("../tools/v2-catalog-readonly.sql", import.meta.url), "utf8");
  const results = await pg.db.exec(sql);
  const { online_v2_catalog: report } = results[1].rows[0];
  assert.deepEqual(report.functions.map(r => r.name), ["online_action", "online_snapshot"]);
  assert.ok(report.functions.every(r => r.returns === "jsonb" && r.authenticated_execute && r.anon_execute));
  const names = Object.fromEntries(report.relations.map(r => [r.name, r]));
  assert.ok(names.online_rooms.rls && names.online_rooms.anon_update && names.online_rooms.publications.includes("supabase_realtime"));
  assert.ok(names.online_offers.rls && !names.online_offers.anon_select && !names.online_replay_delays.authenticated_select);
});

test("V2 move ACK, Fischer time and one-ply takeback round-trip against the isolated SQL", async () => {
  await pg.db.transaction(async tx => tx.query(`
    insert into public.online_rooms
      (room_code,status,created_by_client_id,white_client_id,black_client_id,white_ready,black_ready,start_countdown_at,
       time_control_type,base_minutes,increment_seconds)
    values ($1,'active',$2,$2,$3,true,true,clock_timestamp()- interval '4 seconds','increment',10,5)
  `, [room, white, black]));
  assert.deepEqual(await action(room, "isolated-outsider", "start"), { ok: false, reason: "not-seated" });
  const started = await action(room, white, "start");
  assert.equal(started.ok, true);
  const opening = await snapshot(room);
  assert.equal(opening.room.canonical_fen, startFen);
  const args = { game: opening.room.game_number, ply: 0, revision: opening.room.history_revision, from: "e2", to: "e4" };
  const move = await action(room, white, "move", args);
  assert.equal(move.ok, true);
  assert.equal(move.snapshot.room.side_to_move, "black");
  assert.equal(move.snapshot.moves.length, 1);
  assert.equal(move.snapshot.moves[0].notation, "e4");
  assert.ok(move.snapshot.room.white_time_ms > 600000 && move.snapshot.room.white_time_ms <= 605000);
  assert.equal((await action(room, white, "move", args)).reason, "stale-history");
  const id = crypto.randomUUID();
  const ask = await action(room, white, "takeback-create", { id, game: args.game, ply: 1,
    revision: move.snapshot.room.history_revision });
  assert.equal(ask.ok, true);
  const rollback = await action(room, black, "takeback-accept", { id, game: args.game }, "authenticated");
  assert.equal(rollback.ok, true);
  assert.equal(rollback.snapshot.room.canonical_fen, startFen);
  assert.equal(rollback.snapshot.moves.length, 0);
  assert.ok(rollback.snapshot.room.white_time_ms <= 600000);
});
