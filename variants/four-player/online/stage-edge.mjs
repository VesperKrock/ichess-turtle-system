import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const output = process.argv[2];
if (!output) throw new Error("Pass an isolated deployment staging directory");
const options=process.argv.slice(3);
if (options.some(option=>!["--no-new-bots","--server-bots"].includes(option))) throw new Error("Unknown Edge staging option");
const dir = resolve(output,"supabase/functions/four-player-online");
for (const file of ["engine.mjs","rules.mjs","bot.mjs","online/server-bot.mjs","online/service.mjs","online/postgres-store.mjs","online/edge-entry.ts"]) {
  const target=resolve(dir,file);
  await mkdir(dirname(target),{recursive:true});
  await copyFile(new URL("../"+file,import.meta.url),target);
}
if (options.length) {
  const entry=resolve(dir,"online/edge-entry.ts");
  const original=await readFile(entry,"utf8");
  let configured=original;
  if (options.includes("--no-new-bots")) configured=configured.replace("const newBotSeats = true;","const newBotSeats = false;");
  if (options.includes("--server-bots")) configured=configured.replace("const serverBots = false;","const serverBots = true;");
  if (configured===original) throw new Error("Missing 4PC admission switch");
  await writeFile(entry,configured);
}
await writeFile(resolve(dir,"index.ts"),'import "./online/edge-entry.ts";\n');
await writeFile(resolve(output,"supabase/config.toml"),
  'project_id = "ichess-four-player"\n\n[functions.four-player-online]\nverify_jwt = false\n');
