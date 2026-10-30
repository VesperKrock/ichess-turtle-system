"use strict";

// LOCAL ONLY. Uses an isolated, disposable PostgreSQL container, never config or Supabase.
// Requires a running Docker engine and an ALREADY INSTALLED postgres:17-alpine image.
// No package installation, image pull, external DB connection, or production credentials.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { spawnSync, spawn } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const { Chess } = require(path.join(root, "chess.js"));
const evidence = [];
const container = "ichess-takeback-qa-" + crypto.randomBytes(5).toString("hex");
let started = false;
let assertions = 0;
function docker(args, input) {
  const r = spawnSync("docker", args, { input, encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || String(r.error)).trim());
  return r.stdout.trim();
}
function sql(command) {
  return docker(["exec", "-i", container, "psql", "-U", "postgres", "-qAtX", "-v", "ON_ERROR_STOP=1"], command);
}
function literal(value) { return "'" + String(value).replace(/'/g, "''") + "'"; }
function check(label, fn) { fn(); assertions++; evidence.push(label); console.log("PASS " + label); }
function snapshot(code) {
  const value = sql("select public.online_snapshot(" + literal(code) + ");");
  return value ? JSON.parse(value) : null; // SQL NULL is an SDK data:null response.
}
function tick(ms) { sql("update public.qa_time set t=t+interval '" + Number(ms) + " milliseconds';"); }
function actionSQL(code, client, action, args) {
  return "set role anon; select public.online_action(" + [code, client, action, JSON.stringify(args)].map(literal).join(",") + "::jsonb);";
}
function act(code, client, action, args = {}) {
  const r = snapshot(code).room;
  return JSON.parse(sql(actionSQL(code, client, action, { game: r.game_number, revision: r.history_revision, ply: r.move_count, ...args })));
}
function move(code, from, to, promotion) {
  const r = snapshot(code).room;
  return act(code, r.side_to_move === "white" ? r.white_client_id : r.black_client_id, "move", { from, to, promotion: promotion || null });
}
function fixture(code, moves = [], options = {}) {
  const type = options.type || "increment", base = options.base === undefined ? 15 : options.base;
  const w = options.white === undefined ? base * 60000 : options.white;
  const b = options.black === undefined ? base * 60000 : options.black;
  sql("insert into public.online_rooms(room_code,status,created_by_client_id,white_client_id,black_client_id,game_started,game_started_at," +
    "time_control_type,base_minutes,increment_seconds,delay_seconds,white_time_ms,black_time_ms,clock_running_side,last_clock_update_at,canonical_fen) values(" +
    [code, "active", "W", "W", "B"].map(literal).join(",") + ",true,public._online_now()," + literal(type) + "," + base + "," + (options.increment || 0) + "," + (options.delay || 0) + "," +
    (type === "none" ? "null,null,null,null" : w + "," + b + ",'white',public._online_now()") + "," + literal(options.fen || new Chess().fen()) + ");");
  if (options.fen && options.fen.split(" ")[1] === "b") sql("update public.online_rooms set side_to_move='black',clock_running_side=" + (type === "none" ? "null" : "'black'") + " where room_code=" + literal(code));
  for (const san of moves) {
    const game = new Chess(snapshot(code).room.canonical_fen), m = game.move(san);
    assert(m, san); const result = move(code, m.from, m.to, m.promotion); assert.equal(result.ok, true, JSON.stringify(result));
  }
}
function request(code, side = "W", kind = "takeback") {
  const id = crypto.randomUUID(), result = act(code, side, kind + "-create", { id });
  assert.equal(result.ok, true, JSON.stringify(result)); return id;
}
function live(code) {
  return JSON.parse(sql("select public._online_clock(r,public._online_now()) from public.online_rooms r where room_code=" + literal(code)));
}
function concurrent(command) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-qAtX", "-v", "ON_ERROR_STOP=1"], { windowsHide: true });
    let stdout = "", stderr = ""; child.stdout.on("data", b => { stdout += b; }); child.stderr.on("data", b => { stderr += b; });
    child.on("error", reject); child.on("close", code => code ? reject(new Error(stderr)) : resolve(stdout.trim())); child.stdin.end(command);
  });
}
async function initialize() {
  docker(["run", "--detach", "--pull=never", "--name", container, "--label", "ichess.qa=takeback-v2", "--network", "none", "--env", "POSTGRES_HOST_AUTH_METHOD=trust", "--tmpfs", "/var/lib/postgresql/data:rw", "postgres:17-alpine"]);
  started = true;
  for (let i = 0; i < 60; i++) {
    try { docker(["exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"]); break; }
    catch (error) { if (i === 59) throw error; await new Promise(resolve => setTimeout(resolve, 250)); }
  }
  sql("create role anon; create role authenticated; create publication supabase_realtime;\n" + fs.readFileSync(path.join(root, "docs/supabase-online-schema.sql"), "utf8"));
  const migration = fs.readFileSync(path.join(root, "docs/online-takeback-migration.sql"), "utf8");
  sql(migration); sql(migration);
  sql("grant usage on schema public to anon,authenticated; grant select,insert,update on public.online_rooms to anon; grant select on public.online_moves to anon;");
  // Test-only controllable DB clock, inaccessible to anon. Never part of migration.
  sql("create table public.qa_time(t timestamptz); insert into public.qa_time values('2030-01-01T00:00:00Z'); revoke all on public.qa_time from public; " +
    "create or replace function public._online_now() returns timestamptz language sql volatile set search_path=pg_catalog,public as $$ select t from public.qa_time $$;");
}

