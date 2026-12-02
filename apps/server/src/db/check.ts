import '../env.js';
import { Pool } from 'pg';

/**
 * Connectivity + schema verification for the configured DATABASE_URL.
 * Exits non-zero when migrations are missing or any public table lacks RLS,
 * so it works as a post-deploy smoke check against Supabase.
 */
const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://bulgarium:bulgarium_dev_pass@localhost:5432/bulgarium';

const pool = new Pool({
  connectionString,
  max: 2,
  idleTimeoutMillis: 5_000,
  connectionTimeoutMillis: 15_000,
});

try {
  const migrations = await pool.query<{ version: string }>(
    'SELECT version FROM schema_migrations ORDER BY version'
  );
  const tables = await pool.query<{ relname: string; rls: boolean }>(
    `SELECT c.relname, c.relrowsecurity AS rls
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r'
      ORDER BY c.relname`
  );
  const counts = await pool.query<{ table_name: string; rows: string }>(
    `SELECT 'questions' AS table_name, count(*)::text AS rows FROM questions
     UNION ALL SELECT 'users', count(*)::text FROM users
     UNION ALL SELECT 'acceptance', (SELECT count(*)::text FROM questions WHERE verification_status = 'published')`
  );

  console.log(`[BULGARIUM] Connected. ${migrations.rows.length} migration(s) applied:`);
  for (const row of migrations.rows) console.log(`  • ${row.version}`);
  console.log(`[BULGARIUM] Row counts:`);
  for (const row of counts.rows) console.log(`  • ${row.table_name}: ${row.rows}`);

  const withoutRls = tables.rows.filter((t) => !t.rls && t.relname !== 'schema_migrations');
  console.log(`[BULGARIUM] Public tables: ${tables.rows.length}, RLS enabled: ${tables.rows.length - tables.rows.filter((t) => !t.rls).length}`);
  if (withoutRls.length > 0) {
    console.error(`[BULGARIUM] RLS is missing on: ${withoutRls.map((t) => t.relname).join(', ')}`);
    console.error('[BULGARIUM] Run `npm run db:migrate` to apply 002_supabase_security.sql.');
    process.exitCode = 1;
  } else {
    console.log('[BULGARIUM] OK — all public tables have RLS enabled.');
  }
  if (migrations.rows.length < 2) {
    console.error('[BULGARIUM] Expected at least 2 migrations (001 initial, 002 Supabase security).');
    process.exitCode = 1;
  }
} catch (error) {
  console.error('[BULGARIUM] Database check failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
