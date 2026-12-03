import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUESTION_CATEGORIES, type QuestionRecord } from '../packages/shared/src/index.js';

const DATA_DIR = path.resolve(process.cwd(), 'data/questions');

it('publishes mathematically correct questions in both formats', async () => {
  const rows = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'math-questions.json'), 'utf8')) as QuestionRecord[];
  const recorded = rows.map((q) => q.type === 'numerical' ? q.correctValue : Number(q.options![q.correctOptionIndex!]));
  const isPrime = (n: number) => n > 1 && !Array.from({ length: Math.floor(Math.sqrt(n)) - 1 }, (_, i) => i + 2).some((d) => n % d === 0);
  expect(recorded).toEqual([
    60 * 3 / 4, [21, 27, 29, 33].find(isPrime), 7 + 3 * (8 - 2),
    Array.from({ length: 18 }, (_, i) => 12 * (i + 1)).find((value) => value % 18 === 0),
    240 * 15 / 100, 9 * 14, (51 - 7) / 4, Math.hypot(8, 15),
  ]);
  expect(new Set(rows.filter((q) => q.verificationStatus === 'published').map((q) => q.type))).toEqual(new Set(['multiple_choice', 'numerical']));
});

describe('Curated 400-Question Bulgarian Database Integrity', () => {
  it('contains exactly 200 unique verified multiple-choice questions across all 11 categories', async () => {
    const raw = await fs.readFile(path.join(DATA_DIR, 'mc-questions.json'), 'utf8');
    const items = JSON.parse(raw) as Omit<QuestionRecord, 'id'>[];
    expect(items.length).toBe(200);

    const codes = new Set<string>();
    const prompts = new Set<string>();
    const categories = new Set<string>();

    for (const q of items) {
      expect(q.type).toBe('multiple_choice');
      expect(q.language).toBe('bg');
      expect(QUESTION_CATEGORIES).toContain(q.category);
      expect(q.options?.length).toBe(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.correctOptionIndex).toBeGreaterThanOrEqual(0);
      expect(q.correctOptionIndex).toBeLessThanOrEqual(3);
      expect(q.explanation.length).toBeGreaterThanOrEqual(10);
      expect(q.sourceTitle.length).toBeGreaterThanOrEqual(2);
      expect(q.sourceUrl.startsWith('https://')).toBe(true);
      expect(q.verificationStatus).toBe('published');

      expect(codes.has(q.externalCode)).toBe(false);
      expect(prompts.has(q.prompt.trim().toLowerCase())).toBe(false);
      codes.add(q.externalCode);
      prompts.add(q.prompt.trim().toLowerCase());
      categories.add(q.category);
    }

    expect(categories.size).toBe(11);
  });

  it('contains exactly 200 unique verified numerical questions with monotonic tolerances and iconic items', async () => {
    const raw = await fs.readFile(path.join(DATA_DIR, 'numerical-questions.json'), 'utf8');
    const items = JSON.parse(raw) as Omit<QuestionRecord, 'id'>[];
    expect(items.length).toBe(200);

    const codes = new Set<string>();
    const prompts = new Set<string>();
    const categories = new Set<string>();

    for (const q of items) {
      expect(q.type).toBe('numerical');
      expect(q.language).toBe('bg');
      expect(QUESTION_CATEGORIES).toContain(q.category);
      expect(Number.isInteger(q.correctValue)).toBe(true);
      expect(q.correctValue!).toBeGreaterThanOrEqual(0);
      expect(q.toleranceExact ?? 0).toBeLessThanOrEqual(q.toleranceClose ?? 0);
      expect(q.toleranceClose ?? 0).toBeLessThanOrEqual(q.toleranceModerate ?? 0);
      expect(q.explanation.length).toBeGreaterThanOrEqual(10);
      expect(q.sourceTitle.length).toBeGreaterThanOrEqual(2);
      expect(q.sourceUrl.startsWith('https://')).toBe(true);
      expect(q.verificationStatus).toBe('published');

      expect(codes.has(q.externalCode)).toBe(false);
      expect(prompts.has(q.prompt.trim().toLowerCase())).toBe(false);
      codes.add(q.externalCode);
      prompts.add(q.prompt.trim().toLowerCase());
      categories.add(q.category);
    }

    expect(categories.size).toBe(11);
    // Verify Vasil Levski 1837 iconic question is present
    expect(items.some((q) => q.prompt.includes('Васил Левски') && q.correctValue === 1837)).toBe(true);
    expect(items.some((q) => q.prompt.includes('Мусала') && q.correctValue === 2925)).toBe(true);
  });
});
