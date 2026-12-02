import './env.js';
import { LocalAuthAdapter } from './adapters/localAuth.js';
import { MemoryDatabaseAdapter } from './adapters/memory/memoryDb.js';
import { PostgresDatabaseAdapter } from './adapters/postgres/postgresDb.js';
import type { IDatabaseAdapter } from './adapters/interfaces.js';
import { seedDatabase } from './db/seedCore.js';
import { createServer } from './server.js';

const PORT = Number(process.env.PORT ?? 3001);
const DB_ADAPTER = process.env.DB_ADAPTER ?? 'postgres';
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://bulgarium:bulgarium_dev_pass@localhost:5432/bulgarium';

async function initDatabase(): Promise<IDatabaseAdapter> {
  if (DB_ADAPTER === 'memory') {
    const mem = new MemoryDatabaseAdapter();
    await mem.init();
    return mem;
  }

  try {
    const pg = new PostgresDatabaseAdapter(DATABASE_URL);
    await pg.init();
    console.log('[BULGARIUM] Connected to PostgreSQL.');
    return pg;
  } catch (err) {
    const allowFallback = process.env.DB_FALLBACK_MEMORY === 'true';
    if (!allowFallback) {
      console.error('[BULGARIUM] PostgreSQL connection failed:', (err as Error).message);
      throw err;
    }
    console.warn(
      '[BULGARIUM] DB_FALLBACK_MEMORY=true — falling back to the in-memory adapter. All data is lost on restart.'
    );
    const mem = new MemoryDatabaseAdapter();
    await mem.init();
    return mem;
  }
}

async function main(): Promise<void> {
  const db = await initDatabase();
  const auth = new LocalAuthAdapter();

  // Seed only when explicitly enabled; development defaults to on, production to off.
  const seedSetting = process.env.SEED_ON_BOOT;
  const shouldSeed = seedSetting ? seedSetting === 'true' : process.env.NODE_ENV !== 'production';

  if (shouldSeed) {
    const seeded = await seedDatabase(db, auth);
    console.log(
      `[BULGARIUM] Seed check complete (+${seeded.usersSeeded} users, +${seeded.questionsSeeded} questions).`
    );
  } else {
    console.log('[BULGARIUM] Seed check skipped.');
  }

  const { app } = await createServer({
    db,
    auth,
    clientOrigin: process.env.CLIENT_ORIGIN,
  });

  await app.listen({ port: PORT, host: '0.0.0.0' });
  console.log(`[BULGARIUM] Server listening on http://localhost:${PORT}`);
}

void main();
