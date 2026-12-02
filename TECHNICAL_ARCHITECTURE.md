# BULGARIUM — Technical Architecture & Engine Evaluation

**Version:** 1.0

---

## 1. Web-Game Engine Evaluation

Per Section 2 of the Master Specification, we evaluated the candidate browser game technologies using the installed `awesome-gamedev-agent-skills` (`router`, `phaser-core`, `pixijs-rendering`, `game-ui-ux`, `game-feel`, `audio-design`):

| Criterion | PixiJS v8 + React 19 | Phaser 4 | Pure SVG / HTML5 Canvas | Three.js (3D) |
|-----------|----------------------|----------|-------------------------|---------------|
| **Rendering Quality (Illustrated 2D Map)** | **Excellent** — WebGL2/WebGPU 2D scene graph, crisp vector/texture compositing, custom filters, particles | Very good — WebGL2, heavier arcade-game assumptions | Poor at scale — DOM/SVG slows with particles & filters | Overkill — higher asset complexity, heavier mobile GPU |
| **Animation & VFX** | **Excellent** — smooth 60fps ticker, container transforms, particle bursts, trauma camera shake | Very good — built-in tweens | Limited — CSS/RAF jank under simultaneous overlays | Good but 3D overhead |
| **Desktop & Mobile Performance** | **Best** — lightweight bundle (~150KB gz), low battery/thermal footprint on mobile landscape | Good — larger runtime (~350KB gz), includes unused physics engines | Moderate — layout thrash on resize | Heavy on mobile browsers |
| **UI / Trivia / Admin Integration** | **Best** — React owns menus, responsive mobile-landscape keypad, forms, and Admin Dashboard; PixiJS owns the interactive map canvas | Friction — Phaser DOMElement or awkward React bridge | Easy UI, weak game canvas | Friction |
| **Multiplayer Integration** | **Clean** — Pure TypeScript game engine in `packages/shared`, server-authoritative WebSockets drive both React HUD and PixiJS map | Clean, but scene lifecycle adds indirection | Clean | Clean |
| **Maintainability & Scalability** | **High** — Strict separation: `shared` rules, `PixiMapRenderer` canvas, `React` UI shell | High for action games; excess boilerplate for board/trivia strategy | Low for rich animations | Moderate |

### Decision: **PixiJS v8 (`pixi.js`) + React 19 + Vite + TypeScript + Node.js/Fastify/WebSockets (`ws`) + PostgreSQL**

**Reasoning:**
BULGARIUM is a **2D illustrated board-strategy & trivia game** — it does not need Arcade/Matter physics or tilemap platformer loops (Phaser's primary strengths). **PixiJS v8** delivers hardware-accelerated WebGL/WebGPU 2D rendering, `Container` layer hierarchy, `isRenderGroup` static map optimization, pointer hit-testing on complex Bulgaria territory polygons, animated castles, attack arcs, and particle effects at 60 FPS on desktop and mobile. Pairing PixiJS v8 with **React 19** gives us rock-solid responsive mobile-landscape layouts, an accessible custom numerical keypad, 20 structured screens, and a full Admin Dashboard — while keeping 100% of game rules in a pure, engine-agnostic TypeScript package (`packages/shared`).

---

## 2. Monorepo Structure

```text
bulgarium/
├── package.json                  # npm workspaces root
├── docker-compose.yml            # Local PostgreSQL 16 + persistent volume
├── .env.example                  # Local dev configuration
├── packages/
│   └── shared/                   # Engine-agnostic TypeScript core
│       └── src/
│           ├── types/            # Match, Player, Territory, Question, WS Protocol, Admin types
│           ├── map/              # 15 Bulgarian territories (polygons, landmarks, adjacency graph)
│           ├── rules/            # Pure deterministic match state machine, scoring, Elo, XP/ranks
│           ├── ai/               # 4-tier deterministic Bulgarian medieval AI (Easy/Medium/Hard/Expert)
│           └── validation/       # Zod schemas for all client/server/admin payloads
├── apps/
│   ├── server/                   # Authoritative game server + REST API + WebSocket server
│   │   └── src/
│   │       ├── adapters/         # Supabase-ready interfaces (DatabaseAdapter, AuthAdapter, StorageAdapter)
│   │       │   ├── postgres/     # Local PostgreSQL implementation (pg Pool)
│   │       │   └── memory/       # Fast in-memory fallback for isolated unit tests
│   │       ├── db/               # SQL migrations runner & seed scripts
│   │       ├── game/             # RoomManager, MatchController, MatchmakingQueue, BotRunner
│   │       ├── routes/           # Auth, Profile, Leaderboard, Questions, Admin REST APIs
│   │       └── middleware/       # JWT/session auth, RBAC (admin), rate limiting, Zod validation
│   └── client/                   # Browser SPA + PWA (Vite + React 19 + PixiJS v8)
│       └── src/
│           ├── engine/           # PixiJS v8 MapRenderer, CastleSprites, VFX, CameraShake
│           ├── audio/            # Web Audio API medieval synthesizer + bus mixer (Master/Music/SFX)
│           ├── net/              # WebSocket client with auto-reconnect & REST client
│           ├── store/            # Event-driven client state store
│           ├── components/       # HUD, NumericalKeypad, QuestionPanel, CharacterPortrait, Heraldry
│           ├── screens/          # All 20 screens (Menus, Lobby, Game, Progression, Settings)
│           └── admin/            # Protected Admin Dashboard module (Questions, Players, Matches, Analytics)
├── data/
│   └── questions/                # 200 MC + 200 Numerical curated & verified Bulgarian questions (JSON)
└── docs / *.md                   # Full 11-document specification suite
```

---

## 3. Supabase-Ready Adapter Layer

All persistence and authentication go through strict TypeScript interfaces in `apps/server/src/adapters/interfaces.ts`:
- `IDatabaseAdapter` (queries, transactions, repositories for `users`, `questions`, `matches`, `leaderboard`, `achievements`, `game_config`)
- `IAuthAdapter` (register, login, verifySession, revokeSession, role check)
- `IRealtimeAdapter` (room broadcast abstraction; local `ws` now, swappable with Supabase Realtime / dedicated WS later)
- `IStorageAdapter` (local static/disk now, swappable with Supabase Storage later)

Local development uses **PostgreSQL 16 via Docker Compose** (`PostgresDatabaseAdapter` + `LocalAuthAdapter`), sharing identical SQL migrations, types, and constraints with Supabase Postgres.

---

## 4. Security Architecture

- **Server-Authoritative Match State:** Clients only send intents (`submit_answer`, `select_territory`, `select_attack_target`). Correct answers are stripped from all `question_started` payloads before transmission.
- **Duplicate Submission Guard:** Per-round `Set<playerId>` rejects duplicate answers atomically.
- **Authentication & RBAC:** Password hashing via `scrypt` (Node built-in `crypto`), signed HTTP-only/bearer session tokens, `role` column (`player` | `moderator` | `admin`) enforced on all `/api/admin/*` routes.
- **Input Validation & Rate Limiting:** Zod schema validation on every REST and WS payload; per-IP and per-user sliding-window rate limiter on auth, answers, and admin endpoints.
