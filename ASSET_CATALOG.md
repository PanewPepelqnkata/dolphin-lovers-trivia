# BULGARIUM Asset Catalog

`scripts/generate-art-assets.mjs` rasterizes project-original SVG artwork and crops and grades two public-domain oil paintings. Shared figures, heraldry, map sprites and textures are BULGARIUM project-original artwork; exceptions are credited below.

## Technical frame

- Camera: orthographic / elevated illustrated board-game view.
- Light: warm sunset from upper right; cool deep-blue atmospheric shadows.
- Edge: dark umber ink with painterly interior value bands.
- Materials: aged parchment, carved walnut, worn limestone, dyed heraldic cloth, antique gold.
- Delivery: WebP, sRGB, transparent where required; all text remains code-native.
- Browser budget: under 2 MiB of generated WebP files. The atlas loads its own subset; the browser loads portraits as used.
- Regeneration: `node scripts/generate-art-assets.mjs --atlas` rebuilds the relief, fields and castles. Relief generation fetches elevation tiles; the running game uses only the local WebP. A full regeneration without `--atlas` also needs the Cole paintings under `data/art/`.
- Court-only regeneration: `node scripts/generate-art-assets.mjs --court` exports the six rulers and their 18 outfit variants as 512×640 transparent WebP cutouts. It uses the same project-original figure layers as the framed portraits, without the painted backdrop or gold arch. The main menu loads only the equipped ruler and outfit.

