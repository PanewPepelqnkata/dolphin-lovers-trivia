import { describe, expect, it } from 'vitest';
import {
  BULGARIA_GEO_FEATURES,
  CLASSIC_TERRITORIES,
  MatchEngine,
  QUICK_TERRITORIES,
  areNeighbors,
  computeLevelFromXp,
  computeMultiplayerElo,
  computeRankTitle,
  createSeededRng,
  decideBotAnswer,
  decideBotAttackTarget,
  decideBotCastleSelection,
  decideBotExpansionTerritory,
  evaluateNumericalAnswer,
  getTerritoryMapForMode,
  isConfusableCodeMatch,
  roomCodeCandidates,
  resolveNumericalTiebreakerWinner,
  type QuestionRecord,
} from '../packages/shared/src/index.js';

function makeDeterministicQuestions(count = 60): QuestionRecord[] {
  const qs: QuestionRecord[] = [];
  for (let i = 0; i < count; i++) {
    qs.push({
      id: `mc-${i}`,
      externalCode: `T-MC-${i}`,
      type: 'multiple_choice',
      language: 'bg',
      category: 'Българска история',
      difficulty: 'easy',
      prompt: `Исторически въпрос ${i}?`,
      options: ['Верен отговор', 'Грешен 1', 'Грешен 2', 'Грешен 3'],
      correctOptionIndex: 0,
      explanation: 'Тестово обяснение.',
      sourceTitle: 'БАН',
      sourceUrl: 'https://www.bas.bg',
      verificationStatus: 'published',
    });
    qs.push({
      id: `num-${i}`,
      externalCode: `T-NUM-${i}`,
      type: 'numerical',
      language: 'bg',
      category: 'Българска география',
      difficulty: 'medium',
      prompt: `През коя година е роден Васил Левски (${i})?`,
      correctValue: 1837,
      toleranceExact: 0,
      toleranceClose: 3,
      toleranceModerate: 10,
      unit: 'г.',
      explanation: '1837 г.',
      sourceTitle: 'НМ Васил Левски',
      sourceUrl: 'https://vlevskimuseum-bg.org',
      verificationStatus: 'published',
    });
  }
  return qs;
}

function makeEngine(mode: 'quick' | 'classic' = 'quick', playerCount = 2, seed = 42, durationMinutes?: number): MatchEngine {
  const players = Array.from({ length: playerCount }, (_, idx) => ({
    id: `p${idx + 1}`,
    userId: `u${idx + 1}`,
    displayName: `Владетел ${idx + 1}`,
    isBot: false,
    characterId: 'tsar_kaloyan',
    outfitId: 'royal_crimson',
    bannerId: 'lion_standard',
    shieldId: 'heater_gold',
    colorSlot: idx as 0 | 1 | 2 | 3,
    connected: true,
  }));

  return new MatchEngine({
    matchId: `test-${mode}-${seed}`,
    mode,
    queueType: durationMinutes === undefined ? 'casual' : 'private',
    durationMinutes,
    players,
    questions: makeDeterministicQuestions(),
    seed,
  });
}

/** Helper to fast-forward a 2p Quick match to WAR with known adjacent territories */
function setupWarMatch(seed = 42): { engine: MatchEngine; pA: string; pB: string } {
  const engine = makeEngine('quick', 2, seed);
  engine.startMatch(1000);
  engine.beginCastleSelection(2000);

  const pA = engine.turnOrder[0];
  const pB = engine.turnOrder[1];

  // pA takes severozapad, pB takes strandzha_burgas
  expect(engine.selectStartingCastle(pA, 'severozapad', 3000).ok).toBe(true);
  expect(engine.selectStartingCastle(pB, 'strandzha_burgas', 4000).ok).toBe(true);
  expect(engine.state).toBe('EXPANSION');

  // Claim all remaining 9 territories deterministically (normal MC rounds + numerical scarcity round when unclaimed < players)
  let now = 5000;
  let guard = 0;
  while (engine.state === 'EXPANSION' && guard < 80) {
    guard++;
    if (engine.activeQuestion) {
      const req = engine.getRequiredAnswerPlayerIds();
      let lastAll = false;
      for (let i = 0; i < req.length; i++) {
        if (engine.activeQuestion.record.type === 'numerical') {
          const correctVal = engine.activeQuestion.record.correctValue!;
          lastAll = engine.submitAnswer(req[i], { numericValue: correctVal + i }, now + 500 + i * 100).allSubmitted;
        } else {
          const correctIdx = engine.activeQuestion.shuffledCorrectIndex!;
          lastAll = engine.submitAnswer(req[i], { optionIndex: correctIdx }, now + 500 + i * 100).allSubmitted;
        }
      }
      expect(lastAll).toBe(true);
      engine.resolveActiveQuestion(now + 1200);
      engine.advanceAfterResolution();
    } else {
      const active = engine.activePlayerId!;
      const legal = engine.getLegalExpansionTargets(active);
      expect(legal.length).toBeGreaterThan(0);
      expect(engine.selectExpansionTerritory(active, legal[0], now).ok).toBe(true);
    }
    now += 2000;
  }
  expect(engine.state).toBe('WAR');
  return { engine, pA, pB };
}

