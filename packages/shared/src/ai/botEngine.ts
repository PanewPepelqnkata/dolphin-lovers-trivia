import { getTerritoryMapForMode } from '../map/bulgariaMap.js';
import type { BotDifficulty, GameMode, MatchPlayer, TerritoryState } from '../types/index.js';
import type { ActiveServerQuestion } from '../rules/matchEngine.js';

export interface BotPersona {
  nameBg: string;
  characterId: string;
  outfitId: string;
  bannerId: string;
  shieldId: string;
  difficulty: BotDifficulty;
}

export interface BotProfileConfig {
  mcAccuracy: number;
  numSpreadFactor: number;
  minDelayMs: number;
  maxDelayMs: number;
  strategicWeight: number;
}

export const BOT_DIFFICULTY_PROFILES: Record<BotDifficulty, BotProfileConfig> = {
  easy: {
    mcAccuracy: 0.42,
    numSpreadFactor: 1.35,
    minDelayMs: 3600,
    maxDelayMs: 7800,
    strategicWeight: 0.15,
  },
  medium: {
    mcAccuracy: 0.62,
    numSpreadFactor: 0.75,
    minDelayMs: 2400,
    maxDelayMs: 6000,
    strategicWeight: 0.5,
  },
  hard: {
    mcAccuracy: 0.78,
    numSpreadFactor: 0.38,
    minDelayMs: 1700,
    maxDelayMs: 4500,
    strategicWeight: 0.8,
  },
  expert: {
    mcAccuracy: 0.9,
    numSpreadFactor: 0.16,
    minDelayMs: 1300,
    maxDelayMs: 3200,
    strategicWeight: 1.0,
  },
};

export const BOT_PERSONAS: Record<BotDifficulty, readonly BotPersona[]> = {
  easy: [
    { nameBg: 'Селянин Радко', characterId: 'voevoda_momchil', outfitId: 'royal_crimson', bannerId: 'lion_standard', shieldId: 'heater_gold', difficulty: 'easy' },
    { nameBg: 'Оръженосец Пейо', characterId: 'ritsar_boril', outfitId: 'midnight_velvet', bannerId: 'balkan_eagle', shieldId: 'tsarevets_kite', difficulty: 'easy' },
    { nameBg: 'Стражник Вълко', characterId: 'bolyarin_dobrotitsa', outfitId: 'emerald_brocade', bannerId: 'sun_of_preslav', shieldId: 'rhodope_oak', difficulty: 'easy' },
  ],
  medium: [
    { nameBg: 'Рицар Светослав', characterId: 'ritsar_boril', outfitId: 'midnight_velvet', bannerId: 'balkan_eagle', shieldId: 'tsarevets_kite', difficulty: 'medium' },
    { nameBg: 'Болярка Милена', characterId: 'knyaginya_desislava', outfitId: 'emerald_brocade', bannerId: 'lion_standard', shieldId: 'heater_gold', difficulty: 'medium' },
    { nameBg: 'Воевода Добрил', characterId: 'voevoda_momchil', outfitId: 'royal_crimson', bannerId: 'sun_of_preslav', shieldId: 'rhodope_oak', difficulty: 'medium' },
  ],
  hard: [
    { nameBg: 'Княз Борис', characterId: 'tsar_kaloyan', outfitId: 'royal_crimson', bannerId: 'lion_standard', shieldId: 'heater_gold', difficulty: 'hard' },
    { nameBg: 'Царица Ирина', characterId: 'tsaritsa_teodora', outfitId: 'midnight_velvet', bannerId: 'balkan_eagle', shieldId: 'tsarevets_kite', difficulty: 'hard' },
    { nameBg: 'Деспот Слав', characterId: 'bolyarin_dobrotitsa', outfitId: 'emerald_brocade', bannerId: 'sun_of_preslav', shieldId: 'rhodope_oak', difficulty: 'hard' },
  ],
  expert: [
    { nameBg: 'Цар Симеон', characterId: 'tsar_kaloyan', outfitId: 'royal_crimson', bannerId: 'lion_standard', shieldId: 'heater_gold', difficulty: 'expert' },
    { nameBg: 'Цар Самуил', characterId: 'voevoda_momchil', outfitId: 'midnight_velvet', bannerId: 'balkan_eagle', shieldId: 'tsarevets_kite', difficulty: 'expert' },
    { nameBg: 'Цар Иван Асен', characterId: 'bolyarin_dobrotitsa', outfitId: 'emerald_brocade', bannerId: 'sun_of_preslav', shieldId: 'rhodope_oak', difficulty: 'expert' },
  ],
};

export function pickBotPersona(difficulty: BotDifficulty, index: number): BotPersona {
  const list = BOT_PERSONAS[difficulty];
  return list[index % list.length];
}

