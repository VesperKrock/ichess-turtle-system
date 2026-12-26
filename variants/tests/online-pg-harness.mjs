import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { onlineService, onlineHTTP } from "../twin-kings/online/service.mjs";

export async function pgHarness({ virtual = false, legacy = false } = {}) {
  const module = process.env.ICHESS_PGLITE_MODULE;
  const { PGlite } = await import(module ? pathToFileURL(module).href : "@electric-sql/pglite");
  const extensions = {};
  if (legacy) {
    const source = module ? new URL("./contrib/pgcrypto.js", pathToFileURL(module)).href : "@electric-sql/pglite/contrib/pgcrypto";
    extensions.pgcrypto = (await import(source)).pgcrypto;
  }
  const db = new PGlite({ extensions });
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  if (legacy) {
    await db.exec("create publication supabase_realtime;");
    for (const file of ["supabase-online-schema.sql", "online-takeback-migration.sql"]) {
      await db.exec(await readFile(new URL("../../docs/" + file, import.meta.url), "utf8"));
    }
    await db.exec("grant select on public.online_rooms to service_role;");
  } else {
    await db.exec("create table public.online_rooms(room_code text primary key, status text not null); grant select on public.online_rooms to service_role;");
  }
  const sql = await readFile(new URL("../twin-kings/online/migration.sql", import.meta.url), "utf8");
  await db.exec(sql);
  let now = 1_000_000;
  function as(role, query, args = []) {
    return db.transaction(async tx => {
      await tx.exec("set local role " + role);
      return (await tx.query(query, args)).rows;
    });
  }
  async function rpc(func, parameters, args) {
    const value = (await as("service_role", "select public.tk_" + func + "(" + parameters + ") as data", args))[0].data;
    return value && typeof value === "object" && virtual ? { ...value, now } : value;
  }
  const store = {
    read: code => rpc("room_read", "$1", [code]),
    owner: hash => rpc("room_owner", "$1", [hash]),
    create: (code, owner, state) => rpc("room_create", "$1, $2, $3::jsonb", [code, owner, JSON.stringify(state)]),
    cas: (code, rev, state) => rpc("room_cas", "$1, $2, $3::jsonb", [code, rev, JSON.stringify(state)]),
    admit: scope => rpc("admit", "$1", [scope]),
    async legacyExists(code) {
      return (await as("service_role", "select room_code from public.online_rooms where room_code = $1 and status <> 'abandoned'", [code])).length > 0;
    }
  };
  let code = 200000;
  const handle = onlineService(store, { allocate: () => String(++code) });
  return { db, as, store, handle, http: origins => onlineHTTP(handle, new Set(origins)),
    advance: milliseconds => { now += milliseconds; } };
}
