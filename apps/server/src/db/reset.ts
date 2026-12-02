import '../env.js';
import { Pool } from 'pg';
import { LocalAuthAdapter } from '../adapters/localAuth.js';
import { PostgresDatabaseAdapter } from '../adapters/postgres/postgresDb.js';
import { seedDatabase } from './seedCore.js';

const url = process.env.DATABASE_URL ?? 'postgresql://bulgarium:bulgarium_dev_pass@localhost:5432/bulgarium';
const pool = new Pool({ connectionString: url });
await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
await pool.end();

const db = new PostgresDatabaseAdapter(url);
const auth = new LocalAuthAdapter();
await db.init();
const res = await seedDatabase(db, auth);
console.log(`[BULGARIUM] Database reset complete: ${res.usersSeeded} users, ${res.questionsSeeded} questions.`);
await db.close();
