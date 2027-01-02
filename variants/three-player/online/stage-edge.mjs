import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const output = process.argv[2];
if (!output) throw new Error("Pass a new isolated 3PC staging directory");
const staging = resolve(output, "supabase");
await mkdir(staging, { recursive: true });
await writeFile(resolve(staging, "config.toml"),
  'project_id = "ichess-three-player"\n\n[functions.three-player-online]\nverify_jwt = false\n', { flag: "wx" });

const root = resolve(staging, "functions/three-player-online");
const files = ["engine.mjs", "movement.mjs", "position.mjs", "topology.mjs", "bot.mjs",
  "online/edge-entry.ts", "online/service.mjs", "online/postgres-store.mjs", "online/room.mjs"];
for (const name of files) {
  const target = resolve(root, name);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(new URL("../" + name, import.meta.url), target);
}
await writeFile(resolve(root, "index.ts"), 'import "./online/edge-entry.ts";\n');
