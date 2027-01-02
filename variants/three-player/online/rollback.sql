-- Emergency 3PC route disable after disabling the 3PC frontend and admission.
-- Retain rooms, history, and credentials for recovery. Run only on the approved target.
begin;
drop trigger if exists three_player_notify_revision on public.three_player_rooms;
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ichess-three-player-wake';
  end if;
end
$$;
revoke select, insert, update on public.three_player_rooms from service_role;
commit;
