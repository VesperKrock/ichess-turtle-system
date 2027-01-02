import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { onlineHTTP } from "../online/service.mjs";
import { onlineDatabase } from "./online-pg.mjs";
import { servePreview } from "./serve.mjs";

export async function serveOnline(port = 0, options = {}) {
  const { db, service, store } = await onlineDatabase(options);
  const { server, origin } = await servePreview(port, {
    async online(incoming, outgoing, boundPort) {
      const origin = "http://127.0.0.1:" + boundPort;
      const handle = onlineHTTP(service, new Set([origin, "http://localhost:" + boundPort]));
      const request = new Request(origin + incoming.url, {
        method: incoming.method,
        headers: incoming.headers,
        ...(incoming.method === "POST" ? { body: Readable.toWeb(incoming), duplex: "half" } : {})
      });
      const response = await handle(request);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
      else outgoing.end();
    }
  });
  let working = false;
  const timer = setInterval(async () => {
    if (working) return;
    working = true;
    try { await service.tick(); } catch (error) { console.error("3PC scheduler", error.message); }
    finally { working = false; }
  }, 250);
  async function close() {
    clearInterval(timer);
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await db.close();
  }
  return { origin, close, service, store };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const admission = process.argv.includes("--qa-admission");
  const { origin } = await serveOnline(Number(process.argv[2] ?? 8794), {
    admission, bots: admission, dataDir: process.env.ICHESS_3PC_LOCAL_DB
  });
  console.log(origin + "/?3pc=1&online=1");
}