function clockCases() {
  let code = 100000;
  for (const requester of ["W", "B"]) {
    for (const resolution of ["accept", "decline", "move", "expire", "cancel"]) {
      const c = String(++code), isWhite = requester === "W", recipient = isWhite ? "B" : "W";
      fixture(c, isWhite ? ["e4"] : ["e4", "e5"]);
      const side = isWhite ? "black" : "white";
      sql("update public.online_rooms set " + side + "_time_ms=819000,last_clock_update_at=public._online_now() where room_code=" + literal(c));
      tick(6000); const id = request(c, requester), before = snapshot(c).room;
      assert.equal(live(c)[side], 813000);
      tick(resolution === "expire" ? 35000 : 28000);
      assert.equal(live(c)[side], resolution === "expire" ? 778000 : 785000);
      if (resolution === "move") assert.equal(move(c, isWhite ? "e7" : "g1", isWhite ? "e5" : "f3").ok, true);
      else if (resolution === "expire") assert.equal(act(c, recipient, "takeback-accept", { id }).reason, "expired");
      else assert.equal(act(c, resolution === "cancel" ? requester : recipient, "takeback-" + resolution, { id }).ok, true);
      const after = snapshot(c);
      check("A " + requester + " " + resolution + " actual ms", () => {
        assert.equal(live(c)[side], resolution === "accept" ? 813000 : resolution === "expire" ? 778000 : 785000);
        if (["decline", "cancel", "expire"].includes(resolution)) assert.equal(after.room.last_clock_update_at, before.last_clock_update_at);
        assert.equal(after.room.move_count, before.move_count + (resolution === "move" ? 1 : resolution === "accept" ? -1 : 0));
        assert.equal(after.offers[0].status, resolution === "accept" ? "accepted" : resolution === "expire" ? "expired" : resolution === "cancel" ? "cancelled" : "declined");
      });
    }
    for (const resolution of ["accept", "decline", "move"]) {
      const c = String(++code), isWhite = requester === "W", recipient = isWhite ? "B" : "W";
      fixture(c, isWhite ? ["e4", "e5"] : ["e4", "e5", "Nf3"]);
      sql("update public.online_rooms set white_time_ms=" + (isWhite ? 690000 : 760000) + ",black_time_ms=" + (isWhite ? 760000 : 690000) + ",last_clock_update_at=public._online_now() where room_code=" + literal(c));
      const id = request(c, requester); tick(15000);
      if (resolution === "move") assert.equal(move(c, isWhite ? "g1" : "b8", isWhite ? "f3" : "c6").ok, true);
      else assert.equal(act(c, recipient, "takeback-" + resolution, { id }).ok, true);
      check("B " + requester + " " + resolution + " 11:15 / 12:40", () => {
        const clock = live(c); assert.equal(clock[isWhite ? "white" : "black"], 675000); assert.equal(clock[isWhite ? "black" : "white"], 760000);
        if (resolution === "move") assert.equal(snapshot(c).offers[0].status, "cancelled");
      });
    }
  }
  fixture("100100", ["e4"], { white: 900000, black: 5000 });
  const id = request("100100"); tick(10000);
  check("timeout wins before refund", () => {
    const result = act("100100", "B", "takeback-accept", { id }); assert.equal(result.reason, "timeout");
    const s = snapshot("100100"); assert.equal(s.room.result, "white-win"); assert.equal(s.room.black_time_ms, 0); assert.equal(s.moves.length, 1);
  });
  for (const plies of [1, 2]) {
    const c = "10010" + (1 + plies); fixture(c, plies === 1 ? ["e4"] : ["e4", "e5"], { increment: 10 });
    const before = live(c), id = request(c); tick(5000); assert.equal(act(c, "B", "takeback-accept", { id }).ok, true);
    check("Fischer revoke " + plies + " ply exactly once", () => {
      assert.equal(live(c).white, before.white - 10000 - (plies === 2 ? 5000 : 0));
      assert.equal(live(c).black, before.black - (plies === 2 ? 10000 : 0));
      const balances = live(c); assert.equal(act(c, "B", "takeback-accept", { id }).ok, false); assert.deepEqual(live(c), balances);
      assert.equal(move(c, "d2", "d4").ok, true); assert.equal(live(c).white, balances.white + 10000);
    });
  }
  fixture("100104", ["e4"], { increment: 10 }); sql("update public.online_rooms set white_time_ms=5000 where room_code='100104'");
  const low = request("100104"), beforeLow = snapshot("100104");
  check("insufficient increment revocation aborts ALL writes", () => {
    assert.throws(() => act("100104", "B", "takeback-accept", { id: low }), /increment-revocation-insufficient/);
    assert.deepEqual(snapshot("100104").room, beforeLow.room); assert.deepEqual(snapshot("100104").moves, beforeLow.moves); assert.equal(snapshot("100104").offers[0].status, "pending");
  });
  for (const base of [0, 15]) for (const elapsed of [0, 3000, 10000, 13000]) {
    if (base === 0 && elapsed >= 10000) continue;
    const c = String(++code); fixture(c, [], { type: "delay", base, delay: 10 }); tick(elapsed);
    assert.equal(move(c, "e2", "e4").ok, true); tick(2000); const id = request(c); tick(2000);
    assert.equal(act(c, "B", "takeback-accept", { id }).ok, true);
    check("delay base=" + base + " elapsed=" + elapsed + " no fresh allowance", () => {
      const r = snapshot(c).room; assert.equal(r.delay_consumed_ms, Math.min(10000, elapsed));
      assert.equal(r.white_time_ms, Math.max(0, base * 60000 - Math.max(0, elapsed - 10000)));
      tick(1000); assert.equal(move(c, "d2", "d4").ok, true);
      // Recipient's earlier consideration consumes delay; base=0 only returns pending debit.
      assert.equal(snapshot(c).room.delay_consumed_ms, base === 0 ? 2000 : 4000);
    });
  }
  fixture("100110", ["e4", "e5"], { type: "delay", base: 15, delay: 10 }); tick(3000);
  const d = request("100110"); tick(2000); assert.equal(act("100110", "B", "takeback-accept", { id: d }).ok, true);
  check("two-ply delay retains requester current-turn thought", () => assert.equal(snapshot("100110").room.delay_consumed_ms, 5000));
  fixture("100112", ["e4", "e5"], { type: "delay", base: 15, delay: 10 });
  // A previous one-ply undo can leave carry on the current, not-yet-replayed turn.
  sql("insert into public.online_replay_delays values('100112',1,3,4000); update public.online_rooms set delay_consumed_ms=4000 where room_code='100112'");
  const folded = request("100112"); act("100112", "B", "takeback-accept", { id: folded });
  check("folded delay carry is charged once across later replayed turns", () => {
    assert.equal(snapshot("100112").room.delay_consumed_ms, 4000);
    move("100112", "d2", "d4"); move("100112", "d7", "d5"); assert.equal(snapshot("100112").room.delay_consumed_ms, 0);
  });
  fixture("100111", ["e4"], { type: "none", base: 0 }); const u = request("100111"); tick(28000); act("100111", "B", "takeback-accept", { id: u });
  check("untimed has no fabricated clocks", () => { const r = snapshot("100111").room; assert.equal(r.white_time_ms, null); assert.equal(r.black_time_ms, null); assert.equal(r.clock_running_side, null); });
}

