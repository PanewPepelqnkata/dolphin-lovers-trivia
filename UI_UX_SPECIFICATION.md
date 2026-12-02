# BULGARIUM — UI/UX & Responsive Layout Specification

**Version:** 1.0  
Designed with `game-ui-ux` and `input-systems` principles: anchor-based responsive layouts, safe-area insets, event-driven HUD updates, keyboard + touch + pointer parity, and zero reliance on OS native keyboards for numerical answers.

---

## 1. Screen Architecture (20 Required Screens)

Managed via a clean screen stack / router in React (`apps/client/src/App.tsx`):

| # | Screen | Route / State | Purpose |
|---|--------|---------------|---------|
| 1 | **Loading Screen** | `loading` | Medieval crest progress bar, asset preloading, tip of the day in Bulgarian |
| 2 | **Main Menu** | `menu` | BULGARIUM emblem, active character portrait, level & rank badge, Play, Quick, Classic, Ranked, Private Room, Profile, Leaderboard, Settings, Admin (if admin) |
| 3 | **Player Registration** | `register` | Username, email, password, initial character pick |
| 4 | **Login** | `login` | Email/username + password, quick local test login option |
| 5 | **Player Profile** | `profile` | Avatar, medieval rank progress, XP bar, stats breakdown, daily challenges |
| 6 | **Character Selection** | `characters` | Portrait showcase, lore bio, lock/unlock level requirements |
| 7 | **Game Mode Selection** | `modes` | Quick vs Classic, Casual vs Ranked, player count (2–4), AI bot difficulty |
| 8 | **Matchmaking** | `matchmaking` | Queue timer, Elo range, live player slots, option to fill with AI bots |
| 9 | **Private Room Creation** | `private-create` | 6-char invite code, copy button, mode/player count/bot/timer configuration |
| 10 | **Private Room Joining** | `private-join` | 6-char code entry, room preview, ready toggle |
| 11 | **Game Map** | `game` | Full-bleed PixiJS Bulgaria map + anchored medieval HUD |
| 12 | **Multiple-Choice Question Panel** | `game:mc` | Parchment scroll overlay, category badge, countdown bar, 4 heraldic answer plaques (A/B/C/D + keyboard 1–4) |
| 13 | **Numerical Question + Custom Keypad** | `game:num` | Question scroll, large carved answer readout + unit, countdown bar, **custom on-screen 0–9 / Backspace / Clear / Submit keypad** |
| 14 | **Match Results** | `results` | Victory/defeat heraldic crest, final standings, territory/accuracy stats, XP & Elo delta, rematch/menu |
| 15 | **Player Rankings** | `leaderboard` | Global Ranked Elo leaderboard + Casual wins tab + player rank highlight |
| 16 | **Achievements** | `achievements` | Medieval medals grid with progress bars and XP rewards |
| 17 | **Character Customization** | `customize` | Outfits, heraldic banners, shields live preview |
| 18 | **Match History** | `history` | Past matches list with mode, placement, score, Elo change, date |
| 19 | **Settings** | `settings` | Master / Music / SFX volume sliders (squared perceptual curve), Mute, Reduce Shake, Language (BG / EN preview) |
| 20 | **Admin Dashboard** | `admin` | Protected full application: Questions, Verification Workflow, Players, Active/Past Matches, Rules/Config, Analytics |

---

## 2. Desktop vs Mobile Landscape Composition

The game **explicitly reorganizes** for Mobile Landscape (`max-height: 520px` and `orientation: landscape`, or touch viewport `< 960px` wide) rather than shrinking desktop panels.

### Desktop Layout (≥ 1024px)
- **Map Canvas:** 100% viewport background, centered Bulgaria map with generous breathing room.
- **Top Bar:** Compact dark-walnut ribbon showing Round counter, Phase badge (`Разширение` / `Битка`), active instruction prompt, and Mute/Menu icon buttons.
- **Corners (Anchored Player Cards):** Up to 4 compact heraldic player medallions anchored in the 4 corners (avatar, name, score, territory count, bonus charge icons).
- **Question Overlay:** Centered parchment scroll (max-width 680px) floating cleanly over the map so players still sense the board beneath.
- **Numerical Keypad:** Centered below the question readout as a tactile 3×4 carved stone/gold grid (`1–9`, `Изчисти`, `0`, `⌫`) plus full-width `Потвърди` button.

### Mobile Landscape Layout (`orientation: landscape`, compact height)
- **Portrait Guard:** If a phone is held in portrait, display a clean medieval compass prompt ("Завъртете устройството хоризонтално за най-добро изживяване") with an option to continue if needed.
- **Map HUD:** Top bar collapses to 36px slim strip; player medallions dock along the **left vertical rail** (compact 44px avatar + score badges) leaving maximum horizontal space for the map.
- **Safe Areas:** All HUD rails respect `env(safe-area-inset-left/right/top/bottom)` for notched phones.
- **Multiple-Choice Split:** Question prompt in top 35% banner; 4 answers in a **2×2 thumb-reachable grid** (min 48px height, 10px gap) in the bottom 60%.
- **Numerical Split (Thumb Ergonomics):**
  - **Left 52%:** Question text, category, timer bar, large live answer display with unit, and `Потвърди` submit button.
  - **Right 48%:** Dedicated **thumb-ergonomic 3×4 numerical keypad** (`7 8 9`, `4 5 6`, `1 2 3`, `C 0 ⌫`) anchored to the right thumb zone.
  - **NO `<input>` element** is used anywhere in numerical trivia — prevents iOS/Android OS keyboard from ever popping up and obscuring the game.

---

## 3. Accessibility & Input Parity

- **No color-only indicators:** Every territory and player uses color + heraldic symbol + numeric badge.
- **Contrast:** All question text and keypad digits ≥ 7:1 on parchment (`#1f1711` on `#f4ead2`) and dark walnut (`#f4ead2` on `#2b1e16`).
- **Keyboard shortcuts (Desktop):** `1–4` for MC answers; `0–9`, `Backspace`, `Escape` (clear), `Enter` (submit) drive the same custom keypad state machine without focusing any text input.
- **Audio feedback:** Tactile click on keypad press, parchment rustle on panel open, horn on battle start.
