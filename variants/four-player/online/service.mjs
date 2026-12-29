import { applyLegal, applyTimeout, CLOCK_RULES, createState, legalMoves, resolveMove, RULES_VERSION, seededRandom, squareName, timeoutMoves } from "../engine.mjs";

export const CODE = /^[0-9]{6}$/;
export const TOKEN = /^[a-f0-9]{64}$/;
export const CONTROLS = Object.freeze({
  "3+2": [180000,2000], "5+0": [300000,0], "10+5": [600000,5000], "15+10": [900000,10000]
});
const LEASE = 120000;
const HEARTBEAT = 30000;
const BOT_LEASE = 5000;
const encoder = new TextEncoder();
const operations = new Set(["create","join","sync","ready","leave","move","rematch","botSeat","botClaim","botMove","record"]);
const isBot = member => member?.type==="bot";
const isHuman = member => Boolean(member?.digest);
const finished = match => Boolean(match?.official || match?.state.result);
const ownsTurn = (match,seat) => match && !finished(match) && !match.state.walking?.[seat] && match.state.turn===seat;
const roster = room => room.seats.map(member=>member && ({name:member.name,ready:member.ready,rematch:member.rematch,
  type:isBot(member)?"bot":"human"}));
export const botTurn = room => room.match?.serverBots && !finished(room.match) &&
  !room.match.state.walking?.[room.match.state.turn] && isBot(room.seats[room.match.state.turn]);

function randomNumber() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

async function seatDigest(token) {
  const hash = await crypto.subtle.digest("SHA-256",encoder.encode(token));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
}

const seatName = value => typeof value === "string" ? value.trim().replace(/[\x00-\x1f\x7f]/g," ").slice(0,32) : "";
const fail = (status,error) => ({status,body:{error}});

function initMatch(room, now, seed, serverBots) {
  return {
    id:crypto.randomUUID(), seed, state:createState(room.rules), actions:[],
    remaining:Array(4).fill(CONTROLS[room.control][0]), since:now,
    ...(serverBots && room.seats.some(isBot) ? {serverBots:true,wakeAt:now+(isBot(room.seats[0])?0:CONTROLS[room.control][0])} : {})
  };
}

function eventMove(move) {
  return move ? {from:squareName(move.from),to:squareName(move.to),...(move.promotion ? {promotion:move.promotion} : {})} : {};
}

function append(match, frame, action, now, room) {
  match.actions.push(action);
  match.state = frame.state;
  match.since = now;
  delete match.botLease;
  if (!match.serverBots) return;
  const allHumansEliminated = room.rules==="FFA" &&
    room.seats.every((member,seat)=>!isHuman(member) || !match.state.live[seat] || match.state.walking?.[seat]);
  if (match.state.result || allHumansEliminated) {
    match.official={ endedAt:now, reason:match.state.result ? "engine" : "humans-eliminated",
      allHumansEliminated:Boolean(allHumansEliminated), roster:roster(room) };
    delete match.wakeAt;
  } else {
    match.wakeAt=now+(botTurn(room) || match.state.walking?.[match.state.turn] ? 0 : match.remaining[match.state.turn]);
  }
}

export function commitMove(room,match,move,now,elapsed=Math.max(0,now-match.since)) {
  const seat=match.state.turn;
  match.remaining[seat]+=CONTROLS[room.control][1]-Math.min(elapsed,match.remaining[seat]);
  append(match,applyLegal(match.state,move),eventMove(move),now,room);
  advanceClock(match,now,room);
}

function automaticMove(match, moves) {
  // Seed is recorded in the private room. Each committed action has its chosen coordinates.
  const random = seededRandom((match.seed ^ Math.imul(match.actions.length + 1, 0x9e3779b1)) >>> 0);
  return eventMove(moves[Math.floor(random()*moves.length)]);
}

export function expireTurn(room,match,due) {
  const seat=match.state.turn;
  const action={...automaticMove(match,timeoutMoves(match.state)),timeout:seat};
  const frame=applyTimeout(match.state,action.from ? action : null);
  if (!frame) throw new Error("Timeout has no canonical result");
  match.remaining[seat]=0;
  append(match,frame,action,due,room);
}

export function advanceClock(match, now, room) {
  // Four human deadlines at most. Walking seats are never adjacent across more than one cycle.
  let advanced = false;
  for (let step=0; step<12 && !finished(match) && !(room && botTurn(room)); step++) {
    const seat = match.state.turn;
    const walking = match.state.walking?.[seat];
    const due = match.since + (walking ? 0 : match.remaining[seat]);
    if (now < due) break;
    if (walking) {
      const action = automaticMove(match,legalMoves(match.state));
      const move = resolveMove(match.state,action);
      if (!move) throw new Error("Walking king has no canonical legal action");
      append(match,applyLegal(match.state,move),action,due,room);
    } else expireTurn(room,match,due);
    advanced = true;
  }
  return advanced;
}

