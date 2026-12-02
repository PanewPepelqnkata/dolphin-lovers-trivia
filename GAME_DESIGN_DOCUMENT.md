# BULGARIUM — Game Design Document (GDD)

**Version:** 1.0  
**Language:** Bulgarian (primary), English (planned i18n architecture)  
**Target Platforms:** Desktop browsers, Tablets, Mobile browsers (Landscape orientation)  
**Rendering Engine:** PixiJS v8 (interactive medieval Bulgaria map, castles, borders, particles, combat/conquest animations) + React 19 + TypeScript (HUD, menus, question panels, custom numerical keypad, progression, admin dashboard)

---

## 1. Core Fantasy & Pillars

BULGARIUM is a browser-based multiplayer trivia and territory-conquest strategy game rooted in Bulgarian history, geography, and medieval heraldry. Players embody medieval rulers (царе, царици, боляри, воеводи, рицари), claim castles across an illustrated parchment map of Bulgaria, answer simultaneous Bulgarian trivia questions (multiple-choice and numerical estimation), and expand or defend their kingdoms.

### Design Pillars
1. **Illustrated Medieval Board Game Alive:** Hand-painted parchment cartography of Bulgaria, stone castles, heraldic banners, and tactile animations — never a flat SaaS dashboard.
2. **Knowledge Drives Strategy:** Simultaneous trivia creates rapid, zero-downtime pacing; accuracy and speed translate into territorial expansion, siege power, and defensive fortifications.
3. **Meaningful Mistakes & Comeback Tension:** Wrong answers grant opponents configurable tactical bonuses rather than dead turns, while castle fortification and siege mechanics prevent single-mistake knockouts.
4. **First-Class Mobile Landscape & Desktop:** Desktop and mobile landscape each have purpose-built HUD and keypad compositions with zero native OS keyboard interruptions.
5. **Authoritative & Verifiable:** Server-authoritative match resolution, Elo rankings, and a 400-question verified Bulgarian database with credible sources.

---

## 2. Game Modes & Match Structure

| Mode | Players | Target Duration | Rounds | Rating Impact | Strategic Depth |
|------|---------|-----------------|--------|---------------|-----------------|
| **Бърз мач (Quick)** | 2–4 (default 3–4) | 3–5 min | 6 action rounds (3 expansion + 3 battle) | Casual or Ranked | Faster timers (12s MC / 14s Num), 1 action per turn |
| **Класически мач (Classic)** | 2–4 (default 4) | 8–12 min | 10 action rounds (4 expansion + 6 battle) | Casual or Ranked | Standard timers (15s MC / 18s Num), full siege & defense bonuses |
| **Свободна игра (Casual)** | 2–4 | Quick / Classic | Per preset | None | Unranked, practice, friends, bots |
| **Ранкова игра (Ranked)** | 2–4 (default 3–4) | Quick / Classic | Per preset | Elo rating | Skill-based matchmaking, full stats |
| **Частна стая (Private Room)** | 2–4 | Configurable | Configurable | None | 6-char invite code, host configures mode, bots, timers, categories |

---

## 3. Core Gameplay Loop

1. **Match Entry & Castle Placement:** Players (human + optional AI bots) enter the map of 15 Bulgarian historical-geographical territories. Each player is assigned a balanced starting castle territory with maximum distance from rivals.
2. **Phase A — Разширение (Expansion):** Neutral territories remain on the map. Each round presents a simultaneous trivia question (alternating multiple-choice and numerical). Ranking by accuracy + speed grants expansion picks (1st place picks 2 neutral neighboring territories in Classic / 1 in Quick; 2nd gets 1; etc., or all neutral claimed).
3. **Phase B — Битка (Conquest & Siege):** Once expansion completes (or all neutral territories are claimed), players enter battle rounds. Turn order per round is determined by a simultaneous initiative/trivia phase, or round-robin attacker selection where each battle is a head-to-head simultaneous trivia duel:
   - Attacker chooses an adjacent enemy territory (or castle).
   - Both attacker and defender (and in 3–4p matches, bystanders optionally answer for tactical bonus points/shields) answer simultaneously.
   - Multiple-choice duel: correct vs wrong decides immediately; tie triggers a **Numerical Tiebreaker (Числов двубой)** using the custom on-screen keypad.
   - Castle Siege: Castles have 3 towers (HP = 3 in Classic, 2 in Quick). Capturing a castle eliminates or vassalizes its owner and awards all remaining territories + bonus points.
