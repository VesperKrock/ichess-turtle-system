-- Maintenance rollback. Preserve rooms and all evidence for recovery.
begin;
revoke execute on function public.four_player_room_read(text), public.four_player_room_owner(text),
  public.four_player_room_head(text,integer,text), public.four_player_room_create(text,text,jsonb),
  public.four_player_room_cas(text,integer,jsonb) from service_role;
commit;
