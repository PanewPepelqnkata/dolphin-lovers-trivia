import '../env.js';
import { LocalAuthAdapter } from '../adapters/localAuth.js';
import { PostgresDatabaseAdapter } from '../adapters/postgres/postgresDb.js';
import { seedDatabase } from './seedCore.js';

const url = process.env.DATABASE_URL ?? 'postgresql://bulgarium:bulgarium_dev_pass@localhost:5432/bulgarium';
const db = new PostgresDatabaseAdapter(url);
const auth = new LocalAuthAdapter();
await db.init();
const res = await seedDatabase(db, auth);
console.log(`[BULGARIUM] Seeded ${res.usersSeeded} users and ${res.questionsSeeded} questions.`);
await db.close();
