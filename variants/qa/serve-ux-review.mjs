import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { onlineDatabase } from "../three-player/qa/online-pg.mjs";
import { onlineHTTP as threeHTTP } from "../three-player/online/service.mjs";
import { onlinePg } from "../four-player/qa/online-pg.mjs";
import { onlineHTTP as fourHTTP, onlineService as fourService } from "../four-player/online/service.mjs";
import { wakeRoom } from "../four-player/online/server-bot.mjs";
import { createQaPostgres } from "../extra-check/online/postgres-qa.mjs";
import { variantOnlineService } from "../extra-check/online/service.mjs";
import { onlineHTTP as extraHTTP } from "../twin-kings/online/service.mjs";

const root = resolve(process.env.ICHESS_UX_ROOT ?? fileURLToPath(new URL("../../", import.meta.url)));
const types = { ".html":"text/html", ".js":"text/javascript", ".mjs":"text/javascript", ".css":"text/css",
  ".svg":"image/svg+xml", ".png":"image/png", ".webp":"image/webp", ".jpg":"image/jpeg", ".mp3":"audio/mpeg",
  ".wav":"audio/wav", ".wasm":"application/wasm", ".json":"application/json" };
const config = `window.IChessOnlineBackendMode="mock";
window.IChessThreePlayerOnline={released:true,endpoint:"/qa/three",bots:true};
window.IChessFourPlayerOnlineConfig={enabled:true,url:"/qa/four"};
window.IChessExtraOnlineConfig={enabled:true,url:"/qa/extra"};`;

export async function serveUxReview(port = 0) {
  const [three, four, extra] = await Promise.all([
    onlineDatabase({ admission: true, bots: true }), onlinePg({ allowBots: true }), createQaPostgres({ withAtomic: true })
  ]);
  const extraService = variantOnlineService(extra.store);
  const fourPending = new Set();
  const fourOnline = fourService(four.store, {
    allowBots: true, serverBots: true, wake: code => fourPending.add(code)
  });
  let origin;
  const server = createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url, origin);
      const handlers = new Map([
        ["/qa/three", threeHTTP(three.service, new Set([origin]))],
        ["/qa/four", fourHTTP(fourOnline, new Set([origin]))],
        ["/qa/extra", extraHTTP(extraService, new Set([origin]))]
      ]);
      if (handlers.has(url.pathname)) {
        const chunks = [];
        let size = 0;
        for await (const chunk of incoming) {
          size += chunk.length;
          if (size > 8192) return outgoing.writeHead(413).end();
          chunks.push(chunk);
        }
        const request = new Request(url, { method: incoming.method, headers: incoming.headers,
          ...(size ? { body: Buffer.concat(chunks) } : {}) });
        const response = await handlers.get(url.pathname)(request);
        outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      const pathname = url.pathname.replace(/^\/ichess-turtle-system(?=\/)/, "");
      const asset = pathname.slice(1) + (pathname.endsWith("/") ? "index.html" : "");
      if (asset === "favicon.ico") return outgoing.writeHead(204).end();
      const type = types[extname(asset)];
      if (!type || !/^[\w./-]+$/.test(asset) || asset.split("/").some(part => part.startsWith("."))) {
        return outgoing.writeHead(404).end();
      }
      const file = await readFile(join(root, asset)).catch(() => null);
      const specialConfig = ["supabase-config.public.js", "supabase-config.js"].includes(asset);
      if (!file && !specialConfig) return outgoing.writeHead(404).end();
      const payload = specialConfig ? config : asset.endsWith(".html") ? file.toString().replace(
        /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2" defer><\/script>/g, ""
      ) : file;
      outgoing.writeHead(200, { "Content-Type": type + "; charset=utf-8", "Cache-Control":"no-store" });
      outgoing.end(incoming.method === "HEAD" ? undefined : payload);
    } catch {
      outgoing.writeHead(500).end();
    }
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(port, "127.0.0.1", ok));
  origin = "http://127.0.0.1:" + server.address().port;
  let pendingWake = null;
  async function wake() {
    await three.service.tick();
    for (const code of fourPending) {
      const match = (await four.store.read(code))?.room.match;
      if (!match || match.official) fourPending.delete(code);
      else if (Date.now() >= match.wakeAt) await wakeRoom(four.store, code, 1);
    }
  }
  const timer = setInterval(() => {
    if (pendingWake) return;
    pendingWake = wake().catch(error => console.error("Local review wake:", error.message))
      .finally(() => { pendingWake = null; });
  }, 250);
  return { origin, fourRoom: code => four.store.read(code), async close() {
    clearInterval(timer);
    await pendingWake;
    server.closeAllConnections();
    await new Promise(ok => server.close(ok));
    await Promise.all([three.db.close(), four.close(), extra.db.close()]);
  } };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin } = await serveUxReview(Number(process.argv[2] ?? 8818));
  console.log(origin + "/ichess-turtle-system/");
}
