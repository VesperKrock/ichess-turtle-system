import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const output = process.argv[2];
if (!output) throw new Error("Pass an isolated staging directory");
const dir = resolve(output, "supabase/functions/extra-8x8-online");
const files = [
  "chess.js",
  ...["rules.js", "capture-rules.js", "duck.js", "atomic.js", "chess960-setup.js", "chess960.mjs", "vendor/chess-mjs/Chess.mjs", "vendor/chess-mjs/LICENSE.txt",
    "online/edge-entry.ts", "online/service.mjs"].map(file => "variants/extra-check/" + file),
  ...["engine.mjs", "online/clock.mjs", "online/match.mjs", "online/service.mjs", "online/postgres-store.mjs"]
    .map(file => "variants/twin-kings/" + file)
];
for (const file of files) {
  const destination = resolve(dir, file);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(new URL("../../../" + file, import.meta.url), destination);
}
await writeFile(resolve(dir, "index.ts"), 'import "./variants/extra-check/online/edge-entry.ts";\n');
await writeFile(resolve(output, "supabase/config.toml"),
  'project_id = "ichess-extra-8x8"\n\n[functions.extra-8x8-online]\nverify_jwt = false\n');
