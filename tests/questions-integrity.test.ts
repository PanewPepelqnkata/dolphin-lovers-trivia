import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUESTION_CATEGORIES, type QuestionRecord } from '../packages/shared/src/index.js';

const DATA_DIR = path.resolve(process.cwd(), 'data/questions');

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
