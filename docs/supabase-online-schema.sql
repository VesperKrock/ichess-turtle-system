-- IChess online multiplayer Supabase schema.
-- DEV ONLY baseline for private QA. Review and tighten RLS before public use.
-- Phase: ONLINE-SUPABASE-SCHEMA-1

create extension if not exists pgcrypto;

create table if not exists online_rooms (
  room_code text primary key,
  status text not null default 'waiting',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by_client_id text not null,
  white_client_id text,
  black_client_id text,
  white_name text,
  black_name text,
  side_to_move text not null default 'white',
  move_count integer not null default 0,
  last_move_id text,
  result text not null default 'none',
  result_reason text,
  time_control_label text not null default 'Khong gioi han',
  version integer not null default 1,
  constraint online_rooms_status_check
    check (status in ('waiting', 'active', 'finished', 'abandoned')),
  constraint online_rooms_side_to_move_check
    check (side_to_move in ('white', 'black')),
  constraint online_rooms_result_check
    check (result in ('none', 'white-win', 'black-win', 'draw')),
  constraint online_rooms_move_count_check
    check (move_count >= 0),
  constraint online_rooms_version_check
    check (version >= 1)
);

create table if not exists online_moves (
  id uuid primary key default gen_random_uuid(),
  room_code text not null references online_rooms(room_code) on delete cascade,
  ply integer not null,
  from_square text not null,
  to_square text not null,
  promotion text,
  notation text,
  fen_before text,
  fen_after text,
  by_client_id text not null,
  by_color text not null,
  source text not null default 'local-human',
  created_at timestamptz not null default now(),
  constraint online_moves_unique_room_ply unique (room_code, ply),
  constraint online_moves_ply_check
    check (ply > 0),
  constraint online_moves_by_color_check
    check (by_color in ('white', 'black')),
  constraint online_moves_source_check
    check (source in ('local-human', 'remote-opponent', 'system'))
);

alter table online_rooms
  add column if not exists white_ready boolean not null default false,
  add column if not exists black_ready boolean not null default false,
  add column if not exists ready_deadline_at timestamptz,
  add column if not exists start_countdown_at timestamptz,
  add column if not exists game_started_at timestamptz,
  add column if not exists game_started boolean not null default false,
  add column if not exists draw_offer_by_client_id text,
  add column if not exists draw_offer_by_color text,
  add column if not exists draw_offer_at timestamptz,
  add column if not exists draw_offer_status text not null default 'none',
  add column if not exists rematch_offer_by_client_id text,
  add column if not exists rematch_offer_by_color text,
  add column if not exists rematch_offer_at timestamptz,
  add column if not exists rematch_offer_status text not null default 'none',
  add column if not exists game_number integer not null default 1;

alter table online_moves
  add column if not exists game_number integer not null default 1;

alter table online_moves
  drop constraint if exists online_moves_unique_room_ply;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'online_moves_unique_room_game_ply'
  ) then
    alter table online_moves
      add constraint online_moves_unique_room_game_ply unique (room_code, game_number, ply);
  end if;
end $$;

create index if not exists online_moves_room_code_idx
  on online_moves (room_code);

create index if not exists online_moves_room_ply_idx
  on online_moves (room_code, ply);

create index if not exists online_moves_room_game_ply_idx
  on online_moves (room_code, game_number, ply);

create index if not exists online_moves_room_created_at_idx
  on online_moves (room_code, created_at);

create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists online_rooms_update_updated_at on online_rooms;
create trigger online_rooms_update_updated_at
before update on online_rooms
for each row
execute function update_updated_at_column();

alter table online_rooms enable row level security;
alter table online_moves enable row level security;

-- DEV ONLY policies for private QA.
-- These policies are intentionally broad because phase one has no Supabase Auth.
-- localStorage clientId is not strong security.
-- TODO before public testing:
-- - Add Supabase Auth, anonymous auth, room secrets, invite tokens, or RPC-only writes.
-- - Restrict room updates to the seated client ids.
-- - Reject joins when the room is full.
-- - Enforce turn order and move_count/ply monotonicity.
-- - Keep old moves append-only and immutable.

drop policy if exists "dev read online rooms" on online_rooms;
create policy "dev read online rooms"
on online_rooms
for select
to anon
using (true);

drop policy if exists "dev insert online rooms" on online_rooms;
create policy "dev insert online rooms"
on online_rooms
for insert
to anon
with check (true);

drop policy if exists "dev update online rooms" on online_rooms;
create policy "dev update online rooms"
on online_rooms
for update
to anon
using (true)
with check (true);

drop policy if exists "dev read online moves" on online_moves;
create policy "dev read online moves"
on online_moves
for select
to anon
using (true);

drop policy if exists "dev insert online moves" on online_moves;
create policy "dev insert online moves"
on online_moves
for insert
to anon
with check (true);

-- Realtime note:
-- Run this block in Supabase SQL Editor to add the tables to Realtime publication.
-- online_moves is added for the next phase, but the app must not use move sync yet.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'online_rooms'
  ) then
    alter publication supabase_realtime add table public.online_rooms;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'online_moves'
  ) then
    alter publication supabase_realtime add table public.online_moves;
  end if;
end $$;