export function decideBotAnswer(
  difficulty: BotDifficulty,
  question: ActiveServerQuestion,
  rng: () => number = Math.random,
  profileOverride?: Partial<BotProfileConfig>
): { optionIndex?: number; numericValue?: number; delayMs: number } {
  const profile = { ...BOT_DIFFICULTY_PROFILES[difficulty], ...profileOverride };
  const delayMs = Math.min(
    Math.max(1000, question.timerMs - 900),
    Math.round(profile.minDelayMs + rng() * (profile.maxDelayMs - profile.minDelayMs))
  );

  if (question.record.type === 'multiple_choice') {
    const correctIdx = question.shuffledCorrectIndex ?? 0;
    if (rng() < profile.mcAccuracy) {
      return { optionIndex: correctIdx, delayMs };
    }
    const wrongs = [0, 1, 2, 3].filter((i) => i !== correctIdx);
    return { optionIndex: wrongs[Math.floor(rng() * wrongs.length)], delayMs };
  }

  const correctVal = question.record.correctValue ?? 0;
  const modTol = question.record.toleranceModerate ?? Math.max(5, Math.abs(correctVal) * 0.15);
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  const offset = Math.round(z * modTol * profile.numSpreadFactor * 0.55);
  return { numericValue: Math.max(0, Math.round(correctVal + offset)), delayMs };
}

/**
 * Utility-AI starting castle selection: prefers high-degree central or well-spaced territories.
 */
export function decideBotCastleSelection(
  difficulty: BotDifficulty,
  mode: GameMode,
  legalIds: string[],
  territories: Record<string, TerritoryState>,
  rng: () => number = Math.random
): string {
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  if (legalIds.length <= 1) return legalIds[0];
  const map = getTerritoryMapForMode(mode);
  const existingCastles = Object.values(territories)
    .filter((t) => t.isCastle)
    .map((t) => map.get(t.id)?.center)
    .filter((c): c is [number, number] => Boolean(c));

  let bestId = legalIds[0];
  let bestScore = -Infinity;

  for (const id of legalIds) {
    const def = map.get(id);
    if (!def) continue;
    const degNorm = Math.min(1, def.neighbors.length / 6);
    let minDistNorm = 0.7;
    if (existingCastles.length > 0) {
      const minD = Math.min(
        ...existingCastles.map(([cx, cy]) => Math.hypot(def.center[0] - cx, def.center[1] - cy))
      );
      minDistNorm = Math.min(1, minD / 360);
    }
    const utility = 0.45 * degNorm + 0.55 * minDistNorm;
    const score = profile.strategicWeight * utility + (1 - profile.strategicWeight) * rng();
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

export function decideBotExpansionTerritory(
  difficulty: BotDifficulty,
  mode: GameMode,
  legalTerritoryIds: string[],
  territories: Record<string, TerritoryState>,
  rng: () => number = Math.random
): string {
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  if (legalTerritoryIds.length <= 1) return legalTerritoryIds[0];
  const map = getTerritoryMapForMode(mode);

  let bestId = legalTerritoryIds[0];
  let bestScore = -Infinity;

  for (const id of legalTerritoryIds) {
    const def = map.get(id);
    const st = territories[id];
    const valueNorm = Math.min(1, (st.value - 150) / 200);
    const degreeNorm = Math.min(1, (def?.neighbors.length ?? 2) / 6);
    const utility = 0.5 * valueNorm + 0.5 * degreeNorm;
    const score = profile.strategicWeight * utility + (1 - profile.strategicWeight) * rng();
    if (score > bestScore) {
      bestScore = score;
      bestId = id;
    }
  }
  return bestId;
}

export function decideBotAttackTarget(
  difficulty: BotDifficulty,
  legalPairs: Array<{ fromTerritoryId: string; targetTerritoryId: string; isCastle: boolean }>,
  territories: Record<string, TerritoryState>,
  players: MatchPlayer[],
  rng: () => number = Math.random
): { fromTerritoryId: string; targetTerritoryId: string; isCastle: boolean } {
  const profile = BOT_DIFFICULTY_PROFILES[difficulty];
  if (legalPairs.length <= 1) return legalPairs[0];

  const maxScore = Math.max(...players.filter((p) => !p.eliminated).map((p) => p.score), 1);

  let best = legalPairs[0];
  let bestUtility = -Infinity;

  for (const pair of legalPairs) {
    const target = territories[pair.targetTerritoryId];
    const owner = players.find((p) => p.id === target.ownerId);
    const leaderFactor = owner ? owner.score / maxScore : 0.5;
    const valueFactor = Math.min(1, target.value / 600);
    // Hard/Expert bots boldly assault castles when confident, Easy/Medium prefer regular territories first
    const castleBias = pair.isCastle ? (profile.mcAccuracy >= 0.75 ? 0.85 : 0.35) : 0.6;
    const bonusIncentive = !target.conquestBonusApplied && !pair.isCastle ? 0.2 : 0;

    const strategic = 0.3 * leaderFactor + 0.25 * valueFactor + 0.35 * castleBias + bonusIncentive;
    const score = profile.strategicWeight * strategic + (1 - profile.strategicWeight) * rng();

    if (score > bestUtility) {
      bestUtility = score;
      best = pair;
    }
  }
  return best;
}
