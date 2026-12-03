# BULGARIUM — Test & Verification Plan

**Version:** 1.0

---

## 1. Automated Test Layers (Vitest + Playwright)

### 1.1 Unit Tests (`packages/shared`)
- **Map Graph Integrity:** All 15 territories have valid non-empty polygons, symmetric adjacency (`A -> B` implies `B -> A`), connected graph, and valid starting castles for 2, 3, and 4 players.
- **Trivia & Numerical Scoring:** Exact, close, moderate, out-of-range tiers; speed bonuses; tiebreaker distance and elapsed-time ordering.
- **Core Match State Machine:** Expansion claims, adjacency enforcement, battle resolution, castle siege HP, castle fall territory transfer, opponent bonus charges & cap, victory conditions.
- **Progression & Elo:** Pairwise multi-player Elo conservation/updates, XP curve, all 7 medieval ranks, achievement unlocks.
- **AI Decision Engine:** All 4 tiers produce valid legal moves, respect fairness (no answer peeking), and Expert outperforms Easy over 50 simulated matches.

### 1.2 Question Database Integrity Tests
- Exactly 200 `multiple_choice` + 200 `numerical` verified Bulgarian questions.
- Zero duplicate prompts or external codes; all 11 categories covered; all MC questions have 4 distinct options and valid `0..3` index; all numerical questions have finite numbers, monotonic tolerances (`exact <= close <= moderate`), non-empty explanation, and valid source title + URL.

### 1.3 Server, Database & Security Integration Tests (`apps/server`)
- Auth: register, login, duplicate email rejection, invalid password rejection, session expiry, suspended account lockout.
- RBAC: non-admin receives `403` on `/api/admin/*`; admin succeeds on question CRUD, verification transitions, player suspend/restore, config update, analytics.
- Multiplayer WebSocket: 2-client private room creation/join, simultaneous answering, server strips correct answers from `match:question`, duplicate answer rejected, disconnect + reconnect restores full match state.

### 1.4 Browser visual verification

1. Start the local server with an isolated memory database and the normal Vite client. Use an owned Chromium tab and test accounts; do not modify browser application state to stage screenshots.
2. Capture the court at 1920×1080, 1600×900, 1366×768, 1280×720 and 844×390. Capture login, registration, profile, heroes, customization, leaderboards, achievements, history, settings, campaign selection, matchmaking, invite entry, lobby, and the protected archive.
3. Play a live Quick private match with two authenticated connections. Confirm the lobby ready signal propagates, select a starting castle on the atlas, expand, and play a territorial tiebreaker. In a castle assault, hit one tower, miss the next question, then attack that castle again. Verify the tower count did not reset, the third hit eliminates the defender, the territory colors transfer, and the server's winner appears in the final folio.
   During castle selection, verify both clients see each confirmed starting territory outlined in its owner's color and named beside that ruler in the turn tracker. Verify the final pick remains marked when expansion begins.
   Also capture the neutral board and a Classic game with four registered castles. Check that regular territories have no flags, and that a conquered castle disappears rather than taking the victor's flag.
4. At 844×390, check the horizontal roster, the numeric-key controls (minimum 44px keys), clear and backspace, and the absence of a native input. Verify image and font loads, modal access, and the lack of console errors while stepping through screens.
5. Compare actual captures under `artifacts/visual-refinement/` at native size and in the contact sheets. Inspect clear borders, the prominence of each castle, the ownership washes, countryside spacing, and distinct hover, selected and attack states. Enable OS reduced motion and verify that the atlas holds still between interactions.

`tests/visual-assets.test.ts` checks WebP decoding, dimensions, alpha and the delivery budget. `tests/atlas-landscape.test.ts` covers countryside plot placement in both modes. `tests/hud-ownership.test.ts` covers the atlas castle markers before selection and after elimination. `tests/results-presentation.test.ts` guards the winner/score distinction.
