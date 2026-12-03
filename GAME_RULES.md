# BULGARIUM — Game Rules & Balance Specification

**Version:** 1.0  
All numeric balance constants live in `packages/shared/src/config/gameRules.ts` and are overridable via the Admin Dashboard (`game_config` table).

---

## 1. Match Presets

| Parameter | Quick Match (`quick`) | Classic Match (`classic`) |
|-----------|----------------------|---------------------------|
| Player Count | 2–4 | 2–4 |
| Starting Territories | 1 Castle Territory | 1 Castle Territory |
| Starting Castle Towers (HP) | 3 | 3 |
| Expansion Rounds | 3 (or until 0 neutral left) | 4 (or until 0 neutral left) |
| Battle Rounds | 3 | 6 |
| Multiple-Choice Timer | 12 seconds | 15 seconds |
| Numerical Timer | 14 seconds | 18 seconds |
| Territory Selection Timer | 8 seconds | 10 seconds |
| Target Total Duration | 3–5 minutes | 8–12 minutes |

---

## 2. Starting Castle Placement

To guarantee fair expansion openings on the 15-territory Bulgaria graph:
- **2 Players:** Opposite ends (`sofia` vs `burgas`, or `vidin` vs `burgas`).
- **3 Players:** Triangle (`sofia`, `dobrudzha`, `plovdiv` or `vidin`, `varna`, `rodopi`).
- **4 Players:** Four corners (`vidin`, `dobrudzha`, `burgas`, `pirin`).
Each starting castle grants **+1000 base kingdom points** and begins with full tower HP.

---

## 3. Scoring System

### 3.1 Territory Values
- **Standard Territory:** 200 pts (neutral capture) → upgrades to 400 pts when fortified/defended successfully.
- **Strategic Territory** (`tarnovo`, `plovdiv`, `sofia`): 300 pts → 500 pts fortified.
- **Castle Territory:** 1000 pts base (lost if all castle towers fall).

### 3.2 Multiple-Choice Trivia Scoring
- **Correct Answer:** `+100` base points + speed bonus `round(50 * remainingTime / totalTime)`.
- **Incorrect / Timeout:** `0` points.

### 3.3 Numerical Trivia Scoring (Configurable Proximity Tiers)
Every numerical question defines:
- `correct_value: number`
- `tolerance_exact: number` (default `0`, exact match)
- `tolerance_close: number` (e.g., `±5` years for history, `±50` m for mountain height, `±5%` for large populations)
- `tolerance_moderate: number` (e.g., `±15` years, `±150` m, `±15%`)
- `unit: string | null` (e.g., `"г."`, `"м"`, `"км"`, `"%"`)

Scoring tiers:
| Distance `|answer - correct|` | Tier | Points | Expansion/Duel Outcome |
|-------------------------------|------|--------|------------------------|
| `<= tolerance_exact` | **Точен отговор (Exact)** | 150 + speed bonus | Auto-win tiebreaker + `+1` attack power |
| `<= tolerance_close` | **Много близо (Very Close)** | 100 + speed bonus | Ranks ahead of moderate/miss |
| `<= tolerance_moderate` | **Близо (Moderately Close)** | 50 + speed bonus | Partial credit |
| `> tolerance_moderate` | **Извън обхват (Out of Range)** | 0 | Still ranked by absolute distance in head-to-head tiebreakers |

In head-to-head numerical duels/tiebreakers:
1. Smaller absolute distance `|answer - correct|` wins.
2. Exact tie in distance → faster submission (`elapsedMs`) wins.
3. Both timeout → defender holds territory.

---

## 4. Phase A — Expansion (Разширение)

Each expansion round:
1. All players simultaneously answer a trivia question (alternates MC and Numerical).
2. Players are ranked by `(pointsEarned DESC, distance ASC, elapsedMs ASC)`.
3. **Expansion Claims Awarded:**
   - **Quick:** 1st place = 2 picks (if ≥2 players), 2nd = 1 pick; 3rd/4th = 1 pick if they answered correctly (or within moderate tolerance).
   - **Classic:** 1st place = 2 picks, 2nd = 1 pick, 3rd = 1 pick (if correct/moderate).
