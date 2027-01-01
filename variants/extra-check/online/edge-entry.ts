import { onlineHTTP } from "../../twin-kings/online/service.mjs";
import { supabaseStore } from "../../twin-kings/online/postgres-store.mjs";
import { variantOnlineService } from "./service.mjs";

const url = Deno.env.get("SUPABASE_URL");
const serverKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const defaultOrigin = url === "https://wbdegnlpcetjugkqaszn.supabase.co" ? "https://vesperkrock.github.io" : "";
const origins = (Deno.env.get("EXTRA_8X8_ALLOWED_ORIGINS") ?? defaultOrigin).split(",").map(x => x.trim()).filter(Boolean);
const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
const browserKey = Object.hasOwn(keys, "default") ? keys.default : null;
if (!url || !serverKey || !origins.length || typeof browserKey !== "string" ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(browserKey)) throw new Error("8×8 variants online configuration incomplete");

const allowAdmission = (Deno.env.get("EXTRA_8X8_ACCEPT_NEW_ROOMS") ?? (defaultOrigin ? "true" : "false")) === "true";
const allowChess960Admission = (Deno.env.get("EXTRA_8X8_ACCEPT_CHESS960_ROOMS") ?? "true") === "true";
const allowDuckAdmission = Deno.env.get("EXTRA_8X8_ACCEPT_DUCK_ROOMS") === "true";
const allowAtomicAdmission = Deno.env.get("EXTRA_8X8_ACCEPT_ATOMIC_ROOMS") === "true";
const handle = variantOnlineService(supabaseStore(url, serverKey, browserKey, "extra8"),
  { allowAdmission, allowChess960Admission, allowDuckAdmission, allowAtomicAdmission });
Deno.serve(onlineHTTP(handle, new Set(origins), browserKey));
