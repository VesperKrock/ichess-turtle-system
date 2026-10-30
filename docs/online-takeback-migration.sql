-- ONLINE-TAKEBACK-R1 V2. Review and back up first. NEVER run automatically.
-- Apply AFTER supabase-online-schema.sql; old clients must be closed on rollout.
begin;

alter table public.online_rooms add column if not exists history_revision bigint not null default 0;
alter table public.online_rooms add column if not exists canonical_fen text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
alter table public.online_rooms add column if not exists delay_consumed_ms bigint not null default 0;
alter table public.online_moves add column if not exists delay_used_ms bigint;
-- Legacy sendMove omitted fen_before. Derive it from the preceding stored position.
update public.online_moves m set fen_before=case when m.ply=1 then
 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
 else (select previous.fen_after from public.online_moves previous where previous.room_code=m.room_code
   and previous.game_number=m.game_number and previous.ply=m.ply-1) end where m.fen_before is null;
update public.online_rooms r set canonical_fen = m.fen_after
from public.online_moves m where m.room_code=r.room_code and m.game_number=r.game_number
  and m.ply=r.move_count and m.fen_after is not null and r.history_revision=0;

create table if not exists public.online_offers (
  id uuid primary key default gen_random_uuid(), room_code text not null references public.online_rooms on delete cascade,
  game_number integer not null, kind text not null check(kind in ('takeback','draw')),
  by_client_id text not null, by_color text not null check(by_color in ('white','black')),
  baseline_ply integer not null, history_revision bigint not null, rollback_plies integer,
  created_at timestamptz not null, expires_at timestamptz not null,
  status text not null default 'pending' check(status in ('pending','accepted','declined','cancelled','expired')),
  resolution text, resolved_at timestamptz, resolution_revision bigint,
  clock_snapshot jsonb not null
);
create unique index if not exists online_one_pending_offer on public.online_offers(room_code) where status='pending';
create index if not exists online_offer_game on public.online_offers(room_code,game_number,created_at);
create table if not exists public.online_replay_delays (
  room_code text not null references public.online_rooms on delete cascade, game_number integer not null,
  ply integer not null, used_ms bigint not null check(used_ms>=0), primary key(room_code,game_number,ply)
);

-- Private helpers. No client-supplied time, FEN result, SAN, color or clock amount.
create or replace function public._online_now() returns timestamptz language sql volatile
set search_path=pg_catalog,public as $$ select clock_timestamp() $$;

create or replace function public._online_board(fen text) returns text[] language plpgsql immutable
set search_path=pg_catalog,public as $$
declare b text[]:=array_fill(''::text,array[64]); c text; i integer:=1;
begin
  foreach c in array regexp_split_to_array(split_part(fen,' ',1),'') loop
    if c='/' then continue;
    elsif c ~ '^[1-8]$' then i:=i+c::integer;
    elsif c ~ '^[prnbqkPRNBQK]$' and i<=64 then b[i]:=c; i:=i+1;
    else raise exception 'invalid-fen'; end if;
  end loop;
  if i<>65 then raise exception 'invalid-fen'; end if;
  return b;
end $$;

create or replace function public._online_attacked(b text[], sq integer, white_attacker boolean)
returns boolean language plpgsql immutable set search_path=pg_catalog,public as $$
declare i integer; p text; dx integer; dy integer; sx integer; sy integer; x integer; y integer; clear boolean;
begin
  for i in 1..64 loop
    p:=b[i]; if p='' or (p=upper(p))<>white_attacker then continue; end if;
    dx:=(sq-1)%8-(i-1)%8; dy:=(sq-1)/8-(i-1)/8;
    if lower(p)='p' and abs(dx)=1 and dy=(case when white_attacker then -1 else 1 end) then return true;
    elsif lower(p)='n' and abs(dx)*abs(dy)=2 then return true;
    elsif lower(p)='k' and greatest(abs(dx),abs(dy))=1 then return true;
    elsif (lower(p) in ('b','q') and abs(dx)=abs(dy) and dx<>0)
       or (lower(p) in ('r','q') and ((dx=0 and dy<>0) or (dy=0 and dx<>0))) then
      sx:=sign(dx); sy:=sign(dy); x:=(i-1)%8+sx; y:=(i-1)/8+sy; clear:=true;
      while x<>(sq-1)%8 or y<>(sq-1)/8 loop
        if b[y*8+x+1]<>'' then clear:=false; exit; end if; x:=x+sx; y:=y+sy;
      end loop;
      if clear then return true; end if;
    end if;
  end loop; return false;
end $$;

-- Rule validation only, not a chess playing/search engine. Index 1=a8, 64=h1.
create or replace function public._online_try_move(fen text, f integer, t integer, promo text default null)
returns text language plpgsql immutable set search_path=pg_catalog,public as $$
declare b text[]:=public._online_board(fen); p text; q text; white boolean:=split_part(fen,' ',2)='w';
 dx integer; dy integer; dir integer; k integer; ep integer:=0; rights text:=split_part(fen,' ',3);
 e text:=split_part(fen,' ',4); next_ep text:='-'; king integer; row_text text:=''; empty_count integer;
 r integer; c integer; i integer; rook_from integer; rook_to integer; half integer; fullmove integer;
