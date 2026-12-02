import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

// Same equirectangular frame as the gameplay atlas, derived from its source extrema.
// Elevation is sampled only by this build script, never over the network during play.
const bounds = (points) => {
  const extent = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    extent[0] = Math.min(extent[0], x);
    extent[1] = Math.min(extent[1], y);
    extent[2] = Math.max(extent[2], x);
    extent[3] = Math.max(extent[3], y);
  }
  return extent;
};
const zoom = 8;
const tileSize = 256;
const globe = (2 ** zoom) * tileSize;
const mercatorX = (lon) => (lon / 360 + .5) * globe - .5;
const mercatorY = (lat) => (.5 - Math.asinh(Math.tan(lat * Math.PI / 180)) / (2 * Math.PI)) * globe - .5;
const unit = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, value) => {
  const t = unit((value - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const pathData = (points) => `M${points.map((p) => p.join(' ')).join('L')}Z`;

async function readElevation(west, north, east, south) {
  const startX = Math.floor(west / tileSize);
  const startY = Math.floor(north / tileSize);
  const endX = Math.floor((east + 1) / tileSize);
  const endY = Math.floor((south + 1) / tileSize);
  const columns = endX - startX + 1;
  const rows = endY - startY + 1;
  const tiles = [];
  for (let y = startY; y <= endY; y++) for (let x = startX; x <= endX; x++) tiles.push([x, y]);
  const stride = columns * tileSize;
  const elevation = new Float32Array(stride * rows * tileSize);
  // Exclude negative bathymetry so it doesn't cast shadows onto the coast.
  await Promise.all(tiles.map(async ([x, y]) => {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${x}/${y}.png`;
    const reply = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!reply.ok) throw new Error(`Terrain tile ${x}/${y}: HTTP ${reply.status}`);
    const rgb = await sharp(Buffer.from(await reply.arrayBuffer())).removeAlpha().toColourspace('srgb').raw().toBuffer();
    for (let row = 0; row < tileSize; row++) {
      const at = ((y - startY) * tileSize + row) * stride + (x - startX) * tileSize;
      for (let col = 0; col < tileSize; col++) {
        const i = (row * tileSize + col) * 3;
        elevation[at + col] = Math.max(0, rgb[i] * 256 + rgb[i + 1] + rgb[i + 2] / 256 - 32768);
      }
    }
  }));
  return (worldX, worldY) => {
    const x = worldX - startX * tileSize;
    const y = worldY - startY * tileSize;
    const i = Math.floor(y) * stride + Math.floor(x);
    const dx = x % 1;
    const dy = y % 1;
    return mix(mix(elevation[i], elevation[i + 1], dx), mix(elevation[i + stride], elevation[i + stride + 1], dx), dy);
  };
}

export async function paintAtlasRelief(target) {
  const source = JSON.parse(await readFile('data/geo/geoBoundaries-BGR-ADM1.geojson', 'utf8'));
  const { geoFeatures: { outline, worldWidth, worldHeight } } = JSON.parse(
    await readFile('packages/shared/src/map/bulgariaGeoData.json', 'utf8')
  );
  const [minLon, minLat, maxLon, maxLat] = bounds(source.features.flatMap(({ geometry }) =>
    geometry.coordinates.flat(geometry.type === 'MultiPolygon' ? 2 : 1)
  ));
  const [left, top, right, bottom] = bounds(outline);
  const width = 1600;
  const height = Math.round(width * worldHeight / worldWidth);
  const toX = (x) => mercatorX(mix(minLon, maxLon, (x - left) / (right - left)));
  const toY = (y) => mercatorY(mix(maxLat, minLat, (y - top) / (bottom - top)));
  const sample = await readElevation(toX(0), toY(0), toX(worldWidth), toY(worldHeight));
  const xs = Float32Array.from({ length: width }, (_, x) => toX((x + .5) * worldWidth / width));
  const ys = Float32Array.from({ length: height }, (_, y) => toY((y + .5) * worldHeight / height));
  const relief = new Float32Array(width * height);
  let i = 0;
  for (const y of ys) for (const x of xs) relief[i++] = sample(x, y);

  // The same Bulgarian coastal arc used by the old atlas. Outside it, the broad
  // strokes are softly suggested coastline, not playable geometry.
  const coast = outline.slice(338, 436).map((point) => point.join(' ')).join('L');
  const seaPath = `M1000 0V650H904C870 590 837 508 790.6 448.8L${coast}C886 106 851 55 834 0Z`;
  const rasterMask = (path) => sharp(Buffer.from(
    `<svg width="${width}" height="${height}" viewBox="0 0 ${worldWidth} ${worldHeight}" xmlns="http://www.w3.org/2000/svg"><path d="${path}" fill="white"/></svg>`
  )).extractChannel('alpha');
  const [water, shallows, land] = await Promise.all([
    rasterMask(seaPath).raw().toBuffer(),
    rasterMask(seaPath).blur(21).raw().toBuffer(),
    rasterMask(pathData(outline)).blur(9).raw().toBuffer(),
  ]);
  const pixels = Buffer.alloc(width * height * 3);
  const low = [224, 205, 161];
  const wood = [145, 151, 102];
  const stone = [173, 151, 123];
  const summit = [224, 207, 183];
  // Restrained vegetation pigment in four largely wooded areas, not more tree sprites.
  const forests = [[654, 204, 52, 30], [343, 350, 76, 27], [405, 510, 82, 50], [717, 427, 54, 30]];
  const seaNear = [112, 156, 155];
  const seaFar = [49, 87, 102];
  const borderPaper = [218, 200, 163];
  const step = 4;
  const rowStep = width * step;
  for (let y = 0, index = 0; y < height; y++) for (let x = 0; x < width; x++, index++) {
    const elevation = relief[index];
    const dx = (x + step < width ? relief[index + step] : elevation) - (x >= step ? relief[index - step] : elevation);
    const dy = (y + step < height ? relief[index + rowStep] : elevation) - (y >= step ? relief[index - rowStep] : elevation);
    const wx = x * worldWidth / width;
    const wy = y * worldHeight / height;
    const wash = Math.sin(wx * .073 + Math.sin(wy * .055)) * Math.sin(wy * .062 - wx * .011);
    const fleck = ((Math.imul(x + 31, y + 117) ^ Math.imul(x + y, 0x45d9f3b)) & 255) / 255 - .5;
    let treeCover = 0;
    for (const [cx, cy, rx, ry] of forests) {
      const u = (wx - cx) / rx;
      const v = (wy - cy) / ry;
      treeCover = Math.max(treeCover, 1 - ease(.18, 1.36, u * u + v * v + .18 * wash));
    }
    const vegetation = Math.max(ease(70, 620, elevation + 85 * wash), treeCover * (.58 + .18 * wash + .1 * fleck));
    const rock = ease(925, 1760, elevation - 60 * wash);
    const snow = ease(2100, 2830, elevation);
    const slope = (dx * .78 - dy * .62) / (88 + Math.hypot(dx, dy));
    const shadow = slope * mix(17, 69, ease(50, 1150, elevation));
    const reliefInk = ease(220, 1000, elevation) * (1 - Math.abs(slope)) * (wash * .7 + fleck * .8);
    const radial = Math.hypot((wx - 500) / 590, (wy - 300) / 490);
    const coastTone = ease(.47, .98, shallows[index] / 255) * .74 + ease(754, 1000, wx) * .25;
    const inside = .27 + land[index] / 255 * .73;
    const paperGrain = wash * 5 + fleck * 3 - 12 * radial * radial;
    for (let c = 0; c < 3; c++) {
      const ground = mix(mix(mix(low[c], wood[c], vegetation * .82), stone[c], rock), summit[c], snow);
      const sea = mix(seaNear[c], seaFar[c], unit(coastTone)) + wash * 3 + fleck * 2;
      const painted = mix(borderPaper[c], ground + shadow + reliefInk, inside) + paperGrain;
      pixels[index * 3 + c] = Math.round(Math.max(0, Math.min(255, mix(painted, sea, water[index] / 255))));
    }
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } }).webp({ quality: 83, effort: 6 }).toFile(target);
}
