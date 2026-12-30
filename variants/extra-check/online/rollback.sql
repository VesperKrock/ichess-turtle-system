-- Stop access to the isolated datastore without deleting records.
-- First disable the variants Online feature in supabase-config.public.js.
-- To stop new rooms while allowing current games to finish, use the Edge secret
-- EXTRA_8X8_ACCEPT_NEW_ROOMS=false instead of running this script.
begin;
revoke execute on function public.extra8_room_read(text), public.extra8_room_owner(text),
  public.extra8_room_create(text,text,jsonb), public.extra8_room_cas(text,bigint,jsonb),
  public.extra8_admit(text) from service_role;
commit;

-- Restore access with the corresponding GRANT at the end of
-- supabase/migrations/20261229160000_extra_8x8_online.sql.