begin
 if f<1 or f>64 or t<1 or t>64 or f=t then return null; end if;
 p:=b[f]; q:=b[t]; if p='' or (p=upper(p))<>white or (q<>'' and (q=upper(q))=white) or lower(q)='k' then return null; end if;
 dx:=(t-1)%8-(f-1)%8; dy:=(t-1)/8-(f-1)/8; dir:=case when white then -1 else 1 end;
 if lower(p)<>'p' and promo is not null then return null; end if;
 if lower(p)='p' then
   if (t-1)/8 in (0,7) then if coalesce(promo,'') not in ('q','r','b','n') then return null; end if;
   elsif promo is not null then return null; end if;
   if dx=0 and q='' and dy=dir then null;
   elsif dx=0 and q='' and dy=2*dir and (f-1)/8=(case when white then 6 else 1 end) and b[f+8*dir]='' then
     next_ep:=chr(97+(f-1)%8)||(8-((f-1)/8+dir))::text;
   elsif abs(dx)=1 and dy=dir then
     if q='' then
       if e !~ '^[a-h][36]$' then return null; end if;
       ep:=(8-substring(e,2,1)::integer)*8+ascii(e)-96;
       if t<>ep or b[t-8*dir]<>(case when white then 'p' else 'P' end) then return null; end if;
       b[t-8*dir]:='';
     end if;
   else return null; end if;
 elsif lower(p)='n' then if abs(dx)*abs(dy)<>2 then return null; end if;
 elsif lower(p)='k' and abs(dx)=2 and dy=0 then
   if f<>(case when white then 61 else 5 end) then return null; end if;
   if position(case when white then case when dx>0 then 'K' else 'Q' end else case when dx>0 then 'k' else 'q' end end in rights)=0 then return null; end if;
   rook_from:=case when dx>0 then f+3 else f-4 end; rook_to:=f+sign(dx)::integer;
   if b[rook_from]<>(case when white then 'R' else 'r' end) then return null; end if;
   for i in least(f,rook_from)+1..greatest(f,rook_from)-1 loop if b[i]<>'' then return null; end if; end loop;
   if public._online_attacked(b,f,not white) or public._online_attacked(b,rook_to,not white) then return null; end if;
   b[rook_from]:=''; b[rook_to]:=case when white then 'R' else 'r' end;
 elsif lower(p)='k' then if greatest(abs(dx),abs(dy))<>1 then return null; end if;
 elsif lower(p) in ('b','r','q') then
   if not ((lower(p) in ('b','q') and abs(dx)=abs(dy)) or (lower(p) in ('r','q') and (dx=0 or dy=0))) then return null; end if;
   k:=f+sign(dx)::integer+8*sign(dy)::integer;
   while k<>t loop if b[k]<>'' then return null; end if; k:=k+sign(dx)::integer+8*sign(dy)::integer; end loop;
 else return null; end if;
 b[f]:=''; b[t]:=case when promo is null then p when white then upper(promo) else promo end;
 king:=array_position(b,case when white then 'K' else 'k' end);
 if king is null or public._online_attacked(b,king,not white) then return null; end if;
 if p='K' then rights:=replace(replace(rights,'K',''),'Q',''); end if;
 if p='k' then rights:=replace(replace(rights,'k',''),'q',''); end if;
 if f=1 or t=1 then rights:=replace(rights,'q',''); end if;
 if f=8 or t=8 then rights:=replace(rights,'k',''); end if;
 if f=57 or t=57 then rights:=replace(rights,'Q',''); end if;
 if f=64 or t=64 then rights:=replace(rights,'K',''); end if;
 if rights='' then rights:='-'; end if;
 for r in 0..7 loop
   empty_count:=0;
   for c in 1..8 loop
     if b[r*8+c]='' then empty_count:=empty_count+1;
     else if empty_count>0 then row_text:=row_text||empty_count::text; empty_count:=0; end if; row_text:=row_text||b[r*8+c]; end if;
   end loop;
   if empty_count>0 then row_text:=row_text||empty_count::text; end if;
   if r<7 then row_text:=row_text||'/'; end if;
 end loop;
 half:=case when lower(p)='p' or q<>'' or ep<>0 then 0 else split_part(fen,' ',5)::integer+1 end;
 fullmove:=split_part(fen,' ',6)::integer+case when white then 0 else 1 end;
 return row_text||case when white then ' b ' else ' w ' end||rights||' '||next_ep||' '||half||' '||fullmove;
end $$;

create or replace function public._online_has_move(fen text) returns boolean language plpgsql immutable
set search_path=pg_catalog,public as $$
declare b text[]:=public._online_board(fen); i integer; j integer; p text;
begin
 for i in 1..64 loop
   if b[i]='' or (b[i]=upper(b[i]))<>(split_part(fen,' ',2)='w') then continue; end if;
   for j in 1..64 loop
     p:=case when lower(b[i])='p' and (j-1)/8 in (0,7) then 'q' else null end;
     if public._online_try_move(fen,i,j,p) is not null then return true; end if;
   end loop;
 end loop; return false;
