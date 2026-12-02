# BULGARIUM — Multiplayer & AI Architecture

**Version:** 1.0

---

## 1. Server-Authoritative WebSocket Protocol

Transport: Native WebSockets (`ws`) mounted on the Fastify HTTP server at `/ws`.
Authentication: Session token passed via query/handshake (`?token=...`) or guest/local test token validated server-side.

### Client → Server Messages (Zod-validated)
- `queue:join` `{ mode, queueType, playerCount, fillWithBots }`
- `queue:leave` `{}`
- `room:create` `{ mode, maxPlayers, botDifficulty, timers }`
- `room:join` `{ roomCode }`
- `room:add_bot` `{ difficulty }` / `room:remove_bot` `{ slotId }`
- `room:start` `{}` (host only)
- `match:reconnect` `{ matchId }`
- `match:answer_mc` `{ roundId, optionIndex }`
- `match:answer_num` `{ roundId, value }`
- `match:select_territory` `{ territoryId }`
- `match:select_attack` `{ fromTerritoryId, targetTerritoryId }`
- `match:ping` `{ ts }`

### Server → Client Messages
- `room:state` — Lobby participants, invite code, host, settings.
- `match:state` — Full sanitized `PublicMatchState` (NEVER includes `correctOptionIndex` or `correctValue` while a question is active).
- `match:question` — Active question prompt, options (shuffled per match), unit, timer deadline (`endsAt`).
- `match:answer_ack` — Confirms submission received (locks client controls).
- `match:round_result` — Reveals correct answer, explanation, source, all players' answers, points, opponent bonuses, and next action queue.
- `match:territory_event` — Animation trigger (`captured`, `fortified`, `siege_hit`, `castle_fallen`).
- `match:ended` — Final standings, XP/rank deltas, Elo deltas, unlocked achievements.
- `error` — Structured Bulgarian error message.

---

## 2. Reconnection & Disconnect Handling

- Every active match is held in `MatchManager` with a `playerReconnectWindowMs = 60_000`.
- On socket close: player is marked `connected: false`; the match continues without blocking. If their turn expires while disconnected, a safe auto-action executes.
- On reconnect (`match:reconnect` or automatic handshake match lookup): server immediately pushes the full current `PublicMatchState` and active question timer so the player resumes seamlessly.

---

## 3. Deterministic 4-Tier Bulgarian Medieval AI (`packages/shared/src/ai/`)

Following `game-ai` and `ai-behavior-trees-utility-ai` (Utility Scoring over territory graph + calibrated knowledge simulation — zero external AI API calls):

### AI Personas (Bulgarian Medieval Names & Portraits)
- **Easy:** Селянин Радко, Оръженосец Пейо, Стражник Вълко
- **Medium:** Рицар Светослав, Болярка Милена, Воевода Добрил
- **Hard:** Княз Борис, Царица Ирина, Деспот Слав
- **Expert:** Цар Симеон, Цар Самуил, Цар Иван Асен

### Difficulty Parameters (Configurable in Admin Dashboard)

| Tier | MC Accuracy | Numerical Error Spread (% of moderate tol.) | Response Delay (ms) | Strategic Utility Behavior |
|------|-------------|---------------------------------------------|---------------------|----------------------------|
| **Easy (Лесен)** | 42% | ±130% (wide variance) | 4500–9500 ms | Random valid neighbor expansion/attack |
| **Medium (Среден)** | 62% | ±75% | 3000–7000 ms | Prefers higher-value territories, occasional attacks |
| **Hard (Труден)** | 78% | ±38% | 2000–5200 ms | Utility-scores chokepoints, targets weak borders, protects castle |
| **Expert (Експерт)** | 90% | ±16% | 1400–3800 ms | Full utility scoring: targets leader, completes encirclements, prioritizes vulnerable castles |

### Fairness Guarantees
- Bots **never** inspect human submissions before committing their own answer.
- Bot answers are scheduled with natural staggered timers and remain hidden until all players answer or the timer expires.
- Utility scoring evaluates each legal territory with normalized 0..1 considerations (base value, adjacency degree, leader-denial, castle vulnerability) using deterministic seeded PRNG for reproducible tests.
