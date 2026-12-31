import { pathToFileURL } from "node:url";
import { serveGameplay } from "../four-player/qa/serve-gameplay.mjs";
import { onlineHTTP } from "../twin-kings/online/service.mjs";
import { variantOnlineService } from "./online/service.mjs";

export async function serveDuckReview(port = 0) {
  const rooms = new Map();
  const row = entry => entry ? { state: structuredClone(entry.state), now: Date.now() } : null;
  const service = variantOnlineService({
    read: code => row(rooms.get(code)),
    owner: owner => row([...rooms.values()].find(entry => entry.owner === owner)),
    create(code, owner, state) {
      if (rooms.has(code)) return null;
      rooms.set(code, { owner, state: structuredClone(state) });
      return row(rooms.get(code));
    },
    cas(code, revision, state) {
      const entry = rooms.get(code);
      if (entry?.state.revision !== revision) return null;
      entry.state = structuredClone(state);
      return row(entry);
    },
    admit: () => true,
    legacyExists: () => false
  });
  return serveGameplay(port, (request, origin) => onlineHTTP(service, new Set([origin]))(request), { extra8x8: true });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin } = await serveDuckReview(Number(process.argv[2] ?? 8794));
  console.log(origin + "/ichess-turtle-system/");
}
