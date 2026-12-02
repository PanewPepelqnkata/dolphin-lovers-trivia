-- BULGARIUM — Supabase hardening (idempotent, safe on plain Postgres)
--
-- Supabase exposes the `public` schema through the Data API (PostgREST) to the
-- `anon` and `authenticated` Postgres roles. BULGARIUM never talks to Postgres
-- from a browser: the trusted game server is the only consumer, connecting as
-- the table owner. Enabling RLS with zero policies denies every Data API request
-- while the owner keeps full access, and revoking the role grants adds defense in
-- depth. These statements are no-ops on a plain PostgreSQL instance where the
-- Supabase roles do not exist.

DO $$
DECLARE
  tbl text;
  app_tables text[] := ARRAY[
    'schema_migrations',
    'users',
    'sessions',
    'questions',
    'question_reports',
    'matches',
    'match_players',
    'rating_history',
    'achievements',
    'user_achievements',
    'user_daily_challenges',
    'game_config'
  ];
BEGIN
  FOREACH tbl IN ARRAY app_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  tbl text;
  role_name text;
  app_tables text[] := ARRAY[
    'schema_migrations',
    'users',
    'sessions',
    'questions',
    'question_reports',
    'matches',
    'match_players',
    'rating_history',
    'achievements',
    'user_achievements',
    'user_daily_challenges',
    'game_config'
  ];
  app_roles text[] := ARRAY['anon', 'authenticated'];
BEGIN
  FOREACH tbl IN ARRAY app_tables LOOP
    CONTINUE WHEN to_regclass(format('public.%I', tbl)) IS NULL;
    FOREACH role_name IN ARRAY app_roles LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', tbl, role_name);
      END IF;
    END LOOP;
  END LOOP;

  -- Future tables created by the migration role must not inherit Data API grants.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated';
  END IF;
END $$;
