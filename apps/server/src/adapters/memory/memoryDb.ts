import crypto from 'node:crypto';
import { isGuestEmail } from '@bulgarium/shared';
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

export const DEFAULT_ACHIEVEMENTS: AchievementDefinition[] = [
  { id: 'ach-first-win', code: 'first_win', nameBg: 'Първа победа', descriptionBg: 'Спечели първия си мач в BULGARIUM', xpReward: 150, icon: 'crown', targetValue: 1 },
  { id: 'ach-scholar-10', code: 'scholar_10', nameBg: 'Хроникьор', descriptionBg: 'Отговори вярно на 10 въпроса', xpReward: 120, icon: 'scroll', targetValue: 10 },
  { id: 'ach-scholar-50', code: 'scholar_50', nameBg: 'Мъдрец на Търново', descriptionBg: 'Отговори вярно на 50 въпроса', xpReward: 300, icon: 'book', targetValue: 50 },
  { id: 'ach-conqueror-15', code: 'conqueror_15', nameBg: 'Покорител на земи', descriptionBg: 'Завладей 15 територии общо', xpReward: 200, icon: 'sword', targetValue: 15 },
  { id: 'ach-castle-siege', code: 'castle_siege', nameBg: 'Обсаден майстор', descriptionBg: 'Изиграй 5 мача в класически или бърз режим', xpReward: 250, icon: 'castle', targetValue: 5 },
  { id: 'ach-ranked-1300', code: 'ranked_1300', nameBg: 'Болярска слава', descriptionBg: 'Достигни 1300 Elo в ранкова игра', xpReward: 400, icon: 'shield', targetValue: 1300 },
];

export const DAILY_CHALLENGE_TEMPLATES = [
  { code: 'play_2_matches', titleBg: 'Изиграй 2 мача днес', targetValue: 2, xpReward: 150 },
  { code: 'answer_8_correct', titleBg: 'Отговори вярно на 8 въпроса', targetValue: 8, xpReward: 180 },
  { code: 'win_1_match', titleBg: 'Спечели 1 битка за царството', targetValue: 1, xpReward: 220 },
];

export class MemoryDatabaseAdapter implements IDatabaseAdapter {
  readonly kind = 'memory' as const;

  private users = new Map<string, StoredUser>();
  private sessions = new Map<string, SessionRecord>();
  private questions = new Map<string, QuestionRecord>();
  private reports = new Map<string, QuestionReportRecord>();
  private matches: MatchHistoryRecord[] = [];
  private achievements = new Map<string, AchievementDefinition>();
  private userAchievements = new Map<string, Set<string>>();
  private dailyChallenges = new Map<string, DailyChallengeRecord[]>();
  private config = new Map<string, unknown>();

  async init(): Promise<void> {
    for (const ach of DEFAULT_ACHIEVEMENTS) {
      this.achievements.set(ach.id, ach);
    }
  }

  async close(): Promise<void> {}

  private toProfile(u: StoredUser): UserProfile {
    const { passwordHash: _, ...profile } = u;
    return { ...profile };
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const u = this.users.get(id);
    return u ? { ...u } : null;
  }

