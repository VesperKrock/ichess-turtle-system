import { onlineHTTP, onlineService } from "./service.mjs";
import { supabaseStore } from "./postgres-store.mjs";
import { botScheduler, handleBotTick } from "./server-bot.mjs";

declare const EdgeRuntime: {waitUntil(task:Promise<unknown>):void};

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
const serverBots = false;
const store=supabaseStore(url,key);
const scheduler=botScheduler(store,(stats:unknown)=>console.log("4pc-bot", JSON.stringify(stats)));
const http=onlineHTTP(onlineService(store,{allowAdmission,allowBots,serverBots,wake:(code:string)=>{
  EdgeRuntime.waitUntil(scheduler.wake(code).catch(()=>console.error("4pc-bot wake failed")));
}}),new Set(origins),browserKey);
Deno.serve(request=>new URL(request.url).pathname.endsWith("/server-tick") ? handleBotTick(request,scheduler) : http(request));
