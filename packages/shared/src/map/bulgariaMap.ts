import type { GameMode, TerritoryDefinition } from '../types/index.js';
import geoData from './bulgariaGeoData.json' with { type: 'json' };

export interface BulgariaLandmark {
  id: string;
  nameBg: string;
  kind: 'rocks' | 'fortress' | 'monastery' | 'monument' | 'cape' | 'port';
  pos: [number, number];
}

export interface BulgariaGeoFeatures {
  worldWidth: number;
  worldHeight: number;
  outline: Array<[number, number]>;
  danubeRiver: Array<[number, number]>;
  maritsaRiver: Array<[number, number]>;
  iskarRiver: Array<[number, number]>;
  strumaRiver: Array<[number, number]>;
  yantraRiver: Array<[number, number]>;
  mountainPeaks: Array<[number, number, number]>;
  landmarks: BulgariaLandmark[];
}

export const BULGARIA_GEO_FEATURES: BulgariaGeoFeatures =
  geoData.geoFeatures as unknown as BulgariaGeoFeatures;

export const QUICK_TERRITORIES: readonly TerritoryDefinition[] =
  geoData.quickTerritories as unknown as TerritoryDefinition[];

export const CLASSIC_TERRITORIES: readonly TerritoryDefinition[] =
  geoData.classicTerritories as unknown as TerritoryDefinition[];

/** Default export alias for classic 18-territory map */
export const BULGARIA_TERRITORIES: readonly TerritoryDefinition[] = CLASSIC_TERRITORIES;

export function getTerritoriesForMode(mode: GameMode): readonly TerritoryDefinition[] {
  return mode === 'quick' ? QUICK_TERRITORIES : CLASSIC_TERRITORIES;
}

export function getTerritoryMapForMode(mode: GameMode): ReadonlyMap<string, TerritoryDefinition> {
  return new Map(getTerritoriesForMode(mode).map((t) => [t.id, t]));
}

export const TERRITORY_MAP: ReadonlyMap<string, TerritoryDefinition> = new Map([
  ...QUICK_TERRITORIES.map((t) => [t.id, t] as const),
  ...CLASSIC_TERRITORIES.map((t) => [t.id, t] as const),
]);

export function areNeighbors(a: string, b: string, mode?: GameMode): boolean {
  const map = mode ? getTerritoryMapForMode(mode) : TERRITORY_MAP;
  const t = map.get(a);
  return t ? t.neighbors.includes(b) : false;
}
