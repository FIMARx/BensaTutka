-- ============================================================================
-- BensaTutka — Read-Only Supabase Security Audit (adapted from DigiKaveri)
-- Run in Supabase Dashboard -> SQL Editor -> Run. Every row should be ok=true.
-- ============================================================================
with every_tbl as (
  select c.relname as t, c.oid, c.relrowsecurity
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
),
checks(nr, check_name, ok, details) as (
  select 1, 'RLS is enabled on every public table',
         coalesce(bool_and(relrowsecurity), false),
         coalesce(string_agg(t, ', ') filter (where not relrowsecurity), 'all ' || count(*) || ' tables protected')
  from every_tbl

  union all
  select 2, 'Sensitive chat & crash tables have zero anon table privileges',
         count(*) = 0,
         coalesce(string_agg(t, ', '), 'locked')
  from every_tbl
  where t in ('chat_messages', 'chat_reports', 'chat_reactions', 'chat_poll_votes', 'chat_presence', 'chat_settings', 'client_errors', 'push_devices', 'alert_rules')
    and (has_table_privilege('anon', oid, 'SELECT') or has_table_privilege('anon', oid, 'INSERT')
         or has_table_privilege('anon', oid, 'UPDATE') or has_table_privilege('anon', oid, 'DELETE'))

  union all
  select 3, 'Owner & Mod admin RPCs are revoked from anon',
         count(*) = 0,
         coalesce(string_agg(p.proname, ', '), 'revoked from anon')
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('admin_moderate_chat', 'list_chat_moderation_roster', 'list_client_errors', 'clear_client_errors', 'report_client_error', 'vote_chat_poll', 'export_my_data')
    and has_function_privilege('anon', p.oid, 'EXECUTE')

  union all
  select 4, 'Internal service-role RPCs are revoked from anon & authenticated',
         count(*) = 0,
         coalesce(string_agg(p.proname, ', '), 'service_role only')
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('internal_check_chat_text', 'internal_post_chat_message', 'export_db_snapshot')
    and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'))

  union all
  select 5, 'Profile chat_role guard trigger is active',
         exists (select 1 from pg_trigger where tgname = 'trg_guard_profile_chat_fields' and not tgisinternal),
         'trg_guard_profile_chat_fields protects chat_role / chat_banned / chat_muted_until'

  union all
  select 6, 'Every public SECURITY DEFINER function pins search_path',
         count(*) = 0,
         coalesce(string_agg(p.proname, ', '), 'all pinned')
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.prosecdef = true
    and not exists (
      select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%'
    )
)
select nr, case when ok then 'OK' else 'FAIL' end as status, check_name, details
from checks
order by nr;
