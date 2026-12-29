begin;

alter table four_player_internal.bot_wake_ticket
  add column expires_at timestamptz not null default '-infinity';
grant update(expires_at) on four_player_internal.bot_wake_ticket to service_role;

create or replace function public.four_player_room_due(p_ticket text)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$
  with claimed as (
    update four_player_internal.bot_wake_ticket set expires_at='-infinity'
    where ticket=p_ticket and expires_at>statement_timestamp()
    returning singleton
  )
  select case when exists(select 1 from claimed)
    then coalesce((select jsonb_agg(code) from (
      select code from four_player_internal.rooms
      where room#>>'{match,wakeAt}' is not null and expires_at>clock_timestamp()
        and (room#>>'{match,wakeAt}')::bigint <= floor(extract(epoch from statement_timestamp())*1000)::bigint
      order by (room#>>'{match,wakeAt}')::bigint,code limit 2
    ) ready),'[]'::jsonb) end
$$;

commit;
