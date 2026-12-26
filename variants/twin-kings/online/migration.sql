begin;

create schema if not exists twin_kings_online;
revoke all on schema twin_kings_online from public, anon, authenticated;
grant usage on schema twin_kings_online to service_role;

create table twin_kings_online.rooms (
  code text primary key check (code ~ '^[0-9]{6}$'),
  owner_digest text not null unique check (owner_digest ~ '^[0-9a-f]{64}$'),
  revision bigint not null default 0,
  state jsonb not null,
  updated_at timestamptz not null default clock_timestamp(),
  check (state->>'roomCode' = code and state->>'variantId' = 'twin-kings'),
  check ((state->>'revision')::bigint = revision)
);
create table twin_kings_online.admission (
  scope text not null,
  minute timestamptz not null,
  uses integer not null,
  primary key (scope, minute)
);
alter table twin_kings_online.rooms enable row level security;
alter table twin_kings_online.admission enable row level security;
revoke all on all tables in schema twin_kings_online from public, anon, authenticated;
grant select, insert, update on twin_kings_online.rooms to service_role;
grant select, insert, update, delete on twin_kings_online.admission to service_role;

create function public.tk_room_read(p_code text) returns jsonb
language sql stable security invoker set search_path = pg_catalog as $$
  select jsonb_build_object('state', state, 'now', floor(extract(epoch from statement_timestamp()) * 1000)::bigint)
  from twin_kings_online.rooms where code = p_code
$$;

create function public.tk_room_owner(p_owner text) returns jsonb
language sql stable security invoker set search_path = pg_catalog as $$
  select jsonb_build_object('state', state, 'now', floor(extract(epoch from statement_timestamp()) * 1000)::bigint)
  from twin_kings_online.rooms where owner_digest = p_owner
$$;

create function public.tk_room_create(p_code text, p_owner text, p_state jsonb) returns jsonb
language sql security invoker set search_path = pg_catalog as $$
  insert into twin_kings_online.rooms(code, owner_digest, state)
  values (p_code, p_owner, p_state)
  on conflict do nothing
  returning jsonb_build_object('state', state, 'now', floor(extract(epoch from clock_timestamp()) * 1000)::bigint)
$$;

create function public.tk_room_cas(p_code text, p_revision bigint, p_state jsonb) returns jsonb
language sql security invoker set search_path = pg_catalog as $$
  update twin_kings_online.rooms
  set revision = p_revision + 1, state = p_state, updated_at = clock_timestamp()
  where code = p_code and revision = p_revision
  returning jsonb_build_object('state', state, 'now', floor(extract(epoch from clock_timestamp()) * 1000)::bigint)
$$;

create function public.tk_admit(p_scope text) returns boolean
language plpgsql security invoker set search_path = pg_catalog as $$
declare
  bucket timestamptz := date_trunc('minute', statement_timestamp());
  cap integer := case p_scope when 'create' then 90 when 'join' then 240 when 'resolve' then 600 else 0 end;
  uses_now integer;
begin
  if cap = 0 then return false; end if;
  delete from twin_kings_online.admission where minute < bucket - interval '5 minutes';
  insert into twin_kings_online.admission as a(scope, minute, uses) values (p_scope, bucket, 1)
  on conflict (scope, minute) do update set uses = a.uses + 1 where a.uses < cap
  returning uses into uses_now;
  return uses_now is not null;
end;
$$;

revoke all on function public.tk_room_read(text), public.tk_room_owner(text), public.tk_room_create(text,text,jsonb),
  public.tk_room_cas(text,bigint,jsonb), public.tk_admit(text) from public, anon, authenticated;
grant execute on function public.tk_room_read(text), public.tk_room_owner(text), public.tk_room_create(text,text,jsonb),
  public.tk_room_cas(text,bigint,jsonb), public.tk_admit(text) to service_role;

commit;
