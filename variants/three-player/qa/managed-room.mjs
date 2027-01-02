import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { writeFileSync, unlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { RULE_VERSION, positionKey, settlePosition } from "../engine.mjs";

const project = "wbdegnlpcetjugkqaszn";
const endpoint = "https://" + project + ".supabase.co/functions/v1/three-player-online";

export async function managedAPI(key, body, token) {
  const response = await fetch(endpoint, { method: "POST", headers: {
    "Content-Type": "application/json", apikey: key, ...(token ? { "x-three-player-seat": token } : {})
  }, signal: AbortSignal.timeout(12000), body: JSON.stringify({ ruleVersion: RULE_VERSION, ...body }) });
  return { status: response.status, body: await response.json() };
}

export async function readRoom(key, code, credential) {
  const reply = await managedAPI(key, { type: "read", code }, credential);
  assert.equal(reply.status, 200, "Managed room read");
  return reply.body;
}

// QA setup only. Fence the write to this run's authenticated creator, match and revision.
// All gameplay, adjudication, and timeout writes are sent through the public APIs or Cron.
export function prepareQAState(output, view, creatorToken, { position, timeoutMs, expireWaitingSeats = false } = {}) {
  assert.match(view.code, /^\d{6}$/);
  assert.match(creatorToken ?? "", /^[0-9a-f]{64}$/);
  assert.equal(view.you, "white");
  assert.equal(view.phase, "playing");
  assert.match(view.match.id, /^[0-9a-f-]{36}$/);
  assert.ok(Number.isSafeInteger(view.revision) && view.revision >= 0);
  assert.ok(position || (Number.isInteger(timeoutMs) && timeoutMs >= 3000 && timeoutMs < 15000));
  assert.ok(!position || view.match.actions.length === 0);
  const opening = position ? settlePosition({ ...position, rulesetId: view.rulesetId }) : null;
  if (opening) assert.equal(opening.result, null);
  const creator = createHash("sha256").update(creatorToken).digest("hex");
  const turn = opening?.turn ?? view.match.position.turn;
  assert.ok(!expireWaitingSeats || (timeoutMs && turn === "white" && view.rulesetId === "last-survivor" &&
    ["red", "black"].every(seat => view.seats[seat]?.kind === "bot")));
  const left = { ...view.match.clock.left, ...(expireWaitingSeats ? { red: 0, black: 0 } : {}),
    ...(timeoutMs ? { [turn]: timeoutMs } : {}) };
  assert.ok(Object.hasOwn(left, turn));
  assert.ok(Object.values(left).every(value => Number.isSafeInteger(value) && value >= 0));
  const patch = opening ? { opening, position: opening, keys: [positionKey(opening)], count: 1 } : {};
  const sql = `
with stamp as (select floor(extract(epoch from clock_timestamp())*1000)::bigint as ms)
update public.three_player_rooms as target
set revision = target.revision + 1,
    room = target.room || jsonb_build_object('revision', target.revision + 1, 'match',
      target.room->'match' || $qa$${JSON.stringify(patch)}$qa$::jsonb ||
      jsonb_build_object('clock', jsonb_build_object('since', stamp.ms, 'left', $qa$${JSON.stringify(left)}$qa$::jsonb))),
    due_at = stamp.ms + ${left[turn]}
from stamp
where target.code = '${view.code}' and target.creator_hash = '${creator}'
  and target.revision = ${view.revision} and target.room->>'phase' = 'playing'
  and target.room#>>'{match,id}' = '${view.match.id}'
  and target.room->>'ruleVersion' = '${RULE_VERSION}'
  and target.lease_id is null
returning target.code, target.revision, target.due_at;
`;
  const cli = process.env.ICHESS_SUPABASE_CLI;
  assert.ok(cli, "Set ICHESS_SUPABASE_CLI for managed QA fixture setup");
  const file = join(output, "fixture-" + randomUUID() + ".sql");
  try {
    writeFileSync(file, sql, { flag: "wx", mode: 0o600 });
    const reply = spawnSync(cli, ["db", "query", "--remote=" + project, "--yes", "--file", file],
      { encoding: "utf8", windowsHide: true, timeout: 30000 });
    assert.equal(reply.status, 0, "Fixture query failed");
    const { rows } = JSON.parse(reply.stdout);
    assert.equal(rows.length, 1, "Fixture CAS did not update its QA room");
    assert.equal(rows[0].revision, view.revision + 1);
    return rows[0];
  } finally {
    unlinkSync(file);
  }
}
