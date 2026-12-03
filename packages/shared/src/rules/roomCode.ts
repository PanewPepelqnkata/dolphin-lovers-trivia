/**
 * Room codes are Latin. Bulgarian players type them with the Cyrillic layout on,
 * so a "HEDK85" can arrive as "НЕДК85". Two mappings are plausible and they
 * disagree (Cyrillic В is the W key in phonetic layout but looks like B), so we
 * return every candidate and let the server match an existing room.
 */

/** Cyrillic letter -> Latin key on the standard Bulgarian phonetic layout. */
const PHONETIC: Record<string, string> = {
  А: 'A', Б: 'B', В: 'W', Г: 'G', Д: 'D', Е: 'E', Ж: 'V', З: 'Z', И: 'I', Й: 'J',
  К: 'K', Л: 'L', М: 'M', Н: 'N', О: 'O', П: 'P', Р: 'R', С: 'S', Т: 'T', У: 'U',
  Ф: 'F', Х: 'H', Ц: 'C', Ч: 'C', Ш: 'S', Щ: 'S', Ъ: 'Y', Ь: 'X', Ю: 'U', Я: 'Q',
};

/** Cyrillic letter -> Latin letter it visually resembles. */
const VISUAL: Record<string, string> = {
  А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P',
  Т: 'T', Х: 'X', У: 'Y', І: 'I', Ј: 'J', Ѕ: 'S',
};

const CODE_CHARS = /[^A-Z0-9]/g;

function transliterate(raw: string, table: Record<string, string>): string {
  let out = '';
  for (const ch of raw.toUpperCase()) {
    out += table[ch] ?? ch;
  }
  return out.replace(CODE_CHARS, '');
}

/**
 * Candidate interpretations of a typed room code, most likely first.
 * The caller joins the first candidate that exists.
 */
export function roomCodeCandidates(raw: string): string[] {
  const trimmed = raw.trim();
  const phonetic = transliterate(trimmed, PHONETIC);
  const visual = transliterate(trimmed, VISUAL);
  const literal = trimmed.toUpperCase().replace(CODE_CHARS, '');
  return [...new Set([phonetic, visual, literal])].filter((code) => code.length > 0);
}

/** Single best-effort normalization, used for display and as a fallback. */
export function normalizeRoomCode(raw: string): string {
  return roomCodeCandidates(raw)[0] ?? '';
}