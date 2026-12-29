begin;

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;
revoke all on schema net from public, anon, authenticated;
revoke execute on all functions in schema net from public, anon, authenticated;

create table four_player_internal.bot_wake_ticket (
  singleton boolean primary key default true check (singleton),
  ticket text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','')
);
insert into four_player_internal.bot_wake_ticket default values;
alter table four_player_internal.bot_wake_ticket enable row level security;
revoke all on four_player_internal.bot_wake_ticket from public, anon, authenticated;
grant select on four_player_internal.bot_wake_ticket to service_role;

create index rooms_bot_wake_at on four_player_internal.rooms (((room#>>'{match,wakeAt}')::bigint))
  where room#>>'{match,wakeAt}' is not null;

create function public.four_player_room_due(p_ticket text)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$
  select case when exists(select 1 from four_player_internal.bot_wake_ticket where ticket=p_ticket)
    then coalesce((select jsonb_agg(code) from (
      select code from four_player_internal.rooms
      where room#>>'{match,wakeAt}' is not null and expires_at>clock_timestamp()
        and (room#>>'{match,wakeAt}')::bigint <= floor(extract(epoch from statement_timestamp())*1000)::bigint
      order by (room#>>'{match,wakeAt}')::bigint,code limit 2
    ) ready),'[]'::jsonb) end
$$;
revoke all on function public.four_player_room_due(text) from public, anon, authenticated;
grant execute on function public.four_player_room_due(text) to service_role;

commit;