4. **Opponent Bonus System (Configurable):** When a player answers incorrectly while opponents answer correctly, opponents earn configurable bonuses (`attack_bonus`, `defense_shield`, `bonus_points`).
5. **Victory & Rewards:** After the final round (or last castle standing), highest total kingdom score wins (territories + castle HP + trivia points + bonuses). Players receive XP, level progress, medieval rank progress, achievements, daily challenge progress, and Elo updates (Ranked).

---

## 4. Map & Geography (15 Regions of Bulgaria)

The illustrated map divides Bulgaria into **15 geographically recognizable, balanced territories** with explicit data-driven adjacency:

| ID | Bulgarian Name | Region / Landmarks | Base Value | Starting Castle Candidate |
|----|----------------|-------------------|------------|---------------------------|
| `vidin` | Видинско | Baba Vida, Danube bend | 200 | Yes (NW) |
| `montana` | Северозапад (Монтана) | Belogradchik, Western Balkan | 200 | No |
| `pleven` | Плевенско | Danubian Plain, Iskar | 200 | No |
| `tarnovo` | Търновград | Tsarevets, Yantra, Central Balkan | 300 | Yes (N-Center) |
| `ruse` | Русенско | Danube, Rusenski Lom | 200 | No |
| `dobrudzha` | Добруджа | Kaliakra, NE Coast | 250 | Yes (NE) |
| `varna` | Варненско | Black Sea, Madara, Shumen | 250 | No |
| `burgas` | Бургаско | Strandzha, Nessebar, Sozopol | 250 | Yes (SE) |
| `sliven` | Сливенско | Sinite Kamani, Tundzha | 200 | No |
| `stara_zagora` | Загора | Rose Valley, Shipka | 250 | No |
| `plovdiv` | Пловдивско (Тракия) | Seven Hills, Maritsa | 300 | Yes (S-Center) |
| `rodopi` | Родопи | Perperikon, Smolyan, Rhodopes | 250 | No |
| `pirin` | Пиринско | Melnik, Rila, Pirin | 250 | Yes (SW) |
| `sofia` | Софийско | Vitosha, Sredets | 300 | Yes (W) |
| `kyustendil` | Струмско | Rila Monastery, Struma | 200 | No |

Territory labels remain hidden at rest to preserve the illustrated parchment map and appear on hover, selection, or attack targeting.

---

## 5. Feature Index

| Feature | Spec Document | Status |
|---------|---------------|--------|
| Core Rules & Balance | [GAME_RULES.md](GAME_RULES.md) | Designed |
| Visual Art Direction & Characters | [ART_DIRECTION.md](ART_DIRECTION.md) | Designed |
| Responsive UI/UX & Keypad | [UI_UX_SPECIFICATION.md](UI_UX_SPECIFICATION.md) | Designed |
| Engine & System Architecture | [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) | Designed |
| Relational Schema & Adapters | [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Designed |
| WebSocket Multiplayer & AI | [MULTIPLAYER_ARCHITECTURE.md](MULTIPLAYER_ARCHITECTURE.md) | Designed |
| 400-Question Curated System | [QUESTION_DATABASE_SPEC.md](QUESTION_DATABASE_SPEC.md) | Designed |
| Protected Admin Dashboard | [ADMIN_DASHBOARD_SPEC.md](ADMIN_DASHBOARD_SPEC.md) | Designed |
| Phased Roadmap | [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Designed |
| Verification & QA Strategy | [TEST_PLAN.md](TEST_PLAN.md) | Designed |