end $$;

create or replace function public._online_san(fen text, f integer, t integer, promo text, after_fen text)
returns text language plpgsql immutable set search_path=pg_catalog,public as $$
declare b text[]:=public._online_board(fen); a text[]:=public._online_board(after_fen); p text:=b[f]; s text:=''; i integer;
 capture boolean:=b[t]<>'' or (lower(p)='p' and (f-1)%8<>(t-1)%8); alternatives integer[]:=array[]::integer[];
 same_file boolean:=false; same_rank boolean:=false;
begin
 if lower(p)='k' and abs(t-f)=2 then s:=case when t>f then 'O-O' else 'O-O-O' end;
 else
   if lower(p)<>'p' then
     s:=upper(p);
     for i in 1..64 loop
       if i<>f and b[i]=p and public._online_try_move(fen,i,t,promo) is not null then
         alternatives:=array_append(alternatives,i); same_file:=same_file or (i-1)%8=(f-1)%8; same_rank:=same_rank or (i-1)/8=(f-1)/8;
       end if;
     end loop;
     if cardinality(alternatives)>0 then
       if not same_file then s:=s||chr(97+(f-1)%8);
       elsif not same_rank then s:=s||(8-(f-1)/8)::text;
       else s:=s||chr(97+(f-1)%8)||(8-(f-1)/8)::text; end if;
     end if;
   elsif capture then s:=chr(97+(f-1)%8); end if;
   s:=s||case when capture then 'x' else '' end||chr(97+(t-1)%8)||(8-(t-1)/8)::text;
   if promo is not null then s:=s||'='||upper(promo); end if;
 end if;
 if public._online_attacked(a,array_position(a,case when split_part(after_fen,' ',2)='w' then 'K' else 'k' end),split_part(after_fen,' ',2)<>'w') then
   s:=s||case when public._online_has_move(after_fen) then '+' else '#' end;
 end if; return s;
end $$;

-- Current main balances and delay already consumed, calculated at DB time.
create or replace function public._online_clock(r public.online_rooms, at_time timestamptz) returns jsonb
language plpgsql stable set search_path=pg_catalog,public as $$
declare w bigint:=r.white_time_ms; b bigint:=r.black_time_ms; elapsed bigint:=0; used bigint:=r.delay_consumed_ms;
 remaining_delay bigint:=greatest(0,r.delay_seconds*1000-r.delay_consumed_ms); spent bigint:=0; main bigint; flagged boolean:=false;
begin
 if r.time_control_type<>'none' and r.status='active' and r.game_started and r.clock_running_side is not null then
   if coalesce(r.last_clock_update_at,r.clock_started_at) is null then raise exception 'clock-anchor-missing'; end if;
   elapsed:=greatest(0,floor(extract(epoch from (at_time-coalesce(r.last_clock_update_at,r.clock_started_at)))*1000)::bigint);
   main:=case when r.clock_running_side='white' then w else b end;
   if main is null then raise exception 'clock-balance-missing'; end if;
   if r.time_control_type='delay' then
     used:=least(r.delay_seconds*1000,r.delay_consumed_ms+elapsed); spent:=greatest(0,elapsed-remaining_delay);
     flagged:=case when r.base_minutes=0 then elapsed>=remaining_delay else spent>=main end;
   else spent:=elapsed; flagged:=spent>=main; end if;
   if r.clock_running_side='white' then w:=greatest(0,w-spent); else b:=greatest(0,b-spent); end if;
 end if;
 return jsonb_build_object('white',w,'black',b,'delay_used',used,'flagged',flagged,'running',r.clock_running_side);
end $$;

-- One MVCC statement returns matching header + history + offer events. No split fetch.
create or replace function public.online_snapshot(p_room_code text) returns jsonb
language sql stable security definer set search_path=pg_catalog,public as $$
 select jsonb_build_object('room',to_jsonb(r),'moves',coalesce((select jsonb_agg(to_jsonb(m) order by m.ply)
   from public.online_moves m where m.room_code=r.room_code and m.game_number=r.game_number),'[]'::jsonb),
   'offers',coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at,o.id) from public.online_offers o
     where o.room_code=r.room_code and o.game_number=r.game_number),'[]'::jsonb),'server_now',public._online_now())
 from public.online_rooms r where r.room_code=p_room_code
$$;

create or replace function public._online_resolve(code text, outcome text, why text, at_time timestamptz, rev bigint)
returns void language sql set search_path=pg_catalog,public as $$
 update public.online_offers set status=outcome,resolution=why,resolved_at=at_time,resolution_revision=rev
 where room_code=code and status='pending'
$$;

create or replace function public._online_terminal(fen text, code text, game integer) returns jsonb
language plpgsql stable set search_path=pg_catalog,public as $$
declare b text[]:=public._online_board(fen); white boolean:=split_part(fen,' ',2)='w';
 pieces text:=regexp_replace(split_part(fen,' ',1),'[1-8/Kk]','','g'); i integer; bishop_color integer; same_color boolean:=true;
