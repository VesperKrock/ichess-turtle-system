-- IChess online multiplayer Supabase schema.
-- Takeback V2: apply docs/online-takeback-migration.sql LAST after this baseline.
-- Do not reapply baseline policies over V2. See docs/online-takeback-v2.md for rollout/QA.
-- Public beta baseline. Review and tighten RLS/Auth/RPC before production use.
-- Phase: ONLINE-TIME-CONTROL-SCHEMA-1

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

-- Cot timer Online. Phase nay chi chuan bi schema, chua chay dong ho that.
-- none: khong dung clock.
-- increment: UI/runtime bat buoc base_minutes >= 10, increment_seconds 1-30, delay_seconds nen la 0.
-- delay: UI/runtime cho phep base_minutes = 0, delay_seconds 1-60, increment_seconds nen la 0.
-- Phase dau khong bat increment va delay cung luc; rule phuc tap se do UI/runtime enforce.
alter table online_rooms
  add column if not exists time_control_type text not null default 'none',
  add column if not exists base_minutes integer not null default 0,
  add column if not exists increment_seconds integer not null default 0,
  add column if not exists delay_seconds integer not null default 0,
  add column if not exists white_time_ms bigint,
  add column if not exists black_time_ms bigint,
  add column if not exists clock_running_side text,
  add column if not exists clock_started_at timestamptz,
  add column if not exists last_clock_update_at timestamptz,
  add column if not exists flagged_side text;

