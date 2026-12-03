import type {
  AchievementDefinition,
  GameMode,
  MatchRulesConfig,
  QuestionCategory,
  QuestionDifficulty,
  QuestionRecord,
  QuestionType,
  QueueType,
  UserProfile,
  UserRole,
  UserStatus,
  VerificationStatus,
} from '@bulgarium/shared';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface QuestionFilter {
  search?: string;
  type?: QuestionType;
  category?: QuestionCategory;
  difficulty?: QuestionDifficulty;
  status?: VerificationStatus;
  limit?: number;
  offset?: number;
}

export interface QuestionReportRecord {
  id: string;
  questionId: string;
  questionPrompt?: string;
  reporterId: string | null;
  reporterUsername?: string | null;
  reason: string;
  details: string | null;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface MatchHistoryRecord {
  id: string;
  mode: GameMode;
  queueType: QueueType;
  roomCode: string | null;
  status: 'waiting' | 'in_progress' | 'completed' | 'abandoned';
  maxPlayers: number;
  winnerUserId: string | null;
  durationSeconds: number | null;
  startedAt: string | null;
  endedAt: string | null;
  players: Array<{
    userId: string | null;
    displayName: string;
    isBot: boolean;
    botDifficulty: string | null;
    characterId: string;
    colorSlot: number;
    finalScore: number;
    placement: number;
    territoriesOwned: number;
    correctAnswers: number;
    totalAnswers: number;
    xpEarned: number;
    eloBefore: number | null;
    eloAfter: number | null;
  }>;
}

export interface DailyChallengeRecord {
  id: string;
  code: string;
  titleBg: string;
  targetValue: number;
  progressValue: number;
  xpReward: number;
  completed: boolean;
  challengeDate: string;
}

export interface AnalyticsSummary {
  totalPlayers: number;
  activePlayers7d: number;
  matchesPlayed: number;
  avgMatchDurationSec: number;
  overallQuestionAccuracy: number;
  categoryStats: Array<{
    category: string;
    totalQuestions: number;
    timesAsked: number;
    accuracyPct: number;
  }>;
  hardestQuestions: Array<{
    id: string;
    prompt: string;
    category: string;
    timesAsked: number;
    accuracyPct: number;
  }>;
  modeBreakdown: Array<{
    mode: string;
    queueType: string;
    count: number;
  }>;
}

export interface IDatabaseAdapter {
  readonly kind: 'postgres' | 'memory';
  init(): Promise<void>;
  close(): Promise<void>;

  // Users & Auth
  findUserById(id: string): Promise<StoredUser | null>;
  findUserByEmailOrUsername(identifier: string): Promise<StoredUser | null>;
  createUser(input: {
    username: string;
    email: string;
    passwordHash: string;
    role?: UserRole;
    characterId?: string;
  }): Promise<StoredUser>;
  updateUserProfile(
    userId: string,
    patch: Partial<
      Pick<
        StoredUser,
        | 'characterId'
        | 'outfitId'
        | 'bannerId'
        | 'shieldId'
        | 'xp'
        | 'level'
        | 'rankTitle'
        | 'eloRating'
        | 'rankedGames'
        | 'rankedWins'
        | 'casualGames'
        | 'casualWins'
        | 'questionsAnswered'
        | 'questionsCorrect'
        | 'territoriesConquered'
        | 'status'
        | 'role'
        | 'username'
      >
    >
  ): Promise<StoredUser | null>;
  /** Deletes guest rows (and sessions) older than the given age. Returns rows removed. */
  pruneGuests(olderThanHours: number): Promise<number>;
  listUsers(filter?: { search?: string; status?: UserStatus; limit?: number }): Promise<UserProfile[]>;

  // Sessions
  createSession(userId: string, tokenHash: string, expiresAt: Date): Promise<SessionRecord>;
  findSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
  deleteSessionsForUser(userId: string): Promise<void>;

  // Questions
  listQuestions(filter?: QuestionFilter): Promise<{ items: QuestionRecord[]; total: number }>;
  getPublishedQuestions(type?: QuestionType): Promise<QuestionRecord[]>;
  getQuestionById(id: string): Promise<QuestionRecord | null>;
  createQuestion(input: Omit<QuestionRecord, 'id'>): Promise<QuestionRecord>;
  updateQuestion(id: string, patch: Partial<QuestionRecord>): Promise<QuestionRecord | null>;
  deleteQuestion(id: string): Promise<boolean>;
  recordQuestionAttempt(id: string, correct: boolean): Promise<void>;

  // Reports
  createQuestionReport(input: {
    questionId: string;
    reporterId: string | null;
    reason: string;
    details?: string | null;
  }): Promise<QuestionReportRecord>;
  listQuestionReports(status?: string): Promise<QuestionReportRecord[]>;
  updateQuestionReportStatus(
    id: string,
    status: 'open' | 'reviewed' | 'resolved' | 'dismissed'
  ): Promise<QuestionReportRecord | null>;

  // Matches & Leaderboards
  saveCompletedMatch(match: MatchHistoryRecord, rulesSnapshot: MatchRulesConfig): Promise<void>;
  listMatchesForUser(userId: string, limit?: number): Promise<MatchHistoryRecord[]>;
  listRecentMatches(limit?: number): Promise<MatchHistoryRecord[]>;
  getLeaderboard(mode: 'ranked' | 'casual', limit?: number): Promise<UserProfile[]>;

  // Achievements & Daily Challenges
  listAchievements(): Promise<AchievementDefinition[]>;
  getUserAchievementIds(userId: string): Promise<string[]>;
  unlockAchievement(userId: string, achievementId: string): Promise<boolean>;
  getUserDailyChallenges(userId: string, dateIso: string): Promise<DailyChallengeRecord[]>;
  incrementDailyChallenge(userId: string, dateIso: string, code: string, delta: number): Promise<void>;

  // Game Config & Analytics
  getGameConfig(): Promise<Record<string, unknown>>;
  setGameConfig(key: string, value: unknown): Promise<void>;
  getAnalytics(): Promise<AnalyticsSummary>;
}

export interface IAuthAdapter {
  hashPassword(password: string): string;
  verifyPassword(password: string, storedHash: string): boolean;
  generateSessionToken(): { rawToken: string; tokenHash: string };
  hashToken(rawToken: string): string;
}

export interface IStorageAdapter {
  readonly kind: 'local' | 'supabase';
  getPublicUrl(assetPath: string): string;
}
