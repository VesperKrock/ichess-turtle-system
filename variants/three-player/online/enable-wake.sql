-- Run on the explicitly approved target after the room migration.
-- Install pg_cron and pg_net separately. Store the Edge base URL and a
-- dedicated 3PC wake secret as named Vault entries before scheduling.
begin;

create schema if not exists three_player_internal;
revoke all on schema three_player_internal from public, anon, authenticated, service_role;

create or replace function three_player_internal.dispatch_wake()
returns bigint language plpgsql security invoker set search_path = pg_catalog
as $$
declare
  target text;
  credential text;
  now_ms bigint := floor(extract(epoch from statement_timestamp()) * 1000)::bigint;
begin
  if not exists (
    select 1 from public.three_player_rooms where due_at <= now_ms and lease_until <= now_ms
  ) then
    return null;
  end if;
  select decrypted_secret into strict target from vault.decrypted_secrets where name = 'three_player_edge_url';
  select decrypted_secret into strict credential from vault.decrypted_secrets where name = 'three_player_wake_secret';
  return net.http_post(
    url := target || '/server-tick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-three-player-wake', credential),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000
  );
end
$$;
revoke all on function three_player_internal.dispatch_wake() from public, anon, authenticated, service_role;

select cron.schedule('ichess-three-player-wake', '2 seconds',
  'select three_player_internal.dispatch_wake()');

commit;
