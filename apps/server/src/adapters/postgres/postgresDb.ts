import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { GUEST_EMAIL_DOMAIN, isGuestEmail } from '@bulgarium/shared';
import type {
  AchievementDefinition,
  MatchRulesConfig,
  QuestionRecord,
  QuestionType,
  UserProfile,
  UserRole,
  UserStatus,
} from '@bulgarium/shared';
import type {
  AnalyticsSummary,
  DailyChallengeRecord,
  IDatabaseAdapter,
  MatchHistoryRecord,
  QuestionFilter,
  QuestionReportRecord,
  SessionRecord,
  StoredUser,
} from '../interfaces.js';
import { DAILY_CHALLENGE_TEMPLATES, DEFAULT_ACHIEVEMENTS } from '../memory/memoryDb.js';

/**
 * Resolves the SQL migration directory without import.meta: the file is bundled
 * to CommonJS for serverless builds, where import.meta.url is unavailable.
 * MIGRATIONS_DIR wins; otherwise probe the common cwds (apps/server, repo root).
 */
function resolveMigrationsDir(): string | null {
  const override = process.env.MIGRATIONS_DIR;
  const candidates = override
    ? [override]
    : [
        path.resolve(process.cwd(), 'src/db/migrations'),
        path.resolve(process.cwd(), 'apps/server/src/db/migrations'),
        path.resolve(process.cwd(), 'db/migrations'),
      ];
  return candidates.find((dir) => fsSync.existsSync(dir)) ?? null;
}

function mapUserRow(row: Record<string, unknown>): StoredUser {
  return {
    id: String(row.id),
    username: String(row.username),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    role: row.role as UserRole,
    status: row.status as UserStatus,
    characterId: String(row.character_id),
    outfitId: String(row.outfit_id),
    bannerId: String(row.banner_id),
    shieldId: String(row.shield_id),
    xp: Number(row.xp),
    level: Number(row.level),
    rankTitle: String(row.rank_title),
    eloRating: Number(row.elo_rating),
    rankedGames: Number(row.ranked_games),
    rankedWins: Number(row.ranked_wins),
    casualGames: Number(row.casual_games),
    casualWins: Number(row.casual_wins),
    questionsAnswered: Number(row.questions_answered),
    questionsCorrect: Number(row.questions_correct),
    territoriesConquered: Number(row.territories_conquered),
    createdAt: new Date(String(row.created_at)).toISOString(),
    isGuest: isGuestEmail(String(row.email)),
  };
}

function mapQuestionRow(row: Record<string, unknown>): QuestionRecord {
  return {
    id: String(row.id),
    externalCode: String(row.external_code ?? ''),
    type: row.type as QuestionType,
    language: (row.language as 'bg' | 'en') ?? 'bg',
    category: row.category as QuestionRecord['category'],
    difficulty: row.difficulty as QuestionRecord['difficulty'],
    prompt: String(row.prompt),
    options: row.options ? (row.options as [string, string, string, string]) : undefined,
    correctOptionIndex:
      row.correct_option_index !== null && row.correct_option_index !== undefined
        ? Number(row.correct_option_index)
        : undefined,
    correctValue:
      row.correct_value !== null && row.correct_value !== undefined
        ? Number(row.correct_value)
        : undefined,
    toleranceExact:
      row.tolerance_exact !== null && row.tolerance_exact !== undefined
        ? Number(row.tolerance_exact)
        : undefined,
    toleranceClose:
      row.tolerance_close !== null && row.tolerance_close !== undefined
        ? Number(row.tolerance_close)
        : undefined,
    toleranceModerate:
      row.tolerance_moderate !== null && row.tolerance_moderate !== undefined
        ? Number(row.tolerance_moderate)
        : undefined,
    unit: row.unit ? String(row.unit) : null,
    explanation: String(row.explanation),
    sourceTitle: String(row.source_title),
    sourceUrl: String(row.source_url),
    verificationStatus: row.verification_status as QuestionRecord['verificationStatus'],
    verifiedBy: row.verified_by ? String(row.verified_by) : null,
    verifiedAt: row.verified_at ? new Date(String(row.verified_at)).toISOString() : null,
    timesAsked: Number(row.times_asked ?? 0),
    timesCorrect: Number(row.times_correct ?? 0),
  };
}