  async findUserByEmailOrUsername(identifier: string): Promise<StoredUser | null> {
    const lower = identifier.toLowerCase();
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === lower || u.username.toLowerCase() === lower) {
        return { ...u };
      }
    }
    return null;
  }

  async createUser(input: {
    username: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
    characterId?: string;
  }): Promise<StoredUser> {
    const existing =
      (await this.findUserByEmailOrUsername(input.email)) ??
      (await this.findUserByEmailOrUsername(input.username));
    if (existing) {
      throw new Error('Потребител с това име или имейл вече съществува');
    }
    const user: StoredUser = {
      id: crypto.randomUUID(),
      username: input.username,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role ?? 'player',
      status: 'active',
      characterId: input.characterId ?? 'tsar_kaloyan',
      outfitId: 'royal_crimson',
      bannerId: 'lion_standard',
      shieldId: 'heater_gold',
      xp: 0,
      level: 1,
      rankTitle: 'Селянин',
      eloRating: 1200,
      rankedGames: 0,
      rankedWins: 0,
      casualGames: 0,
      casualWins: 0,
      questionsAnswered: 0,
      questionsCorrect: 0,
      territoriesConquered: 0,
      createdAt: new Date().toISOString(),
      isGuest: isGuestEmail(input.email),
    };
    this.users.set(user.id, user);
    return { ...user };
  }

  async updateUserProfile(userId: string, patch: Partial<StoredUser>): Promise<StoredUser | null> {
    const u = this.users.get(userId);
    if (!u) return null;
    const updated = { ...u, ...patch };
    this.users.set(userId, updated);
    return { ...updated };
  }

  async pruneGuests(olderThanHours: number): Promise<number> {
    const cutoff = Date.now() - olderThanHours * 3600_000;
    let removed = 0;
    for (const [id, user] of this.users) {
      if (user.isGuest && Date.parse(user.createdAt) < cutoff) {
        this.users.delete(id);
        removed++;
      }
    }
    return removed;
  }

  async listUsers(filter?: { search?: string; status?: UserStatus; limit?: number }): Promise<UserProfile[]> {
    let list = [...this.users.values()];
    if (filter?.search) {
      const s = filter.search.toLowerCase();
      list = list.filter(
        (u) => u.username.toLowerCase().includes(s) || u.email.toLowerCase().includes(s)
      );
    }
    if (filter?.status) {
      list = list.filter((u) => u.status === filter.status);
    }
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return list.slice(0, filter?.limit ?? 100).map((u) => this.toProfile(u));
  }

  async createSession(userId: string, tokenHash: string, expiresAt: Date): Promise<SessionRecord> {
    const rec: SessionRecord = { id: crypto.randomUUID(), userId, tokenHash, expiresAt };
    this.sessions.set(tokenHash, rec);
    return rec;
  }

  async findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const rec = this.sessions.get(tokenHash);
    if (!rec) return null;
    if (rec.expiresAt.getTime() < Date.now()) {
      this.sessions.delete(tokenHash);
      return null;
    }
    return rec;
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async deleteSessionsForUser(userId: string): Promise<void> {
    for (const [k, v] of this.sessions.entries()) {
      if (v.userId === userId) this.sessions.delete(k);
    }
  }

  async listQuestions(filter?: QuestionFilter): Promise<{ items: QuestionRecord[]; total: number }> {
    let list = [...this.questions.values()];
    if (filter?.search) {
      const s = filter.search.toLowerCase();
      list = list.filter(
        (q) => q.prompt.toLowerCase().includes(s) || q.externalCode.toLowerCase().includes(s)
      );
    }
    if (filter?.type) list = list.filter((q) => q.type === filter.type);
    if (filter?.category) list = list.filter((q) => q.category === filter.category);
    if (filter?.difficulty) list = list.filter((q) => q.difficulty === filter.difficulty);
    if (filter?.status) list = list.filter((q) => q.verificationStatus === filter.status);

    const total = list.length;
    const offset = filter?.offset ?? 0;
    const limit = filter?.limit ?? 50;
    return { items: list.slice(offset, offset + limit), total };
  }

  async getPublishedQuestions(type?: QuestionType): Promise<QuestionRecord[]> {
    return [...this.questions.values()].filter(
      (q) => q.verificationStatus === 'published' && (!type || q.type === type)
    );
  }

  async getQuestionById(id: string): Promise<QuestionRecord | null> {
    return this.questions.get(id) ?? null;
  }

  async createQuestion(input: Omit<QuestionRecord, 'id'>): Promise<QuestionRecord> {
    const rec: QuestionRecord = {
      ...input,
      id: crypto.randomUUID(),
      timesAsked: input.timesAsked ?? 0,
      timesCorrect: input.timesCorrect ?? 0,
    };
    this.questions.set(rec.id, rec);
    return rec;
  }

  async updateQuestion(id: string, patch: Partial<QuestionRecord>): Promise<QuestionRecord | null> {
    const q = this.questions.get(id);
    if (!q) return null;
    const updated = { ...q, ...patch, id };
    this.questions.set(id, updated);
    return updated;
  }

  async deleteQuestion(id: string): Promise<boolean> {
    return this.questions.delete(id);
  }

  async recordQuestionAttempt(id: string, correct: boolean): Promise<void> {
    const q = this.questions.get(id);
    if (!q) return;
    q.timesAsked = (q.timesAsked ?? 0) + 1;
    if (correct) q.timesCorrect = (q.timesCorrect ?? 0) + 1;
  }

  async createQuestionReport(input: {
    questionId: string;
    reporterId: string | null;
    reason: string;
    details?: string | null;
  }): Promise<QuestionReportRecord> {
    const q = this.questions.get(input.questionId);
    const u = input.reporterId ? this.users.get(input.reporterId) : null;
    const rec: QuestionReportRecord = {
      id: crypto.randomUUID(),
      questionId: input.questionId,
      questionPrompt: q?.prompt,
      reporterId: input.reporterId,
      reporterUsername: u?.username ?? null,
      reason: input.reason,
      details: input.details ?? null,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    this.reports.set(rec.id, rec);
    return rec;
  }

  async listQuestionReports(status?: string): Promise<QuestionReportRecord[]> {
    let list = [...this.reports.values()];
    if (status) list = list.filter((r) => r.status === status);
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async updateQuestionReportStatus(
    id: string,
    status: 'open' | 'reviewed' | 'resolved' | 'dismissed'
  ): Promise<QuestionReportRecord | null> {
    const r = this.reports.get(id);
    if (!r) return null;
    r.status = status;
    return r;
  }

  async saveCompletedMatch(match: MatchHistoryRecord, _rulesSnapshot: MatchRulesConfig): Promise<void> {
    this.matches.unshift(match);
  }

  async listMatchesForUser(userId: string, limit = 20): Promise<MatchHistoryRecord[]> {
    return this.matches
      .filter((m) => m.players.some((p) => p.userId === userId))
      .slice(0, limit);
  }

  async listRecentMatches(limit = 30): Promise<MatchHistoryRecord[]> {
    return this.matches.slice(0, limit);
  }

  async getLeaderboard(mode: 'ranked' | 'casual', limit = 50): Promise<UserProfile[]> {
    const list = [...this.users.values()].filter((u) => u.status === 'active');
    if (mode === 'ranked') {
      list.sort((a, b) => b.eloRating - a.eloRating || b.rankedWins - a.rankedWins);
    } else {
      list.sort((a, b) => b.casualWins - a.casualWins || b.xp - a.xp);
    }
    return list.slice(0, limit).map((u) => this.toProfile(u));
  }

  async listAchievements(): Promise<AchievementDefinition[]> {
    return [...this.achievements.values()];
  }

  async getUserAchievementIds(userId: string): Promise<string[]> {
    return [...(this.userAchievements.get(userId) ?? [])];
  }

  async unlockAchievement(userId: string, achievementId: string): Promise<boolean> {
    let set = this.userAchievements.get(userId);
    if (!set) {
      set = new Set();
      this.userAchievements.set(userId, set);
    }
    if (set.has(achievementId)) return false;
    set.add(achievementId);
    return true;
  }

  async getUserDailyChallenges(userId: string, dateIso: string): Promise<DailyChallengeRecord[]> {
    const key = `${userId}:${dateIso}`;
    let list = this.dailyChallenges.get(key);
    if (!list) {
      list = DAILY_CHALLENGE_TEMPLATES.map((tpl) => ({
        id: crypto.randomUUID(),
        code: tpl.code,
        titleBg: tpl.titleBg,
        targetValue: tpl.targetValue,
        progressValue: 0,
        xpReward: tpl.xpReward,
        completed: false,
        challengeDate: dateIso,
      }));
      this.dailyChallenges.set(key, list);
    }
    return list;
  }

  async incrementDailyChallenge(
    userId: string,
    dateIso: string,
    code: string,
    delta: number
  ): Promise<void> {
    const list = await this.getUserDailyChallenges(userId, dateIso);
    const target = list.find((c) => c.code === code);
    if (!target || target.completed) return;
    target.progressValue = Math.min(target.targetValue, target.progressValue + delta);
    if (target.progressValue >= target.targetValue) {
      target.completed = true;
    }
  }

  async getGameConfig(): Promise<Record<string, unknown>> {
    return Object.fromEntries(this.config.entries());
  }

  async setGameConfig(key: string, value: unknown): Promise<void> {
    this.config.set(key, value);
  }

  async getAnalytics(): Promise<AnalyticsSummary> {
    const allUsers = [...this.users.values()];
    const allQs = [...this.questions.values()];
    const totalAsked = allQs.reduce((acc, q) => acc + (q.timesAsked ?? 0), 0);
    const totalCorrect = allQs.reduce((acc, q) => acc + (q.timesCorrect ?? 0), 0);
    const avgDuration =
      this.matches.length > 0
        ? Math.round(
            this.matches.reduce((acc, m) => acc + (m.durationSeconds ?? 240), 0) /
              this.matches.length
          )
        : 0;

    const catMap = new Map<string, { totalQuestions: number; timesAsked: number; timesCorrect: number }>();
    for (const q of allQs) {
      const cur = catMap.get(q.category) ?? { totalQuestions: 0, timesAsked: 0, timesCorrect: 0 };
      cur.totalQuestions += 1;
      cur.timesAsked += q.timesAsked ?? 0;
      cur.timesCorrect += q.timesCorrect ?? 0;
      catMap.set(q.category, cur);
    }

    const categoryStats = [...catMap.entries()].map(([category, st]) => ({
      category,
      totalQuestions: st.totalQuestions,
      timesAsked: st.timesAsked,
      accuracyPct: st.timesAsked > 0 ? Math.round((st.timesCorrect / st.timesAsked) * 100) : 0,
    }));

    const hardestQuestions = allQs
      .filter((q) => (q.timesAsked ?? 0) > 0)
      .map((q) => ({
        id: q.id,
        prompt: q.prompt,
        category: q.category,
        timesAsked: q.timesAsked ?? 0,
        accuracyPct: Math.round(((q.timesCorrect ?? 0) / Math.max(1, q.timesAsked ?? 1)) * 100),
      }))
      .sort((a, b) => a.accuracyPct - b.accuracyPct)
      .slice(0, 10);

    const modeMap = new Map<string, number>();
    for (const m of this.matches) {
      const k = `${m.mode}:${m.queueType}`;
      modeMap.set(k, (modeMap.get(k) ?? 0) + 1);
    }

    return {
      totalPlayers: allUsers.length,
      activePlayers7d: allUsers.filter((u) => u.status === 'active').length,
      matchesPlayed: this.matches.length,
      avgMatchDurationSec: avgDuration,
      overallQuestionAccuracy: totalAsked > 0 ? Math.round((totalCorrect / totalAsked) * 100) : 0,
      categoryStats,
      hardestQuestions,
      modeBreakdown: [...modeMap.entries()].map(([k, count]) => {
        const [mode, queueType] = k.split(':');
        return { mode, queueType, count };
      }),
    };
  }
}
