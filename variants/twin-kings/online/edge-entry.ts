import { onlineHTTP, onlineService } from "./service.mjs";
import { supabaseStore } from "./postgres-store.mjs";

const url = Deno.env.get("SUPABASE_URL");
const serverKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const defaultOrigin = url === "https://wbdegnlpcetjugkqaszn.supabase.co" ? "https://vesperkrock.github.io" : "";
const origins = (Deno.env.get("TK_ALLOWED_ORIGINS") ?? defaultOrigin).split(",").map(origin => origin.trim()).filter(Boolean);
const keyName = Deno.env.get("TK_BROWSER_KEY_NAME") ?? "default";
const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
const browserKey = Object.hasOwn(keys, keyName) ? keys[keyName] : null;
if (!url || !serverKey || !origins.length || typeof browserKey !== "string" ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(browserKey)) throw new Error("Twin Kings server configuration incomplete");

const allowAdmission = (Deno.env.get("TK_ACCEPT_NEW_ROOMS") ?? (defaultOrigin ? "true" : "false")) === "true";
const handler = onlineHTTP(onlineService(supabaseStore(url, serverKey, browserKey), { allowAdmission }), new Set(origins), browserKey);
Deno.serve({ port: Number(Deno.env.get("PORT") ?? 8000), hostname: Deno.env.get("TK_LISTEN_HOST") ?? "0.0.0.0" }, handler);
