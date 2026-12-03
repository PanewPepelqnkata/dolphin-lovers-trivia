export type GameMode = 'quick' | 'classic';
export type QueueType = 'casual' | 'ranked' | 'private';
export type BotDifficulty = 'easy' | 'medium' | 'hard' | 'expert';
export type QuestionType = 'multiple_choice' | 'numerical';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
export type VerificationStatus =
  | 'draft'
  | 'pending_verification'
  | 'verified'
  | 'published'
  | 'archived';

export type UserRole = 'player' | 'moderator' | 'admin';
export type UserStatus = 'active' | 'suspended';

/** Guests are stored as player rows with this email domain; they have no real inbox. */
export const GUEST_EMAIL_DOMAIN = 'guest.bulgarium.local';

export function isGuestEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${GUEST_EMAIL_DOMAIN}`);
}

export const QUESTION_CATEGORIES = [
  'Българска история',
  'Българска география',
  'Българска култура',
  'Световна география',
  'Световна история',
  'Наука',
  'Спорт',
  'Изкуство',
  'Кино и музика',
  'Развлечения',
  'Обща култура',
  'Математика',
] as const;

export type QuestionCategory = (typeof QUESTION_CATEGORIES)[number];

export const PARTY_DURATION_MINUTES = [0, 5, 10, 15, 20, 30] as const;

export interface PartySettings {
  durationMinutes: (typeof PARTY_DURATION_MINUTES)[number];
  /** Null includes every published subject, including subjects added later. */
  categories: QuestionCategory[] | null;
}

export const DEFAULT_PARTY_SETTINGS: PartySettings = { durationMinutes: 0, categories: null };

export interface PlayerColorTheme {
  slot: 0 | 1 | 2 | 3;
  id: string;
  nameBg: string;
  primary: string;
  fillHex: number;
  borderHex: number;
  castleStyle: 'tsarevets' | 'baba_vida' | 'perperikon' | 'kaliakra';
  emblem: 'lion' | 'eagle' | 'shield' | 'crown';
  emblemNameBg: string;
}

export const PLAYER_COLORS: readonly PlayerColorTheme[] = [
  {
    slot: 0,
    id: 'royal_blue',
    nameBg: 'Царско синьо',
    primary: '#2554a3',
    fillHex: 0x2554a3,
    borderHex: 0x93c5fd,
    castleStyle: 'tsarevets',
    emblem: 'lion',
    emblemNameBg: 'Златен лъв',
  },
  {
    slot: 1,
    id: 'forest_green',
    nameBg: 'Горско зелено',
    primary: '#2b7042',
    fillHex: 0x2b7042,
    borderHex: 0x86efac,
    castleStyle: 'perperikon',
    emblem: 'shield',
    emblemNameBg: 'Дъбов щит',
  },
  {
    slot: 2,
    id: 'garnet_red',
    nameBg: 'Гранатово червено',
    primary: '#9e262e',
    fillHex: 0x9e262e,
    borderHex: 0xfca5a5,
    castleStyle: 'baba_vida',
    emblem: 'eagle',
    emblemNameBg: 'Двуглав орел',
  },
  {
    slot: 3,
    id: 'antique_gold',
    nameBg: 'Антично злато',
    primary: '#b8861e',
    fillHex: 0xb8861e,
    borderHex: 0xfde68a,
    castleStyle: 'kaliakra',
    emblem: 'crown',
    emblemNameBg: 'Слънчева корона',
  },
] as const;

export interface CharacterDefinition {
  id: string;
  nameBg: string;
  titleBg: string;
  archetype: 'king' | 'queen' | 'commander' | 'knight' | 'noblewoman' | 'boyar';
  loreBg: string;
  unlockLevel: number;
  primaryColor: string;
  accentColor: string;
}

export const CHARACTERS: readonly CharacterDefinition[] = [
  {
    id: 'tsar_kaloyan',
    nameBg: 'Цар Калоян',
    titleBg: 'Владетел на Търновград',
    archetype: 'king',
    loreBg: 'Храбър стратег и обединител на Второто българско царство.',
    unlockLevel: 1,
    primaryColor: '#8f2424',
    accentColor: '#d4a348',
  },
  {
    id: 'tsaritsa_teodora',
    nameBg: 'Царица Теодора',
    titleBg: 'Покровителка на книжнината',
    archetype: 'queen',
    loreBg: 'Мъдра владетелка, пазителка на царските хроники и дипломацията.',
    unlockLevel: 1,
    primaryColor: '#5c2a6b',
    accentColor: '#e6c26b',
  },
  {
    id: 'voevoda_momchil',
    nameBg: 'Воевода Момчил',
    titleBg: 'Защитник на Родопите',
    archetype: 'commander',
    loreBg: 'Неустрашим планински военачалник, майстор на крепостната отбрана.',
    unlockLevel: 1,
    primaryColor: '#2d5a3c',
    accentColor: '#c9983c',
  },
  {
    id: 'ritsar_boril',
    nameBg: 'Рицар Борил',
    titleBg: 'Командир на тежката конница',
    archetype: 'knight',
    loreBg: 'Закален в битки рицар с непробиваем щит и железен дух.',
    unlockLevel: 2,
    primaryColor: '#27466e',
    accentColor: '#d6dce5',
  },
  {
    id: 'knyaginya_desislava',
    nameBg: 'Княгиня Десислава',
    titleBg: 'Господарка на Средец',
    archetype: 'noblewoman',
    loreBg: 'Изкусна покровителка на изкуствата и знанието в Бояна.',
    unlockLevel: 4,
    primaryColor: '#1f6468',
    accentColor: '#e5bc64',
  },
  {
    id: 'bolyarin_dobrotitsa',
    nameBg: 'Болярин Добротица',
    titleBg: 'Деспот на Добруджа',
    archetype: 'boyar',
    loreBg: 'Владетел на черноморските крепости и морските пътища.',
    unlockLevel: 6,
    primaryColor: '#7b481b',
    accentColor: '#e6be6a',
  },
] as const;

export interface CosmeticItem {
  id: string;
  kind: 'outfit' | 'banner' | 'shield';
  nameBg: string;
  unlockLevel: number;
  primaryColor: string;
  secondaryColor: string;
}

export const COSMETICS: readonly CosmeticItem[] = [
  { id: 'royal_crimson', kind: 'outfit', nameBg: 'Царска багреница', unlockLevel: 1, primaryColor: '#8f2424', secondaryColor: '#d4a348' },
  { id: 'midnight_velvet', kind: 'outfit', nameBg: 'Нощно кадифе', unlockLevel: 3, primaryColor: '#1d2d44', secondaryColor: '#e0c078' },
  { id: 'emerald_brocade', kind: 'outfit', nameBg: 'Изумруден брокат', unlockLevel: 5, primaryColor: '#1f5e3b', secondaryColor: '#e6c873' },
  { id: 'lion_standard', kind: 'banner', nameBg: 'Знаме с коронован лъв', unlockLevel: 1, primaryColor: '#b8292f', secondaryColor: '#e5be62' },
  { id: 'balkan_eagle', kind: 'banner', nameBg: 'Балкански орел', unlockLevel: 2, primaryColor: '#245b9e', secondaryColor: '#e8d8b7' },
  { id: 'sun_of_preslav', kind: 'banner', nameBg: 'Слънцето на Преслав', unlockLevel: 5, primaryColor: '#c47f17', secondaryColor: '#2b1e16' },
  { id: 'heater_gold', kind: 'shield', nameBg: 'Златен рицарски щит', unlockLevel: 1, primaryColor: '#c9983c', secondaryColor: '#4e3524' },
  { id: 'tsarevets_kite', kind: 'shield', nameBg: 'Щит на Царевец', unlockLevel: 3, primaryColor: '#8f2424', secondaryColor: '#d6dce5' },
  { id: 'rhodope_oak', kind: 'shield', nameBg: 'Родопски дъбов щит', unlockLevel: 6, primaryColor: '#2d7a47', secondaryColor: '#d4a348' },
] as const;

export interface QuestionRecord {
  id: string;
  externalCode: string;
  type: QuestionType;
  language: 'bg' | 'en';
  category: QuestionCategory;
  difficulty: QuestionDifficulty;
  prompt: string;
  options?: [string, string, string, string];
  correctOptionIndex?: number;
  correctValue?: number;
  toleranceExact?: number;
  toleranceClose?: number;
  toleranceModerate?: number;
  unit?: string | null;
  explanation: string;
  sourceTitle: string;
  sourceUrl: string;
  verificationStatus: VerificationStatus;
  verifiedBy?: string | null;
  verifiedAt?: string | null;
  timesAsked?: number;
  timesCorrect?: number;
}

/** Client-safe question view — NEVER includes correctOptionIndex or correctValue */
export interface PublicQuestion {
  id: string;
  type: QuestionType;
  category: QuestionCategory;
  difficulty: QuestionDifficulty;
  prompt: string;
  options?: string[];
  unit?: string | null;
}

export interface TerritoryDefinition {
  id: string;
  nameBg: string;
  regionBg: string;
  landmarkBg: string;
  baseValue: number;
  isStrategic: boolean;
  isCastleCandidate: boolean;
  center: [number, number];
  polygon: Array<[number, number]>;
  neighbors: string[];
  terrain: 'mountain' | 'plain' | 'coast' | 'valley';
}

export interface TerritoryState {
  id: string;
  ownerId: string | null;
  isCastle: boolean;
  baseValue: number;
  value: number;
  /** Persistent one-time flag: becomes true when first captured during WAR */
  conquestBonusApplied: boolean;
}

export interface MatchPlayer {
  id: string;
  userId: string | null;
  displayName: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  characterId: string;
  outfitId: string;
  bannerId: string;
  shieldId: string;
  colorSlot: 0 | 1 | 2 | 3;
  score: number;
  correctAnswers: number;
  totalAnswers: number;
  totalResponseMs: number;
  eliminated: boolean;
  connected: boolean;
  castleTerritoryId: string | null;
}

/**
 * Definitive 8-state deterministic game state machine.
 */
export type MatchStateName =
  | 'MATCH_INTRO'
  | 'CASTLE_SELECTION'
  | 'EXPANSION'
  | 'WAR'
  | 'TERRITORY_COMBAT'
  | 'NUMERICAL_TIEBREAKER'
  | 'CASTLE_ASSAULT'
  | 'MATCH_FINISHED';

export interface PlayerAnswerSubmission {
  playerId: string;
  optionIndex?: number;
  numericValue?: number;
  submittedAt: number;
  elapsedMs: number;
}

export interface EvaluatedAnswer {
  playerId: string;
  optionIndex?: number;
  numericValue?: number;
  submittedAt: number;
  elapsedMs: number;
  isCorrect: boolean;
  proximityTier?: 'exact' | 'close' | 'moderate' | 'miss';
  distance?: number;
  pointsEarned: number;
  defensiveBonusPoints: number;
}

export interface ResolutionBanner {
  seq: number;
  questionType: QuestionType;
  prompt: string;
  options?: string[];
  correctOptionIndex?: number;
  correctOptionText?: string;
  correctValue?: number;
  unit?: string | null;
  explanation: string;
  sourceTitle: string;
  evaluations: EvaluatedAnswer[];
  winnerPlayerId: string | null;
  outcomeSummaryBg: string;
  nextStepBg: string;
  eliminatedPlayerName?: string;
}
export interface CombatContext {
  kind: 'expansion' | 'territory' | 'castle';
  attackerId: string;
  defenderId: string | null;
  fromTerritoryId: string | null;
  targetTerritoryId: string;
  /** For CASTLE_ASSAULT: consecutive wins by attacker in THIS assault (0..3) */
  siegeWins: number;
  siegeRequiredWins: number;
  /** Which state triggered the current NUMERICAL_TIEBREAKER */
  returnContext?: 'territory' | 'castle';
}

export interface TerritoryAnimationEvent {
  seq: number;
  kind:
    | 'castle_placed'
    | 'expansion_claimed'
    | 'expansion_failed'
    | 'territory_captured'
    | 'territory_defended'
    | 'siege_victory'
    | 'siege_failed'
    | 'castle_conquered';
  fromTerritoryId?: string | null;
  targetTerritoryId: string;
  actorId: string;
  colorSlot: 0 | 1 | 2 | 3;
  pointsDelta?: number;
  doubledValue?: number;
  eliminatedPlayerId?: string;
}

export interface MatchRulesConfig {
  mode: GameMode;
  maxPlayers: number;
  introDurationSec: number;
  questionTimerSec: number;
  tiebreakerTimerSec: number;
  turnActionTimerSec: number;
  revealDurationSec: number;
  /** Post-answer recap hold for multiple-choice questions, in seconds. */
  revealMultipleChoiceSec: number;
  /** Post-answer recap hold for numerical questions, in seconds. */
  revealNumericalSec: number;
  castleAssaultRequiredWins: number;
  bothWrongDefenderBonus: number;
  castleBaseValue: number;
}

export interface PublicMatchState {
  matchId: string;
  mode: GameMode;
  queueType: QueueType;
  state: MatchStateName;
  turnNumber: number;
  turnOrder: string[];
  activePlayerId: string | null;
  selectedTerritoryId: string | null;
  /** Pending territory picks per player during the current EXPANSION round */
  expansionPicks?: Record<string, string>;
  /** True when unclaimed territories < active players and players compete via numerical speed/accuracy */
  expansionScarcityContest?: boolean;
  players: MatchPlayer[];
  territories: Record<string, TerritoryState>;
  combat: CombatContext | null;
  currentQuestion: PublicQuestion | null;
  /** Timestamp when active question/action/intro timer ends. */
  stepEndsAt: number | null;
  matchEndsAt?: number | null;
  endedByTime?: boolean;
  placementOrder?: string[];
  submittedPlayerIds: string[];
  /** Non-null during brief post-resolution announcement before next state */
  lastResolution: ResolutionBanner | null;
  /** Clear announcement when transitioning between major phases (e.g. EXPANSION -> WAR) */
  phaseAnnouncementBg: string | null;
  lastEvent: TerritoryAnimationEvent | null;
  winnerId: string | null;
  rules: MatchRulesConfig;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  characterId: string;
  outfitId: string;
  bannerId: string;
  shieldId: string;
  xp: number;
  level: number;
  rankTitle: string;
  eloRating: number;
  rankedGames: number;
  rankedWins: number;
  casualGames: number;
  casualWins: number;
  questionsAnswered: number;
  questionsCorrect: number;
  territoriesConquered: number;
  createdAt: string;
  /** True for throwaway guest sessions: private rooms only, no ranked play. */
  isGuest: boolean;
}

export interface AchievementDefinition {
  id: string;
  code: string;
  nameBg: string;
  descriptionBg: string;
  xpReward: number;
  icon: string;
  targetValue: number;
}
