# BULGARIUM — Database Schema & Migration Specification

**Version:** 1.0  
**Engine:** PostgreSQL 16 (Local via Docker Compose; 100% Supabase Postgres compatible)  
Designed following `supabase-postgres-best-practices`: `bigint`/`uuid` primary keys, explicit foreign-key indexes, partial indexes for published questions, `timestamptz`, and clean RLS-ready ownership columns.

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ match_players : plays
    users ||--o{ user_achievements : unlocks
    users ||--o{ user_daily_challenges : tracks
    users ||--o{ rating_history : records
    matches ||--o{ match_players : includes
    matches ||--o{ match_rounds : contains
    questions ||--o{ match_rounds : asked_in
    questions ||--o{ question_reports : reported_by
    users ||--o{ question_reports : files
    achievements ||--o{ user_achievements : granted
```

---

## 2. Core Tables

### `users`
- `id uuid primary key default gen_random_uuid()`
- `username text not null unique`
- `email text not null unique`
- `password_hash text not null`
- `role text not null default 'player' check (role in ('player', 'moderator', 'admin'))`
- `status text not null default 'active' check (status in ('active', 'suspended'))`
- `character_id text not null default 'tsar_kaloyan'`
- `outfit_id text not null default 'royal_crimson'`
- `banner_id text not null default 'lion_standard'`
- `shield_id text not null default 'heater_gold'`
- `xp integer not null default 0`
- `level integer not null default 1`
- `rank_title text not null default 'Селянин'`
- `elo_rating integer not null default 1200`
- `ranked_games integer not null default 0`
- `ranked_wins integer not null default 0`
- `casual_games integer not null default 0`
- `casual_wins integer not null default 0`
- `questions_answered integer not null default 0`
- `questions_correct integer not null default 0`
- `territories_conquered integer not null default 0`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

### `sessions`
- `id uuid primary key default gen_random_uuid()`
- `user_id uuid not null references users(id) on delete cascade`
- `token_hash text not null unique`
- `expires_at timestamptz not null`
- `created_at timestamptz not null default now()`

### `questions`
- `id uuid primary key default gen_random_uuid()`
- `external_code text unique` (e.g., `BG-MC-001`, `BG-NUM-001` for idempotent seeding)
- `type text not null check (type in ('multiple_choice', 'numerical'))`
- `language text not null default 'bg'`
- `category text not null` (11 Bulgarian categories)
- `difficulty text not null check (difficulty in ('easy', 'medium', 'hard'))`
- `prompt text not null`
- `options jsonb` (4-element string array for `multiple_choice`, null for `numerical`)
- `correct_option_index smallint` (0–3 for `multiple_choice`)
- `correct_value numeric` (for `numerical`)
- `tolerance_exact numeric default 0`
- `tolerance_close numeric`
- `tolerance_moderate numeric`
- `unit text`
- `explanation text not null`
- `source_title text not null`
- `source_url text not null`
- `verification_status text not null default 'draft' check (verification_status in ('draft', 'pending_verification', 'verified', 'published', 'archived'))`
- `verified_by uuid references users(id)`
- `verified_at timestamptz`
- `times_asked integer not null default 0`
- `times_correct integer not null default 0`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

**Indexes:**
- `idx_questions_published_pool` partial index on `(type, category, difficulty) WHERE verification_status = 'published'`
- `idx_questions_status` on `(verification_status)`

### `question_reports`
- `id uuid primary key default gen_random_uuid()`
- `question_id uuid not null references questions(id) on delete cascade`
- `reporter_id uuid references users(id) on delete set null`
- `reason text not null`
- `details text`
- `status text not null default 'open' check (status in ('open', 'reviewed', 'resolved', 'dismissed'))`
- `created_at timestamptz not null default now()`

### `matches`
- `id uuid primary key default gen_random_uuid()`
- `mode text not null check (mode in ('quick', 'classic'))`
- `queue_type text not null check (queue_type in ('casual', 'ranked', 'private'))`
- `room_code text`
- `status text not null check (status in ('waiting', 'in_progress', 'completed', 'abandoned'))`
- `max_players smallint not null`
- `winner_user_id uuid references users(id) on delete set null`
- `duration_seconds integer`
- `rules_snapshot jsonb not null`
- `started_at timestamptz`
- `ended_at timestamptz`
- `created_at timestamptz not null default now()`

### `match_players`
- `id uuid primary key default gen_random_uuid()`
- `match_id uuid not null references matches(id) on delete cascade`
- `user_id uuid references users(id) on delete set null` (null for AI bots)
- `is_bot boolean not null default false`
- `bot_difficulty text`
- `display_name text not null`
- `character_id text not null`
- `color_slot smallint not null`
- `final_score integer not null default 0`
- `placement smallint`
- `territories_owned smallint not null default 0`
- `correct_answers integer not null default 0`
- `total_answers integer not null default 0`
- `xp_earned integer not null default 0`
- `elo_before integer`
- `elo_after integer`

### `rating_history`, `achievements`, `user_achievements`, `user_daily_challenges`, `game_config`
- `rating_history`: tracks Elo over time per ranked match.
- `achievements`: 12+ seeded medieval achievements (`Първа победа`, `Покорител на Търновград`, `Точен хроникьор`, `Непобедим замък`, etc.).
- `user_daily_challenges`: daily rotating goals with XP rewards.
- `game_config`: key-value JSONB configuration table managed by Admin Dashboard (timers, opponent bonuses, AI parameters, XP multipliers).

---

## 3. Backup, Reset & Migration Commands

- `docker compose up -d` — starts local PostgreSQL 16 (`bulgarium_db`, port `5432`).
- `npm run db:migrate` — applies ordered SQL files in `apps/server/src/db/migrations/`.
- `npm run db:seed` — idempotently seeds achievements, default game config, local admin + test accounts, and all 400 verified Bulgarian questions.
- `npm run db:reset` — drops and recreates schema, re-runs migrations and seed.
- Backup: `docker exec bulgarium-postgres pg_dump -U bulgarium bulgarium > backup.sql`
