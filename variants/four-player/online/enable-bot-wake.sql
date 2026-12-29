-- Run only after auditing and enabling pg_cron and pg_net in the intended project.
-- Queue one HTTP invocation per tick with due work. Idle ticks stay inside Postgres.
begin;
create or replace function four_player_internal.dispatch_bot_wake(p_edge text)
returns bigint language plpgsql security invoker set search_path = pg_catalog
as $$
declare
  wake_ticket text;
begin
  if not exists(select 1 from four_player_internal.rooms
    where room#>>'{match,wakeAt}' is not null and expires_at>clock_timestamp()
      and (room#>>'{match,wakeAt}')::bigint <= floor(extract(epoch from statement_timestamp())*1000)::bigint) then
    return null;
  end if;
  update four_player_internal.bot_wake_ticket
    set ticket=replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''),
      expires_at=clock_timestamp()+interval '10 seconds'
    returning ticket into strict wake_ticket;
  return net.http_post(url:=p_edge, headers:=jsonb_build_object('Content-Type','application/json','x-4pc-tick',wake_ticket),
    body:='{}'::jsonb, timeout_milliseconds:=4500);
end
$$;
revoke all on function four_player_internal.dispatch_bot_wake(text) from public, anon, authenticated, service_role;

select cron.schedule('ichess-four-player-bot-wake','5 seconds',
  $$select four_player_internal.dispatch_bot_wake('https://wbdegnlpcetjugkqaszn.supabase.co/functions/v1/four-player-online/server-tick')$$);
commit;