function officialRecord(room, match) {
  return { ...match.official, code:room.code, id:match.id, rules:room.rules, control:room.control,
    rulesVersion:RULES_VERSION, clockRules:CLOCK_RULES, state:match.state, actions:match.actions, remaining:match.remaining };
}

function view(row, seat, known, sincePly, matchId, duplicate = false, allowBots = false) {
  const { revision, now, room } = row;
  const { match } = room;
  const response = {variant:"4PC",code:room.code,revision,now,seat,duplicate};
  if (known === revision) return response;
  const lease=match?.botLease;
  const start=match && match.id===matchId && Number.isInteger(sincePly) && sincePly>=0 && sincePly<=match.actions.length ? sincePly : 0;
  return { ...response, rules:room.rules, control:room.control, roster:roster(room),
    canConfigureBots:Boolean(allowBots && !match && room.host===room.seats[seat]?.digest && room.host),
    match:match && { id:match.id, rulesVersion:RULES_VERSION, clockRules:CLOCK_RULES, since:match.since,
      remaining:match.remaining, turn:match.state.turn, result:match.state.result,
      ...(match.serverBots ? {serverBots:true} : {}),
      ...(match.official ? {official:match.official} : {}),
      ...(lease ? {botLease:{seat:lease.seat,until:lease.until,...(lease.seat===seat ? {id:lease.id} : {})}} : {}),
      ply:match.actions.length, fromPly:start, actions:match.actions.slice(start) } };
}

function seatMember(digest,name,now) {
  return {digest,name,seen:now,ready:false,rematch:false,last:null};
}

function expireLobby(room, now, keep) {
  if (room.match) return false;
  let changed = false;
  room.seats = room.seats.map(member=>{
    if (!isHuman(member) || member.digest === keep || member.seen + LEASE > now) return member;
    changed = true;
    return null;
  });
  if (room.host && !room.seats.some(member=>member?.digest===room.host)) {
    room.host=room.seats.find(isHuman)?.digest ?? null;
    if (!room.host) room.seats=room.seats.map(member=>isBot(member)?null:member);
    changed=true;
  }
  return changed;
}

