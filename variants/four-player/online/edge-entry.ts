import { onlineHTTP, onlineService } from "./service.mjs";
import { supabaseStore } from "./postgres-store.mjs";

const url = Deno.env.get("SUPABASE_URL");
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const origins = (Deno.env.get("FOUR_PLAYER_ALLOWED_ORIGINS") ??
  (url === "https://wbdegnlpcetjugkqaszn.supabase.co" ? "https://vesperkrock.github.io" : ""))
  .split(",").map(value=>value.trim()).filter(Boolean);
const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
const browserKey = keys[Deno.env.get("FOUR_PLAYER_BROWSER_KEY_NAME") ?? "default"];
if (!url || !key || !origins.length || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(browserKey ?? "")) {
  throw new Error("4PC server configuration incomplete");
}
const allowAdmission = Deno.env.get("FOUR_PLAYER_ACCEPT_NEW_ROOMS") !== "false";
const newBotSeats = true;
const allowBots = newBotSeats && Deno.env.get("FOUR_PLAYER_ALLOW_BOTS") !== "false";
Deno.serve(onlineHTTP(onlineService(supabaseStore(url,key),{allowAdmission,allowBots}),new Set(origins),browserKey));