4. Players sequentially claim an adjacent neutral territory (or any neutral territory if no adjacent neutral exists). Auto-picks highest-value valid territory on timer expiry.
5. Phase A ends early if all 15 territories are claimed.

---

## 5. Phase B — Battle & Conquest (Битка)

Each battle round gives every active player one **Attack Turn** (ordered by lowest current score first to create natural rubber-banding, or rotating turn order configurable in rules — default: **rotating order starting with round leader**, with underdog shield protection).

### 5.1 Selecting a Target
- Active attacker selects an **enemy territory adjacent** to any of their own territories.
- If the enemy has non-castle territories adjacent, regular territories can be attacked anytime; an enemy **Castle** can be attacked whenever adjacent.

### 5.2 Battle Resolution
1. **Simultaneous Multiple-Choice Question** (Attacker + Defender; in 3–4p matches, non-combatants may answer for `+50` spectator trivia points and opponent-bonus progress).
2. **Outcomes:**
   - **Attacker correct, Defender wrong:** Attacker wins immediately.
     - Regular territory: transfers ownership to Attacker (+200 capture bonus).
   - **Attacker wrong, Defender correct:** Defender holds (+100 defense bonus, territory becomes Fortified `+1` shield if not already).
   - **Both correct (regular territory):** Triggers a **Numerical Tiebreaker Duel**. Closer answer wins; exact tie → faster time wins.
   - **Both wrong:** Stalemate; Defender retains territory (no bonus).

**Castle assaults:** Every correct answer by the attacker destroys exactly one tower, even if the defender also answers correctly. The same attacker continues with a new question while towers remain. An incorrect answer or timeout ends their turn without restoring towers. Damage belongs to the castle and carries over to later attacks, including attacks by a different ruler. The third destroyed tower eliminates the defender and transfers their lands to the attacker.

---

## 6. Opponent Bonus System (Configurable)

When a player answers **incorrectly** while one or more opponents answer **correctly**, the correct opponents receive configurable bonuses:

| Config Key | Default | Effect |
|------------|---------|--------|
| `opponentBonusEnabled` | `true` | Master toggle |
| `wrongAnswerOpponentPoints` | `+40` | Bonus points awarded to each correct opponent |
| `wrongAnswerAttackCharge` | `+1` (max 2) | Does not change castle damage: each correct attack destroys exactly one tower. |
| `wrongAnswerDefenseShield` | `true` | Defender answering correctly when attacker misses fortifies the territory (+100 bonus value, absorbs 1st tiebreaker loss) |
| `maxComebackCap` | `2` | Caps stacked charges so one mistake never snowballs into an instant loss |

---

## 7. Special Abilities Extension Architecture

Core loop defines an extensible `AbilityHook` pipeline (`beforeQuestion`, `afterAnswer`, `beforeBattleResolve`, `afterConquest`) stored per player in `MatchState`. Phase 1–8 ships with the clean hook interface and zero clutter; future abilities (e.g., *Болярски щит*, *Царски поход*, *Хроникьорска подсказка*) plug into these hooks without altering the state machine.

---

## 8. Victory Conditions & Elo

- **Immediate Victory:** One player controls all active castles.
- **Round-Limit Victory:** Highest total `kingdomScore` after the final battle round. Tiebreakers: (1) Territories owned, (2) Total correct answers, (3) Fastest average answer time.
- **Ranked Elo:** Multi-player pairwise Elo (`K = 32` for <30 matches, `K = 24` thereafter; starting rating `1200`). Each player is scored pairwise against every other human/ranked participant in the match.

## 9. Code-based party games

- The host can set the map, seats, question subjects, and a match limit of 5, 10, 15, 20 or 30 minutes. New rooms start with all published subjects selected and no match limit.
- Only published questions from the selected subjects are used. A selection needs both multiple-choice and numerical questions; otherwise the lobby remains open so the host can adjust it.
- The clock starts with the match intro. Normal conquest can end the match early. At the limit, unfinished questions and actions do not score; surviving players rank by earned points, then territories owned, then correct answers. Exact ties keep the original player order.
- Public and ranked queues do not use party settings.
