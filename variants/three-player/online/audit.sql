-- Read-only, on an explicitly selected deployment target.
select n.nspname as schema, c.relname as relation, c.relrowsecurity as rls_enabled
from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'three_player_rooms';

select grantee, privilege_type from information_schema.table_privileges
where table_schema = 'public' and table_name = 'three_player_rooms'
order by grantee, privilege_type;

select p.polname from pg_catalog.pg_policy p join pg_catalog.pg_class c on c.oid = p.polrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'three_player_rooms';

select pubname, schemaname, tablename from pg_catalog.pg_publication_tables
where schemaname = 'public' and tablename = 'three_player_rooms';
