import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../../../",import.meta.url));
const MOUNT = "/ichess-turtle-system/";
const types = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8",
  ".mjs":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8",
  ".wasm":"application/wasm", ".png":"image/png", ".svg":"image/svg+xml", ".mp3":"audio/mpeg", ".wav":"audio/wav" };
const rootFiles = new Set(["index.html","script.js","style.css","background.css","board-annotations.js","chess.js",
  "online-firebase.js","online-supabase.js","supabase-config.public.js","supabase-config.js"]);

export async function serveGameplay(port = 0, online = null, { extra8x8 = false } = {}) {
  const server = createServer(async (request,response) => {
    try {
      const route = new URL(request.url,"http://localhost").pathname;
      if (online && (route === "/four-player-qa" || route === "/extra-8x8-qa")) {
        const chunks=[];
        let length=0;
        for await (const chunk of request) {
          length+=chunk.length;
          if (length>(route === "/extra-8x8-qa" ? 8192 : 2400)) {response.writeHead(413).end();return;}
          chunks.push(chunk);
        }
        const origin="http://127.0.0.1:"+server.address().port;
        const result=await online(new Request(origin+route,{method:request.method,headers:request.headers,
          ...(chunks.length ? {body:Buffer.concat(chunks)} : {})}),origin);
        response.writeHead(result.status,Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()));
        return;
      }
      const local = route.startsWith(MOUNT) ? route.slice(MOUNT.length) : route.slice(1);
      const asset = !local || local.endsWith("/") ? local+"index.html" : local;
      const type = types[path.extname(asset)];
      if (!type || !/^[\w./-]+$/.test(asset) || asset.split("/").includes("..") ||
        (!rootFiles.has(asset) && !/^(assets|bots|replay|variants\/(?:twin-kings|four-player|extra-check))\//.test(asset))) {
        response.writeHead(404).end();
        return;
      }
      const bytes = asset.startsWith("supabase-config.") || asset === "supabase-config.js" ?
        'window.IChessOnlineBackendMode="mock";' + (extra8x8 ? 'window.IChessExtraOnlineConfig={enabled:true,url:"/extra-8x8-qa"};' :
          online ? 'window.IChessFourPlayerOnlineConfig={enabled:true,url:"/four-player-qa"};' : '') :
        asset === "index.html" ? (await readFile(path.join(root,asset), "utf8")).replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2" defer><\/script>/, "") :
        await readFile(path.join(root,asset));
      response.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store",
        "Content-Security-Policy":"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; connect-src 'self'; worker-src 'self'"});
      response.end(bytes);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise((resolve,reject)=>server.once("error",reject).listen(port,"127.0.0.1",resolve));
  return { server, origin:"http://127.0.0.1:" + server.address().port };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin } = await serveGameplay(Number(process.argv[2] ?? 8785));
  console.log("iChess 4PC Gameplay QA " + origin + MOUNT + "?4pc=1");
}