describe('1. Authentic Bulgaria GeoJSON Map Integrity (Quick 11 & Classic 18)', () => {
  it('has real outline, Danube, rivers, landmarks, and gap-free connected Quick (11) & Classic (18) graphs', () => {
    expect(BULGARIA_GEO_FEATURES.outline.length).toBeGreaterThan(100);
    expect(BULGARIA_GEO_FEATURES.danubeRiver.length).toBeGreaterThanOrEqual(6);
    expect(BULGARIA_GEO_FEATURES.landmarks.length).toBeGreaterThanOrEqual(8);
    expect(QUICK_TERRITORIES.length).toBe(11);
    expect(CLASSIC_TERRITORIES.length).toBe(18);

    for (const mode of ['quick', 'classic'] as const) {
      const list = mode === 'quick' ? QUICK_TERRITORIES : CLASSIC_TERRITORIES;
      const map = getTerritoryMapForMode(mode);
      for (const t of list) {
        expect(t.polygon.length).toBeGreaterThanOrEqual(20);
        expect(t.neighbors.length).toBeGreaterThanOrEqual(1);
        for (const n of t.neighbors) {
          expect(map.has(n)).toBe(true);
          expect(areNeighbors(n, t.id, mode)).toBe(true);
        }
      }
      // Connected graph BFS check
      const visited = new Set([list[0].id]);
      const q = [list[0].id];
      while (q.length > 0) {
        const cur = q.shift()!;
        for (const n of map.get(cur)!.neighbors) {
          if (!visited.has(n)) {
            visited.add(n);
            q.push(n);
          }
        }
      }
      expect(visited.size).toBe(list.length);
    }
  });
});

