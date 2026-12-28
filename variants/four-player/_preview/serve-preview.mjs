import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const preview = new URL("./", import.meta.url);
const artwork = new URL("../../../assets/pieces/ichess/png/", preview);
const files = new Map([
  ["/", [new URL("index.html", preview), "text/html; charset=utf-8"]],
  ["/preview.css", [new URL("preview.css", preview), "text/css"]],
  ["/layout.css", [new URL("../layout.css", preview), "text/css"]],
  ["/preview.js", [new URL("preview.js", preview), "text/javascript"]]
]);
for (const kind of ["pawn", "knight", "bishop", "rook", "queen", "king"]) {
  const name = "white-" + kind + ".png";
  files.set("/assets/pieces/ichess/png/" + name, [new URL(name, artwork), "image/png"]);
}

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  const file = files.get(pathname);
  if (!file) return response.writeHead(404).end();
  const [source, type] = file;
  try {
    const content = await readFile(source);
    response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" }).end(content);
  } catch {
    response.writeHead(404).end();
  }
});
server.listen(8784, "127.0.0.1", () => console.log("iChess 4PC preview: http://127.0.0.1:8784/"));
