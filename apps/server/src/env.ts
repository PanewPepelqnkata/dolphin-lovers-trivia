import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

/**
 * Loads the nearest `.env`, starting from the process cwd and walking up.
 * `npm run <script> -w @bulgarium/server` runs with cwd = apps/server, while the
 * repo-root `.env` lives two levels up. On Vercel no `.env` exists and the
 * platform injects the variables, so this is a no-op there.
 */
const candidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
  path.resolve(process.cwd(), '.env.local'),
];

for (const candidate of candidates) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate });
    break;
  }
}