describe('2. State Machine: Intro, Castle Selection & Expansion Rules', () => {
  it('ends a timed party at its deadline using the standings, not an unfinished turn', () => {
    const engine = makeEngine('quick', 3, 42, 5);
    engine.startMatch(1000);
    engine.beginCastleSelection(4000);
    const [first, second] = engine.turnOrder;
    engine.selectStartingCastle(first, 'severozapad', 4100);
    engine.players.find((player) => player.id === second)!.score = 1234;
    expect(engine.finishIfTimeExpired(300999)).toBe(false);
    expect(engine.finishIfTimeExpired(301000)).toBe(true);
    expect(engine.toPublicState()).toMatchObject({
      matchEndsAt: 301000, endedByTime: true, winnerId: second,
      state: 'MATCH_FINISHED', stepEndsAt: null, activePlayerId: null,
    });
    expect(engine.finishIfTimeExpired(301001)).toBe(false);
    const unlimited = makeEngine('quick', 2, 42, 0);
    unlimited.startMatch(1000);
    expect(unlimited.finishIfTimeExpired(3600000)).toBe(false);
  });

  it('skips a resigned ruler before castle placement and ends when one ruler remains', () => {
    const engine = makeEngine('quick', 3);
    engine.startMatch(1000);
    const [first, second, third] = engine.turnOrder;
    expect(engine.resign(first, 1100)).toBe(true);
    engine.beginCastleSelection(2000);
    expect(engine.activePlayerId).toBe(second);
    expect(engine.selectStartingCastle(second, 'severozapad', 2100).ok).toBe(true);
    expect(engine.activePlayerId).toBe(third);
    expect(engine.resign(second, 2200)).toBe(true);
    expect(engine.toPublicState()).toMatchObject({ state: 'MATCH_FINISHED', winnerId: third, stepEndsAt: null });
    expect(engine.territories.severozapad).toMatchObject({ ownerId: null, isCastle: false });
  });

  it('removes a resigned ruler from a shared question without cancelling the others’ picks', () => {
    const engine = makeEngine('quick', 3);
    engine.startMatch(1000);
    engine.beginCastleSelection(2000);
    const [first, second, third] = engine.turnOrder;
    engine.selectStartingCastle(first, 'severozapad', 2100);
    engine.selectStartingCastle(second, 'dobrudzha_varna', 2200);
    engine.selectStartingCastle(third, 'strandzha_burgas', 2300);
    const picks = new Map<string, string>();
    for (const id of engine.turnOrder) {
      const pick = engine.getLegalExpansionTargets(id)[0];
      picks.set(id, pick);
      expect(engine.selectExpansionTerritory(id, pick, 2400).ok).toBe(true);
    }
    const optionIndex = engine.activeQuestion!.shuffledCorrectIndex!;
    engine.submitAnswer(first, { optionIndex }, 2500);
    expect(engine.resign(first, 2600)).toBe(true);
    expect(engine.getRequiredAnswerPlayerIds()).toEqual([second, third]);
    engine.submitAnswer(second, { optionIndex }, 2700);
    expect(engine.submitAnswer(third, { optionIndex }, 2800).allSubmitted).toBe(true);
    engine.resolveActiveQuestion(2900);
    expect(engine.territories[picks.get(first)!].ownerId).toBeNull();
    expect(engine.territories[picks.get(third)!].ownerId).toBe(third);
  });

  it('starts in MATCH_INTRO with no questions, transitions to CASTLE_SELECTION without questions, rejects duplicate castle', () => {
    const engine = makeEngine('quick', 2, 7);
    engine.startMatch(1000);
    expect(engine.state).toBe('MATCH_INTRO');
    expect(engine.toPublicState().currentQuestion).toBeNull();

    engine.beginCastleSelection(2000);
    expect(engine.state).toBe('CASTLE_SELECTION');
    expect(engine.toPublicState().currentQuestion).toBeNull();

    const first = engine.turnOrder[0];
    const second = engine.turnOrder[1];

    // Wrong player cannot select
    expect(engine.selectStartingCastle(second, 'sredets', 2500).ok).toBe(false);
    // First player picks sredets (no question triggered)
    expect(engine.selectStartingCastle(first, 'sredets', 2600).ok).toBe(true);
    expect(engine.toPublicState().currentQuestion).toBeNull();

    // Second player cannot pick same territory
    expect(engine.selectStartingCastle(second, 'sredets', 2700).ok).toBe(false);
    expect(engine.selectStartingCastle(second, 'dobrudzha_varna', 2800).ok).toBe(true);

    // Automatically transitions to EXPANSION with no question until territory is picked
    expect(engine.state).toBe('EXPANSION');
    expect(engine.toPublicState().currentQuestion).toBeNull();
  });

  it('enforces expansion eligibility: rejects disconnected or enemy territories, leaves territory unclaimed on wrong answer', () => {
    const engine = makeEngine('quick', 2, 11);
    engine.startMatch(1000);
    engine.beginCastleSelection(2000);
    const p1 = engine.turnOrder[0];
    const p2 = engine.turnOrder[1];

    engine.selectStartingCastle(p1, 'severozapad', 2100);
    engine.selectStartingCastle(p2, 'strandzha_burgas', 2200);

    // Disconnected territory MUST be rejected
    expect(engine.selectExpansionTerritory(p1, 'dobrudzha_varna', 3000).ok).toBe(false);
    // Enemy territory MUST be rejected
    expect(engine.selectExpansionTerritory(p1, 'strandzha_burgas', 3000).ok).toBe(false);

    // Adjacent unclaimed territory succeeds; question waits until all eligible players pick
    const legal1 = engine.getLegalExpansionTargets(p1);
    expect(legal1).toContain('sredets');
    expect(engine.selectExpansionTerritory(p1, 'sredets', 3000).ok).toBe(true);
    expect(engine.toPublicState().currentQuestion).toBeNull();
    expect(engine.activePlayerId).toBe(p2);

    // p2 picks an adjacent unclaimed territory -> shared question appears for BOTH players
    const legal2 = engine.getLegalExpansionTargets(p2);
    expect(legal2.length).toBeGreaterThan(0);
    const p2Pick = legal2[0];
    expect(engine.selectExpansionTerritory(p2, p2Pick, 3500).ok).toBe(true);
    expect(engine.toPublicState().currentQuestion).toBeTruthy();
    expect(engine.getRequiredAnswerPlayerIds().sort()).toEqual([p1, p2].sort());

    // p1 answers wrong, p2 answers right -> p1's territory stays unclaimed, p2 claims theirs
    const rightIdx = engine.activeQuestion!.shuffledCorrectIndex!;
    const wrongIdx = (rightIdx + 1) % 4;
    expect(engine.submitAnswer(p1, { optionIndex: wrongIdx }, 4500).allSubmitted).toBe(false);
    expect(engine.submitAnswer(p2, { optionIndex: rightIdx }, 4600).allSubmitted).toBe(true);
    const resolvedMc = engine.resolveActiveQuestion(4700);
    expect(resolvedMc?.questionType).toBe('multiple_choice');
    expect(engine.stepEndsAt).toBe(4700 + 6000);
    expect(engine.territories['sredets'].ownerId).toBeNull();
    expect(engine.territories[p2Pick].ownerId).toBe(p2);
    expect(engine.territories[p2Pick].value).toBe(200);
    engine.advanceAfterResolution();
  });

  it('lets a landlocked kingdom pick any free territory when no neighbor is available', () => {
    const engine = makeEngine('quick', 2, 7);
    engine.startMatch(1000);
    engine.beginCastleSelection(2000);
    const [p1, p2] = engine.turnOrder;
    engine.selectStartingCastle(p1, 'severozapad', 2100);
    engine.selectStartingCastle(p2, 'strandzha_burgas', 2200);

    const map = getTerritoryMapForMode('quick');
    // Every border of p1's kingdom is claimed -> no adjacent free territory.
    for (const neighbor of map.get('severozapad')?.neighbors ?? []) {
      if (engine.territories[neighbor].ownerId === null) {
        engine.territories[neighbor].ownerId = 'blocker';
      }
    }

    const legal = engine.getLegalExpansionTargets(p1);
    expect(legal.length).toBeGreaterThan(0);
    expect(legal.every((id) => engine.territories[id].ownerId === null)).toBe(true);
    expect(engine.selectExpansionTerritory(p1, legal[0], 3000).ok).toBe(true);
  });

  it('triggers a numerical contest for all players when unclaimed territories < active players (e.g. 3 players, 2 territories) and ranks by closeness then speed', () => {
    const engine = makeEngine('quick', 3, 33);
    engine.startMatch(1000);
    engine.beginCastleSelection(2000);
    const [p1, p2, p3] = engine.turnOrder;
    engine.selectStartingCastle(p1, 'severozapad', 2100);
    engine.selectStartingCastle(p2, 'dobrudzha_varna', 2200);
    engine.selectStartingCastle(p3, 'strandzha_burgas', 2300);

    // Quick has 11 territories -> 3 castles placed -> 8 unclaimed.
    // 2 full rounds of 3 claims -> 6 claimed -> 2 unclaimed left for 3 players -> numerical scarcity!
    let now = 3000;
    let guard = 0;
    while (engine.state === 'EXPANSION' && !engine.toPublicState().expansionScarcityContest && guard < 40) {
      guard++;
      if (engine.activeQuestion) {
        const rightIdx = engine.activeQuestion.shuffledCorrectIndex!;
        for (const pid of engine.getRequiredAnswerPlayerIds()) {
          engine.submitAnswer(pid, { optionIndex: rightIdx }, now + 500);
        }
        const banner = engine.resolveActiveQuestion(now + 600)!;
        expect(banner.options?.length).toBe(4);
        engine.advanceAfterResolution();
      } else {
        const active = engine.activePlayerId!;
        const legal = engine.getLegalExpansionTargets(active);
        engine.selectExpansionTerritory(active, legal[0], now);
      }
      now += 1000;
    }

    // Now exactly 2 unclaimed territories remain for 3 players -> numerical question starts for everyone
    const pub = engine.toPublicState();
    expect(pub.expansionScarcityContest).toBe(true);
    expect(pub.currentQuestion?.type).toBe('numerical');
    expect(engine.getRequiredAnswerPlayerIds().sort()).toEqual([p1, p2, p3].sort());

    const exact = engine.activeQuestion!.record.correctValue!;
    // p2 answers exact at +600ms, p3 answers exact at +400ms (faster -> #1!), p1 is off by 50
    engine.submitAnswer(p1, { numericValue: exact + 50 }, now + 300);
    engine.submitAnswer(p3, { numericValue: exact }, now + 400);
    engine.submitAnswer(p2, { numericValue: exact }, now + 600);
    const res = engine.resolveActiveQuestion(now + 1000)!;
    expect(res.questionType).toBe('numerical');
    expect(engine.stepEndsAt).toBe(now + 1000 + 8000);
    expect(res.winnerPlayerId).toBe(p3);
    engine.advanceAfterResolution();

    // p3 picks first, then p2 picks the second remaining territory -> transitions to WAR
    expect(engine.activePlayerId).toBe(p3);
    const p3Legal = engine.getLegalExpansionTargets(p3);
    expect(engine.selectExpansionTerritory(p3, p3Legal[0], now + 1500).ok).toBe(true);
    expect(engine.activePlayerId).toBe(p2);
    const p2Legal = engine.getLegalExpansionTargets(p2);
    expect(engine.selectExpansionTerritory(p2, p2Legal[0], now + 2000).ok).toBe(true);
    expect(engine.state).toBe('WAR');
  });
});

