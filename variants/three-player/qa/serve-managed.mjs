import { pathToFileURL } from "node:url";
import { servePreview } from "./serve.mjs";

export async function serveManagedPreview() {
  globalThis.window = {};
  await import("../../../supabase-config.public.js");
  const config = window.IChessThreePlayerOnline;
  return servePreview(8795, { managed: config });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin } = await serveManagedPreview();
  console.log(origin + "/?3pc=1&online=1");
}