function workflowCases() {
  fixture("200001", ["e4"]); const id = request("200001"), before = snapshot("200001");
  check("idempotent create + exclusive draw/takeback", () => {
    assert.equal(act("200001", "W", "takeback-create", { id }).ok, true);
    assert.equal(act("200001", "B", "draw-create", { id: crypto.randomUUID() }).reason, "offer-pending");
    assert.equal(snapshot("200001").offers.length, 1);
  });
  check("illegal or stale move leaves pending offer + history + clocks", () => {
    assert.equal(move("200001", "e7", "e4").reason, "illegal-move");
    assert.equal(act("200001", "B", "move", { from: "e7", to: "e5", revision: -1 }).reason, "stale-history");
    assert.deepEqual(snapshot("200001").room, before.room); assert.deepEqual(snapshot("200001").offers, before.offers);
  });
  check("wrong seat / sender accept / recipient cancel denied", () => {
    assert.equal(act("200001", "X", "takeback-accept", { id }).reason, "not-seated");
    assert.equal(act("200001", "W", "takeback-accept", { id }).reason, "wrong-role");
    assert.equal(act("200001", "B", "takeback-cancel", { id }).reason, "wrong-role");
  });
  act("200001", "W", "takeback-cancel", { id });
  check("cooldown 60s + two requests per game", () => {
    assert.equal(act("200001", "W", "takeback-create", { id: crypto.randomUUID() }).reason, "cooldown");
    tick(60000); const second = request("200001"); act("200001", "B", "takeback-decline", { id: second }); tick(60000);
    assert.equal(act("200001", "W", "takeback-create", { id: crypto.randomUUID() }).reason, "request-limit");
  });
  act("200001", "W", "resign"); act("200001", "W", "rematch-offer");
  const rematchAt = snapshot("200001").room.rematch_offer_at;
  assert.equal(act("200001", "B", "rematch-accept", { offerAt: rematchAt }).ok, true);
  sql("update public.online_rooms set white_ready=true,black_ready=true,start_countdown_at=public._online_now()-interval '3 seconds' where room_code='200001'");
  assert.equal(act("200001", "B", "start").ok, true); move("200001", "e2", "e4"); move("200001", "e7", "e5");
  request("200001", "W");
  check("new game resets exhausted quota after color swap", () => { const s = snapshot("200001"); assert.equal(s.room.game_number, 2); assert.equal(s.offers.length, 1); assert.equal(s.offers[0].by_color, "black"); });
  fixture("200002", []);
  check("no own move / not started / finished / wrong game", () => {
    assert.equal(act("200002", "W", "takeback-create", { id: crypto.randomUUID() }).reason, "no-own-move");
    assert.equal(act("200002", "W", "takeback-create", { id: crypto.randomUUID(), game: 99 }).reason, "stale-game");
    sql("update public.online_rooms set game_started=false where room_code='200002'");
    assert.equal(act("200002", "W", "takeback-create", { id: crypto.randomUUID() }).reason, "not-active");
    sql("update public.online_rooms set game_started=true where room_code='200002'"); act("200002", "W", "resign");
    assert.equal(act("200002", "W", "takeback-create", { id: crypto.randomUUID() }).reason, "not-active");
  });
  for (const sender of ["W", "B"]) for (const mover of ["W", "B"]) {
    const c = "2000" + (sender === "W" ? "1" : "2") + (mover === "W" ? "1" : "2");
    fixture(c, mover === "B" ? ["e4"] : []); request(c, sender, "draw");
    move(c, mover === "W" ? "e2" : "e7", mover === "W" ? "e4" : "e5");
    check("draw committed move " + sender + " -> " + mover, () => assert.equal(snapshot(c).offers[0].status, sender === mover ? "cancelled" : "declined"));
  }
  fixture("200030", ["e4"]); const draw = request("200030", "W", "draw"); tick(5000); const liveBefore = live("200030"); act("200030", "B", "draw-accept", { id: draw });
  check("draw accept no refund", () => { const r = snapshot("200030").room; assert.equal(r.status, "finished"); assert.equal(r.black_time_ms, liveBefore.black); });
  act("200030", "W", "rematch-offer"); const oldGame = snapshot("200030").room;
  const rematch = act("200030", "B", "rematch-accept", { offerAt: oldGame.rematch_offer_at });
  check("rematch swaps colors + preserves old game history", () => {
    assert.equal(rematch.ok, true, JSON.stringify(rematch)); const s = snapshot("200030"); assert.equal(s.room.game_number, 2); assert.equal(s.room.white_client_id, "B"); assert.equal(s.moves.length, 0); assert.equal(s.offers.length, 0);
    assert.equal(sql("select count(*) from public.online_moves where room_code='200030' and game_number=1"), "1");
  });
  fixture("200040", ["e4"]); const rollback = request("200040"); const revision = snapshot("200040").room.history_revision;
  act("200040", "B", "takeback-accept", { id: rollback }); move("200040", "d2", "d4");
  check("reused ply has fresh ID + monotonic revision + no orphan", () => {
    const s = snapshot("200040"); assert.equal(s.moves.length, 1); assert.equal(s.moves[0].ply, 1); assert.equal(s.moves[0].from_square, "d2");
    assert.equal(s.room.history_revision, revision + 2); assert.equal(s.room.last_move_id, s.moves[0].id);
  });
  check("RLS/EXECUTE prevent direct clock/history/offer writes", () => {
    for (const q of ["update public.online_rooms set white_time_ms=999999 where room_code='200040'", "delete from public.online_moves", "insert into public.online_moves(room_code,ply,from_square,to_square,by_client_id,by_color) values('200040',2,'e7','e5','B','black')", "select public._online_now()", "update public.online_offers set status='accepted'"]) {
      assert.throws(() => sql("set role anon; " + q), /permission denied|online-rpc-required/);
    }
  });
  fixture("200050", ["e4"]); const failedId = request("200050"), initial = snapshot("200050");
  sql("create function public.qa_fail() returns trigger language plpgsql as $$ begin raise exception 'qa-midway-failure'; end $$; create trigger qa_midway before update on public.online_rooms for each row when (old.room_code='200050') execute function public.qa_fail();");
  check("injected DB failure rolls back insert AND resolution", () => {
    assert.throws(() => move("200050", "e7", "e5"), /qa-midway-failure/);
    assert.deepEqual(snapshot("200050"), initial); assert.equal(snapshot("200050").offers[0].id, failedId);
  });
  sql("drop trigger qa_midway on public.online_rooms; drop function public.qa_fail();");
}

