import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { QuestionRecord } from '@bulgarium/shared';
import type { IAuthAdapter, IDatabaseAdapter } from '../adapters/interfaces.js';

/** Resolved from cwd so the bundled serverless build needs no import.meta. */
function resolveDataDir(): string {
  const override = process.env.QUESTIONS_DIR;
  const candidates = override
    ? [override]
    : [
        path.resolve(process.cwd(), 'data/questions'),
        path.resolve(process.cwd(), '../../data/questions'),
      ];
  return candidates.find((dir) => fsSync.existsSync(dir)) ?? candidates[candidates.length - 1];
}
const DATA_DIR = resolveDataDir();

export async function loadCuratedQuestionsFromDisk(): Promise<Omit<QuestionRecord, 'id'>[]> {
  const results: Omit<QuestionRecord, 'id'>[] = [];
  for (const file of ['mc-questions.json', 'numerical-questions.json', 'math-questions.json']) {
    const full = path.join(DATA_DIR, file);
    try {
      const raw = await fs.readFile(full, 'utf8');
      const parsed = JSON.parse(raw) as Omit<QuestionRecord, 'id'>[];
      results.push(...parsed);
    } catch {
      // File may not exist yet in isolated unit test
    }
  }
  return results;
}

export async function seedDatabase(
  db: IDatabaseAdapter,
  auth: IAuthAdapter,
  options?: { adminEmail?: string; adminPassword?: string }
): Promise<{ questionsSeeded: number; usersSeeded: number }> {
  const adminEmail = options?.adminEmail ?? process.env.ADMIN_EMAIL;
  const adminPass = options?.adminPassword ?? process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPass) {
    throw new Error(
      'Задай ADMIN_EMAIL и ADMIN_PASSWORD, преди да се създава администратор. Вградени пароли няма.'
    );
  }

  let usersSeeded = 0;

  if (!(await db.findUserByEmailOrUsername(adminEmail))) {
    await db.createUser({
      username: 'ЦарАдмин',
      email: adminEmail,
      passwordHash: auth.hashPassword(adminPass),
      role: 'admin',
      characterId: 'tsar_kaloyan',
    });
    usersSeeded++;
  }

  // Demo account exists only in development; production starts empty.
  if (
    process.env.NODE_ENV !== 'production' &&
    !(await db.findUserByEmailOrUsername('player@bulgarium.bg'))
  ) {
    const u = await db.createUser({
      username: 'ВоеводаИван',
      email: 'player@bulgarium.bg',
      passwordHash: auth.hashPassword('Bulgarium123!'),
      role: 'player',
      characterId: 'voevoda_momchil',
    });
    await db.updateUserProfile(u.id, {
      xp: 420,
      level: 3,
      rankTitle: 'Оръженосец',
      eloRating: 1245,
      rankedGames: 4,
      rankedWins: 3,
      casualGames: 6,
      casualWins: 4,
      questionsAnswered: 48,
      questionsCorrect: 37,
      territoriesConquered: 24,
    });
    usersSeeded++;
  }

  const questions = await loadCuratedQuestionsFromDisk();
  let questionsSeeded = 0;
  const existing = await db.listQuestions({ limit: 1000 });
  const existingCodes = new Set(existing.items.map((q) => q.externalCode));

  for (const q of questions) {
    if (existingCodes.has(q.externalCode)) continue;
    await db.createQuestion({
      ...q,
      verifiedAt: q.verificationStatus === 'published' || q.verificationStatus === 'verified'
        ? new Date().toISOString()
        : null,
    });
    questionsSeeded++;
  }

  return { questionsSeeded, usersSeeded };
}
