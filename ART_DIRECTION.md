# BULGARIUM — Visual Art Direction

**Aesthetic:** An illuminated Bulgarian atlas and a royal court at dusk. Illustrated WebP textures and sprites use an umber ink edge, warm limestone highlights, deep walnut and restrained antique gold. See [the asset catalog](ASSET_CATALOG.md) for provenance and generation.

---

## 1. Visual Identity & Core Palette

Inspired by Second Bulgarian Empire illuminated manuscripts (Тетраевангелие на цар Иван Александър, Манасиевата хроника), medieval cartography, and Tarnovo/Nessebar stonework.

| Role | Token | Hex | Usage |
|------|-------|-----|-------|
| Deep Obsidian Ink | `--bg-deep` | `#120e0b` | Outer table frame, deep shadows |
| Aged Parchment | `--parchment` | `#e8d8b7` | Map base, question scrolls, cards |
| Warm Vellum | `--parchment-light` | `#f4ead2` | Highlighted panels, readable text surfaces |
| Burnished Gold | `--gold` | `#c9983c` | Ornamental borders, crowns, active highlights, primary CTAs |
| Royal Crimson | `--crimson` | `#8f2424` | Accent seals, danger/battle cues, wax stamps |
| Walnut Wood | `--wood` | `#2b1e16` | HUD frame, keypad chassis, menu panels |
| Iron Ink | `--ink` | `#1f1711` | Primary dark typography on parchment |
| Sea Teal | `--sea` | `#2c5864` | Black Sea & Danube water textures |

### Player Heraldic Colors (4-Player Distinct & Colorblind-Assisted)
Distinct colors pair with banners and castle silhouettes, so the map is not color-only. In player-slot order: **royal blue** `#2554a3`, **forest green** `#2b7042`, **garnet red** `#9e262e`, **antique gold** `#b8861e`.

---

## 2. Typography

- **Display / headings / question text:** Cormorant Garamond Variable.
- **Interface / controls / statistics:** Inter Variable. Both are self-hosted and carry Bulgarian Cyrillic and Latin subsets.

---

## 3. Illustrated Bulgaria Map

Quick and Classic share one shaded relief registered to the unchanged Bulgarian outline. Woodland is part of the painting; a few muted fields mark the plains and valleys. Translucent ownership color and fine borders reveal the terrain. Only registered, server-owned castles appear as buildings. Historical place names remain in the territory folio.

The desktop atlas keeps a roster on the right and a contextual folio below the map. Landscape phones put the roster below the folio. Controls and the legal-region picker use the same commands as pointer selection.

---

## 4. Character Art & Heraldry

The six ruler portraits have original raster artwork with distinct regalia and three outfit variants per ruler. The same WebP portraits are used in the court, galleries, profiles, match roster, questions and victory screen. Customization previews read equipped colors and outfit IDs from the player profile.

---

## 5. Animation & Game Feel Principles

- Camera feedback follows server territory events. Ownership washes ease between snapshots, a newly placed castle settles once, and the castle flags and wheat sway in one slow wind cycle.
- Combat folios distinguish attacker, defender and submission status; numerical answers stay on the tactile keypad. Capture and siege results have separate motion and audio cues.
- Reduced motion makes the atlas still between interactions and removes decorative UI motion. Economy mode limits Pixi to 30 fps at 1× rendering resolution and suppresses menu dust.