-- Cột đề xuất đổi time control. Phase này chỉ chuẩn bị schema, chưa có UI/runtime proposal.
-- UI/runtime phase sau sẽ enforce rule phức tạp:
-- - Không cộng/Cộng giây có base_minutes tối thiểu 10.
-- - Chỉ Delay được phép base_minutes = 0.
-- - Không bật increment và delay cùng lúc.
alter table online_rooms
  add column if not exists proposed_time_control_type text,
  add column if not exists proposed_base_minutes integer,
  add column if not exists proposed_increment_seconds integer,
  add column if not exists proposed_delay_seconds integer,
  add column if not exists time_control_proposed_by text,
  add column if not exists time_control_proposed_at timestamptz,
  add column if not exists time_control_proposal_expires_at timestamptz;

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

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_game_number_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_game_number_check
      check (game_number >= 1) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_draw_offer_status_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_draw_offer_status_check
      check (draw_offer_status in ('none', 'pending', 'accepted', 'declined')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_rematch_offer_status_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_rematch_offer_status_check
      check (rematch_offer_status in ('none', 'pending', 'accepted', 'declined')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_moves_game_number_check'
  ) then
    alter table online_moves
      add constraint online_moves_game_number_check
      check (game_number >= 1) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_time_control_type_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_time_control_type_check
      check (time_control_type in ('none', 'increment', 'delay')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_base_minutes_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_base_minutes_check
      check (base_minutes >= 0 and base_minutes <= 180) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_increment_seconds_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_increment_seconds_check
      check (increment_seconds >= 0 and increment_seconds <= 30) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_delay_seconds_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_delay_seconds_check
      check (delay_seconds >= 0 and delay_seconds <= 60) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_white_time_ms_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_white_time_ms_check
      check (white_time_ms is null or white_time_ms >= 0) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_black_time_ms_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_black_time_ms_check
      check (black_time_ms is null or black_time_ms >= 0) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_clock_running_side_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_clock_running_side_check
      check (clock_running_side is null or clock_running_side in ('white', 'black')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_flagged_side_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_flagged_side_check
      check (flagged_side is null or flagged_side in ('white', 'black')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_proposed_time_control_type_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_proposed_time_control_type_check
      check (proposed_time_control_type is null or proposed_time_control_type in ('none', 'increment', 'delay')) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_proposed_base_minutes_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_proposed_base_minutes_check
      check (proposed_base_minutes is null or (proposed_base_minutes >= 0 and proposed_base_minutes <= 180)) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_proposed_increment_seconds_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_proposed_increment_seconds_check
      check (proposed_increment_seconds is null or (proposed_increment_seconds >= 0 and proposed_increment_seconds <= 30)) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_proposed_delay_seconds_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_proposed_delay_seconds_check
      check (proposed_delay_seconds is null or (proposed_delay_seconds >= 0 and proposed_delay_seconds <= 60)) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'online_rooms_time_control_proposal_expires_at_check'
  ) then
    alter table online_rooms
      add constraint online_rooms_time_control_proposal_expires_at_check
      check (time_control_proposal_expires_at is null or time_control_proposed_at is not null) not valid;
  end if;
end $$;

-- Manual cleanup helper for public beta test data.
-- Run manually from Supabase SQL Editor when you want to clean old rooms.
-- This does not schedule cron and does not use service_role in the frontend.
-- Defaults:
-- - waiting rooms stale for more than 6 hours become abandoned.
-- - active rooms stale for more than 24 hours become abandoned.
-- - abandoned/finished rooms older than 3 days are deleted.
-- online_moves are deleted by the online_moves.room_code foreign key on delete cascade.
-- Review the returned counts before/after running on data you care about.
create or replace function cleanup_old_online_rooms(
  waiting_stale interval default interval '6 hours',
  active_stale interval default interval '24 hours',
  delete_after interval default interval '3 days'
)
returns table (
  abandoned_waiting integer,
  abandoned_active integer,
  deleted_rooms integer
) as $$
declare
  waiting_count integer := 0;
  active_count integer := 0;
  deleted_count integer := 0;
begin
  with updated as (
    update online_rooms
    set
      status = 'abandoned',
      white_ready = false,
      black_ready = false,
      ready_deadline_at = null,
      start_countdown_at = null,
      game_started = false,
      game_started_at = null,
      clock_running_side = null,
      clock_started_at = null,
      last_clock_update_at = null,
      flagged_side = null,
      proposed_time_control_type = null,
      proposed_base_minutes = null,
      proposed_increment_seconds = null,
      proposed_delay_seconds = null,
      time_control_proposed_by = null,
      time_control_proposed_at = null,
      time_control_proposal_expires_at = null
    where status = 'waiting'
      and updated_at < now() - waiting_stale
    returning 1
  )
  select count(*) into waiting_count from updated;

  with updated as (
    update online_rooms
    set
      status = 'abandoned',
      white_ready = false,
      black_ready = false,
      ready_deadline_at = null,
      start_countdown_at = null,
      game_started = false,
      game_started_at = null,
      clock_running_side = null,
      clock_started_at = null,
      last_clock_update_at = null,
      flagged_side = null,
      proposed_time_control_type = null,
      proposed_base_minutes = null,
      proposed_increment_seconds = null,
      proposed_delay_seconds = null,
      time_control_proposed_by = null,
      time_control_proposed_at = null,
      time_control_proposal_expires_at = null
    where status = 'active'
      and updated_at < now() - active_stale
    returning 1
  )
  select count(*) into active_count from updated;

  with deleted as (
    delete from online_rooms
    where status in ('abandoned', 'finished')
      and updated_at < now() - delete_after
    returning 1
  )
  select count(*) into deleted_count from deleted;

  abandoned_waiting := waiting_count;
  abandoned_active := active_count;
  deleted_rooms := deleted_count;
  return next;
end;
$$ language plpgsql;

-- Manual cleanup examples:
-- select * from cleanup_old_online_rooms();
-- select * from cleanup_old_online_rooms(interval '12 hours', interval '2 days', interval '14 days');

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

-- PUBLIC BETA policies.
-- These policies are stricter than the original DEV ONLY policies, but still not production-hard.
-- There is no Supabase Auth yet; localStorage clientId is not strong security.
-- TODO before production:
-- - Add Supabase Auth, anonymous auth, room secrets, invite tokens, or RPC-only writes.
-- - Restrict room updates to authenticated/seated users.
-- - Enforce turn order and move_count/ply monotonicity in RPC/transaction logic.
-- - Add abuse/rate limits if the app is opened to unknown users.

drop policy if exists "dev read online rooms" on online_rooms;
drop policy if exists "dev insert online rooms" on online_rooms;
drop policy if exists "dev update online rooms" on online_rooms;
drop policy if exists "public beta read online rooms" on online_rooms;
drop policy if exists "public beta insert online rooms" on online_rooms;
drop policy if exists "public beta update online rooms" on online_rooms;

create policy "public beta read online rooms"
on online_rooms
for select
to anon
using (true);

create policy "public beta insert online rooms"
on online_rooms
for insert
to anon
with check (
  room_code ~ '^[0-9]{6}$'
  and status = 'waiting'
  and created_by_client_id is not null
  and white_client_id = created_by_client_id
  and black_client_id is null
  and side_to_move = 'white'
  and move_count = 0
  and result = 'none'
  and game_number = 1
  and version >= 1
);

create policy "public beta update online rooms"
on online_rooms
for update
to anon
using (true)
with check (
  room_code ~ '^[0-9]{6}$'
  and status in ('waiting', 'active', 'finished', 'abandoned')
  and side_to_move in ('white', 'black')
  and move_count >= 0
  and result in ('none', 'white-win', 'black-win', 'draw')
  and game_number >= 1
  and version >= 1
  and draw_offer_status in ('none', 'pending', 'accepted', 'declined')
  and rematch_offer_status in ('none', 'pending', 'accepted', 'declined')
);

drop policy if exists "dev read online moves" on online_moves;
drop policy if exists "dev insert online moves" on online_moves;
drop policy if exists "public beta read online moves" on online_moves;
drop policy if exists "public beta insert online moves" on online_moves;

create policy "public beta read online moves"
on online_moves
for select
to anon
using (true);

create policy "public beta insert online moves"
on online_moves
for insert
to anon
with check (
  room_code ~ '^[0-9]{6}$'
  and game_number >= 1
  and ply > 0
  and from_square ~ '^[a-h][1-8]$'
  and to_square ~ '^[a-h][1-8]$'
  and (promotion is null or promotion in ('q', 'r', 'b', 'n'))
  and by_client_id is not null
  and by_color in ('white', 'black')
  and source = 'local-human'
);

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