describe('3. Combat Scoring, Defender Both-Wrong Bonus, Tiebreaker & One-Time Doubling', () => {
  it('awards defender defensive bonus when both players answer incorrectly', () => {
    const { engine } = setupWarMatch(42);
    const att = engine.activePlayerId!;
    const targetPair = engine.getLegalAttackTargets(att).find((p) => !p.isCastle)!;
    const def = engine.territories[targetPair.targetTerritoryId].ownerId!;
    const defScoreBefore = engine.players.find((p) => p.id === def)!.score;

    expect(engine.selectAttackTarget(att, targetPair.targetTerritoryId, targetPair.fromTerritoryId, 50000).ok).toBe(true);
    expect(engine.state).toBe('TERRITORY_COMBAT');

    const wrongIdx = (engine.activeQuestion!.shuffledCorrectIndex! + 1) % 4;
    engine.submitAnswer(att, { optionIndex: wrongIdx }, 51000);
    engine.submitAnswer(def, { optionIndex: wrongIdx }, 51500);
    const res = engine.resolveActiveQuestion(51600)!;

    expect(engine.territories[targetPair.targetTerritoryId].ownerId).toBe(def);
    expect(engine.players.find((p) => p.id === def)!.score).toBe(
      defScoreBefore + engine.rules.bothWrongDefenderBonus
    );
    expect(res.evaluations.find((e) => e.playerId === def)!.defensiveBonusPoints).toBe(
      engine.rules.bothWrongDefenderBonus
    );
  });

  it('doubles territory value ONLY on its first war conquest and never again', () => {
    const { engine } = setupWarMatch(42);
    const att1 = engine.activePlayerId!;
    const pair1 = engine.getLegalAttackTargets(att1).find((p) => !p.isCastle)!;
    const tid = pair1.targetTerritoryId;
    const def1 = engine.territories[tid].ownerId!;
    expect(engine.territories[tid].baseValue).toBe(200);
    expect(engine.territories[tid].conquestBonusApplied).toBe(false);
    expect(engine.territories[tid].value).toBe(200);

    // First war capture by att1 → value upgrades from 200 to 400
    engine.selectAttackTarget(att1, tid, pair1.fromTerritoryId, 60000);
    const right1 = engine.activeQuestion!.shuffledCorrectIndex!;
    const wrong1 = (right1 + 1) % 4;
    engine.submitAnswer(att1, { optionIndex: right1 }, 61000);
    engine.submitAnswer(def1, { optionIndex: wrong1 }, 61500);
    engine.resolveActiveQuestion(61600);
    expect(engine.territories[tid].ownerId).toBe(att1);
    expect(engine.territories[tid].conquestBonusApplied).toBe(true);
    expect(engine.territories[tid].value).toBe(400);
    engine.advanceAfterResolution();

    // Second war capture of the SAME territory back by def1 → value stays baseVal * 2 (NOT 4x)
    expect(engine.activePlayerId).toBe(def1);
    const pair2 = engine.getLegalAttackTargets(def1).find((p) => p.targetTerritoryId === tid)!;
    engine.selectAttackTarget(def1, tid, pair2.fromTerritoryId, 70000);
    const right2 = engine.activeQuestion!.shuffledCorrectIndex!;
    const wrong2 = (right2 + 1) % 4;
    engine.submitAnswer(def1, { optionIndex: right2 }, 71000);
    engine.submitAnswer(att1, { optionIndex: wrong2 }, 71500);
    engine.resolveActiveQuestion(71600);
    expect(engine.territories[tid].ownerId).toBe(def1);
    expect(engine.territories[tid].value).toBe(400);
  });

  it('triggers NUMERICAL_TIEBREAKER when both answer MC correctly, and breaks equal distance by earlier server timestamp', () => {
    const q = makeDeterministicQuestions(2).find((x) => x.type === 'numerical')!;
    // Correct = 1837. Attacker = 1834 (diff 3, ts 1000), Defender = 1840 (diff 3, ts 1200) -> Attacker wins
    const attEv = evaluateNumericalAnswer('att', q, { playerId: 'att', numericValue: 1834, submittedAt: 1000, elapsedMs: 1000 }, 10000);
    const defEv = evaluateNumericalAnswer('def', q, { playerId: 'def', numericValue: 1840, submittedAt: 1200, elapsedMs: 1200 }, 10000);
    expect(attEv.distance).toBe(3);
    expect(defEv.distance).toBe(3);
    expect(resolveNumericalTiebreakerWinner(attEv, defEv)).toBe('attacker');

    // Identical number (1837) submitted earlier by defender -> Defender wins
    const attExact = evaluateNumericalAnswer('att', q, { playerId: 'att', numericValue: 1837, submittedAt: 2500, elapsedMs: 2500 }, 10000);
    const defExact = evaluateNumericalAnswer('def', q, { playerId: 'def', numericValue: 1837, submittedAt: 2100, elapsedMs: 2100 }, 10000);
    expect(resolveNumericalTiebreakerWinner(attExact, defExact)).toBe('defender');

    // End-to-end tiebreaker inside MatchEngine
    const { engine } = setupWarMatch(42);
    const att = engine.activePlayerId!;
    const pair = engine.getLegalAttackTargets(att).find((p) => !p.isCastle)!;
    const def = engine.territories[pair.targetTerritoryId].ownerId!;

    engine.selectAttackTarget(att, pair.targetTerritoryId, pair.fromTerritoryId, 80000);
    const right = engine.activeQuestion!.shuffledCorrectIndex!;
    engine.submitAnswer(att, { optionIndex: right }, 81000);
    engine.submitAnswer(def, { optionIndex: right }, 81200);
    engine.resolveActiveQuestion(81300);

    expect(engine.state).toBe('NUMERICAL_TIEBREAKER');
    const correctVal = engine.activeQuestion!.record.correctValue!;
    // Equal distance (+/- 2), defender submitted earlier -> defender keeps territory
    engine.submitAnswer(def, { numericValue: correctVal + 2 }, 82000);
    engine.submitAnswer(att, { numericValue: correctVal - 2 }, 82400);
    engine.resolveActiveQuestion(82500);
    expect(engine.territories[pair.targetTerritoryId].ownerId).toBe(def);
  });
});

