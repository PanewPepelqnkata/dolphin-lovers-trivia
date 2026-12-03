import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { CHARACTERS, COSMETICS } from '../packages/shared/src/index.js';
import { AGRICULTURE_ASSETS } from '../apps/client/src/engine/atlasScene.js';

const ART_ROOT = path.resolve('apps/client/public/assets/art');

describe('Premium visual asset pipeline', () => {
  it('ships a complete original WebP catalog with verified dimensions and small browser budget', async () => {
    const manifest = JSON.parse(await fs.readFile(path.join(ART_ROOT, 'manifest.json'), 'utf8')) as Array<{
      rel: string;
      width: number;
      height: number;
    }>;

    const paths = new Set(manifest.map(asset => asset.rel));
    for (const ruler of CHARACTERS) {
      expect(paths.has(`portraits/${ruler.id}.webp`)).toBe(true);
      expect(paths.has(`court-rulers/${ruler.id}.webp`)).toBe(true);
      for (const outfit of COSMETICS.filter(c => c.kind === 'outfit')) {
        expect(paths.has(`portraits/${ruler.id}-${outfit.id}.webp`)).toBe(true);
        expect(paths.has(`court-rulers/${ruler.id}-${outfit.id}.webp`)).toBe(true);
      }
    }
    expect(manifest.some((a) => a.rel === 'backgrounds/royal-court.webp')).toBe(true);
    expect(manifest.filter((a) => a.rel.startsWith('buildings/castle-')).length).toBe(4);
    expect(manifest.some((a) => a.rel.startsWith('landmarks/'))).toBe(false);
    expect([...paths].filter(rel => rel.startsWith('environment/')).sort()).toEqual([
      'environment/agriculture/vineyard.webp',
      'environment/agriculture/wheat-patch.webp',
      'environment/agriculture/wheat-terraces.webp',
      'environment/terrain-relief.webp',
    ]);
    const crops = new Set(AGRICULTURE_ASSETS.map((name) => `environment/agriculture/${name}.webp`));
    for (const crop of crops) expect(paths.has(crop), crop).toBe(true);

    let totalBytes = 0;
    let cropBytes = 0;
    for (const asset of manifest) {
      expect(asset.rel.endsWith('.webp')).toBe(true);
      const file = path.join(ART_ROOT, asset.rel);
      const stat = await fs.stat(file);
      totalBytes += stat.size;
      const metadata = await sharp(file).metadata();
      expect(metadata.format).toBe('webp');
      if (asset.rel === 'environment/terrain-relief.webp') {
        expect(metadata.width).toBe(1600);
        expect(metadata.height).toBe(1040);
        expect(stat.size).toBeLessThan(140 * 1024);
      } else if (!asset.rel.startsWith('backgrounds/') && !asset.rel.startsWith('textures/')) {
        expect(metadata.hasAlpha, asset.rel).toBe(true);
      }
      expect(metadata.width).toBe(asset.width);
      expect(metadata.height).toBe(asset.height);
      expect(stat.size).toBeGreaterThan(100);
      if (crops.has(asset.rel)) {
        cropBytes += stat.size;
        expect(metadata.width, asset.rel).toBe(192);
        expect(metadata.height, asset.rel).toBe(108);
        const { channels } = await sharp(file).stats();
        expect(channels[3].min, asset.rel).toBe(0);
        expect(channels[3].max, asset.rel).toBe(255);
      }
    }

    // Complete original catalog should remain comfortably below 2 MiB for browser delivery.
    expect(totalBytes).toBeLessThan(2 * 1024 * 1024);
    expect(cropBytes).toBeLessThan(40 * 1024);
  });
});
