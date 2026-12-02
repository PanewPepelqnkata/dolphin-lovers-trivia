# BULGARIUM — Phased Implementation Plan

**Version:** 1.0

| Phase | Scope | Key Deliverables | Verification Gate |
|-------|-------|------------------|-------------------|
| **Phase 0** | Research & Planning | Installed GameDev skills, engine evaluation, all 11 spec documents | Docs complete & consistent |
| **Phase 1** | Visual Prototype | Monorepo scaffold, PixiJS v8 illustrated Bulgaria map (15 territories), medieval characters, Main Menu, MC & Numerical panels, Custom Numerical Keypad | `tsc --noEmit`, Vite build, browser visual check |
| **Phase 2** | Core Gameplay | Pure TypeScript match engine (`packages/shared`): expansion, adjacency, battle duels, numerical tiebreakers, opponent bonuses, victory conditions, playable local match | Unit tests on rules, scoring, adjacency, bonuses |
| **Phase 3** | Multiplayer & AI | Fastify + `ws` authoritative server, matchmaking queue, private rooms + invite codes, reconnection, 4-tier Bulgarian medieval AI bots (2–4 players) | Integration tests: multi-client WS match + reconnect + AI simulation |
| **Phase 4** | Database & 400 Questions | Docker Compose PostgreSQL 16, SQL migrations, Supabase-ready adapters, 200 MC + 200 Numerical verified Bulgarian questions, seed & reset scripts | Schema validation, 400-question integrity test (0 duplicates, valid sources/tolerances) |
| **Phase 5** | Player Progression | Auth (register/login/sessions), XP, levels, 7 medieval ranks, achievements, daily challenges, character/outfit/banner/shield customization, Elo, leaderboards, match history | Progression & Elo unit/API tests |
| **Phase 6** | Admin Dashboard | Protected `/admin` UI + `/api/admin/*`: question CRUD + verification workflow + import/export + reports, player management, match inspector, live config editor, analytics | RBAC security tests + admin CRUD integration tests |
| **Phase 7** | Polish & Audio | Original Web Audio medieval music & SFX mixer (Master/Music/SFX/Mute), capture/siege/victory animations, mobile-landscape layout verification, PWA manifest | Browser desktop + mobile-landscape visual & audio checks |
| **Phase 8** | Testing & Release Prep | Full unit, integration, multiplayer, balance simulation, security, and headless browser E2E test suite | All automated tests green, zero console/page errors |