export function onlineService(store, {
  nowCode = () => String(randomNumber()%1000000).padStart(6,"0"),
  seed = randomNumber, allowAdmission = true, allowBots = false, serverBots = false, wake = (_code)=>{}
} = {}) {
  const viewWithOptions=(row,seat,known,fromPly,matchId,duplicate)=>
    view(row,seat,known,fromPly,matchId,duplicate,allowBots);
  return async function handle(body) {
    const { op, token, code, revision, matchId, fromPly, id } = body ?? {};
    if (!operations.has(op) || typeof token !== "string" || !TOKEN.test(token)) return fail(400,"request");
    const digest = await seatDigest(token);
    if (op === "create") {
      if (!["FFA","Teams"].includes(body.rules) || !Object.hasOwn(CONTROLS,body.control)) return fail(400,"settings");
      const existing = await store.owner(digest);
      if (existing) {
        const seat = existing.room.seats.findIndex(member=>member?.digest===digest);
        if (seat >= 0) return {status:200,body:viewWithOptions(existing,seat)};
        return fail(409,"seat");
      }
      if (!allowAdmission) return fail(503,"admission");
      for (let attempt=0; attempt<8; attempt++) {
        const candidate = nowCode();
        const created = await store.create(candidate,digest,{code:candidate,rules:body.rules,control:body.control,host:digest,
          seats:[seatMember(digest,seatName(body.name),0),null,null,null],match:null,
          ...(body.protocol==="r3" ? {serverBotProtocol:true} : {})});
        if (created) return {status:200,body:viewWithOptions(created,0)};
        const concurrent = await store.owner(digest);
        if (concurrent) return {status:200,body:viewWithOptions(concurrent,0)};
      }
      return fail(503,"capacity");
    }
    if (typeof code !== "string" || !CODE.test(code)) return fail(400,"code");
    if (!["sync","join","record"].includes(op) && (!Number.isInteger(revision) || typeof id !== "string" ||
        !/^[a-f0-9-]{36}$/.test(id))) return fail(400,"revision");
    if (op === "sync" && Number.isInteger(revision) && revision >= 0) {
      const head = await store.head(code,revision,digest);
      if (head) return {status:200,body:{variant:"4PC",code,revision,...head}};
    }
    for (let attempt=0; attempt<8; attempt++) {
      const row = await store.read(code);
      if (!row) return fail(404,"notFound");
      const {room,now} = row;
      let changed = expireLobby(room,now,null);
      let seat = room.seats.findIndex(member=>member?.digest===digest);
      if (op === "join" && seat < 0) {
        if (!allowAdmission) return fail(503,"admission");
        if (room.match || !room.seats.includes(null)) return fail(409,"full");
        seat = room.seats.indexOf(null);
        room.seats[seat] = seatMember(digest,seatName(body.name),now);
        if (room.host===null) room.host=digest;
        changed = true;
      }
      if (seat < 0) return fail(403,"seat");
      const member = room.seats[seat];
      const match = room.match;
      if (op==="record") {
        const record = match?.id===matchId && match.official ? officialRecord(room,match) :
          room.officialHistory?.find(entry=>entry.id===matchId);
        return record ? {status:200,body:record} : fail(404,"notFound");
      }
      const expired = match && advanceClock(match,now,room);
      changed ||= Boolean(expired);
      const duplicate = member.last === id && id !== undefined;
      let error = null;
      if (op === "sync" || op === "join") {
        if (!match && now-member.seen >= HEARTBEAT) {
          member.seen = now;
          changed = true;
        }
      } else if (!duplicate) {
        if (revision > row.revision || (match?.id ?? null) !== (matchId ?? null) ||
            (["move","botMove","botClaim"].includes(op) && (revision !== row.revision || expired))) error = "stale";
        else if (op === "ready" && !match && typeof body.ready === "boolean") {
          member.ready = body.ready;
          member.seen = now;
          if (room.seats.some(isHuman) && room.seats.every(entry=>entry?.ready)) {
            room.match = initMatch(room,now,seed(),serverBots && room.serverBotProtocol);
          }
        } else if (op === "leave" && !match) {
          room.seats[seat] = null;
          expireLobby(room,now,null);
        } else if (op==="botSeat" && allowBots && !match && room.host===digest &&
            Number.isInteger(body.seat) && body.seat>=0 && body.seat<4 && typeof body.enabled==="boolean" &&
            (body.enabled ? room.seats[body.seat]===null : isBot(room.seats[body.seat]))) {
          room.seats[body.seat]=body.enabled ? {type:"bot",name:"Bot",ready:true,rematch:true} : null;
          // A roster change requires renewed consent from humans.
          for (const entry of room.seats.filter(isHuman)) entry.ready=false;
        } else if (op === "rematch" && finished(match) && typeof body.ready === "boolean") {
          member.rematch = body.ready;
          if (room.seats.every(entry=>entry?.rematch)) {
            room.seats.forEach(entry=>{entry.rematch=isBot(entry);});
            if (match.official) room.officialHistory=[officialRecord(room,match),...(room.officialHistory??[])].slice(0,6);
            room.match = initMatch(room,now,seed(),serverBots && room.serverBotProtocol);
          }
        } else if (op==="botClaim" && !match?.serverBots && ownsTurn(match,body.seat) && isBot(room.seats[body.seat]) &&
            (!match.botLease || match.botLease.until<=now)) {
          match.botLease={id,seat,bot:body.seat,until:now+BOT_LEASE};
        } else if ((op==="move" && ownsTurn(match,seat)) ||
            (op==="botMove" && !match?.serverBots && ownsTurn(match,body.seat) && isBot(room.seats[body.seat]) &&
             match.botLease?.seat===seat && match.botLease.bot===body.seat &&
             match.botLease.id===body.lease && match.botLease.until>now)) {
          const move=resolveMove(match.state,body.move);
          if (!move) error="illegal";
          else commitMove(room,match,move,now);
        } else error = "action";
        if (!error) {
          member.last = id;
          changed = true;
        }
      }
      const saved = changed ? await store.cas(code,row.revision,room) : row;
      if (!saved) continue;
      if (changed && botTurn(saved.room)) wake(code);
      // Return a current view for stale intents; the caller must make a new explicit decision.
      const response = viewWithOptions(saved,seat,op==="sync" ? revision : undefined,fromPly,matchId,duplicate);
      if (error) return {status:409,body:{...response,error}};
      return {status:200,body:response};
    }
    return fail(409,"busy");
  };
}

export function onlineHTTP(handle, origins, browserKey) {
  return async request => {
    const origin = request.headers.get("origin");
    if (origin && !origins.has(origin)) return new Response(null,{status:403});
    const headers = {"Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
    if (origin) headers["Access-Control-Allow-Origin"] = origin;
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers:{
      ...headers,"Access-Control-Allow-Headers":"apikey, content-type","Access-Control-Allow-Methods":"POST"
    }});
    const reply = ({status,body}) => new Response(JSON.stringify(body),{status,headers});
    if (request.method !== "POST") return reply(fail(405,"request"));
    if (browserKey && request.headers.get("apikey") !== browserKey) return reply(fail(401,"key"));
    if (!request.headers.get("content-type")?.startsWith("application/json")) return reply(fail(415,"request"));
    let body;
    try {
      const reader = request.body?.getReader();
      const decoder = new TextDecoder();
      let bytes = 0;
      let json = "";
      for (;;) {
        const chunk = reader && await reader.read();
        if (!chunk || chunk.done) break;
        bytes += chunk.value.length;
        if (bytes > 2400) { await reader.cancel(); return reply(fail(413,"request")); }
        json += decoder.decode(chunk.value,{stream:true});
      }
      body = JSON.parse(json + decoder.decode());
    } catch { return reply(fail(400,"request")); }
    try { return reply(await handle(body)); }
    catch { return reply(fail(503,"unavailable")); }
  };
}
