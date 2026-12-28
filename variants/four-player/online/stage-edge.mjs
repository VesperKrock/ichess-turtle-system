import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const output = process.argv[2];
if (!output) throw new Error("Pass an isolated deployment staging directory");
const dir = resolve(output,"supabase/functions/four-player-online");
for (const file of ["engine.mjs","rules.mjs","online/service.mjs","online/postgres-store.mjs","online/edge-entry.ts"]) {
  const target=resolve(dir,file);
  await mkdir(dirname(target),{recursive:true});
  await copyFile(new URL("../"+file,import.meta.url),target);
}
await writeFile(resolve(dir,"index.ts"),'import "./online/edge-entry.ts";\n');
await writeFile(resolve(output,"supabase/config.toml"),
  'project_id = "ichess-four-player"\n\n[functions.four-player-online]\nverify_jwt = false\n');