function boundaryCases() {
  for (const elapsed of [29999, 30000]) {
    const code = elapsed === 29999 ? "210001" : "210002";
    fixture(code, ["e4"]); const id = request(code); tick(elapsed);
    check("TTL exact boundary " + elapsed + " ms", () => assert.equal(act(code, "B", "takeback-accept", { id }).ok, elapsed < 30000));
  }
  fixture("210003", ["e4"]); const id = request("210003");
  check("stale request ID and cross-game request cannot resolve", () => {
    assert.equal(act("210003", "B", "takeback-accept", { id: crypto.randomUUID() }).reason, "stale-offer");
    assert.equal(act("210003", "B", "takeback-accept", { id, game: 2 }).reason, "stale-game");
    assert.equal(snapshot("210003").offers[0].status, "pending");
  });
  check("rematch/false finish/early flag cannot bypass a live pending offer", () => {
    assert.equal(act("210003", "B", "rematch-offer").ok, false);
    assert.equal(act("210003", "B", "finish", { result: "black-win", fen: "FAKE" }).reason, "not-terminal");
    assert.equal(act("210003", "B", "flag", { flaggedSide: "white" }).reason, "not-flagged");
    assert.equal(snapshot("210003").offers[0].status, "pending");
  });
  fixture("210004", ["e4"]); const historyId = request("210004");
  sql("delete from public.online_moves where room_code='210004'");
  check("corrupt history refuses rollback", () => assert.equal(act("210004", "B", "takeback-accept", { id: historyId }).reason, "history-mismatch"));
  fixture("210005", ["e4"], { type: "delay", base: 15, delay: 10 }); const legacyId = request("210005");
  sql("update public.online_moves set delay_used_ms=null where room_code='210005'");
  check("legacy missing delay evidence refuses without partial writes", () => {
    assert.throws(() => act("210005", "B", "takeback-accept", { id: legacyId }), /legacy-delay-history/);
    assert.equal(snapshot("210005").offers[0].status, "pending"); assert.equal(sql("select count(*) from public.online_replay_delays where room_code='210005'"), "0");
  });
  fixture("210006", [], { type: "delay", base: 0, delay: 60 }); tick(40000); move("210006", "e2", "e4"); move("210006", "e7", "e5");
  tick(20000); const exhaustedId = request("210006"); tick(1000);
  check("60s per move cannot mint a fresh allowance on two-ply replay", () => {
    assert.throws(() => act("210006", "B", "takeback-accept", { id: exhaustedId }), /delay-replay-exhausted/);
    assert.equal(snapshot("210006").room.move_count, 2); assert.equal(snapshot("210006").offers[0].status, "pending");
  });
  for (const resolution of ["decline", "cancel", "expire"]) {
    const c = "21001" + ["decline", "cancel", "expire"].indexOf(resolution); fixture(c, ["e4"], { increment: 10 });
    const id = request(c), before = snapshot(c).room; tick(resolution === "expire" ? 30000 : 5000);
    act(c, resolution === "cancel" ? "W" : "B", "takeback-" + (resolution === "expire" ? "accept" : resolution), { id });
    check("Fischer " + resolution + " does not revoke or refund", () => {
      const r = snapshot(c).room; assert.equal(r.white_time_ms, before.white_time_ms); assert.equal(r.black_time_ms, before.black_time_ms); assert.equal(r.last_clock_update_at, before.last_clock_update_at);
    });
  }
  fixture("210020", ["e4", "e5"], { increment: 10 }); const blackId = request("210020", "B"); tick(5000);
  check("Fischer black requester mirror", () => {
    assert.equal(act("210020", "W", "takeback-accept", { id: blackId }).ok, true);
    const r = snapshot("210020").room; assert.equal(r.black_time_ms, 900000); assert.equal(r.white_time_ms, 910000);
  });
  fixture("210021", [], { type: "delay", base: 0, delay: 60 }); tick(60000);
  check("base=0 delay timeout exactly at 60s", () => {
    assert.equal(act("210021", "W", "takeback-create", { id: crypto.randomUUID() }).reason, "timeout"); assert.equal(snapshot("210021").room.flagged_side, "white");
  });
  fixture("210022", ["e4"], { type: "delay", base: 15, delay: 10 });
  sql("update public.online_rooms set black_time_ms=0 where room_code='210022'");
  check("zero main balance in a base-time delay game cannot become per-move time", () => assert.equal(act("210022", "W", "takeback-create", { id: crypto.randomUUID() }).reason, "timeout"));
  fixture("210030", ["e4"]); act("210030", "W", "resign"); act("210030", "B", "leave");
  check("finished room vacant seat can rejoin without changing game", () => {
    assert.equal(act("210030", "NEW", "join-finished", { name: "New player" }).ok, true);
    const r = snapshot("210030").room; assert.equal(r.status, "finished"); assert.equal(r.black_client_id, "NEW"); assert.equal(r.move_count, 1);
  });
  fixture("210031", []); sql("update public.online_rooms set game_started=false,clock_running_side=null,last_clock_update_at=null,white_ready=true,black_ready=true,start_countdown_at=public._online_now()-interval '3 seconds' where room_code='210031'");
  check("server start anchors + no client time authority", () => {
    assert.equal(act("210031", "W", "start", { now: "2099-01-01", white_time_ms: 1 }).ok, true);
    const r = snapshot("210031").room; assert.equal(r.white_time_ms, 900000); assert.equal(r.game_started, true);
  });
  fixture("210032", ["e4"]); const sideId = request("210032");
  sql("update public.online_rooms set side_to_move='white' where room_code='210032'");
  check("legacy header/FEN side mismatch cannot move or rollback", () => {
    assert.equal(act("210032", "W", "move", { from: "e7", to: "e5" }).reason, "history-mismatch");
    assert.equal(act("210032", "B", "takeback-accept", { id: sideId }).reason, "history-mismatch");
  });
  fixture("210033", ["e4"]); sql("update public.online_moves set fen_after=null where room_code='210033'");
  check("NULL legacy FEN fails closed rather than bypassing boolean guard", () => assert.equal(act("210033", "W", "takeback-create", { id: crypto.randomUUID() }).reason, "history-mismatch"));
  check("migration refuses pre-existing orphan/corrupt history atomically", () => {
    const before = snapshot("210032");
    assert.throws(() => sql(fs.readFileSync(path.join(root, "docs/online-takeback-migration.sql"), "utf8")), /legacy-history-inconsistent/);
    assert.deepEqual(snapshot("210032"), before);
  });
  check("all game histories remain contiguous except intentionally corrupted fixture", () => {
    assert.equal(sql("select count(*) from public.online_rooms r where room_code<>'210004' and move_count<>(select count(*) from public.online_moves m where m.room_code=r.room_code and m.game_number=r.game_number)"), "0");
  });
}

