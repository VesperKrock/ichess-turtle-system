import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const contentTypes = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".wasm": "application/wasm"
};
const rootFiles = new Set([
  "index.html", "style.css", "background.css", "script.js", "chess.js", "board-annotations.js",
  "online-firebase.js", "online-supabase.js", "supabase-config.js", "supabase-config.public.js"
]);
const assetDirectories = /^(assets|bots|replay|variants\/(extra-check|twin-kings|four-player|three-player))\//;
const cdnScript = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2" defer><\/script>/g;

export async function servePreview(port = 0, { online = null, managed = null } = {}) {
  const upstream = managed ? " " + new URL(managed.endpoint).origin : "";
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      if (url.pathname === "/api/three-player" && online) return await online(request, response, server.address().port);
      if (!["GET", "HEAD"].includes(request.method)) return response.writeHead(405).end();
      const route = url.pathname.slice(1);
      const asset = !route || route.endsWith("/") ? route + "index.html" : route;
      if (asset === "favicon.ico") return response.writeHead(204).end();
      const type = contentTypes[path.extname(asset)];
      if (!type || !/^[\w./-]+$/.test(asset) || asset.split("/").some(part => part.startsWith(".")) ||
          (!rootFiles.has(asset) && !assetDirectories.test(asset))) return response.writeHead(404).end();

      let body;
      if (asset === "supabase-config.js" || asset === "supabase-config.public.js") {
        body = 'window.IChessOnlineBackendMode = "mock";';
        if (online) body += 'window.IChessThreePlayerOnline = { endpoint: "/api/three-player", bots: true };';
        if (managed) body += "window.IChessThreePlayerOnline = " + JSON.stringify(managed) + ";";
      } else {
        body = await readFile(path.join(root, asset));
        if (type.startsWith("text/html")) body = body.toString("utf8").replace(cdnScript, "");
      }
      response.writeHead(200, {
        "Content-Type": type, "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; connect-src 'self'" + upstream + "; worker-src 'self'"
      });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return { server, origin: "http://127.0.0.1:" + server.address().port };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin } = await servePreview(Number(process.argv[2] ?? 8793));
  console.log(origin + "/?3pc=1");
}