begin
 if not public._online_has_move(fen) then
   if public._online_attacked(b,array_position(b,case when white then 'K' else 'k' end),not white) then
     return jsonb_build_object('result',case when white then 'black-win' else 'white-win' end,'reason','checkmate');
   end if;
   return jsonb_build_object('result','draw','reason','stalemate');
 end if;
 if (select count(*) from public.online_moves where room_code=code and game_number=game
      and regexp_replace(fen_after,' [0-9]+ [0-9]+$','')=regexp_replace(fen,' [0-9]+ [0-9]+$',''))
      +(case when regexp_replace(fen,' [0-9]+ [0-9]+$','')='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -' then 1 else 0 end) >=3 then
   return jsonb_build_object('result','draw','reason','threefold'); end if;
 if pieces ~ '^[Bb]+$' then
   for i in 1..64 loop
     if lower(b[i])='b' then
       if bishop_color is null then bishop_color:=((i-1)/8+(i-1)%8)%2;
       elsif bishop_color<>((i-1)/8+(i-1)%8)%2 then same_color:=false; end if;
     end if;
   end loop;
 else same_color:=false; end if;
 if pieces='' or pieces ~ '^[BbNn]$' or same_color then return jsonb_build_object('result','draw','reason','insufficient'); end if;
 if split_part(fen,' ',5)::integer>=100 then return jsonb_build_object('result','draw','reason','draw'); end if;
 return null;
end $$;

