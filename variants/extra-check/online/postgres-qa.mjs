import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export async function createQaPostgres({ withAtomic = false, clock, legacyExists = () => false } = {}) {
  const module = process.env.ICHESS_PGLITE_MODULE;
  const { PGlite } = await import(module ? pathToFileURL(module).href : "@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    const migrations = ["20261229160000_extra_8x8_online.sql", "20261230131851_chess960_extra_8x8.sql",
      "20261231032141_duck_chess_extra_8x8.sql"];
    if (withAtomic) migrations.push("20261231091145_atomic_chess_extra_8x8.sql");
    for (const name of migrations) await db.exec(await readFile(new URL("../../../supabase/migrations/" + name, import.meta.url), "utf8"));
  } catch (error) {
    await db.close();
    throw error;
  }

  const as = (role, sql, params = []) => db.transaction(async tx => {
    await tx.exec("set local role " + role);
    return (await tx.query(sql, params)).rows;
  });
  async function rpc(name, args) {
    const parameters = args.map((_, i) => "$" + (i + 1)).join(",");
    const [{ data }] = await as("service_role", "select public.extra8_" + name + "(" + parameters + ") as data", args);
    return data && typeof data === "object" && clock ? { ...data, now: clock() } : data;
  }

  const store = {
    read: code => rpc("room_read", [code]),
    owner: digest => rpc("room_owner", [digest]),
    create: (code, digest, state) => rpc("room_create", [code, digest, JSON.stringify(state)]),
    cas: (code, rev, state) => rpc("room_cas", [code, rev, JSON.stringify(state)]),
    admit: scope => rpc("admit", [scope]),
    legacyExists
  };
  return { db, store, as };
}
