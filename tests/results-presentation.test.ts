import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { MatchEngine, PLAYER_COLORS, type MatchPlayer } from '../packages/shared/src/index.js';
import { ResultsScreen } from '../apps/client/src/screens/MenuScreens.js';

it('presents the server winner and its castle even when the defeated ruler scored more', () => {
  const makePlayer = (id: string, displayName: string, colorSlot: MatchPlayer['colorSlot']) => ({
    id,
    displayName,
    colorSlot,
    userId: id,
    isBot: false,
    connected: true,
    characterId: 'tsar_kaloyan',
    outfitId: 'royal_crimson',
    bannerId: 'lion_standard',
    shieldId: 'heater_gold',
  });
  const players = [makePlayer('winner', 'Драгомир', 0), makePlayer('defeated', 'Владислав', 2)];
  const engine = new MatchEngine({
    matchId: 'presentation',
    mode: 'quick',
    queueType: 'private',
    players,
    questions: [],
    seed: 7,
  });
  const state = engine.toPublicState();
  state.state = 'MATCH_FINISHED';
  state.winnerId = 'winner';
  state.players[0].score = 1100;
  state.players[0].castleTerritoryId = 'sredets';
  state.players[1].score = 2500;
  state.players[1].eliminated = true;
  for (const region of Object.values(state.territories)) region.ownerId = 'winner';
  state.territories.sredets.isCastle = true;

  const html = renderToStaticMarkup(
    createElement(ResultsScreen, {
      state,
      myPlayerId: 'defeated',
      rewards: null,
      onRematch() {},
      onMenu() {},
    }),
  );
  expect(html).toContain('<h1>Драгомир спечели короната</h1>');
  expect(html).not.toContain('Владислав спечели короната');
  const [, standings] = html.split('class="final-standings"');
  expect(standings?.indexOf('Драгомир')).toBeGreaterThanOrEqual(0);
  expect(standings?.indexOf('Владислав')).toBeGreaterThan(standings?.indexOf('Драгомир') ?? -1);
  expect(html).toContain(`fill="${PLAYER_COLORS[0].primary}"`);
  expect(html).toContain('/assets/art/buildings/castle-royal-blue.webp');
});
