# BULGARIUM — Admin Dashboard Specification

**Version:** 1.0  
**Access:** Protected route `/admin` (client SPA) backed by `/api/admin/*` (server REST), gated by `requireAdmin` middleware checking authenticated session + `role === 'admin'`.

---

## 1. Functional Modules

### 1.1 Question Management (`/admin/questions`)
- Search & filter by text, type (`multiple_choice` / `numerical`), category (11), difficulty (`easy`/`medium`/`hard`), verification status (`draft`, `pending_verification`, `verified`, `published`, `archived`).
- Create & edit full question records: prompt, 4 options + correct index OR numerical value + 3 tolerance tiers + unit, explanation, source title, source URL.
- **Verification Workflow Actions:** Submit for verification → Mark Verified (records `verified_by` + `verified_at`) → Publish → Archive.
- **Reported Questions Queue:** View player-submitted reports, inspect question, edit/archive question, resolve/dismiss report.
- **JSON Import & Export:** Bulk export filtered questions to JSON; validate and import JSON datasets as `draft` or `pending_verification`.

### 1.2 Player Management (`/admin/players`)
- Search players by username/email, filter by status (`active`/`suspended`) and role.
- Inspect full profile, XP/level/rank, Elo rating, win/loss stats, and recent match history.
- Suspend or restore accounts (immediately revokes active sessions on suspend).

### 1.3 Game & Match Management (`/admin/matches` & `/admin/config`)
- **Live & Completed Matches:** View active WebSocket rooms, player lists, current round, and completed match records.
- **Live Rules & Balance Editor:** Edit and persist `game_config` values (Quick/Classic timers, opponent bonus points/charges, AI accuracy/delay profiles, XP reward multipliers) without server restart.

### 1.4 Analytics Overview (`/admin/analytics`)
- KPI cards: Total Players, Active Players (7d), Matches Played, Average Match Duration, Overall Question Accuracy.
- Tables: Category performance breakdown (times asked, accuracy %), Most Difficult Questions (lowest accuracy with ≥5 attempts), Win-rate distribution by mode/bot difficulty.
