import { describe, expect, it } from 'vitest';
import {
  MatchEngine,
  PLAYER_COLORS,
  buildPlayerTrackerEntries,
  getNextTurnPlayerId,
  getPhaseProgression,
  getTerritoryOwnerTheme,
  type QuestionRecord,
} from '../packages/shared/src/index.js';

import { playerCastleId } from '../apps/client/src/engine/atlasScene.js';
function makeQs(): QuestionRecord[] {
  const qs: QuestionRecord[] = [];
  for (let i = 0; i < 30; i++) {
    qs.push({
      id: `hud-mc-${i}`,
      externalCode: `HUD-MC-${i}`,
      type: 'multiple_choice',
      language: 'bg',
      category: 'Българска история',
      difficulty: 'easy',
      prompt: `Въпрос ${i}?`,
      options: ['Верен', 'Грешен 1', 'Грешен 2', 'Грешен 3'],
      correctOptionIndex: 0,
      explanation: 'Обяснение.',
      sourceTitle: 'БАН',
      sourceUrl: 'https://www.bas.bg',
      verificationStatus: 'published',
    });
    qs.push({
      id: `hud-num-${i}`,
      externalCode: `HUD-NUM-${i}`,
      type: 'numerical',
      language: 'bg',
      category: 'Българска география',
      difficulty: 'medium',
      prompt: `Число ${i}?`,
      correctValue: 1837,
      toleranceExact: 0,
      toleranceClose: 3,
      toleranceModerate: 10,
      unit: 'г.',
      explanation: '1837 г.',
      sourceTitle: 'БАН',
      sourceUrl: 'https://www.bas.bg',
      verificationStatus: 'published',
    });
  }
  return qs;
}

function makeThreePlayerEngine(seed = 123): MatchEngine {
  return new MatchEngine({
    matchId: 'hud-test-1',
    mode: 'quick',
    queueType: 'casual',
    questions: makeQs(),
    seed,
    players: [
      { id: 'p1', userId: 'u1', displayName: 'Цар Калоян', isBot: false, characterId: 'tsar_kaloyan', outfitId: 'royal_crimson', bannerId: 'lion_standard', shieldId: 'heater_gold', colorSlot: 0, connected: true },
      { id: 'p2', userId: 'u2', displayName: 'Болярка Милена', isBot: true, botDifficulty: 'medium', characterId: 'knyaginya_desislava', outfitId: 'emerald_brocade', bannerId: 'lion_standard', shieldId: 'heater_gold', colorSlot: 1, connected: true },
      { id: 'p3', userId: 'u3', displayName: 'Рицар Светослав', isBot: true, botDifficulty: 'medium', characterId: 'ritsar_boril', outfitId: 'midnight_velvet', bannerId: 'balkan_eagle', shieldId: 'tsarevets_kite', colorSlot: 2, connected: true },
    ],
  });
}

