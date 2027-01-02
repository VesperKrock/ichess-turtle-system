-- Optional for Supabase QA. Each broadcast is only a revision notification.
-- Keep durable room state and hashed credentials out of every publication.
begin;

create schema if not exists three_player_internal;
revoke all on schema three_player_internal from public, anon, authenticated, service_role;

create or replace function three_player_internal.notify_revision()
returns trigger language plpgsql security invoker set search_path = pg_catalog
as $$
begin
  perform realtime.send(jsonb_build_object('revision', new.revision),
    'revision', 'ichess-3pc-' || new.code, false);
  return new;
exception when others then
  -- A Realtime outage must not reject a move. Clients poll revisions as well.
  return new;
end
$$;
revoke all on function three_player_internal.notify_revision() from public, anon, authenticated;
grant usage on schema three_player_internal to service_role;
grant execute on function three_player_internal.notify_revision() to service_role;

create trigger three_player_notify_revision
after update of revision on public.three_player_rooms
for each row when (old.revision is distinct from new.revision)
execute function three_player_internal.notify_revision();

commit;