async function raceCases() {
  for (const first of ["takeback-accept", "move", "resign", "leave"]) {
    const code = String(300001 + ["takeback-accept", "move", "resign", "leave"].indexOf(first));
    fixture(code, ["e4"]); const id = request(code), r = snapshot(code).room;
    const args = { game: 1, ply: 1, revision: r.history_revision, id, from: "e7", to: "e5" };
    // First session holds the room lock. Second action actually waits on that lock.
    const firstAction = first;
    const secondAction = first === "takeback-accept" ? "move" : "takeback-accept";
    const one = concurrent("begin; select room_code from public.online_rooms where room_code=" + literal(code) + " for update; select pg_sleep(0.8); " + actionSQL(code, "B", firstAction, args) + " commit;");
    await new Promise(resolve => setTimeout(resolve, 200));
    const two = concurrent(actionSQL(code, "B", secondAction, args));
    const results = await Promise.all([one, two]); const second = JSON.parse(results[1]);
    check("real row-lock race: " + first + " wins", () => {
      assert.equal(second.ok, false); const s = snapshot(code); assert.equal(s.moves.length, s.room.move_count);
      assert.equal(s.offers[0].status, first === "takeback-accept" ? "accepted" : first === "move" ? "declined" : "cancelled");
    });
  }
  fixture("300010", ["e4"]); const id = request("300010"), r = snapshot("300010").room;
  const args = { game: 1, revision: r.history_revision, ply: 1, id };
  const results = await Promise.all([concurrent(actionSQL("300010", "B", "takeback-accept", args)), concurrent(actionSQL("300010", "B", "takeback-accept", args))]);
  check("two concurrent accepts refund only once", () => {
    assert.equal(results.map(JSON.parse).filter(r => r.ok).length, 1); assert.equal(snapshot("300010").moves.length, 0);
  });
  fixture("300011", ["e4"]); const draw = request("300011", "W", "draw"), header = snapshot("300011").room;
  const moveArgs = { game: 1, revision: header.history_revision, ply: 1, from: "e7", to: "e5" };
  const moves = await Promise.all([concurrent(actionSQL("300011", "B", "move", moveArgs)), concurrent(actionSQL("300011", "B", "move", moveArgs))]);
  check("duplicate simultaneous moves commit one row and one decline", () => {
    assert.equal(moves.map(JSON.parse).filter(r => r.ok).length, 1); const s = snapshot("300011"); assert.equal(s.moves.length, 2); assert.equal(s.offers[0].id, draw); assert.equal(s.offers[0].resolution, "declined-by-move");
  });
  fixture("300012", ["e4"]); const late = request("300012"); tick(29000);
  const locker = concurrent("begin; select room_code from public.online_rooms where room_code='300012' for update; select pg_sleep(1.2); commit;");
  await new Promise(resolve => setTimeout(resolve, 200));
  const waiting = concurrent(actionSQL("300012", "B", "takeback-accept", { game: 1, id: late }));
  tick(2000); await locker;
  const lateResult = JSON.parse(await waiting);
  check("expiry time is read AFTER waiting on room lock", () => assert.equal(lateResult.reason, "expired"));
}