describe('4. Castle towers, elimination, and untimed matches', () => {
  it('destroys one tower per correct attacker answer and keeps damage across failed assaults', () => {
    const engine = makeEngine('quick', 2, 99);
    engine.startMatch(1000);
    engine.beginCastleSelection(2000);
    const p1 = engine.turnOrder[0];
    const p2 = engine.turnOrder[1];

    // Place adjacent castles: severozapad & sredets
    engine.selectStartingCastle(p1, 'severozapad', 2100);
    engine.selectStartingCastle(p2, 'sredets', 2200);

    // Finish expansion (normal MC rounds + numerical scarcity round)
    let now = 3000;
    while (engine.state === 'EXPANSION') {
      if (engine.activeQuestion) {
        const req = engine.getRequiredAnswerPlayerIds();
        for (let i = 0; i < req.length; i++) {
          if (engine.activeQuestion.record.type === 'numerical') {
            engine.submitAnswer(req[i], { numericValue: engine.activeQuestion.record.correctValue! + i }, now + 500 + i * 50);
          } else {
            engine.submitAnswer(req[i], { optionIndex: engine.activeQuestion.shuffledCorrectIndex! }, now + 500 + i * 50);
          }
        }
        engine.resolveActiveQuestion(now + 600);
        engine.advanceAfterResolution();
      } else {
        const a = engine.activePlayerId!;
        const legal = engine.getLegalExpansionTargets(a);
        engine.selectExpansionTerritory(a, legal[0], now);
      }
      now += 1000;
    }
    expect(engine.state).toBe('WAR');

    const att = engine.activePlayerId!;
    const def = att === p1 ? p2 : p1;
    const defCastleId = engine.players.find((p) => p.id === def)!.castleTerritoryId!;

    expect(engine.toPublicState().territories[defCastleId].castleTowers).toBe(3);
    expect(engine.selectAttackTarget(att, defCastleId, undefined, now).ok).toBe(true);
    expect(engine.state).toBe('CASTLE_ASSAULT');

    // Both answer correctly: the attack still destroys one tower, without a tiebreaker.
    let right = engine.activeQuestion!.shuffledCorrectIndex!;
    engine.submitAnswer(att, { optionIndex: right }, now + 500);
    engine.submitAnswer(def, { optionIndex: right }, now + 600);
    engine.resolveActiveQuestion(now + 700);
    expect(engine.toPublicState().territories[defCastleId]).toMatchObject({ castleTowers: 2, ownerId: def });
    engine.advanceAfterResolution();
    expect(engine.state).toBe('CASTLE_ASSAULT');
    expect(engine.activeQuestion?.record.type).toBe('multiple_choice');

    // A wrong answer ends the assault without restoring the fallen tower.
    right = engine.activeQuestion!.shuffledCorrectIndex!;
    engine.submitAnswer(att, { optionIndex: (right + 1) % 4 }, now + 1500);
    engine.submitAnswer(def, { optionIndex: right }, now + 1600);
    engine.resolveActiveQuestion(now + 1700);
    expect(engine.players.find((p) => p.id === def)!.eliminated).toBe(false);
    engine.advanceAfterResolution();
    expect(engine.state).toBe('WAR');
    expect(engine.activePlayerId).toBe(def);
    expect(engine.toPublicState().territories[defCastleId].castleTowers).toBe(2);

    // Even after 20+ minutes of game time, there is NO automatic match timeout!
    now += 25 * 60 * 1000;
    expect(engine.state).toBe('WAR');

    const attCastleId = engine.players.find((p) => p.id === att)!.castleTerritoryId!;
    expect(engine.selectAttackTarget(def, attCastleId, undefined, now).ok).toBe(true);
    engine.resolveActiveQuestion(now + 10_000); // attacker times out
    engine.advanceAfterResolution();
    expect(engine.activePlayerId).toBe(att);
    expect(engine.toPublicState().territories[attCastleId].castleTowers).toBe(3);
    expect(engine.selectAttackTarget(att, defCastleId, undefined, now + 11_000).ok).toBe(true);
    expect(engine.toPublicState().territories[defCastleId].castleTowers).toBe(2);

    for (const remaining of [1, 0]) {
      const question = engine.activeQuestion!;
      expect(engine.submitAnswer(att, { optionIndex: question.shuffledCorrectIndex! }, question.startedAt + 500).accepted).toBe(true);
      engine.resolveActiveQuestion(question.startedAt + question.timerMs);
      expect(engine.toPublicState().territories[defCastleId].castleTowers).toBe(remaining);
      expect(engine.players.find((p) => p.id === def)!.eliminated).toBe(remaining === 0);
      engine.advanceAfterResolution();
    }

    expect(engine.toPublicState().territories[defCastleId]).toMatchObject({ isCastle: false, ownerId: att });
    expect(engine.countOwnedTerritories(def)).toBe(0);
    expect(engine.countOwnedTerritories(att)).toBe(11);
    expect(engine.state).toBe('MATCH_FINISHED');
    expect(engine.winnerId).toBe(att);
  });

  it('simulates a full 3-player AI match from MATCH_INTRO through CASTLE_SELECTION, EXPANSION, WAR to MATCH_FINISHED', () => {
    const engine = makeEngine('quick', 3, 2026);
    const rng = createSeededRng(777);
    engine.startMatch(1000);
    engine.beginCastleSelection(2000);

    let now = 3000;
    let steps = 0;
    while (engine.state !== 'MATCH_FINISHED' && steps < 600) {
      steps++;
      now += 1000;
      if (engine.awaitingResolutionAck) {
        engine.advanceAfterResolution();
        continue;
      }
      if (engine.activeQuestion) {
        for (const pid of engine.getRequiredAnswerPlayerIds()) {
          const diff = pid === 'p1' ? 'expert' : 'easy';
          const dec = decideBotAnswer(diff, engine.activeQuestion, rng);
          engine.submitAnswer(pid, { optionIndex: dec.optionIndex, numericValue: dec.numericValue }, now + dec.delayMs);
        }
        engine.resolveActiveQuestion(now + 5000);
        continue;
      }
      const active = engine.activePlayerId!;
      if (engine.state === 'CASTLE_SELECTION') {
        const pick = decideBotCastleSelection('hard', engine.mode, engine.getLegalCastleSelections(), engine.territories, rng);
        engine.selectStartingCastle(active, pick, now);
      } else if (engine.state === 'EXPANSION') {
        const pick = decideBotExpansionTerritory('hard', engine.mode, engine.getLegalExpansionTargets(active), engine.territories, rng);
        engine.selectExpansionTerritory(active, pick, now);
      } else if (engine.state === 'WAR') {
        const pair = decideBotAttackTarget('expert', engine.getLegalAttackTargets(active), engine.territories, engine.players, rng);
        engine.selectAttackTarget(active, pair.targetTerritoryId, pair.fromTerritoryId, now);
      }
    }

    expect(engine.state).toBe('MATCH_FINISHED');
    expect(engine.winnerId).toBeTruthy();
    expect(engine.players.filter((p) => !p.eliminated).length).toBe(1);
  });

  it('computes Elo and medieval ranks correctly', () => {
    expect(computeLevelFromXp(0)).toBe(1);
    expect(computeRankTitle(1)).toBe('Селянин');
    expect(computeRankTitle(16)).toBe('Крал');
    const next = computeMultiplayerElo([
      { id: 'a', elo: 1200, placement: 1, gamesPlayed: 5 },
      { id: 'b', elo: 1200, placement: 2, gamesPlayed: 5 },
      { id: 'c', elo: 1200, placement: 3, gamesPlayed: 5 },
    ]);
    expect(next.a).toBeGreaterThan(1200);
    expect(next.b).toBe(1200);
    expect(next.c).toBeLessThan(1200);
  });
});

