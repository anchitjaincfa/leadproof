-- =====================================================================================
-- LEADPROOF 0005 — expose `leadproof` and `leadproof_public` to PostgREST.
-- OWNER: Agent 2 (database / security).
--
-- NOTE: adding a schema through the Supabase dashboard "Exposed schemas" picker DOES NOT
-- PERSIST. The durable mechanism is the role setting below.
--
-- This database is SHARED with sibling projects (zhanggui, royalist, and others). The list
-- is APPENDED to, never replaced from scratch — replacing it would silently break every
-- sibling. Before editing, read the current value:
--
--   select s.setconfig
--     from pg_roles r
--     join pg_db_role_setting s on s.setrole = r.oid
--    where r.rolname = 'authenticator';
--
-- Value observed immediately before this migration:
--   pgrst.db_schemas = 'public, graphql_public, zhanggui, royalist'
-- =====================================================================================

alter role authenticator set pgrst.db_schemas = 'public, graphql_public, zhanggui, royalist, leadproof, leadproof_public';

-- Two separate notifications. `reload config` re-reads the role setting; `reload schema`
-- re-introspects the newly visible schemas. One without the other leaves PostgREST either
-- unaware of the schemas or unaware of their contents.
notify pgrst, 'reload config';
notify pgrst, 'reload schema';

-- Verify with a raw REST call, never the dashboard:
--   curl -s -X POST "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/rpc/join_waitlist" \
--        -H "apikey: $NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
--        -H "Content-Profile: leadproof_public" \
--        -H "Content-Type: application/json" \
--        -d '{"p_email":"someone@example.com"}'
