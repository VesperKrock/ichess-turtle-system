import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const output = process.argv[2];
if (!output) throw new Error("Pass an isolated deployment staging directory");
const option=process.argv[3];
if (option!==undefined && option!=="--no-new-bots") throw new Error("Unknown Edge staging option");
const dir = resolve(output,"supabase/functions/four-player-online");
for (const file of ["engine.mjs","rules.mjs","online/service.mjs","online/postgres-store.mjs","online/edge-entry.ts"]) {
  const target=resolve(dir,file);
  await mkdir(dirname(target),{recursive:true});
  await copyFile(new URL("../"+file,import.meta.url),target);
}
if (option) {
  const entry=resolve(dir,"online/edge-entry.ts");
  const original=await readFile(entry,"utf8");
  const disabled=original.replace("const newBotSeats = true;","const newBotSeats = false;");
  if (disabled===original) throw new Error("Missing 4PC admission switch");
  await writeFile(entry,disabled);
}
await writeFile(resolve(dir,"index.ts"),'import "./online/edge-entry.ts";\n');
await writeFile(resolve(output,"supabase/config.toml"),
  'project_id = "ichess-four-player"\n\n[functions.four-player-online]\nverify_jwt = false\n');
