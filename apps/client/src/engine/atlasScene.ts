import type { MatchPlayer, PublicMatchState } from '@bulgarium/shared';

export const AGRICULTURE_ART = '/assets/art/environment/agriculture';
export const AGRICULTURE_ASPECT = 108 / 192;
export const AGRICULTURE_ASSETS = ['wheat-terraces', 'wheat-patch', 'vineyard'] as const;
type AgricultureAsset = (typeof AGRICULTURE_ASSETS)[number];

// The plains and the Thracian valley carry a few low, understated crop patterns.
export const COUNTRYSIDE_PLOTS: readonly (readonly [AgricultureAsset, x: number, y: number, width: number])[] = [
  ['wheat-patch', 255, 200, 44],
  ['wheat-terraces', 799, 173, 58],
  ['vineyard', 642, 275, 42],
  ['vineyard', 449, 408, 47],
  ['wheat-patch', 620, 405, 50],
];

export function playerCastleId(player: MatchPlayer, territories: PublicMatchState['territories']): string | null {
  if (player.eliminated || !player.castleTerritoryId) return null;
  const territory = territories[player.castleTerritoryId];
  return territory?.isCastle && territory.ownerId === player.id ? territory.id : null;
}
