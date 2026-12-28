begin;

create schema four_player_internal;
revoke all on schema four_player_internal from public, anon, authenticated;
grant usage on schema four_player_internal to service_role;

create table four_player_internal.rooms (
  code text primary key check (code ~ '^[0-9]{6}$'),
  owner_digest text not null unique check (owner_digest ~ '^[0-9a-f]{64}$'),
  revision integer not null default 0 check (revision >= 0),
  room jsonb not null check (room ->> 'code' = code),
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours')
);
create index rooms_expiry on four_player_internal.rooms (expires_at);
alter table four_player_internal.rooms enable row level security;
revoke all on four_player_internal.rooms from public, anon, authenticated;
grant select,insert,update,delete on four_player_internal.rooms to service_role;

create table four_player_internal.admission (
  minute bigint primary key,
  rooms integer not null check (rooms > 0)
);
alter table four_player_internal.admission enable row level security;
revoke all on four_player_internal.admission from public, anon, authenticated;
grant select,insert,update,delete on four_player_internal.admission to service_role;

create function four_player_internal.view_room(p_revision integer,p_room jsonb)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$
  select jsonb_build_object('revision',p_revision,'room',p_room,
    'now',floor(extract(epoch from clock_timestamp())*1000)::bigint)
$$;
revoke all on function four_player_internal.view_room(integer,jsonb) from public, anon, authenticated;
grant execute on function four_player_internal.view_room(integer,jsonb) to service_role;

create function public.four_player_room_read(p_code text)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$
  select four_player_internal.view_room(revision,room)
    from four_player_internal.rooms where code=p_code and expires_at>clock_timestamp()
$$;

create function public.four_player_room_owner(p_owner text)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$
  select four_player_internal.view_room(revision,room)
    from four_player_internal.rooms where owner_digest=p_owner and expires_at>clock_timestamp()
$$;

create function public.four_player_room_head(p_code text,p_revision integer,p_digest text)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$
  select jsonb_build_object('now',t.ms,'seat',m.ordinality-1)
    from four_player_internal.rooms r
    cross join lateral jsonb_array_elements(r.room->'seats') with ordinality m(member,ordinality)
    cross join lateral (select floor(extract(epoch from clock_timestamp())*1000)::bigint as ms) t
   where r.code=p_code and r.revision=p_revision and r.expires_at>clock_timestamp()
     and m.member->>'digest'=p_digest and
       case when r.room->'match'='null'::jsonb then (m.member->>'seen')::bigint+30000>t.ms
        when r.room#>'{match,state,result}'<>'null'::jsonb then true
        else coalesce(((r.room#>'{match,state,walking}')->>(r.room#>>'{match,state,turn}')::integer)::boolean,false)=false
          and (r.room#>>'{match,since}')::bigint +
            ((r.room#>'{match,remaining}')->>(r.room#>>'{match,state,turn}')::integer)::bigint>t.ms end
$$;

create function public.four_player_room_create(p_code text,p_owner text,p_room jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint;
  minute_number bigint := stamp/60000;
  admitted integer;
  created four_player_internal.rooms;
begin
  delete from four_player_internal.admission where minute < minute_number-2;
  insert into four_player_internal.admission as a (minute,rooms) values(minute_number,1)
    on conflict(minute) do update set rooms=a.rooms+1 where a.rooms<120 returning rooms into admitted;
  if admitted is null then return null; end if;
  delete from four_player_internal.rooms where expires_at<=clock_timestamp();
  insert into four_player_internal.rooms(code,owner_digest,room)
    values(p_code,p_owner,jsonb_set(p_room,'{seats,0,seen}',to_jsonb(stamp)))
    on conflict do nothing returning * into created;
  if not found then return null; end if;
  return four_player_internal.view_room(created.revision,created.room);
end
$$;

create function public.four_player_room_cas(p_code text,p_revision integer,p_room jsonb)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$
  update four_player_internal.rooms
     set revision=revision+1, room=p_room, expires_at=clock_timestamp()+interval '24 hours'
   where code=p_code and revision=p_revision and expires_at>clock_timestamp()
   returning four_player_internal.view_room(revision,room)
$$;

revoke all on function public.four_player_room_read(text), public.four_player_room_owner(text), public.four_player_room_head(text,integer,text),
  public.four_player_room_create(text,text,jsonb), public.four_player_room_cas(text,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.four_player_room_read(text), public.four_player_room_owner(text), public.four_player_room_head(text,integer,text),
  public.four_player_room_create(text,text,jsonb), public.four_player_room_cas(text,integer,jsonb) to service_role;

commit;