create or replace function public._online_history_valid(r public.online_rooms) returns boolean
language sql stable set search_path=pg_catalog,public as $$
 select coalesce(count(*)=r.move_count and coalesce(bool_and(m.ply between 1 and r.move_count),true)
   and split_part(r.canonical_fen,' ',2)=(case when r.side_to_move='white' then 'w' else 'b' end)
   and not exists(select 1 from public.online_moves x left join public.online_moves previous
     on previous.room_code=x.room_code and previous.game_number=x.game_number and previous.ply=x.ply-1
     where x.room_code=r.room_code and x.game_number=r.game_number and x.fen_before is distinct from
       (case when x.ply=1 then 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' else previous.fen_after end))
   and (r.move_count=0 or (max(m.id::text) filter(where m.ply=r.move_count)=r.last_move_id
     and max(m.fen_after) filter(where m.ply=r.move_count)=r.canonical_fen)),false)
 from public.online_moves m where m.room_code=r.room_code and m.game_number=r.game_number
$$;

do $$ begin
 if exists(select 1 from public.online_rooms r where status<>'abandoned' and not public._online_history_valid(r)) then
   raise exception 'legacy-history-inconsistent: review room/move data before applying V2';
 end if;
end $$;

-- Exactly one room row lock for every action that can race with a move/takeback.
create or replace function public.online_action(p_room_code text,p_client_id text,p_action text,p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare r public.online_rooms; o public.online_offers; last_move public.online_moves; m public.online_moves;
 at_time timestamptz; side text; other_side text; clk jsonb; snap jsonb; after_fen text; san text;
 f integer; t integer; n integer; cnt integer; inc bigint; w bigint; b bigint; used bigint; carry bigint:=0;
 move_id uuid; request_id uuid; why text; outcome text; new_fen text; expired boolean:=false;
begin
 select * into r from public.online_rooms where room_code=p_room_code for update;
 if not found then return jsonb_build_object('ok',false,'reason','room-not-found'); end if;
 -- Read time AFTER acquiring lock, including time spent waiting for another transaction.
 at_time:=public._online_now();
 -- Preserve the existing ability to fill a vacant seat in a finished room.
 if p_action='join-finished' and r.status='finished' and
    (r.white_client_id is null)<>(r.black_client_id is null) and p_client_id is not null
    and p_client_id is distinct from r.white_client_id and p_client_id is distinct from r.black_client_id then
   update public.online_rooms set white_client_id=coalesce(white_client_id,p_client_id),black_client_id=coalesce(black_client_id,p_client_id),
     white_name=case when white_client_id is null then left(coalesce(p_args->>'name','Anonymous'),80) else white_name end,
     black_name=case when black_client_id is null then left(coalesce(p_args->>'name','Anonymous'),80) else black_name end where room_code=p_room_code;
   return jsonb_build_object('ok',true,'snapshot',public.online_snapshot(p_room_code));
 end if;
 side:=case when r.white_client_id=p_client_id then 'white' when r.black_client_id=p_client_id then 'black' end;
 if side is null then return jsonb_build_object('ok',false,'reason','not-seated'); end if;
 other_side:=case when side='white' then 'black' else 'white' end;
 if (p_args ? 'game') and (p_args->>'game')::integer<>r.game_number then return jsonb_build_object('ok',false,'reason','stale-game'); end if;
 -- Timeouts win before compensation, expiry, finish, or leave. No client flag claims.
 clk:=public._online_clock(r,at_time);
 if (clk->>'flagged')::boolean then
   update public.online_rooms set status='finished',result=case when r.clock_running_side='white' then 'black-win' else 'white-win' end,
     result_reason='timeout',flagged_side=r.clock_running_side,white_time_ms=(clk->>'white')::bigint,
     black_time_ms=(clk->>'black')::bigint,clock_running_side=null,last_clock_update_at=at_time where room_code=p_room_code;
   perform public._online_resolve(p_room_code,'cancelled','timeout',at_time,r.version+1);
   return jsonb_build_object('ok',false,'reason','timeout','snapshot',public.online_snapshot(p_room_code));
 end if;
 select * into o from public.online_offers where room_code=p_room_code and status='pending';
 if found and at_time>=o.expires_at then
   perform public._online_resolve(p_room_code,'expired','expired',at_time,r.version+1);
   update public.online_rooms set draw_offer_status=case when o.kind='draw' then 'declined' else draw_offer_status end where room_code=p_room_code;
   expired:=true; o:=null;
 end if;
 if p_action='sync' then
   return jsonb_build_object('ok',true,'snapshot',public.online_snapshot(p_room_code));
 elsif p_action='start' then
   if r.status<>'active' or r.game_started or not r.white_ready or not r.black_ready or r.start_countdown_at is null
      or at_time<r.start_countdown_at+interval '3 seconds' or r.white_client_id is null or r.black_client_id is null then
     return jsonb_build_object('ok',false,'reason','not-ready'); end if;
   update public.online_rooms set game_started=true,game_started_at=at_time,clock_running_side=case when time_control_type='none' then null else side_to_move end,
     clock_started_at=case when time_control_type='none' then null else at_time end,last_clock_update_at=case when time_control_type='none' then null else at_time end,
     white_time_ms=case when time_control_type='none' then null else base_minutes*60000 end,
     black_time_ms=case when time_control_type='none' then null else base_minutes*60000 end,delay_consumed_ms=0 where room_code=p_room_code;
 elsif p_action in ('rematch-offer','rematch-accept','rematch-decline') then
   if r.status<>'finished' or r.white_client_id is null or r.black_client_id is null then return jsonb_build_object('ok',false,'reason','not-finished'); end if;
   if p_action='rematch-offer' then
     if r.rematch_offer_status='pending' then return jsonb_build_object('ok',false,'reason','already-pending'); end if;
     update public.online_rooms set rematch_offer_status='pending',rematch_offer_by_client_id=p_client_id,rematch_offer_by_color=side,rematch_offer_at=at_time where room_code=p_room_code;
   else
     if r.rematch_offer_status<>'pending' or r.rematch_offer_by_client_id=p_client_id or p_args->>'offerAt' is distinct from to_jsonb(r)->>'rematch_offer_at' then
       return jsonb_build_object('ok',false,'reason','stale-offer'); end if;
     if p_action='rematch-decline' then update public.online_rooms set rematch_offer_status='declined' where room_code=p_room_code;
     else
       perform public._online_resolve(p_room_code,'cancelled','rematch',at_time,r.version+1);
       update public.online_rooms set status='active',game_number=game_number+1,history_revision=history_revision+1,
        white_client_id=r.black_client_id,black_client_id=r.white_client_id,white_name=r.black_name,black_name=r.white_name,
        white_ready=false,black_ready=false,ready_deadline_at=at_time+interval '15 seconds',start_countdown_at=null,
        game_started=false,game_started_at=null,move_count=0,last_move_id=null,side_to_move='white',
        canonical_fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',result='none',result_reason=null,
        white_time_ms=case when time_control_type='none' then null else base_minutes*60000 end,
        black_time_ms=case when time_control_type='none' then null else base_minutes*60000 end,
        clock_running_side=null,clock_started_at=null,last_clock_update_at=null,flagged_side=null,delay_consumed_ms=0,
        draw_offer_status='none',draw_offer_at=null,draw_offer_by_client_id=null,draw_offer_by_color=null,
        rematch_offer_status='none',rematch_offer_at=null,rematch_offer_by_client_id=null,rematch_offer_by_color=null,
        proposed_time_control_type=null,time_control_proposal_expires_at=null where room_code=p_room_code;
     end if;
   end if;
 elsif p_action='leave' then
   perform public._online_resolve(p_room_code,'cancelled','leave',at_time,r.version+1);
   update public.online_rooms set status=case when (case when side='white' then black_client_id else white_client_id end) is null then 'abandoned' when status='finished' then 'finished' when game_started then 'abandoned' else 'waiting' end,
     white_client_id=case when side='white' then null else white_client_id end,black_client_id=case when side='black' then null else black_client_id end,
     white_name=case when side='white' then null else white_name end,black_name=case when side='black' then null else black_name end,
     game_started=case when r.status='finished' then r.game_started else false end,
     game_started_at=case when r.status='finished' then r.game_started_at else null end,
     white_ready=false,black_ready=false,ready_deadline_at=null,start_countdown_at=null,clock_running_side=null,
     white_time_ms=(clk->>'white')::bigint,black_time_ms=(clk->>'black')::bigint,last_clock_update_at=at_time,
     draw_offer_status='none',rematch_offer_status='none',proposed_time_control_type=null,time_control_proposal_expires_at=null where room_code=p_room_code;
 else
   if r.status<>'active' or not r.game_started or r.flagged_side is not null or r.white_client_id is null or r.black_client_id is null then
     return jsonb_build_object('ok',false,'reason','not-active'); end if;
   if p_action in ('move','takeback-create','draw-create','finish') and
     ((p_args->>'revision')::bigint is distinct from r.history_revision or (p_args->>'ply')::integer is distinct from r.move_count) then
     return jsonb_build_object('ok',false,'reason','stale-history'); end if;
   if p_action='move' then
     if not public._online_history_valid(r) then return jsonb_build_object('ok',false,'reason','history-mismatch'); end if;
     if r.side_to_move<>side then return jsonb_build_object('ok',false,'reason','not-your-turn'); end if;
     if coalesce(p_args->>'from','') !~ '^[a-h][1-8]$' or coalesce(p_args->>'to','') !~ '^[a-h][1-8]$' then return jsonb_build_object('ok',false,'reason','illegal-move'); end if;
     f:=(8-substring(p_args->>'from',2,1)::integer)*8+ascii(p_args->>'from')-96;
     t:=(8-substring(p_args->>'to',2,1)::integer)*8+ascii(p_args->>'to')-96;
     after_fen:=public._online_try_move(r.canonical_fen,f,t,p_args->>'promotion');
     if after_fen is null then return jsonb_build_object('ok',false,'reason','illegal-move'); end if;
     san:=public._online_san(r.canonical_fen,f,t,p_args->>'promotion',after_fen);
     w:=(clk->>'white')::bigint; b:=(clk->>'black')::bigint;
     inc:=case when r.time_control_type='increment' then r.increment_seconds*1000 else 0 end;
     if side='white' then w:=w+inc; else b:=b+inc; end if;
     insert into public.online_moves(room_code,game_number,ply,from_square,to_square,promotion,notation,fen_before,fen_after,by_client_id,by_color,source,created_at,delay_used_ms)
     values(p_room_code,r.game_number,r.move_count+1,p_args->>'from',p_args->>'to',p_args->>'promotion',san,r.canonical_fen,after_fen,p_client_id,side,'local-human',at_time,(clk->>'delay_used')::bigint) returning id into move_id;
     if o.id is not null then
       outcome:=case when o.by_client_id=p_client_id then 'cancelled' else 'declined' end;
       perform public._online_resolve(p_room_code,outcome,case when outcome='cancelled' then 'cancelled-by-move' else 'declined-by-move' end,at_time,r.version+1);
     end if;
     select used_ms into carry from public.online_replay_delays where room_code=p_room_code and game_number=r.game_number and ply=r.move_count+2;
     update public.online_rooms set move_count=move_count+1,side_to_move=other_side,last_move_id=move_id::text,canonical_fen=after_fen,
       history_revision=history_revision+1,white_time_ms=w,black_time_ms=b,delay_consumed_ms=coalesce(carry,0),
       clock_running_side=case when time_control_type='none' then null else other_side end,
       last_clock_update_at=case when time_control_type='none' then null else at_time end,
       draw_offer_status=case when o.kind='draw' then 'declined' else draw_offer_status end where room_code=p_room_code;
     snap:=public._online_terminal(after_fen,p_room_code,r.game_number);
     if snap is not null then
       update public.online_rooms set status='finished',result=snap->>'result',result_reason=snap->>'reason',clock_running_side=null where room_code=p_room_code;
     end if;
   elsif p_action in ('takeback-create','draw-create') then
     if o.id is not null then
       if o.id::text=p_args->>'id' and o.by_client_id=p_client_id then return jsonb_build_object('ok',true,'reason','already-pending','snapshot',public.online_snapshot(p_room_code)); end if;
       return jsonb_build_object('ok',false,'reason','offer-pending'); end if;
     request_id:=(p_args->>'id')::uuid;
     if exists(select 1 from public.online_offers where id=request_id) then return jsonb_build_object('ok',false,'reason','request-used'); end if;
     if p_action='takeback-create' then
       select count(*) into cnt from public.online_offers where room_code=p_room_code and game_number=r.game_number and kind='takeback' and by_client_id=p_client_id;
       if cnt>=2 then return jsonb_build_object('ok',false,'reason','request-limit'); end if;
       if exists(select 1 from public.online_offers where room_code=p_room_code and game_number=r.game_number and kind='takeback' and by_client_id=p_client_id and created_at>at_time-interval '60 seconds') then
         return jsonb_build_object('ok',false,'reason','cooldown'); end if;
       n:=case when r.side_to_move=side then 2 else 1 end;
       select * into last_move from public.online_moves where room_code=p_room_code and game_number=r.game_number and ply=r.move_count-n+1;
       if not found or last_move.by_client_id<>p_client_id or last_move.by_color<>side then return jsonb_build_object('ok',false,'reason','no-own-move'); end if;
       if not public._online_history_valid(r) then return jsonb_build_object('ok',false,'reason','history-mismatch'); end if;
     end if;
     insert into public.online_offers(id,room_code,game_number,kind,by_client_id,by_color,baseline_ply,history_revision,rollback_plies,created_at,expires_at,clock_snapshot)
       values(request_id,p_room_code,r.game_number,case when p_action='takeback-create' then 'takeback' else 'draw' end,p_client_id,side,r.move_count,r.history_revision,n,at_time,at_time+interval '30 seconds',clk);
     update public.online_rooms set draw_offer_status=case when p_action='draw-create' then 'pending' else draw_offer_status end,
       draw_offer_by_client_id=case when p_action='draw-create' then p_client_id else draw_offer_by_client_id end,
       draw_offer_by_color=case when p_action='draw-create' then side else draw_offer_by_color end,
       draw_offer_at=case when p_action='draw-create' then at_time else draw_offer_at end where room_code=p_room_code;
   elsif p_action in ('takeback-accept','takeback-decline','takeback-cancel','draw-accept','draw-decline','draw-cancel') then
     if o.id is null or o.id::text is distinct from p_args->>'id' or o.kind<>split_part(p_action,'-',1) then
       return jsonb_build_object('ok',false,'reason',case when expired then 'expired' else 'stale-offer' end,'snapshot',public.online_snapshot(p_room_code)); end if;
     if o.history_revision<>r.history_revision or o.baseline_ply<>r.move_count or o.game_number<>r.game_number then return jsonb_build_object('ok',false,'reason','stale-history'); end if;
     if (p_action like '%-cancel')<>(o.by_client_id=p_client_id) then return jsonb_build_object('ok',false,'reason','wrong-role'); end if;
     if p_action='takeback-accept' then
       if not public._online_history_valid(r) then return jsonb_build_object('ok',false,'reason','history-mismatch'); end if;
       w:=(clk->>'white')::bigint; b:=(clk->>'black')::bigint;
       -- Only recipient's actual debited main balance is restored to request creation.
       if side='white' then w:=(o.clock_snapshot->>'white')::bigint; else b:=(o.clock_snapshot->>'black')::bigint; end if;
       inc:=case when r.time_control_type='increment' then r.increment_seconds*1000 else 0 end;
       for m in select * from public.online_moves where room_code=p_room_code and game_number=r.game_number and ply>r.move_count-o.rollback_plies order by ply loop
         if m.by_color='white' then w:=w-inc; else b:=b-inc; end if;
         if r.time_control_type='delay' then
           if m.delay_used_ms is null then raise exception 'legacy-delay-history'; end if;
           used:=m.delay_used_ms;
           if o.rollback_plies=2 and m.by_client_id=o.by_client_id then used:=least(r.delay_seconds*1000,used+(clk->>'delay_used')::bigint); end if;
           insert into public.online_replay_delays values(p_room_code,r.game_number,m.ply,used) on conflict(room_code,game_number,ply) do update set used_ms=excluded.used_ms;
         end if;
       end loop;
       if w<0 or b<0 then raise exception 'increment-revocation-insufficient'; end if;
       if r.time_control_type='delay' and o.rollback_plies=2 then
         -- Current-turn delay was folded into the restored requester turn above.
         -- Remove its old carry so that a later return to this ply cannot charge it twice.
         delete from public.online_replay_delays where room_code=p_room_code and game_number=r.game_number and ply=r.move_count+1;
       end if;
       if r.time_control_type='delay' and o.rollback_plies=1 then
         used:=(clk->>'delay_used')::bigint;
         -- In base=0 per-move mode, the countdown itself is the debited balance.
         if r.base_minutes=0 then used:=(o.clock_snapshot->>'delay_used')::bigint; end if;
         insert into public.online_replay_delays values(p_room_code,r.game_number,r.move_count+1,used) on conflict(room_code,game_number,ply) do update set used_ms=excluded.used_ms;
       end if;
       if r.time_control_type='delay' and r.base_minutes=0 and exists(
         select 1 from public.online_replay_delays where room_code=p_room_code and game_number=r.game_number
           and ply=r.move_count-o.rollback_plies+1 and used_ms>=r.delay_seconds*1000) then
         raise exception 'delay-replay-exhausted';
       end if;
       select fen_before into new_fen from public.online_moves where room_code=p_room_code and game_number=r.game_number and ply=r.move_count-o.rollback_plies+1;
       delete from public.online_moves where room_code=p_room_code and game_number=r.game_number and ply>r.move_count-o.rollback_plies;
       select * into last_move from public.online_moves where room_code=p_room_code and game_number=r.game_number order by ply desc limit 1;
       select used_ms into carry from public.online_replay_delays where room_code=p_room_code and game_number=r.game_number and ply=r.move_count-o.rollback_plies+1;
       update public.online_rooms set move_count=move_count-o.rollback_plies,last_move_id=last_move.id::text,canonical_fen=new_fen,
         history_revision=history_revision+1,side_to_move=o.by_color,white_time_ms=w,black_time_ms=b,delay_consumed_ms=coalesce(carry,0),
         clock_running_side=case when time_control_type='none' then null else o.by_color end,
         last_clock_update_at=case when time_control_type='none' then null else at_time end where room_code=p_room_code;
       perform public._online_resolve(p_room_code,'accepted','accepted',at_time,r.version+1);
     elsif p_action='draw-accept' then
       update public.online_rooms set status='finished',result='draw',result_reason='draw-agreement',clock_running_side=null,
         white_time_ms=(clk->>'white')::bigint,black_time_ms=(clk->>'black')::bigint,last_clock_update_at=at_time,draw_offer_status='accepted' where room_code=p_room_code;
       perform public._online_resolve(p_room_code,'accepted','accepted',at_time,r.version+1);
     else
       outcome:=case when p_action like '%-cancel' then 'cancelled' else 'declined' end;
       perform public._online_resolve(p_room_code,outcome,outcome||'-by-button',at_time,r.version+1);
       update public.online_rooms set draw_offer_status=case when o.kind='draw' then 'declined' else draw_offer_status end where room_code=p_room_code;
     end if;
   elsif p_action in ('resign','finish','flag') then
     if p_action='flag' then return jsonb_build_object('ok',false,'reason','not-flagged'); end if;
     if p_action='finish' then
       snap:=public._online_terminal(r.canonical_fen,p_room_code,r.game_number);
       if snap is null then return jsonb_build_object('ok',false,'reason','not-terminal'); end if;
       outcome:=snap->>'result'; why:=snap->>'reason';
     else outcome:=other_side||'-win'; why:='resign'; end if;
     perform public._online_resolve(p_room_code,'cancelled',why,at_time,r.version+1);
     update public.online_rooms set status='finished',result=outcome,result_reason=why,clock_running_side=null,
       white_time_ms=(clk->>'white')::bigint,black_time_ms=(clk->>'black')::bigint,last_clock_update_at=at_time where room_code=p_room_code;
   else return jsonb_build_object('ok',false,'reason','unknown-action'); end if;
 end if;
 return jsonb_build_object('ok',true,'snapshot',public.online_snapshot(p_room_code));
end $$;

-- Old pre-game setup remains compatible; active/finished room writes are RPC-only.
create or replace function public._online_room_guard() returns trigger language plpgsql
set search_path=pg_catalog,public as $$
begin
 if current_user not in (select pg_get_userbyid(relowner) from pg_class where oid='public.online_rooms'::regclass) then
   if old.game_started or old.status in ('finished','abandoned') or new.game_started
      or new.move_count<>old.move_count or new.game_number<>old.game_number or new.history_revision<>old.history_revision
      or new.canonical_fen<>old.canonical_fen or new.side_to_move<>old.side_to_move or new.last_move_id is distinct from old.last_move_id
      or new.clock_running_side is not null or new.clock_started_at is not null or new.last_clock_update_at is not null
      or new.delay_consumed_ms<>old.delay_consumed_ms or new.result<>'none' or new.flagged_side is not null
      or new.draw_offer_status is distinct from old.draw_offer_status or new.rematch_offer_status is distinct from old.rematch_offer_status
      or new.white_time_ms is distinct from (new.base_minutes::bigint*60000) or new.black_time_ms is distinct from (new.base_minutes::bigint*60000) then
     raise exception 'online-rpc-required';
   end if;
 end if;
 new.version:=old.version+1; return new;
end $$;
drop trigger if exists online_room_guard on public.online_rooms;
create trigger online_room_guard before update on public.online_rooms for each row execute function public._online_room_guard();
drop policy if exists "public beta insert online moves" on public.online_moves;
drop policy if exists "dev insert online moves" on public.online_moves;
revoke all on public.online_moves from anon,authenticated;
grant select on public.online_moves to anon,authenticated;
revoke all on public.online_rooms from anon,authenticated;
grant select,insert,update on public.online_rooms to anon,authenticated;
drop policy if exists "public beta insert online rooms" on public.online_rooms;
create policy "public beta insert online rooms" on public.online_rooms for insert to anon with check (
 room_code ~ '^[0-9]{6}$' and status='waiting' and white_client_id=created_by_client_id and black_client_id is null
 and not game_started and game_number=1 and move_count=0 and history_revision=0 and side_to_move='white'
 and canonical_fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
 and last_move_id is null and clock_running_side is null and clock_started_at is null and last_clock_update_at is null
 and delay_consumed_ms=0 and flagged_side is null and result='none' and draw_offer_status='none' and rematch_offer_status='none'
);
alter table public.online_offers enable row level security;
alter table public.online_replay_delays enable row level security;
revoke all on public.online_offers,public.online_replay_delays from anon,authenticated;
-- Explicit grants only for the two public RPCs. Helpers cannot be called by clients.
do $$ declare f record; begin
 for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and (p.proname like '\_online\_%' escape '\' or p.proname in ('online_snapshot','online_action')) loop
   execute format('revoke all on function %s from public,anon,authenticated',f.sig);
 end loop;
end $$;
grant execute on function public.online_snapshot(text),public.online_action(text,text,text,jsonb) to anon,authenticated;
commit;
