import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { onlineHTTP, onlineService } from "../online/service.mjs";
import { supabaseStore } from "../online/postgres-store.mjs";

const RPC = {
  room_read:["$1",["p_code"]],room_owner:["$1",["p_owner"]],
  room_head:["$1,$2,$3",["p_code","p_revision","p_digest"]],
  room_create:["$1,$2,$3::jsonb",["p_code","p_owner","p_room"]],
  room_cas:["$1,$2,$3::jsonb",["p_code","p_revision","p_room"]]
};
const migration = new URL("../../../supabase/migrations/20261228044119_four_player_online.sql",import.meta.url);

export async function onlinePg({allowBots=false}={}) {
  const module = process.env.ICHESS_PGLITE_MODULE;
  const {PGlite} = await import(module ? pathToFileURL(module) : "@electric-sql/pglite");
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(await readFile(migration,"utf8"));
  const stats = {dbReads:0,dbHeads:0,dbHeadHits:0,dbOwnerReads:0,dbCreates:0,dbWrites:0,dbCASConflicts:0,dbBytes:0,httpCalls:0,httpBytes:0};
  let offset=0;
  async function as(role,sql,args=[]) {
    return db.transaction(async tx=>{
      await tx.exec("set local role "+role);
      return (await tx.query(sql,args)).rows;
    });
  }
  const pgHTTP=createServer(async (req,res)=>{
    try {
      const name=req.url.match(/^\/rest\/v1\/rpc\/four_player_([a-z_]+)$/)?.[1];
      if (!name || !Object.hasOwn(RPC,name) || req.headers.apikey!=="qa-service") {res.writeHead(403).end();return;}
      const chunks=[];
      for await(const chunk of req) chunks.push(chunk);
      const parameters=JSON.parse(Buffer.concat(chunks));
      const [signature,keys]=RPC[name];
      stats[{room_read:"dbReads",room_head:"dbHeads",room_owner:"dbOwnerReads",room_create:"dbCreates",room_cas:"dbWrites"}[name]]++;
      let [{row}]=await as("service_role","select public.four_player_"+name+"("+signature+") as row",keys.map(key=>
        key==="p_room" ? JSON.stringify(parameters[key]) : parameters[key]));
      // With an injected clock jump, let the service read the full row and settle it.
      // Production evaluates this same deadline using database time.
      if (name==="room_head" && offset) row=null;
      if (name==="room_head" && row) stats.dbHeadHits++;
      if (name==="room_cas" && !row) stats.dbCASConflicts++;
      if (row) row.now+=offset;
      const json=JSON.stringify(row);
      stats.dbBytes+=Buffer.byteLength(json);
      res.writeHead(200,{"Content-Type":"application/json"}).end(json);
    } catch (error) {console.error(error.message);res.writeHead(500).end();}
  });
  await new Promise(resolve=>pgHTTP.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+pgHTTP.address().port;
  const store=supabaseStore(url,"qa-service");
  let sequence=420410;
  const handle=onlineService(store,{nowCode:()=>String(++sequence),seed:()=>4791,allowBots});
  return {db,store,handle,as,stats,
    async peek(code) {
      const [{row}]=await as("service_role","select public.four_player_room_read($1) as row",[code]);
      if (row) row.now+=offset;
      return row;
    },
    advance(ms) {offset+=ms;},
    resetClock() {offset=0;},
    async http(request,origin) {
      const response=await onlineHTTP(handle,new Set([origin]))(request);
      stats.httpCalls++;
      stats.httpBytes+=(await response.clone().arrayBuffer()).byteLength;
      return response;
    },
    async close() {
      await new Promise(resolve=>pgHTTP.close(resolve));
      await db.close();
    }
  };
}
