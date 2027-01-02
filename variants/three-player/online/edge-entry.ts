import { onlineHTTP, onlineService } from "./service.mjs";
import { supabaseStore } from "./postgres-store.mjs";

const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const origins = new Set((Deno.env.get("THREE_PLAYER_ALLOWED_ORIGINS") ?? "").split(",").map(value => value.trim()).filter(Boolean));
const browserKey = Deno.env.get("THREE_PLAYER_BROWSER_KEY");
const tickSecret = Deno.env.get("THREE_PLAYER_WAKE_SECRET");
if (!url || !key || !origins.size || !browserKey || tickSecret && tickSecret.length < 32) {
  throw new Error("Missing 3PC Edge configuration");
}
const service = onlineService(supabaseStore(url, key), {
  admission: Deno.env.get("THREE_PLAYER_ACCEPT_NEW_ROOMS") === "true",
  bots: Deno.env.get("THREE_PLAYER_ALLOW_BOTS") === "true" && Boolean(tickSecret)
});
const handle = onlineHTTP(service, origins, browserKey);

Deno.serve(async request => {
  if (!new URL(request.url).pathname.endsWith("/server-tick")) return handle(request);
  if (request.method !== "POST" || !tickSecret ||
      request.headers.get("x-three-player-wake") !== tickSecret) return new Response(null, { status: 403 });
  try {
    return Response.json({ committed: (await service.tick()).filter(Boolean).length });
  } catch {
    return Response.json({ error: "scheduler-unavailable" }, { status: 503 });
  }
});