function chessRuleCases() {
  let count = 0;
  const games = [
    ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7", "Re1", "b5", "Bb3", "d6"],
    ["e4", "a6", "e5", "d5", "exd6", "cxd6"],
    ["f3", "e5", "g4", "Qh4#"],
    ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"]
  ];
  for (const [index, moves] of games.entries()) {
    const code = String(400001 + index); fixture(code, []); const game = new Chess();
    for (const notation of moves) {
      const before = game.fen(), m = game.move(notation), result = move(code, m.from, m.to, m.promotion);
      assert.equal(result.ok, true, JSON.stringify(result)); const row = snapshot(code).moves.at(-1);
      assert.equal(row.fen_before, before); assert.equal(row.fen_after, game.fen()); assert.equal(row.notation, m.san); count++;
    }
  }
  check("server legality / FEN / SAN match chess.js across " + count + " plies", () => {
    assert.equal(snapshot("400003").room.result_reason, "checkmate");
    assert.equal(snapshot("400004").room.result_reason, "threefold");
    assert.equal(JSON.parse(sql("select public._online_terminal('4k3/8/8/8/8/8/8/R3K3 w - - 100 1','no-room',1)")).reason, "draw");
    assert.equal(JSON.parse(sql("select public._online_terminal('4k3/8/8/8/8/8/8/4K3 w - - 0 1','no-room',1)")).reason, "insufficient");
  });
  const fens = ["4k3/P7/8/8/8/8/8/4K3 w - - 0 1", "4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1", "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"];
  for (const fen of fens) {
    const game = new Chess(fen), legal = new Map(game.moves({ verbose: true }).map(m => [m.from + m.to + (m.promotion || ""), m]));
    const candidates = [];
    for (const from of ["a7", "e2", "e1", "a1"]) for (const to of ["a8", "e8", "e7", "f2", "d2", "g1", "c1"]) for (const promotion of [null, "q", "n"]) {
      candidates.push({ from, to, promotion, key: from + to + (promotion || "") });
    }
    const lines = sql(candidates.map(c => "select coalesce(public._online_try_move(" + literal(fen) + "," + ((8 - Number(c.from[1])) * 8 + c.from.charCodeAt(0) - 96) + "," + ((8 - Number(c.to[1])) * 8 + c.to.charCodeAt(0) - 96) + "," + (c.promotion ? literal(c.promotion) : "null") + "),'ILLEGAL');").join("\n")).split(/\r?\n/);
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i], expected = legal.get(c.key);
      // chess.js tolerates a promotion hint on non-promotions; the RPC rejects it.
      const valid = expected && (!c.promotion || expected.promotion);
      if (valid) { const copy = new Chess(fen); copy.move(expected); assert.equal(lines[i], copy.fen(), c.key); }
      else assert.equal(lines[i], "ILLEGAL", c.key);
    }
    check("counterexample legality matrix " + fen, () => assert.equal(lines.length, candidates.length));
  }
  let seed = 20261030;
  const random = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  for (let sample = 0; sample < 3; sample++) {
    const code = String(410001 + sample); fixture(code, []); const game = new Chess(), statements = [], expected = [];
    for (let ply = 0; ply < 40 && !game.game_over(); ply++) {
      const legal = game.moves({ verbose: true }), m = legal[random(legal.length)]; game.move(m); expected.push({ fen: game.fen(), san: m.san });
      statements.push(actionSQL(code, ply % 2 ? "B" : "W", "move", { game: 1, ply, revision: ply, from: m.from, to: m.to, promotion: m.promotion || null }));
    }
    const actual = sql(statements.join("\n")).split(/\r?\n/).map(JSON.parse);
    check("differential chess.js seeded sample " + sample + " / " + actual.length + " plies", () => {
      actual.forEach((result, i) => { assert.equal(result.ok, true, JSON.stringify(result)); assert.equal(result.snapshot.room.canonical_fen, expected[i].fen); assert.equal(result.snapshot.moves.at(-1).notation, expected[i].san); });
    });
  }
}

