import { getTerritoriesForMode } from '../packages/shared/src/index.js';
import type { TerritoryDefinition } from '../packages/shared/src/index.js';
import { AGRICULTURE_ASPECT, COUNTRYSIDE_PLOTS } from '../apps/client/src/engine/atlasScene.js';
import { expect, it } from 'vitest';

function contains(polygon: TerritoryDefinition['polygon'], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, last = polygon.length - 1; i < polygon.length; last = i++) {
    const [ax, ay] = polygon[last];
    const [bx, by] = polygon[i];
    if ((ay > y) !== (by > y) && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
  }
  return inside;
}

it.each(['quick', 'classic'] as const)('keeps the countryside within individual %s borders', (mode) => {
  const territories = getTerritoriesForMode(mode);
  for (const [name, x, y, width] of COUNTRYSIDE_PLOTS) {
    // Include room for the small wind skew when testing edges, not only the plot center.
    const halfWidth = width / 2 + 1;
    const halfHeight = width * AGRICULTURE_ASPECT / 2;
    const fits = territories.some(({ polygon }) =>
      [-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => contains(polygon, x + dx * halfWidth, y + dy * halfHeight)))
    );
    expect(fits, `${name} at ${x},${y} must not straddle a border or coast`).toBe(true);
  }
});