describe('Ownership Colors, Castle Ownership, Turn Tracker & Elimination Transfers', () => {
  it('defines the 4 distinct medieval player colors (Royal Blue, Forest Green, Garnet Red, Antique Gold)', () => {
    expect(PLAYER_COLORS.map((c) => c.id)).toEqual([
      'royal_blue',
      'forest_green',
      'garnet_red',
      'antique_gold',
    ]);
    expect(new Set(PLAYER_COLORS.map((c) => c.primary)).size).toBe(4);
    expect(new Set(PLAYER_COLORS.map((c) => c.emblem)).size).toBe(4);
  });

  it('tracks active (СЕГА), next (СЛЕДВА), castle ownership, and turn-order changes accurately', () => {
    const engine = makeThreePlayerEngine(55);
    engine.startMatch(1000);
    expect(getPhaseProgression(engine.state)[0].status).toBe('current');

    engine.beginCastleSelection(2000);
    const [first, second, third] = engine.turnOrder;

    // Initial castle selection turn: first = active (СЕГА), second = next (СЛЕДВА), third = waiting
    let entries = buildPlayerTrackerEntries(engine.toPublicState());
    expect(entries.find((e) => e.player.id === first)?.status).toBe('active');
    expect(entries.find((e) => e.player.id === first)?.statusLabelBg).toBe('СЕГА');
    expect(entries.find((e) => e.player.id === second)?.status).toBe('next');
    expect(entries.find((e) => e.player.id === second)?.statusLabelBg).toBe('СЛЕДВА');
    expect(entries.find((e) => e.player.id === third)?.status).toBe('waiting');
    expect(entries.every((e) => !e.hasActiveCastle)).toBe(true);

    expect(engine.players.map((player) => playerCastleId(player, engine.territories))).toEqual([null, null, null]);
    // Unclaimed territory has null owner theme
    expect(getTerritoryOwnerTheme(engine.territories['sredets'], engine.players)).toBeNull();

    // First places castle -> ownership color resolves to first's colorSlot; turn advances to second
    engine.selectStartingCastle(first, 'sredets', 2500);
    const firstOwner = getTerritoryOwnerTheme(engine.territories['sredets'], engine.players);
    expect(firstOwner?.owner.id).toBe(first);
    expect(firstOwner?.theme.slot).toBe(engine.players.find((p) => p.id === first)!.colorSlot);
    expect(engine.territories['sredets'].isCastle).toBe(true);

    entries = buildPlayerTrackerEntries(engine.toPublicState());
    expect(entries.find((e) => e.player.id === first)?.hasActiveCastle).toBe(true);
    expect(entries.find((e) => e.player.id === first)?.territoriesOwned).toBe(1);
    expect(entries.find((e) => e.player.id === second)?.status).toBe('active');
    expect(entries.find((e) => e.player.id === third)?.status).toBe('next');

    // Second & third place castles -> transitions to EXPANSION (stage 2 current, stage 1 completed)
    engine.selectStartingCastle(second, 'severozapad', 3000);
    engine.selectStartingCastle(third, 'trakiya', 3500);

    const pub = engine.toPublicState();
    expect(pub.state).toBe('EXPANSION');
    const prog = getPhaseProgression(pub.state);
    expect(pub.players.map((player) => playerCastleId(player, pub.territories)).sort()).toEqual(['severozapad', 'sredets', 'trakiya']);
    const firstPlayer = pub.players.find((player) => player.id === first)!;
    const unregistered = { ...pub.territories, sredets: { ...pub.territories.sredets, ownerId: second } };
    expect(playerCastleId(firstPlayer, unregistered)).toBeNull();
    expect(prog[0].status).toBe('completed');
    expect(prog[1].status).toBe('current');
    expect(prog[2].status).toBe('upcoming');
    expect(getNextTurnPlayerId(pub)).toBe(second);
  });

  it('transfers all territory ownership colors and marks eliminated player (ЕЛИМИНИРАН) after castle conquest', () => {
    const engine = makeThreePlayerEngine(88);
    engine.startMatch(1000);
    engine.beginCastleSelection(2000);
    const [pA, pB, pC] = engine.turnOrder;

    // Place pA (sredets), pB (severozapad — adjacent to sredets), pC (strandzha_burgas)
    engine.selectStartingCastle(pA, 'sredets', 2100);
    engine.selectStartingCastle(pB, 'severozapad', 2200);
    engine.selectStartingCastle(pC, 'strandzha_burgas', 2300);

    // Claim all remaining territories to reach WAR (normal MC rounds + numerical scarcity round)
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
        const active = engine.activePlayerId!;
        const legal = engine.getLegalExpansionTargets(active);
        engine.selectExpansionTerritory(active, legal[0], now);
      }
      now += 1000;
    }
    expect(engine.state).toBe('WAR');

    // Ensure pA attacks pB's castle (severozapad)
    const attacker = engine.activePlayerId!;
    const targetCastlePair = engine.getLegalAttackTargets(attacker).find((t) => t.isCastle);
    expect(targetCastlePair).toBeTruthy();
    const victimId = engine.territories[targetCastlePair!.targetTerritoryId].ownerId!;
    const victimBefore = engine.players.find((player) => player.id === victimId)!;
    expect(playerCastleId(victimBefore, engine.territories)).toBe(targetCastlePair!.targetTerritoryId);
    const victimTerritoriesBefore = Object.values(engine.territories)
      .filter((t) => t.ownerId === victimId)
      .map((t) => t.id);
    expect(victimTerritoriesBefore.length).toBeGreaterThanOrEqual(1);

    engine.selectAttackTarget(attacker, targetCastlePair!.targetTerritoryId, targetCastlePair!.fromTerritoryId, now);
    for (let r = 1; r <= 3; r++) {
      const right = engine.activeQuestion!.shuffledCorrectIndex!;
      engine.submitAnswer(attacker, { optionIndex: right }, now + 400);
      engine.submitAnswer(victimId, { optionIndex: (right + 1) % 4 }, now + 500);
      engine.resolveActiveQuestion(now + 600);
      engine.advanceAfterResolution();
      now += 1500;
    }

    const pub = engine.toPublicState();
    const attackerSlot = pub.players.find((p) => p.id === attacker)!.colorSlot;
    const survivingCastles = pub.players.flatMap((player) => playerCastleId(player, pub.territories) ?? []);
    expect(survivingCastles).toHaveLength(2);
    expect(survivingCastles).not.toContain(targetCastlePair!.targetTerritoryId);

    // Every territory formerly owned by victim MUST now resolve to attacker's ownership & color
    for (const tid of victimTerritoriesBefore) {
      const ownerInfo = getTerritoryOwnerTheme(pub.territories[tid], pub.players);
      expect(ownerInfo?.owner.id).toBe(attacker);
      expect(ownerInfo?.theme.slot).toBe(attackerSlot);
    }

    // Tracker MUST show victim as eliminated (ЕЛИМИНИРАН) with 0 territories and no active castle,
    // and next-turn logic MUST skip the eliminated player
    const entries = buildPlayerTrackerEntries(pub);
    const victimEntry = entries.find((e) => e.player.id === victimId)!;
    expect(victimEntry.status).toBe('eliminated');
    expect(victimEntry.statusLabelBg).toBe('ЕЛИМИНИРАН');
    expect(victimEntry.territoriesOwned).toBe(0);
    expect(victimEntry.hasActiveCastle).toBe(false);
    expect(getNextTurnPlayerId(pub)).not.toBe(victimId);
  });
});
