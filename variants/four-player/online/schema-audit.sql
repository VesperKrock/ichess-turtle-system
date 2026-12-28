-- Catalog-only before/after snapshot. This query never selects a room.
select jsonb_build_object(
  'engine', current_setting('server_version'),
  'tables', coalesce((select jsonb_agg(jsonb_build_object(
    'schema',n.nspname,'name',c.relname,'owner',pg_get_userbyid(c.relowner),
    'rls',c.relrowsecurity,'acl',coalesce(c.relacl::text,''),
    'columns',(select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),
      a.attnotnull,pg_get_expr(d.adbin,d.adrelid)) order by a.attnum)
      from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
    'policies',(select jsonb_agg(jsonb_build_array(policyname,cmd,roles,qual,with_check) order by policyname)
      from pg_policies where schemaname=n.nspname and tablename=c.relname))
    order by n.nspname,c.relname)
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where c.relkind in ('r','p') and (n.nspname in ('four_player_internal','twin_kings','tk_private') or
      (n.nspname='public' and c.relname ~ '^(online_|tk_|twin_kings)'))),'[]'::jsonb),
  'functions', coalesce((select jsonb_agg(jsonb_build_object(
    'schema',n.nspname,'name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
    'definitionHash',md5(pg_get_functiondef(p.oid)),'acl',coalesce(p.proacl::text,''),'definer',p.prosecdef)
    order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid))
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where p.prokind='f' and (n.nspname in ('four_player_internal','twin_kings','tk_private') or
      (n.nspname='public' and p.proname ~ '^(online_|tk_|four_player_|twin_kings|join_online|submit_online)'))),'[]'::jsonb)
) as audit;
