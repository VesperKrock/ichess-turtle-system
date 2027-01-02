begin;

create table public.three_player_rooms (
  code text primary key check (code ~ '^[0-9]{6}$'),
  creator_hash text not null unique check (creator_hash ~ '^[0-9a-f]{64}$'),
  revision integer not null default 0 check (revision >= 0),
  room jsonb not null check (jsonb_typeof(room) = 'object' and octet_length(room::text) <= 3000000),
  due_at bigint,
  lease_id uuid,
  lease_until bigint not null default 0,
  lease_attempts smallint not null default 0 check (lease_attempts between 0 and 3),
  created_at timestamptz not null default statement_timestamp(),
  constraint three_player_revision_matches check ((room->>'revision')::integer is not distinct from revision),
  constraint three_player_code_matches check (room->>'code' is not distinct from code)
);
create index three_player_due on public.three_player_rooms (due_at) where due_at is not null;

alter table public.three_player_rooms enable row level security;
revoke all on public.three_player_rooms from public, anon, authenticated, service_role;
grant select, insert, update on public.three_player_rooms to service_role;

commit;
