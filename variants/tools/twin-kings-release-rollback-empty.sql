begin;

lock table twin_kings_online.rooms, twin_kings_online.admission in access exclusive mode;

do $$
begin
  if exists (select 1 from twin_kings_online.rooms) then
    raise exception 'Retain Twin Kings state: drain admission and use application rollback.';
  end if;
end
$$;

drop function public.tk_room_read(text);
drop function public.tk_room_owner(text);
drop function public.tk_room_create(text,text,jsonb);
drop function public.tk_room_cas(text,bigint,jsonb);
drop function public.tk_admit(text);
drop table twin_kings_online.admission;
drop table twin_kings_online.rooms;
drop schema twin_kings_online;

commit;