function adapterCases() {
  const calls = [], timers = [], storage = new Map([["ichessOnlineClientId", "W"]]);
  fixture("500001", ["e4"]);
  let delayed = null;
  let offline = false;
  const client = {
    rpc: async (name, args) => {
      calls.push(name);
      if (offline) throw new Error("qa-offline");
      if (delayed) { const fn = delayed; delayed = null; return fn(); }
      try { return { data: name === "online_snapshot" ? snapshot(args.p_room_code) : JSON.parse(sql(actionSQL(args.p_room_code, args.p_client_id, args.p_action, args.p_args))) }; }
      catch (error) { return { error: { message: error.message } }; }
    },
    from: () => ({ select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: snapshot("500001").room }; } })
  };
  const context = { console, setInterval: fn => { timers.push(fn); return timers.length; }, clearInterval() {}, setTimeout: () => 1, clearTimeout() {}, Date, Math,
    window: { crypto, localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
      ICHESS_SUPABASE_CONFIG: { enabled: true, url: "http://127.0.0.1:1", anonKey: "local-test-only" },
      supabase: { createClient: () => client } } };
  context.localStorage = context.window.localStorage;
  vm.runInNewContext(fs.readFileSync(path.join(root, "online-supabase.js"), "utf8"), context);
  const api = context.window.IChessSupabaseOnline;
  return (async () => {
    const adapter = api.createSupabaseOnlineRoomAdapter(); assert(adapter, "adapter config fixture must match real API");
    assert.equal(await adapter.leaveRoom(), null);
    check("empty adapter can leave during Local/settings initialization", () => assert.equal(calls.length, 0));
    const bundles = []; adapter.onCanonical(b => bundles.push(b)); await adapter.restoreRoom("500001");
    const id = crypto.randomUUID(); assert.equal((await adapter.requestUndo(id)).ok, true);
    assert.equal(adapter.getSnapshot().pendingOffer.id, id);
    const old = snapshot("500001"); act("500001", "B", "takeback-accept", { id });
    await adapter.refreshSnapshot();
    check("adapter canonical rollback includes lower ply and clears seen tracking", () => assert.equal(bundles.at(-1).moves.length, 0));
    delayed = async () => ({ data: old }); await adapter.refreshSnapshot();
    check("adapter ignores out-of-order stale snapshot", () => assert.equal(adapter.getSnapshot().moveCount, 0));
    const response = await adapter.sendMove({ move: { from: "d2", to: "d4", color: "black", san: "FAKE" }, fenAfter: "FAKE" });
    check("adapter atomic RPC only + reused ply + ignores fake SAN/FEN/color", () => {
      assert.equal(response.ok, true); assert.equal(bundles.at(-1).moves[0].notation, "d4"); assert.equal(adapter.getSnapshot().moveCount, 1); assert(calls.includes("online_action"));
    });
    const before = adapter.getSnapshot().historyRevision; const failed = await adapter.sendMove({ move: { from: "d2", to: "d5" } });
    check("failed submit refreshes canonical rather than claiming success", () => { assert.equal(failed.ok, false); assert.equal(adapter.getSnapshot().historyRevision, before); });
    assert.equal((await adapter.offerDraw()).ok, true);
    const pending = snapshot("500001").offers.find(offer => offer.status === "pending");
    delayed = async () => ({ error: { message: "qa-transport-failure" } });
    const rejected = await adapter.sendMove({ move: { from: "g1", to: "f3" } });
    check("transport failure cannot decline/cancel a pending offer", () => { assert.equal(rejected.ok, false); assert.deepEqual(snapshot("500001").offers.find(offer => offer.status === "pending"), pending); });
    offline = true;
    const disconnected = await adapter.sendMove({ move: { from: "g1", to: "f3" } });
    check("lost connection requires resync and preserves offer", () => {
      assert.equal(disconnected.ok, false); assert.equal(adapter.getSnapshot().syncRequired, true); assert.equal(adapter.getSnapshot().pendingOffer.id, pending.id);
    });
    offline = false; await adapter.refreshSnapshot();
    check("reconnect clears sync guard from canonical DB snapshot", () => assert.equal(adapter.getSnapshot().syncRequired, false));
    const inconsistent = snapshot("500001"); inconsistent.moves = [];
    delayed = async () => ({ data: inconsistent });
    await assert.rejects(adapter.refreshSnapshot(), error => error.reason === "db-contract-mismatch");
    check("mismatched header/history fails closed without combining generations", () => assert.equal(adapter.getSnapshot().syncRequired, true));
    await adapter.retryConnection();
    let deliverOld;
    const oldBundle = snapshot("500001");
    delayed = () => new Promise(resolve => { deliverOld = resolve; });
    const stalePoll = adapter.refreshSnapshot();
    await new Promise(setImmediate);
    assert.equal(typeof deliverOld, "function");
    await adapter.leaveRoom(); deliverOld({ data: oldBundle }); await stalePoll;
    check("late old-room poll cannot resurrect a left session", () => assert.equal(adapter.getSnapshot(), null));
  })();
}

