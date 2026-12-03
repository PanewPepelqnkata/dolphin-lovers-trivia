import React from 'react';
import {
  buildPlayerTrackerEntries,
  getTerritoryMapForMode,
  type PublicMatchState,
} from '@bulgarium/shared';
import { IllustratedPortrait } from './IllustratedPortrait.js';
import { HeraldicIcon } from './HeraldicIcon.js';

interface Props {
  state: PublicMatchState;
  myPlayerId: string;
}

/**
 * Dedicated Right-Side Player Turn Tracker (Desktop: 18-24% vertical sidebar;
 * Mobile Landscape: compact horizontal turn-order strip).
 * Driven 100% by authoritative match state (`turnOrder`, `activePlayerId`, `territories`, `players`).
 */
export const PlayerTurnTracker: React.FC<Props> = ({ state, myPlayerId }) => {
  const entries = buildPlayerTrackerEntries(state);
  const opening = state.state === 'CASTLE_SELECTION' || state.state === 'EXPANSION';
  const territoryMap = React.useMemo(() => getTerritoryMapForMode(state.mode), [state.mode]);
  const activeEntry =
    entries.find((entry) => entry.player.id === state.activePlayerId && !entry.player.eliminated) ??
    null;
  const activeHint = (() => {
    if (!activeEntry) return '';
    if (state.currentQuestion) return 'отговаря на въпрос';
    switch (state.state) {
      case 'CASTLE_SELECTION':
        return 'избира замък';
      case 'EXPANSION':
        return state.expansionScarcityContest ? 'спорна земя' : 'избира област';
      case 'WAR':
        return 'избира атака';
      case 'TERRITORY_COMBAT':
      case 'CASTLE_ASSAULT':
      case 'NUMERICAL_TIEBREAKER':
        return 'е в битка';
      default:
        return 'на ход';
    }
  })();

  return (
    <aside className="turn-tracker" aria-label="Ред на играчите" data-testid="player-turn-tracker">
      <div className="turn-tracker-header">
        <span className="turn-tracker-title">Владетели</span>
        <span className="turn-tracker-round" aria-label={`Текущ ход ${Math.max(1, state.turnNumber)}`}>
          Ход {Math.max(1, state.turnNumber)}
        </span>
      </div>

      <div className="turn-tracker-list" role="list">
        {entries.map((entry) => {
          const { player, colorTheme, turnOrderIndex, territoriesOwned, hasActiveCastle, status, statusLabelBg } = entry;
          const isMe = player.id === myPlayerId;
          const fullName = `${player.displayName}${isMe ? ' (Ти)' : ''}`;
          const statusText = player.eliminated ? 'Паднал' : statusLabelBg || 'Изчаква';
          const castleName = opening && hasActiveCastle && player.castleTerritoryId
            ? territoryMap.get(player.castleTerritoryId)?.nameBg
            : undefined;
          const castleText = player.eliminated ? 'без замък'
            : castleName ? `Замък: ${castleName}`
              : hasActiveCastle ? 'замъкът е активен' : 'още избира замък';

          return (
            <div
              key={player.id}
              className={`tracker-card status-${status}`}
              data-testid={`tracker-player-${player.id}`}
              data-turn-status={status}
              role="listitem"
              aria-label={`${turnOrderIndex}. ${fullName}. ${statusText}. ${player.score} точки, ${territoriesOwned} области, ${castleText}.`}
              style={{
                borderLeftColor: colorTheme.primary,
              }}
            >
              <span className="tracker-order-badge" aria-hidden="true">{turnOrderIndex}</span>

              <div
                className="tracker-avatar-wrap"
                title={`${colorTheme.nameBg} • ${colorTheme.emblemNameBg}`}
              >
                <IllustratedPortrait
                  characterId={player.characterId}
                  outfitId={player.outfitId}
                  size="avatar"
                  ringColor={colorTheme.primary}
                  alt=""
                />
              </div>

              <div className="tracker-meta">
                <div className="tracker-name-row">
                  <span
                    className="tracker-name"
                    style={{ color: isMe ? '#f0c96e' : '#f6eed9' }}
                    title={fullName}
                  >
                    {fullName}
                  </span>
                </div>

                <div className="tracker-stats-row">
                  <strong>{player.score} т.</strong>
                  <span>{territoriesOwned} обл.</span>
                </div>

                <div className="tracker-castle-row">
                  <span className="tracker-castle-flag" title={castleText}>
                    {player.eliminated ? <><HeraldicIcon kind="eliminated" size={13} /> Паднал</> : hasActiveCastle ? <><HeraldicIcon kind="castle" size={13} /> {castleName ?? 'Замък'}</> : 'Избира'}
                  </span>
                  {statusLabelBg && (
                    <span
                      className={`tracker-status-pill pill-${status}`}
                      data-testid={`tracker-status-${player.id}`}
                      title={statusText}
                    >
                      {statusLabelBg}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {activeEntry && (
        <div className="tracker-active-ruler" data-testid="active-ruler-portrait">
          <span className="tracker-active-kicker">На ход</span>
          <IllustratedPortrait
            characterId={activeEntry.player.characterId}
            outfitId={activeEntry.player.outfitId}
            size="hero"
            ringColor={activeEntry.colorTheme.primary}
            alt=""
          />
          <strong className="tracker-active-name">
            {activeEntry.player.displayName}
            {activeEntry.player.id === myPlayerId ? ' (Ти)' : ''}
          </strong>
          <span className="tracker-active-hint">{activeHint}</span>
        </div>
      )}
    </aside>
  );
};