export class PostgresDatabaseAdapter implements IDatabaseAdapter {
  readonly kind = 'postgres' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    // pg's connection-string parser treats sslmode=require as verify-full and
    // overrides an explicit `ssl` option, which fails against Supabase's
    // self-signed pooler chain (SELF_SIGNED_CERT_IN_CHAIN). Strip sslmode and
    // decide TLS here: encrypted, without CA validation.
    let dsn = connectionString;
    let needsTls = false;
    try {
      const url = new URL(connectionString);
      const mode = url.searchParams.get('sslmode');
      if (mode) {
        needsTls = mode !== 'disable';
        url.searchParams.delete('sslmode');
      }
      dsn = url.toString();
    } catch {
      needsTls = /[?&]sslmode=(require|verify-ca|verify-full|no-verify)/.test(connectionString);
    }
    this.pool = new Pool({
      connectionString: dsn,
      ssl: needsTls ? { rejectUnauthorized: false } : undefined,
      max: Number(process.env.DB_POOL_MAX ?? 15),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
  }

  async init(): Promise<void> {
    await this.runMigrations();
    for (const ach of DEFAULT_ACHIEVEMENTS) {
      await this.pool.query(
        `INSERT INTO achievements (code, name_bg, description_bg, xp_reward, icon, target_value)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (code) DO NOTHING`,
        [ach.code, ach.nameBg, ach.descriptionBg, ach.xpReward, ach.icon, ach.targetValue]
      );
    }
  }

  async runMigrations(): Promise<void> {
    if (process.env.RUN_MIGRATIONS === 'false') {
      console.log('[BULGARIUM] Migrations skipped (RUN_MIGRATIONS=false).');
      return;
    }
    const migrationsDir = resolveMigrationsDir();
    if (!migrationsDir) {
      console.log('[BULGARIUM] No migrations directory found; skipping.');
      return;
    }
    const files = (await fs.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
    const applied = await this.appliedMigrationVersions();
    let pending = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      await this.pool.query(sql);
      await this.pool.query(
        `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
        [file]
      );
      pending += 1;
    }
    if (pending > 0) console.log(`[BULGARIUM] Applied ${pending} migration(s).`);
  }

  private async appliedMigrationVersions(): Promise<Set<string>> {
    const exists = await this.pool.query<{ reg: string | null }>(
      `SELECT to_regclass('public.schema_migrations')::text AS reg`
    );
    if (!exists.rows[0]?.reg) return new Set();
    const res = await this.pool.query<{ version: string }>('SELECT version FROM schema_migrations');
    return new Set(res.rows.map((row) => String(row.version)));
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private toProfile(u: StoredUser): UserProfile {
    const { passwordHash: _, ...profile } = u;
    return profile;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1', [id]);
    return res.rows[0] ? mapUserRow(res.rows[0]) : null;
  }

  async findUserByEmailOrUsername(identifier: string): Promise<StoredUser | null> {
    const res = await this.pool.query(
      'SELECT * FROM users WHERE lower(email) = lower($1) OR lower(username) = lower($1) LIMIT 1',
      [identifier]
    );
    return res.rows[0] ? mapUserRow(res.rows[0]) : null;
  }

  async createUser(input: {
    username: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
    characterId?: string;
  }): Promise<StoredUser> {
    const res = await this.pool.query(
      `INSERT INTO users (username, email, password_hash, role, character_id)
       VALUES ($1, lower($2), $3, $4, $5)
       RETURNING *`,
      [input.username, input.email, input.passwordHash, input.role ?? 'player', input.characterId ?? 'tsar_kaloyan']
    );
    return mapUserRow(res.rows[0]);
  }

  async updateUserProfile(userId: string, patch: Partial<StoredUser>): Promise<StoredUser | null> {
    const colMap: Record<string, string> = {
      username: 'username',
      characterId: 'character_id',
      outfitId: 'outfit_id',
      bannerId: 'banner_id',
      shieldId: 'shield_id',
      xp: 'xp',
      level: 'level',
      rankTitle: 'rank_title',
      eloRating: 'elo_rating',
      rankedGames: 'ranked_games',
      rankedWins: 'ranked_wins',
      casualGames: 'casual_games',
      casualWins: 'casual_wins',
      questionsAnswered: 'questions_answered',
      questionsCorrect: 'questions_correct',
      territoriesConquered: 'territories_conquered',
      status: 'status',
      role: 'role',
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    let i = 1;
    for (const [k, v] of Object.entries(patch)) {
      const col = colMap[k];
      if (!col || v === undefined) continue;
      sets.push(`${col} = $${i++}`);
      vals.push(v);
    }
    if (sets.length === 0) return this.findUserById(userId);
    sets.push(`updated_at = now()`);
    vals.push(userId);
    const res = await this.pool.query(
      `UPDATE users SET ${sets.join(', ')} WHERE id = $${i} RETURNING *`,
      vals
    );
    return res.rows[0] ? mapUserRow(res.rows[0]) : null;
  }

  async listUsers(filter?: { search?: string; status?: UserStatus; limit?: number }): Promise<UserProfile[]> {
    const conds: string[] = [];
    const vals: unknown[] = [];
    let i = 1;
    if (filter?.search) {
      conds.push(`(username ILIKE $${i} OR email ILIKE $${i})`);
      vals.push(`%${filter.search}%`);
      i++;
    }
    if (filter?.status) {
      conds.push(`status = $${i++}`);
      vals.push(filter.status);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    vals.push(filter?.limit ?? 100);
    const res = await this.pool.query(
      `SELECT * FROM users ${where} ORDER BY created_at DESC LIMIT $${i}`,
      vals
    );
    return res.rows.map((r) => this.toProfile(mapUserRow(r)));
  }

  async pruneGuests(olderThanHours: number): Promise<number> {
    const res = await this.pool.query(
      `DELETE FROM users
        WHERE email LIKE $1
          AND created_at < now() - make_interval(hours => $2::int)`,
      [`%@${GUEST_EMAIL_DOMAIN}`, olderThanHours]
    );
    return res.rowCount ?? 0;
  }

  async createSession(userId: string, tokenHash: string, expiresAt: Date): Promise<SessionRecord> {
    const res = await this.pool.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING *`,
      [userId, tokenHash, expiresAt]
    );
    return {
      id: String(res.rows[0].id),
      userId: String(res.rows[0].user_id),
      tokenHash: String(res.rows[0].token_hash),
      expiresAt: new Date(res.rows[0].expires_at),
    };
  }

  async findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const res = await this.pool.query(
      `SELECT * FROM sessions WHERE token_hash = $1 AND expires_at > now() LIMIT 1`,
      [tokenHash]
    );
    if (!res.rows[0]) return null;
    return {
      id: String(res.rows[0].id),
      userId: String(res.rows[0].user_id),
      tokenHash: String(res.rows[0].token_hash),
      expiresAt: new Date(res.rows[0].expires_at),
    };
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  async deleteSessionsForUser(userId: string): Promise<void> {
    await this.pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
  }

  async listQuestions(filter?: QuestionFilter): Promise<{ items: QuestionRecord[]; total: number }> {
    const conds: string[] = [];
    const vals: unknown[] = [];
    let i = 1;
    if (filter?.search) {
      conds.push(`(prompt ILIKE $${i} OR external_code ILIKE $${i})`);
      vals.push(`%${filter.search}%`);
      i++;
    }
    if (filter?.type) {
      conds.push(`type = $${i++}`);
      vals.push(filter.type);
    }
    if (filter?.category) {
      conds.push(`category = $${i++}`);
      vals.push(filter.category);
    }
    if (filter?.difficulty) {
      conds.push(`difficulty = $${i++}`);
      vals.push(filter.difficulty);
    }
    if (filter?.status) {
      conds.push(`verification_status = $${i++}`);
      vals.push(filter.status);
    }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const countRes = await this.pool.query(`SELECT count(*)::int AS total FROM questions ${where}`, vals);
    const total = Number(countRes.rows[0]?.total ?? 0);

    const limit = filter?.limit ?? 50;
    const offset = filter?.offset ?? 0;
    const res = await this.pool.query(
      `SELECT * FROM questions ${where} ORDER BY external_code ASC, created_at DESC LIMIT $${i++} OFFSET $${i}`,
      [...vals, limit, offset]
    );
    return { items: res.rows.map(mapQuestionRow), total };
  }

  async getPublishedQuestions(type?: QuestionType): Promise<QuestionRecord[]> {
    const res = type
      ? await this.pool.query(
          `SELECT * FROM questions WHERE verification_status = 'published' AND type = $1`,
          [type]
        )
      : await this.pool.query(`SELECT * FROM questions WHERE verification_status = 'published'`);
    return res.rows.map(mapQuestionRow);
  }

  async getQuestionById(id: string): Promise<QuestionRecord | null> {
    const res = await this.pool.query('SELECT * FROM questions WHERE id = $1', [id]);
    return res.rows[0] ? mapQuestionRow(res.rows[0]) : null;
  }

  async createQuestion(input: Omit<QuestionRecord, 'id'>): Promise<QuestionRecord> {
    const res = await this.pool.query(
      `INSERT INTO questions (
        external_code, type, language, category, difficulty, prompt, options,
        correct_option_index, correct_value, tolerance_exact, tolerance_close, tolerance_moderate,
        unit, explanation, source_title, source_url, verification_status, verified_by, verified_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
      ON CONFLICT (external_code) DO UPDATE SET
        prompt = EXCLUDED.prompt,
        options = EXCLUDED.options,
        correct_option_index = EXCLUDED.correct_option_index,
        correct_value = EXCLUDED.correct_value,
        explanation = EXCLUDED.explanation,
        updated_at = now()
      RETURNING *`,
      [
        input.externalCode || null,
        input.type,
        input.language,
        input.category,
        input.difficulty,
        input.prompt,
        input.options ? JSON.stringify(input.options) : null,
        input.correctOptionIndex ?? null,
        input.correctValue ?? null,
        input.toleranceExact ?? 0,
        input.toleranceClose ?? null,
        input.toleranceModerate ?? null,
        input.unit ?? null,
        input.explanation,
        input.sourceTitle,
        input.sourceUrl,
        input.verificationStatus,
        input.verifiedBy ?? null,
        input.verifiedAt ?? null,
      ]
    );
    return mapQuestionRow(res.rows[0]);
  }

  async updateQuestion(id: string, patch: Partial<QuestionRecord>): Promise<QuestionRecord | null> {
    const colMap: Record<string, string> = {
      type: 'type',
      category: 'category',
      difficulty: 'difficulty',
      prompt: 'prompt',
      options: 'options',
      correctOptionIndex: 'correct_option_index',
      correctValue: 'correct_value',
      toleranceExact: 'tolerance_exact',
      toleranceClose: 'tolerance_close',
      toleranceModerate: 'tolerance_moderate',
      unit: 'unit',
      explanation: 'explanation',
      sourceTitle: 'source_title',
      sourceUrl: 'source_url',
      verificationStatus: 'verification_status',
      verifiedBy: 'verified_by',
      verifiedAt: 'verified_at',
    };
    const sets: string[] = [];
    const vals: unknown[] = [];
    let i = 1;
    for (const [k, v] of Object.entries(patch)) {
      const col = colMap[k];
      if (!col || v === undefined) continue;
      sets.push(`${col} = $${i++}`);
      vals.push(k === 'options' && v ? JSON.stringify(v) : v);
    }
    if (sets.length === 0) return this.getQuestionById(id);
    sets.push('updated_at = now()');
    vals.push(id);
    const res = await this.pool.query(
      `UPDATE questions SET ${sets.join(', ')} WHERE id = $${i} RETURNING *`,
      vals
    );
    return res.rows[0] ? mapQuestionRow(res.rows[0]) : null;
  }

  async deleteQuestion(id: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM questions WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async recordQuestionAttempt(id: string, correct: boolean): Promise<void> {
    await this.pool.query(
      `UPDATE questions SET times_asked = times_asked + 1, times_correct = times_correct + $2 WHERE id = $1`,
      [id, correct ? 1 : 0]
    );
  }

  async createQuestionReport(input: {
    questionId: string;
    reporterId: string | null;
    reason: string;
    details?: string | null;
  }): Promise<QuestionReportRecord> {
    const res = await this.pool.query(
      `INSERT INTO question_reports (question_id, reporter_id, reason, details)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [input.questionId, input.reporterId, input.reason, input.details ?? null]
    );
    return {
      id: String(res.rows[0].id),
      questionId: String(res.rows[0].question_id),
      reporterId: res.rows[0].reporter_id ? String(res.rows[0].reporter_id) : null,
      reason: String(res.rows[0].reason),
      details: res.rows[0].details ? String(res.rows[0].details) : null,
      status: res.rows[0].status,
      createdAt: new Date(res.rows[0].created_at).toISOString(),
    };
  }

  async listQuestionReports(status?: string): Promise<QuestionReportRecord[]> {
    const res = status
      ? await this.pool.query(
          `SELECT r.*, q.prompt AS question_prompt, u.username AS reporter_username
           FROM question_reports r
           LEFT JOIN questions q ON q.id = r.question_id
           LEFT JOIN users u ON u.id = r.reporter_id
           WHERE r.status = $1 ORDER BY r.created_at DESC`,
          [status]
        )
      : await this.pool.query(
          `SELECT r.*, q.prompt AS question_prompt, u.username AS reporter_username
           FROM question_reports r
           LEFT JOIN questions q ON q.id = r.question_id
           LEFT JOIN users u ON u.id = r.reporter_id
           ORDER BY r.created_at DESC`
        );
    return res.rows.map((r) => ({
      id: String(r.id),
      questionId: String(r.question_id),
      questionPrompt: r.question_prompt ? String(r.question_prompt) : undefined,
      reporterId: r.reporter_id ? String(r.reporter_id) : null,
      reporterUsername: r.reporter_username ? String(r.reporter_username) : null,
      reason: String(r.reason),
      details: r.details ? String(r.details) : null,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async updateQuestionReportStatus(
    id: string,
    status: 'open' | 'reviewed' | 'resolved' | 'dismissed'
  ): Promise<QuestionReportRecord | null> {
    const res = await this.pool.query(
      `UPDATE question_reports SET status = $2 WHERE id = $1 RETURNING *`,
      [id, status]
    );
    if (!res.rows[0]) return null;
    return {
      id: String(res.rows[0].id),
      questionId: String(res.rows[0].question_id),
      reporterId: res.rows[0].reporter_id ? String(res.rows[0].reporter_id) : null,
      reason: String(res.rows[0].reason),
      details: res.rows[0].details ? String(res.rows[0].details) : null,
      status: res.rows[0].status,
      createdAt: new Date(res.rows[0].created_at).toISOString(),
    };
  }

  async saveCompletedMatch(match: MatchHistoryRecord, rulesSnapshot: MatchRulesConfig): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO matches (id, mode, queue_type, room_code, status, max_players, winner_user_id, duration_seconds, rules_snapshot, started_at, ended_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          match.id,
          match.mode,
          match.queueType,
          match.roomCode,
          match.status,
          match.maxPlayers,
          match.winnerUserId,
          match.durationSeconds,
          JSON.stringify(rulesSnapshot),
          match.startedAt,
          match.endedAt,
        ]
      );
      for (const p of match.players) {
        await client.query(
          `INSERT INTO match_players (match_id, user_id, is_bot, bot_difficulty, display_name, character_id, color_slot, final_score, placement, territories_owned, correct_answers, total_answers, xp_earned, elo_before, elo_after)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [
            match.id,
            p.userId,
            p.isBot,
            p.botDifficulty,
            p.displayName,
            p.characterId,
            p.colorSlot,
            p.finalScore,
            p.placement,
            p.territoriesOwned,
            p.correctAnswers,
            p.totalAnswers,
            p.xpEarned,
            p.eloBefore,
            p.eloAfter,
          ]
        );
        if (p.userId && p.eloBefore !== null && p.eloAfter !== null) {
          await client.query(
            `INSERT INTO rating_history (user_id, match_id, elo_before, elo_after) VALUES ($1,$2,$3,$4)`,
            [p.userId, match.id, p.eloBefore, p.eloAfter]
          );
        }
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  private async hydrateMatches(matchRows: Record<string, unknown>[]): Promise<MatchHistoryRecord[]> {
    if (matchRows.length === 0) return [];
    const ids = matchRows.map((m) => String(m.id));
    const pRes = await this.pool.query(
      `SELECT * FROM match_players WHERE match_id = ANY($1::uuid[]) ORDER BY placement ASC`,
      [ids]
    );
    const byMatch = new Map<string, MatchHistoryRecord['players']>();
    for (const r of pRes.rows) {
      const mId = String(r.match_id);
      const arr = byMatch.get(mId) ?? [];
      arr.push({
        userId: r.user_id ? String(r.user_id) : null,
        displayName: String(r.display_name),
        isBot: Boolean(r.is_bot),
        botDifficulty: r.bot_difficulty ? String(r.bot_difficulty) : null,
        characterId: String(r.character_id),
        colorSlot: Number(r.color_slot),
        finalScore: Number(r.final_score),
        placement: Number(r.placement),
        territoriesOwned: Number(r.territories_owned),
        correctAnswers: Number(r.correct_answers),
        totalAnswers: Number(r.total_answers),
        xpEarned: Number(r.xp_earned),
        eloBefore: r.elo_before !== null ? Number(r.elo_before) : null,
        eloAfter: r.elo_after !== null ? Number(r.elo_after) : null,
      });
      byMatch.set(mId, arr);
    }

    return matchRows.map((m) => ({
      id: String(m.id),
      mode: m.mode as MatchHistoryRecord['mode'],
      queueType: m.queue_type as MatchHistoryRecord['queueType'],
      roomCode: m.room_code ? String(m.room_code) : null,
      status: m.status as MatchHistoryRecord['status'],
      maxPlayers: Number(m.max_players),
      winnerUserId: m.winner_user_id ? String(m.winner_user_id) : null,
      durationSeconds: m.duration_seconds !== null ? Number(m.duration_seconds) : null,
      startedAt: m.started_at ? new Date(String(m.started_at)).toISOString() : null,
      endedAt: m.ended_at ? new Date(String(m.ended_at)).toISOString() : null,
      players: byMatch.get(String(m.id)) ?? [],
    }));
  }

  async listMatchesForUser(userId: string, limit = 20): Promise<MatchHistoryRecord[]> {
    const res = await this.pool.query(
      `SELECT m.* FROM matches m
       INNER JOIN match_players mp ON mp.match_id = m.id
       WHERE mp.user_id = $1
       ORDER BY m.created_at DESC LIMIT $2`,
      [userId, limit]
    );
    return this.hydrateMatches(res.rows);
  }

  async listRecentMatches(limit = 30): Promise<MatchHistoryRecord[]> {
    const res = await this.pool.query(`SELECT * FROM matches ORDER BY created_at DESC LIMIT $1`, [limit]);
    return this.hydrateMatches(res.rows);
  }

  async getLeaderboard(mode: 'ranked' | 'casual', limit = 50): Promise<UserProfile[]> {
    const order =
      mode === 'ranked'
        ? 'ORDER BY elo_rating DESC, ranked_wins DESC'
        : 'ORDER BY casual_wins DESC, xp DESC';
    const res = await this.pool.query(
      `SELECT * FROM users WHERE status = 'active' ${order} LIMIT $1`,
      [limit]
    );
    return res.rows.map((r) => this.toProfile(mapUserRow(r)));
  }

  async listAchievements(): Promise<AchievementDefinition[]> {
    const res = await this.pool.query('SELECT * FROM achievements ORDER BY xp_reward ASC');
    return res.rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      nameBg: String(r.name_bg),
      descriptionBg: String(r.description_bg),
      xpReward: Number(r.xp_reward),
      icon: String(r.icon),
      targetValue: Number(r.target_value),
    }));
  }

  async getUserAchievementIds(userId: string): Promise<string[]> {
    const res = await this.pool.query(
      'SELECT achievement_id FROM user_achievements WHERE user_id = $1',
      [userId]
    );
    return res.rows.map((r) => String(r.achievement_id));
  }

  async unlockAchievement(userId: string, achievementId: string): Promise<boolean> {
    const res = await this.pool.query(
      `INSERT INTO user_achievements (user_id, achievement_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [userId, achievementId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async getUserDailyChallenges(userId: string, dateIso: string): Promise<DailyChallengeRecord[]> {
    for (const tpl of DAILY_CHALLENGE_TEMPLATES) {
      await this.pool.query(
        `INSERT INTO user_daily_challenges (user_id, challenge_date, code, title_bg, target_value, xp_reward)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id, challenge_date, code) DO NOTHING`,
        [userId, dateIso, tpl.code, tpl.titleBg, tpl.targetValue, tpl.xpReward]
      );
    }
    const res = await this.pool.query(
      `SELECT * FROM user_daily_challenges WHERE user_id = $1 AND challenge_date = $2 ORDER BY code ASC`,
      [userId, dateIso]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      code: String(r.code),
      titleBg: String(r.title_bg),
      targetValue: Number(r.target_value),
      progressValue: Number(r.progress_value),
      xpReward: Number(r.xp_reward),
      completed: Boolean(r.completed),
      challengeDate: String(r.challenge_date),
    }));
  }

  async incrementDailyChallenge(
    userId: string,
    dateIso: string,
    code: string,
    delta: number
  ): Promise<void> {
    await this.getUserDailyChallenges(userId, dateIso);
    await this.pool.query(
      `UPDATE user_daily_challenges
       SET progress_value = LEAST(target_value, progress_value + $4),
           completed = (LEAST(target_value, progress_value + $4) >= target_value)
       WHERE user_id = $1 AND challenge_date = $2 AND code = $3 AND NOT completed`,
      [userId, dateIso, code, delta]
    );
  }

  async getGameConfig(): Promise<Record<string, unknown>> {
    const res = await this.pool.query('SELECT key, value FROM game_config');
    return Object.fromEntries(res.rows.map((r) => [String(r.key), r.value]));
  }

  async setGameConfig(key: string, value: unknown): Promise<void> {
    await this.pool.query(
      `INSERT INTO game_config (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, JSON.stringify(value)]
    );
  }

