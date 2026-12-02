import '../env.js';
import { PostgresDatabaseAdapter } from '../adapters/postgres/postgresDb.js';

const url = process.env.DATABASE_URL ?? 'postgresql://bulgarium:bulgarium_dev_pass@localhost:5432/bulgarium';
const db = new PostgresDatabaseAdapter(url);
await db.init();
console.log('[BULGARIUM] PostgreSQL migrations applied successfully.');
await db.close();
