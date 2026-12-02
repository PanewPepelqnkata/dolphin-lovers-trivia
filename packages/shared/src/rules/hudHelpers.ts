import {
  PLAYER_COLORS,
  type MatchPlayer,
  type MatchStateName,
  type PlayerColorTheme,
  type PublicMatchState,
  type TerritoryState,
} from '../types/index.js';

export type TurnEntryStatus = 'active' | 'next' | 'waiting' | 'eliminated';

export interface PlayerTrackerEntry {
  player: MatchPlayer;
  colorTheme: PlayerColorTheme;
  turnOrderIndex: number;
  territoriesOwned: number;
  hasActiveCastle: boolean;
  status: TurnEntryStatus;
  statusLabelBg: string | null;
}

/**
 * Resolves the authoritative ownership color theme for a territory directly from match state.
 * Returns null for unclaimed (neutral) territories.
 */
export function getTerritoryOwnerTheme(
  territory: TerritoryState | undefined,
  players: readonly MatchPlayer[]
): { owner: MatchPlayer; theme: PlayerColorTheme } | null {
  if (!territory || !territory.ownerId) return null;
  const owner = players.find((p) => p.id === territory.ownerId);
  if (!owner) return null;
  const theme = PLAYER_COLORS[owner.colorSlot] ?? PLAYER_COLORS[0];
  return { owner, theme };
}

/**
 * Computes the next active (non-eliminated) player ID in deterministic turn order.
 */
export function getNextTurnPlayerId(state: Pick<PublicMatchState, 'turnOrder' | 'activePlayerId' | 'players' | 'state'>): string | null {
  if (state.state === 'MATCH_FINISHED' || state.state === 'MATCH_INTRO') return null;
  const activeId = state.activePlayerId;
  if (!activeId || state.turnOrder.length < 2) return null;

  const activeIdx = state.turnOrder.indexOf(activeId);
  if (activeIdx === -1) return null;

  const total = state.turnOrder.length;
  for (let offset = 1; offset < total; offset++) {
    const candidateId = state.turnOrder[(activeIdx + offset) % total];
    const candidate = state.players.find((p) => p.id === candidateId);
    if (!candidate || candidate.eliminated) continue;
    // During CASTLE_SELECTION, skip players who already placed their castle
    if (state.state === 'CASTLE_SELECTION' && candidate.castleTerritoryId !== null) continue;
    return candidateId;
  }
  return null;
}

/**
 * Builds the ordered list for the Right-Side Player Turn Tracker directly from authoritative match state.
 */
export function buildPlayerTrackerEntries(state: PublicMatchState): PlayerTrackerEntry[] {
  const nextPlayerId = getNextTurnPlayerId(state);

  const orderedIds =
    state.turnOrder.length === state.players.length
      ? state.turnOrder
      : state.players.map((p) => p.id);

  return orderedIds
    .map((pid, idx) => {
      const player = state.players.find((p) => p.id === pid);
      if (!player) return null;

      const territoriesOwned = Object.values(state.territories).filter(
        (t) => t.ownerId === player.id
      ).length;
      const hasActiveCastle =
        !player.eliminated &&
        player.castleTerritoryId !== null &&
        Boolean(state.territories[player.castleTerritoryId]?.isCastle);

      let status: TurnEntryStatus = 'waiting';
      let statusLabelBg: string | null = null;
      if (player.eliminated) {
        status = 'eliminated';
        statusLabelBg = 'ЕЛИМИНИРАН';
      } else if (state.activePlayerId === player.id && state.state !== 'MATCH_FINISHED') {
        status = 'active';
        statusLabelBg = 'СЕГА';
      } else if (nextPlayerId === player.id) {
        status = 'next';
        statusLabelBg = 'СЛЕДВА';
      }

      return {
        player,
        colorTheme: PLAYER_COLORS[player.colorSlot] ?? PLAYER_COLORS[0],
        turnOrderIndex: idx + 1,
        territoriesOwned,
        hasActiveCastle,
        status,
        statusLabelBg,
      };
    })
    .filter((e): e is PlayerTrackerEntry => e !== null);
}

export interface PhaseStepInfo {
  step: 1 | 2 | 3;
  labelBg: string;
  status: 'completed' | 'current' | 'upcoming';
}

/**
 * Maps the 8-state machine to the compact 3-stage top HUD phase progression indicator.
 */
export function getPhaseProgression(stateName: MatchStateName): PhaseStepInfo[] {
  const stage =
    stateName === 'MATCH_INTRO' || stateName === 'CASTLE_SELECTION'
      ? 1
      : stateName === 'EXPANSION'
        ? 2
        : 3;

  const isDone = stateName === 'MATCH_FINISHED';

  return [
    {
      step: 1,
      labelBg: 'Избор на замъци',
      status: isDone || stage > 1 ? 'completed' : 'current',
    },
    {
      step: 2,
      labelBg: 'Разширение',
      status: isDone || stage > 2 ? 'completed' : stage === 2 ? 'current' : 'upcoming',
    },
    {
      step: 3,
      labelBg: 'Война',
      status: isDone ? 'completed' : stage === 3 ? 'current' : 'upcoming',
    },
  ];
}