  async getAnalytics(): Promise<AnalyticsSummary> {
    const [uRes, mRes, qRes, catRes, hardRes, modeRes] = await Promise.all([
      this.pool.query(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE status = 'active')::int AS active
         FROM users`
      ),
      this.pool.query(
        `SELECT count(*)::int AS total, COALESCE(avg(duration_seconds), 0)::int AS avg_dur FROM matches`
      ),
      this.pool.query(
        `SELECT COALESCE(sum(times_asked), 0)::int AS asked, COALESCE(sum(times_correct), 0)::int AS correct FROM questions`
      ),
      this.pool.query(
        `SELECT category, count(*)::int AS total_q,
                COALESCE(sum(times_asked), 0)::int AS asked,
                COALESCE(sum(times_correct), 0)::int AS correct
         FROM questions GROUP BY category ORDER BY category ASC`
      ),
      this.pool.query(
        `SELECT id, prompt, category, times_asked,
                ROUND((times_correct::numeric / GREATEST(times_asked, 1)) * 100)::int AS acc
         FROM questions WHERE times_asked > 0 ORDER BY acc ASC, times_asked DESC LIMIT 10`
      ),
      this.pool.query(
        `SELECT mode, queue_type, count(*)::int AS cnt FROM matches GROUP BY mode, queue_type`
      ),
    ]);

    const asked = Number(qRes.rows[0]?.asked ?? 0);
    const correct = Number(qRes.rows[0]?.correct ?? 0);

    return {
      totalPlayers: Number(uRes.rows[0]?.total ?? 0),
      activePlayers7d: Number(uRes.rows[0]?.active ?? 0),
      matchesPlayed: Number(mRes.rows[0]?.total ?? 0),
      avgMatchDurationSec: Number(mRes.rows[0]?.avg_dur ?? 0),
      overallQuestionAccuracy: asked > 0 ? Math.round((correct / asked) * 100) : 0,
      categoryStats: catRes.rows.map((r) => ({
        category: String(r.category),
        totalQuestions: Number(r.total_q),
        timesAsked: Number(r.asked),
        accuracyPct: Number(r.asked) > 0 ? Math.round((Number(r.correct) / Number(r.asked)) * 100) : 0,
      })),
      hardestQuestions: hardRes.rows.map((r) => ({
        id: String(r.id),
        prompt: String(r.prompt),
        category: String(r.category),
        timesAsked: Number(r.times_asked),
        accuracyPct: Number(r.acc),
      })),
      modeBreakdown: modeRes.rows.map((r) => ({
        mode: String(r.mode),
        queueType: String(r.queue_type),
        count: Number(r.cnt),
      })),
    };
  }
}
