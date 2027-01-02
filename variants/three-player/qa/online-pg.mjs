import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { onlineService } from "../online/service.mjs";

const migration = new URL("../../../supabase/migrations/20270102011519_three_player_online.sql", import.meta.url);

export async function onlineDatabase(options = {}) {
  const module = process.env.ICHESS_PGLITE_MODULE;
  const { PGlite } = await import(module ? pathToFileURL(module).href : "@electric-sql/pglite");
  const db = new PGlite(options.dataDir);
  await db.exec("do $$ begin create role anon; create role authenticated; create role service_role bypassrls; exception when duplicate_object then null; end $$");
  const exists = await db.query("select to_regclass('public.three_player_rooms') as name");
  if (!exists.rows[0].name) await db.exec(await readFile(migration, "utf8"));

  async function as(role, query, args = []) {
    if (!["service_role", "anon", "authenticated"].includes(role)) throw new Error("Unknown test role");
    return db.transaction(async tx => {
      await tx.exec("set local role " + role);
      return (await tx.query(query, args)).rows;
    });
  }
  const query = (sql, values) => as("service_role", sql, values);
  const table = "public.three_player_rooms";
  const store = {
    async read(code) { return (await query("select room from " + table + " where code=$1", [code]))[0]?.room; },
    async owner(hash) { return (await query("select room from " + table + " where creator_hash=$1", [hash]))[0]?.room; },
    async create(room, hash) {
      return (await query("insert into " + table + " (code,creator_hash,room) values ($1,$2,$3) on conflict do nothing returning code",
        [room.code, hash, room])).length === 1;
    },
    due(now, limit) {
      return query("select code,revision,lease_attempts from " + table + " where due_at <= $1 and lease_until <= $1 order by due_at,code limit $2",
        [now, limit]);
    },
    async lease(code, revision, now, leaseId, attempts = 0) {
      return (await query("update " + table + " set lease_id=$4, lease_until=$3+5000, lease_attempts=least(3, $5+1) where code=$1 and revision=$2 and due_at <= $3 and lease_until <= $3 and lease_attempts=$5 returning room",
        [code, revision, now, leaseId, attempts]))[0]?.room;
    },
    async cas(room, expected, due, lease) {
      return (await query("update " + table + " set room=$3,revision=$4,due_at=$5,lease_id=null,lease_until=0,lease_attempts=0 where code=$1 and revision=$2 and ($6::uuid is null or lease_id=$6) returning revision",
        [room.code, expected, room, room.revision, due, lease])).length === 1;
    }
  };
  return { db, as, store, service: onlineService(store, options) };
}
