select jsonb_build_object(
  'database', current_database(),
  'service_bypass_rls', (select rolbypassrls from pg_roles where rolname = 'service_role'),
  'standard_anon_read', has_table_privilege('anon', 'public.online_rooms', 'select'),
  'standard_service_read', has_table_privilege('service_role', 'public.online_rooms', 'select'),
  'standard_functions', (
    select jsonb_agg(jsonb_build_object('signature', oid::regprocedure::text,
      'definition', pg_get_functiondef(oid), 'acl', proacl,
      'anon_exec', has_function_privilege('anon', oid, 'execute')) order by oid::regprocedure::text)
    from pg_proc where pronamespace = 'public'::regnamespace
      and (left(proname, 8) = '_online_' or proname in ('online_snapshot','online_action','online_room_guard'))
  ),
  'standard_tables', (
    select jsonb_agg(jsonb_build_object('name', c.relname, 'rls', c.relrowsecurity, 'acl', c.relacl,
      'columns', (select jsonb_agg(a.attname order by a.attnum) from pg_attribute a
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
      'triggers', (select jsonb_agg(pg_get_triggerdef(t.oid) order by t.tgname) from pg_trigger t
        where t.tgrelid = c.oid and not t.tgisinternal),
      'policies', (select jsonb_agg(to_jsonb(p) order by p.policyname) from pg_policies p
        where p.schemaname = 'public' and p.tablename = c.relname)) order by c.relname)
    from pg_class c where c.relnamespace = 'public'::regnamespace
      and c.relname in ('online_rooms','online_moves','online_offers','online_replay_delays')
  ),
  'twin_schema', to_regnamespace('twin_kings_online')::text,
  'twin_tables', (select jsonb_agg(jsonb_build_object('name', c.relname, 'rls', c.relrowsecurity,
      'browser_select', has_table_privilege('anon', c.oid, 'select'),
      'browser_update', has_table_privilege('authenticated', c.oid, 'update')) order by c.relname)
    from pg_class c where c.relnamespace = to_regnamespace('twin_kings_online') and c.relkind = 'r'),
  'twin_functions', (select jsonb_agg(jsonb_build_object('signature', oid::regprocedure::text,
      'definer', prosecdef, 'anon_exec', has_function_privilege('anon', oid, 'execute'),
      'authenticated_exec', has_function_privilege('authenticated', oid, 'execute'),
      'service_exec', has_function_privilege('service_role', oid, 'execute')) order by oid::regprocedure::text)
    from pg_proc where pronamespace = 'public'::regnamespace and left(proname, 3) = 'tk_')
) as catalog;
