import type { GameMode, MatchRulesConfig } from '../types/index.js';

/**
 * Quick vs Classic are defined by map territory count (11 vs 18), NOT by a match timer.
 * Matches only end when a single player retains an active castle.
 */
export const DEFAULT_RULES_BY_MODE: Record<GameMode, MatchRulesConfig> = {
  quick: {
    mode: 'quick',
    maxPlayers: 4,
    introDurationSec: 3,
    questionTimerSec: 10,
    tiebreakerTimerSec: 10,
    turnActionTimerSec: 15,
    revealDurationSec: 6,
    revealMultipleChoiceSec: 6,
    revealNumericalSec: 8,
    castleAssaultRequiredWins: 3,
    bothWrongDefenderBonus: 100,
    castleBaseValue: 1000,
  },
  classic: {
    mode: 'classic',
    maxPlayers: 4,
    introDurationSec: 3,
    questionTimerSec: 10,
    tiebreakerTimerSec: 10,
    turnActionTimerSec: 18,
    revealDurationSec: 6,
    revealMultipleChoiceSec: 6,
    revealNumericalSec: 8,
    castleAssaultRequiredWins: 3,
    bothWrongDefenderBonus: 100,
    castleBaseValue: 1000,
  },
};

export interface RankTier {
  titleBg: string;
  minLevel: number;
  minXp: number;
}

export const MEDIEVAL_RANKS: readonly RankTier[] = [
  { titleBg: 'Селянин', minLevel: 1, minXp: 0 },
  { titleBg: 'Оръженосец', minLevel: 2, minXp: 250 },
  { titleBg: 'Рицар', minLevel: 4, minXp: 900 },
  { titleBg: 'Барон', minLevel: 6, minXp: 2000 },
  { titleBg: 'Граф', minLevel: 9, minXp: 4200 },
  { titleBg: 'Херцог', minLevel: 12, minXp: 7500 },
  { titleBg: 'Крал', minLevel: 16, minXp: 12500 },
];

export function computeLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Math.floor(xp));
  return Math.floor(Math.sqrt(safeXp / 100)) + 1;
}

export function xpForNextLevel(level: number): number {
  return level * level * 100;
}

export function computeRankTitle(level: number): string {
  let title = MEDIEVAL_RANKS[0].titleBg;
  for (const tier of MEDIEVAL_RANKS) {
    if (level >= tier.minLevel) title = tier.titleBg;
  }
  return title;
}

/**
 * Multi-player pairwise Elo update.
 */
export function computeMultiplayerElo(
  participants: Array<{ id: string; elo: number; placement: number; gamesPlayed: number }>
): Record<string, number> {
  const result: Record<string, number> = {};
  if (participants.length < 2) {
    for (const p of participants) result[p.id] = p.elo;
    return result;
  }

  for (const p of participants) {
    const k = p.gamesPlayed < 30 ? 32 : 24;
    let delta = 0;
    for (const opp of participants) {
      if (opp.id === p.id) continue;
      const expected = 1 / (1 + Math.pow(10, (opp.elo - p.elo) / 400));
      const actual = p.placement < opp.placement ? 1 : p.placement === opp.placement ? 0.5 : 0;
      delta += (k / (participants.length - 1)) * (actual - expected);
    }
    result[p.id] = Math.max(100, Math.round(p.elo + delta));
  }
  return result;
}