| Asset | Purpose | File | Resolution | Format | Used by |
|---|---|---|---:|---|---|
| Royal court frame | Original illustrated loggia and valley, layered behind the painted court | `apps/client/public/assets/art/backgrounds/royal-court.webp` | 1920×1080 | WebP | Royal court shared shell |
| Castle at night | Original illuminated fortress | `apps/client/public/assets/art/backgrounds/auth-castle.webp` | 1600×1000 | WebP | Mode selection |
| Painted court | Dusk crop of *The Past* (1838), Thomas Cole, Mead Art Museum; [public-domain reproduction](https://commons.wikimedia.org/wiki/File:Thomas_Cole_-_The_Past_-_1838.jpg), local source `data/art/cole-the-past.jpg` | `apps/client/public/assets/art/backgrounds/painted-court.webp` | 1920×1080 | WebP | Full-bleed main menu, shared royal court and victory |
| Painted gates | Dusk crop of *The Present* (1838), Thomas Cole, Mead Art Museum; [public-domain reproduction](https://commons.wikimedia.org/wiki/File:Cole_Thomas_The_Present_1838.jpg), local source `data/art/cole-the-present.jpg` | `apps/client/public/assets/art/backgrounds/painted-gates.webp` | 1600×1000 | WebP | Login and registration |
| Bulgarian terrain relief | Shaded elevation, woodland tint and Black Sea on one sheet | `apps/client/public/assets/art/environment/terrain-relief.webp` | 1600×1040 | WebP | Shared Quick/Classic atlas |
| Royal-blue castle | Tsarevets-inspired blue heraldic royal keep, no baked rooftop banner | `apps/client/public/assets/art/buildings/castle-royal-blue.webp` | 420×360 | WebP alpha | Map castle, Player 1; owner flag/emblem drawn at runtime |
| Forest-green castle | Perperikon-inspired green heraldic citadel, no baked rooftop banner | `apps/client/public/assets/art/buildings/castle-forest-green.webp` | 420×360 | WebP alpha | Map castle, Player 2; owner flag/emblem drawn at runtime |
| Garnet-red castle | Baba Vida-inspired red heraldic fortress, no baked rooftop banner | `apps/client/public/assets/art/buildings/castle-garnet-red.webp` | 420×360 | WebP alpha | Map castle, Player 3; owner flag/emblem drawn at runtime |
| Antique-gold castle | Kaliakra-inspired gold heraldic fortress, no baked rooftop banner | `apps/client/public/assets/art/buildings/castle-antique-gold.webp` | 420×360 | WebP alpha | Map castle, Player 4; owner flag/emblem drawn at runtime |
| Tsar Kaloyan | King portrait, crown, crimson mantle | `apps/client/public/assets/art/portraits/tsar_kaloyan.webp` | 512×640 | WebP alpha | Menu, profile, heroes, HUD |
| Tsaritsa Teodora | Queen portrait, diadem, violet brocade | `apps/client/public/assets/art/portraits/tsaritsa_teodora.webp` | 512×640 | WebP alpha | Menu, profile, heroes, HUD |
| Voevoda Momchil | Commander portrait, steel helm and plume | `apps/client/public/assets/art/portraits/voevoda_momchil.webp` | 512×640 | WebP alpha | Menu, profile, heroes, HUD |
| Ritsar Boril | Knight portrait, closed visor | `apps/client/public/assets/art/portraits/ritsar_boril.webp` | 512×640 | WebP alpha | Menu, profile, heroes, HUD |
| Knyaginya Desislava | Noble portrait, embroidered veil | `apps/client/public/assets/art/portraits/knyaginya_desislava.webp` | 512×640 | WebP alpha | Menu, profile, heroes, HUD |
| Bolyarin Dobrotitsa | Boyar portrait, fur cap and brocade | `apps/client/public/assets/art/portraits/bolyarin_dobrotitsa.webp` | 512×640 | WebP alpha | Menu, profile, heroes, HUD |
| Royal crest | Garnet shield, crown and lion motif | `apps/client/public/assets/art/ui/royal-crest.webp` | 320×360 | WebP alpha | Logo, loading, menu |
| Crown medal | Victory achievement art | `apps/client/public/assets/art/achievements/crown.webp` | 320×320 | WebP alpha | Achievements |
| Scroll medal | Chronicle achievement art | `apps/client/public/assets/art/achievements/scroll.webp` | 320×320 | WebP alpha | Achievements |
| Book medal | Knowledge achievement art | `apps/client/public/assets/art/achievements/book.webp` | 320×320 | WebP alpha | Achievements |
| Sword medal | Conquest achievement art | `apps/client/public/assets/art/achievements/sword.webp` | 320×320 | WebP alpha | Achievements |
| Castle medal | Siege achievement art | `apps/client/public/assets/art/achievements/castle.webp` | 320×320 | WebP alpha | Achievements |
| Shield medal | Ranked achievement art | `apps/client/public/assets/art/achievements/shield.webp` | 320×320 | WebP alpha | Achievements |
| Parchment material | Low-cost reusable parchment texture | `apps/client/public/assets/art/textures/parchment.webp` | 512×512 | WebP | Panels, answer plaques |
| Dark wood material | Low-cost reusable carved-wood texture | `apps/client/public/assets/art/textures/dark-wood.webp` | 512×512 | WebP | Frames, HUD, menus |

Map castle flag treatment: the four 420×360 castle sprites share one project-original base illustration, recolored per heraldic house. Their baked rooftop pennant and gradient were removed from the SVG source so the map renderer can draw a single dynamic cloth flag plus the equipped owner emblem at the same roof tip (272,24). Canvas dimensions, roof geometry and roof-tip position are unchanged; the base artwork is reused rather than shipping four pre-colored flags.

Relief source: [Mapzen / Tilezen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), [source attribution and terms](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Produced using Copernicus data and information funded by the European Union – EU-DEM layers. SRTM and GMTED2010 data courtesy of the U.S. Geological Survey. BULGARIUM resamples elevations to its atlas projection, applies graded hillshade and woodland pigment, and paints the sea using the Bulgarian coast outline. No gameplay geometry comes from the relief. Small crop marks are retained in the wheat plains and Thracian valley; former standalone tree, settlement and landmark stamps have been removed from the atlas.

## Countryside agriculture

The atlas uses three BULGARIUM-original field sprites from `scripts/generate-art-assets.mjs`, rasterized to 192×108 transparent WebP. Only five crop patches remain; there are no settlement or landmark stamps. The historical names still appear in the territory detail.

| Asset | Provenance | Style family | File | Dimensions | Format | Display usage |
|---|---|---|---|---|---|---|
| Wheat terraces | Project-original SVG, seed `8101` | Stepped golden terraces and curved furrows | `apps/client/public/assets/art/environment/agriculture/wheat-terraces.webp` | 192×108 | Transparent sRGB WebP | Large grain fields in the plains |
| Wheat patch | Project-original SVG, seed `8201` | Low golden plot with tied sheaves | `apps/client/public/assets/art/environment/agriculture/wheat-patch.webp` | 192×108 | Transparent sRGB WebP | Smaller wheat plantings |
| Vineyard | Project-original SVG, seed `8301` | Arched vine rows, timber stakes, grape clusters | `apps/client/public/assets/art/environment/agriculture/vineyard.webp` | 192×108 | Transparent sRGB WebP | Vine rows in foothills and lowlands |

The portrait collection also ships 18 costume variants, one per supported ruler × outfit (`royal_crimson`, `midnight_velvet`, `emerald_brocade`): `portraits/<characterId>-<outfitId>.webp`, 512×640 WebP alpha. They use the same source and are shown in customization, profiles and match presentation.

Typography: [Cormorant Garamond](https://fontsource.org/fonts/cormorant-garamond) and [Inter](https://fontsource.org/fonts/inter), SIL OFL 1.1. Latin and Cyrillic WOFF2 subsets are bundled by Vite from Fontsource packages under `node_modules/@fontsource-variable/`. Both are used in the menu and match interface.

Audio: original Web Audio compositions synthesized in `apps/client/src/audio/audioEngine.ts`; no external recording or sample dependency. Court and atlas loops, input cues, conquest, siege and victory use separate music/effects gain buses.
