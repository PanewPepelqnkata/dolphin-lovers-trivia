import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

/**
 * Loads the workspace-root .env regardless of the process cwd.
 * `npm run <script> -w @bulgarium/server` runs with cwd = apps/server, where a
 * `.env` usually does not exist — without this, the server silently falls back
 * to the localhost default instead of the configured database.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
export const envPath = path.resolve(here, '../../../.env');
export const envLoaded = !dotenv.config({ path: envPath }).error;