async function contractCases() {
  fixture("600001", []); fixture("600002", []);
  const source = fs.readFileSync(path.join(root, "online-supabase.js"), "utf8");
  function harness(mode, side = "W", code = "600001") {
    let now = Date.now();
    const state = { mode, calls: [], writes: [], timers: new Map(), events: [] };
    let timerId = 0;
    class TestDate extends Date { static now() { return now; } }
    const storage = new Map([["ichessOnlineClientId", side]]);
    const client = {
      async rpc(name, args) {
        state.calls.push({ name, args });
        if (state.mode === "offline") throw new Error("qa-offline");
        if (state.mode === "503") return { status: 503, error: { code: "", message: "qa unavailable" } };
        if ((state.mode === "snapshot-missing" || state.mode === "404") && name === "online_snapshot" || state.mode === "action-missing" && name === "online_action") {
          return { status: 404, error: { code: state.mode === "404" ? undefined : "PGRST202", message: "qa function unavailable" } };
        }
        if (args.p_room_code === null) return { data: name === "online_snapshot" ? null : { ok: false, reason: "room-not-found" } };
        if (name === "online_snapshot") {
          const bundle = snapshot(code);
          if (state.mode === "bad-snapshot") delete bundle.room.history_revision;
          return { data: bundle };
        }
        if (state.mode === "fake-success") return { data: { ok: true } };
        if (state.mode === "unconfirmed-move") return { data: { ok: true, snapshot: snapshot(code) } };
        return { data: JSON.parse(sql(actionSQL(args.p_room_code, args.p_client_id, args.p_action, args.p_args))) };
      },
      from(table) {
        return {
          select() { return this; }, eq() { return this; },
          insert() { state.writes.push(table + ":insert"); throw new Error("unexpected-legacy-write"); },
          update() { state.writes.push(table + ":update"); throw new Error("unexpected-legacy-write"); },
          async maybeSingle() { return { data: snapshot(code).room }; }
        };
      }
    };
    const localStorage = { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) };
    const context = { console, Date: TestDate, Math, localStorage,
      setInterval: fn => { const id = ++timerId; state.timers.set(id, fn); return id; }, clearInterval: id => state.timers.delete(id),
      setTimeout: () => ++timerId, clearTimeout() {},
      window: { crypto, localStorage, ICHESS_SUPABASE_CONFIG: { url: "http://127.0.0.1:1", anonKey: "local-test-only" }, supabase: { createClient: () => client } }
    };
    vm.runInNewContext(source, context);
    const adapter = context.window.IChessSupabaseOnline.createSupabaseOnlineRoomAdapter();
    adapter.onConnectionStatus(event => state.events.push(event.phase));
    return { state, adapter, async advance(ms) { now += ms; Array.from(state.timers.values()).forEach(fn => fn()); await new Promise(setImmediate); } };
  }

  for (const mode of ["snapshot-missing", "action-missing", "404"]) {
    const h = harness(mode);
    await assert.rejects(h.adapter.createRoom({}), error => error.reason === "db-contract-mismatch");
    const count = h.state.calls.length;
    await assert.rejects(h.adapter.joinRoom("600001"));
    await assert.rejects(h.adapter.restoreRoom("600001"));
    for (let i = 0; i < 8; i++) await h.advance(60000);
    assert.equal((await h.adapter.sendMove({ move: { from: "e2", to: "e4" } })).ok, false);
    check("R2 " + mode + ": preflight blocks writes and repeated 404 polling", () => {
      assert.equal(h.adapter.getConnectionStatus().phase, "schema-mismatch"); assert.equal(h.adapter.getSnapshot(), null);
      assert.equal(h.state.calls.length, count); assert.equal(h.state.writes.length, 0); assert.equal(h.state.timers.size, 0);
    });
  }
  const white = harness("snapshot-missing"), black = harness("snapshot-missing", "B");
  await assert.rejects(white.adapter.restoreRoom("600001")); await assert.rejects(black.adapter.restoreRoom("600001"));
  move("600001", "e2", "e4");
  white.state.mode = black.state.mode = "healthy";
  await white.adapter.retryConnection(); await black.adapter.retryConnection();
  check("R2 manual Retry fetches the same confirmed e4 for both colors", () => {
    for (const h of [white, black]) {
      const r = h.adapter.getSnapshot(); assert.equal(r.positionVerified, true); assert.equal(r.moveCount, 1); assert.equal(r.canonicalFen, snapshot("600001").room.canonical_fen);
      assert.equal(h.state.writes.length, 0);
    }
    assert.equal(white.adapter.getSnapshot().isMyTurn, false); assert.equal(black.adapter.getSnapshot().isMyTurn, true);
  });
  black.state.mode = "action-missing";
  const denied = await black.adapter.sendMove({ move: { from: "e7", to: "e5" } });
  const blockedCount = black.state.calls.length;
  await black.advance(180000); await black.adapter.requestUndo();
  check("R2 missing action during a game never reports a move delivered", () => {
    assert.equal(denied.ok, false); assert.equal(denied.reason, "db-contract-mismatch"); assert.equal(snapshot("600001").room.move_count, 1);
    assert.equal(black.adapter.getSnapshot().positionVerified, false); assert.equal(black.adapter.getSnapshot().isMyTurn, false); assert.equal(black.state.calls.length, blockedCount);
  });
  black.state.mode = "healthy"; await black.adapter.retryConnection();
  assert.equal((await black.adapter.sendMove({ move: { from: "e7", to: "e5" } })).ok, true);
  await white.adapter.refreshSnapshot();
  check("R2 recovered action commits e5 once and both canonical boards match", () => {
    assert.equal(snapshot("600001").moves.length, 2); assert.equal(white.adapter.getSnapshot().canonicalFen, black.adapter.getSnapshot().canonicalFen);
  });
  const reloaded = harness("healthy", "B"); await reloaded.adapter.restoreRoom("600001");
  check("R2 F5-style restore starts from confirmed full history", () => { assert.equal(reloaded.adapter.getSnapshot().moveCount, 2); assert.equal(reloaded.adapter.getSnapshot().positionVerified, true); });

  for (const mode of ["bad-snapshot", "fake-success", "unconfirmed-move"]) {
    const h = harness(mode === "bad-snapshot" ? mode : "healthy", "W", "600002");
    if (mode === "bad-snapshot") await assert.rejects(h.adapter.restoreRoom("600002"));
    else {
      await h.adapter.restoreRoom("600002"); h.state.mode = mode;
      assert.equal((await h.adapter.sendMove({ move: { from: "e2", to: "e4" } })).ok, false);
    }
    check("R2 " + mode + ": incompatible data fails closed", () => {
      assert.equal(h.adapter.getConnectionStatus().phase, "schema-mismatch"); assert.equal(h.adapter.getSnapshot().positionVerified, false); assert.equal(snapshot("600002").moves.length, 0);
    });
  }
  for (const mode of ["offline", "503"]) {
    const h = harness("healthy", "W", "600002"); await h.adapter.restoreRoom("600002"); h.state.mode = mode;
    await assert.rejects(h.adapter.refreshSnapshot()); const first = h.state.calls.length;
    await h.advance(1); assert.equal(h.state.calls.length, first);
    for (let i = 0; i < 10; i++) await h.advance(60000);
    const bounded = h.state.calls.length;
    for (let i = 0; i < 10; i++) await h.advance(60000);
    check("R2 " + mode + ": transient failure has bounded backoff, separate diagnostic", () => {
      assert.equal(h.adapter.getConnectionStatus().phase, "offline"); assert.equal(h.state.calls.length, bounded); assert.equal(h.adapter.getSnapshot().isMyTurn, false);
    });
    h.state.mode = "healthy"; await h.adapter.retryConnection();
    check("R2 " + mode + ": Retry reenables only after canonical recovery", () => assert.equal(h.adapter.getSnapshot().positionVerified, true));
  }
}

async function main() {
  const startedAt = Date.now();
  const watchdog = setTimeout(() => {
    console.error("FAIL Online regression timed out; an unresolved async test must not exit green.");
    if (started) docker(["rm", "--force", container]);
    process.exit(1);
  }, 600000);
  try {
    await initialize(); check("migration applies twice on real PostgreSQL", () => assert.equal(sql("select count(*) from pg_proc where proname='online_action'"), "1"));
    clockCases(); workflowCases(); boundaryCases(); await raceCases(); chessRuleCases(); await adapterCases(); await contractCases();
    const artifactDir = fs.mkdtempSync(path.join(os.tmpdir(), "ichess-takeback-evidence-"));
    fs.writeFileSync(path.join(artifactDir, "results.json"), JSON.stringify({ passed: assertions, milliseconds: Date.now() - startedAt, evidence }, null, 2));
    console.log("ONLINE TAKEBACK: " + assertions + "/" + assertions + " PASS; evidence " + artifactDir);
  } finally {
    clearTimeout(watchdog);
    if (started) docker(["rm", "--force", container]);
  }
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