describe('Room codes', () => {
  it('tolerates one confusable character for legacy codes', () => {
    expect(isConfusableCodeMatch('G4VLXQ', 'J4VLXQ')).toBe(true);
    expect(isConfusableCodeMatch('J4VLXQ', 'G4VLXQ')).toBe(true);
    expect(isConfusableCodeMatch('5ABCDE', 'SABCDE')).toBe(true);
    expect(isConfusableCodeMatch('ABCDEF', 'ABCDEF')).toBe(false);
    expect(isConfusableCodeMatch('G4VLXQ', 'J4VLXW')).toBe(false);
  });

  it('resolves Latin codes, phonetic and visual Cyrillic layouts', () => {
    expect(roomCodeCandidates('HEDK85')).toContain('HEDK85');
    expect(roomCodeCandidates('hedk85')).toContain('HEDK85');
    expect(roomCodeCandidates(' HED-K85 ')).toContain('HEDK85');
    // Phonetic layout: Р is the R key, В is the W key.
    expect(roomCodeCandidates('РL54G2')).toContain('RL54G2');
    expect(roomCodeCandidates('RL54G2')).toContain('RL54G2');
    // Visual layout: В looks like B.
    expect(roomCodeCandidates('8ТF4РВ')).toContain('8TF4PB');
    // Ambiguous letters keep both readings so the server can match an existing room.
    const ambiguous = roomCodeCandidates('ВЕ');
    expect(ambiguous).toContain('WE');
    expect(ambiguous).toContain('BE');
  });
});
