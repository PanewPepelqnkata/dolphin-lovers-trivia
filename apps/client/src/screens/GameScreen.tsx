import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PLAYER_COLORS,
  getPhaseProgression,
  getTerritoryMapForMode,
  getTerritoryOwnerTheme,
  type PublicMatchState,
  type TerritoryDefinition,
} from '@bulgarium/shared';
import { BulgariaMapRenderer, type GraphicsQuality } from '../engine/BulgariaMapRenderer.js';
import { IllustratedPortrait } from '../components/IllustratedPortrait.js';
import { HeraldicIcon } from '../components/HeraldicIcon.js';
import { PlayerTurnTracker } from '../components/PlayerTurnTracker.js';
import { PhaseAnnouncement } from '../components/PhaseAnnouncement.js';
import { QuestionOverlay } from '../components/QuestionOverlay.js';
import { audioEngine } from '../audio/audioEngine.js';

interface Props {
  state: PublicMatchState;
  myPlayerId: string;
  reduceMotion: boolean;
  graphicsQuality?: GraphicsQuality;
  onSkipIntro: () => void;
  onSelectCastle: (territoryId: string) => void;
  onSelectTerritory: (territoryId: string) => void;
  onSelectAttack: (targetTerritoryId: string) => void;
  onAnswerMc: (optionIndex: number) => void;
  onAnswerNum: (value: number) => void;
  onReportQuestion: (questionId: string) => void;
  onResign: () => void;
}

function PartyClock({ deadline }: { deadline: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return <span className="party-clock" role="timer" aria-label="Оставащо време за мача">
    {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
  </span>;
}

export const GameScreen: React.FC<Props> = ({
  state,
  myPlayerId,
  reduceMotion,
  graphicsQuality = 'balanced',
  onSkipIntro,
  onSelectCastle,
  onSelectTerritory,
  onSelectAttack,
  onAnswerMc,
  onAnswerNum,
  onReportQuestion,
  onResign,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<BulgariaMapRenderer | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [muted, setMuted] = useState(audioEngine.getSettings().muted);
  const [menuOpen, setMenuOpen] = useState(false);
  const resignDialog = useRef<HTMLDialogElement>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const [inspectedTerritoryId, setInspectedTerritoryId] = useState<string | null>(null);
  const [feedToast, setFeedToast] = useState<string | null>(null);
  const [mapError, setMapError] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [marchBanner, setMarchBanner] = useState<{
    attackerName: string;
    defenderName: string;
    targetName: string;
    attackerColor: string;
    isYouAttacked: boolean;
    isSiege: boolean;
  } | null>(null);
  const [resolutionBeatSeq, setResolutionBeatSeq] = useState<number | null>(null);
  const lastMarchKeyRef = useRef<string | null>(null);
  const lastResolutionBeatRef = useRef<number>(0);

  const prevEventSeqRef = useRef<number>(0);
  const fullscreenRequestedRef = useRef(false);

  const territoryMap = useMemo(() => getTerritoryMapForMode(state.mode), [state.mode]);
  const phaseSteps = useMemo(() => getPhaseProgression(state.state), [state.state]);

  const legalTargets = useMemo(() => {
    if (state.currentQuestion || state.lastResolution) return [];

    if (state.state === 'CASTLE_SELECTION' && state.activePlayerId === myPlayerId) {
      return Object.values(state.territories)
        .filter((t) => t.ownerId === null)
        .map((t) => t.id);
    }

    if (state.state === 'EXPANSION' && state.activePlayerId === myPlayerId) {
      const owned = Object.values(state.territories)
        .filter((t) => t.ownerId === myPlayerId)
        .map((t) => t.id);
      const reserved = new Set(Object.values(state.expansionPicks ?? {}));
      const adj = new Set<string>();
      for (const id of owned) {
        const def = territoryMap.get(id);
        for (const n of def?.neighbors ?? []) {
          if (state.territories[n]?.ownerId === null && !reserved.has(n)) adj.add(n);
        }
      }
      if (adj.size === 0) {
        return Object.values(state.territories)
          .filter((t) => t.ownerId === null && !reserved.has(t.id))
          .map((t) => t.id);
      }
      return [...adj];
    }

    if (state.state === 'WAR' && state.activePlayerId === myPlayerId) {
      const owned = Object.values(state.territories)
        .filter((t) => t.ownerId === myPlayerId)
        .map((t) => t.id);
      const targets = new Set<string>();
      for (const id of owned) {
        const def = territoryMap.get(id);
        for (const n of def?.neighbors ?? []) {
          const nt = state.territories[n];
          if (nt && nt.ownerId && nt.ownerId !== myPlayerId) targets.add(n);
        }
      }
      return [...targets];
    }

    return [];
  }, [state, myPlayerId, territoryMap]);

  const legalSet = useMemo(() => new Set(legalTargets), [legalTargets]);
  const legalSetRef = useRef(legalSet);
  legalSetRef.current = legalSet;

  const pushToast = (msg: string) => {
    setFeedToast(msg);
    setTimeout(() => setFeedToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  const selectTerritory = (territoryId: string) => {
    const cur = stateRef.current;
    setInspectedTerritoryId(territoryId);
    if (cur.currentQuestion || cur.lastResolution || cur.activePlayerId !== myPlayerId) return;
    if (!legalSetRef.current.has(territoryId)) {
      pushToast('Тази област не е достъпна за действие в този ход.');
      return;
    }
    audioEngine.playTerritorySelect();
    if (cur.state === 'CASTLE_SELECTION') onSelectCastle(territoryId);
    else if (cur.state === 'EXPANSION') onSelectTerritory(territoryId);
    else if (cur.state === 'WAR') onSelectAttack(territoryId);
  };
  const selectTerritoryRef = useRef(selectTerritory);
  selectTerritoryRef.current = selectTerritory;

  useEffect(() => {
    if (!hostRef.current) return;
    const renderer = new BulgariaMapRenderer(hostRef.current, {
      onTerritoryHover: () => {},
      onTerritoryClick: id => selectTerritoryRef.current(id),
    });
    rendererRef.current = renderer;
    let alive = true;
    void renderer.init(stateRef.current.mode, graphicsQuality).then(() => {
      if (alive) renderer.updateState(stateRef.current, [...legalSetRef.current]);
    }).catch(() => {
      if (alive) setMapError(true);
    });

    return () => {
      alive = false;
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [myPlayerId, graphicsQuality]);

  useEffect(() => audioEngine.enterAtlas(), []);

  useEffect(() => {
    const syncFullscreen = () => {
      const fullscreen = Boolean(document.fullscreenElement);
      if (!fullscreen) fullscreenRequestedRef.current = false;
      setIsFullscreen(fullscreen);
    };
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      if (fullscreenRequestedRef.current && document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!menuOpen && !legendOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      setLegendOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, legendOpen]);

  useEffect(() => {
    if (!state.currentQuestion && !state.lastResolution && state.state !== 'MATCH_INTRO') return;
    setMenuOpen(false);
    setLegendOpen(false);
  }, [state.currentQuestion, state.lastResolution, state.state]);

  useEffect(() => {
    rendererRef.current?.setReduceMotion(reduceMotion);
  }, [reduceMotion, myPlayerId, graphicsQuality]);

  useEffect(() => {
    rendererRef.current?.setInspectedTerritory(inspectedTerritoryId);
  }, [inspectedTerritoryId]);

  useEffect(() => {
    rendererRef.current?.updateState(state, legalTargets);
  }, [state, legalTargets]);

  useEffect(() => {
    if (state.state === 'MATCH_INTRO') audioEngine.playMatchIntro();
  }, [state.state]);

  // Pre-question troop march beat so the player watches troops cross the map before the question opens
  useEffect(() => {
    const combat = state.combat;
    const isDuelStart =
      Boolean(state.currentQuestion) &&
      combat &&
      combat.kind !== 'expansion' &&
      Boolean(combat.defenderId) &&
      state.state !== 'NUMERICAL_TIEBREAKER';

    if (!isDuelStart || !combat) {
      if (!state.currentQuestion) lastMarchKeyRef.current = null;
      setMarchBanner(null);
      return;
    }

    const key = `${combat.attackerId}->${combat.targetTerritoryId}:${state.currentQuestion?.id ?? ''}`;
    if (lastMarchKeyRef.current === key) return;
    lastMarchKeyRef.current = key;

    if (reduceMotion) return;

    const attacker = state.players.find((p) => p.id === combat.attackerId);
    const defender = state.players.find((p) => p.id === combat.defenderId);
    const targetName = territoryMap.get(combat.targetTerritoryId)?.nameBg ?? 'област';
    if (!attacker || !defender) return;

    audioEngine.playMarch();
    setMarchBanner({
      attackerName: attacker.displayName,
      defenderName: defender.displayName,
      targetName,
      attackerColor: PLAYER_COLORS[attacker.colorSlot]?.primary ?? '#cfa041',
      isYouAttacked: defender.id === myPlayerId,
      isSiege: combat.kind === 'castle',
    });

    const timer = window.setTimeout(() => setMarchBanner(null), 1150);
    return () => window.clearTimeout(timer);
  }, [state.currentQuestion?.id, state.combat?.attackerId, state.combat?.targetTerritoryId, state.state, reduceMotion, myPlayerId, territoryMap]);

  // Brief unobstructed beat after combat resolves so players see troops cheering or falling on the map
  useEffect(() => {
    const res = state.lastResolution;
    const ev = state.lastEvent;
    const isCombatOutcome =
      Boolean(res) &&
      Boolean(ev) &&
      (ev?.kind === 'territory_captured' ||
        ev?.kind === 'territory_defended' ||
        ev?.kind === 'siege_victory' ||
        ev?.kind === 'siege_failed' ||
        ev?.kind === 'castle_conquered');
    if (!res || !isCombatOutcome || reduceMotion) {
      setResolutionBeatSeq(null);
      return;
    }
    if (lastResolutionBeatRef.current === res.seq) return;
    lastResolutionBeatRef.current = res.seq;
    setResolutionBeatSeq(res.seq);
    const timer = window.setTimeout(() => setResolutionBeatSeq(null), 1100);
    return () => window.clearTimeout(timer);
  }, [state.lastResolution?.seq, state.lastEvent?.kind, reduceMotion]);

  // Last Action notifications + conquest/siege SFX
  useEffect(() => {
    const ev = state.lastEvent;
    if (!ev || ev.seq <= prevEventSeqRef.current) return;
    prevEventSeqRef.current = ev.seq;

    switch (ev.kind) {
      case 'castle_conquered':
        audioEngine.playCastleConquered();
        break;
      case 'siege_victory':
      case 'siege_failed':
        audioEngine.playSiege();
        break;
      case 'territory_captured':
      case 'expansion_claimed':
      case 'castle_placed':
        audioEngine.playConquest();
        break;
    }
  }, [state.lastEvent?.seq]);

  useEffect(() => {
    if (state.lastResolution) {
      const mine = state.lastResolution.evaluations.find((e) => e.playerId === myPlayerId);
      if (mine) {
        if (mine.isCorrect) audioEngine.playCorrect();
        else audioEngine.playWrong();
      }
    }
  }, [state.lastResolution?.seq]);
  const activePlayer = state.players.find((p) => p.id === state.activePlayerId);
  const selectedDef = state.selectedTerritoryId ? territoryMap.get(state.selectedTerritoryId) : null;

  const instruction = (() => {
    const isMyTurn = state.activePlayerId === myPlayerId;
    const ruler = activePlayer?.displayName ?? 'Играч';
    switch (state.state) {
      case 'MATCH_INTRO': return 'Подготовка за избор на замъци';
      case 'CASTLE_SELECTION': return isMyTurn ? 'Избери област за своя замък' : `${ruler} избира своя замък`;
      case 'EXPANSION':
        if (state.currentQuestion) {
          return state.expansionScarcityContest
            ? 'Числов двубой за оставащите свободни области'
            : 'Всички отговарят за избраните области';
        }
        if (state.expansionScarcityContest) {
          return isMyTurn ? 'Ти спечели! Избери свободна област' : `${ruler} избира спечелената област`;
        }
        return isMyTurn ? 'Избери съседна свободна област' : `${ruler} избира област за разширение`;
      case 'WAR': return isMyTurn ? 'Избери съседна вражеска област' : `${ruler} избира цел за атака`;
      case 'TERRITORY_COMBAT': return `Битка за ${selectedDef?.nameBg ?? 'област'}`;
      case 'NUMERICAL_TIEBREAKER': return 'Числов двубой';
      case 'CASTLE_ASSAULT': return 'Обсада';
      default: return '';
    }
  })();

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      fullscreenRequestedRef.current = true;
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      fullscreenRequestedRef.current = false;
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <div className="game-shell" data-testid="game-screen">
      {/* TOP STATUS BAR: 3-step Phase Progression + Contextual Instruction + Compact Menu */}
      <header className="game-topbar">
        <div className="phase-stepper" data-testid="phase-stepper">
          {phaseSteps.map((st) => (
            <span
              key={st.step}
              className={`phase-step ${st.status}`}
              aria-current={st.status === 'current' ? 'step' : undefined}
              data-testid={st.status === 'current' ? 'phase-badge' : undefined}
            >
              <span>{st.labelBg}</span>
            </span>
          ))}
        </div>

        <div className="topbar-instruction" role="status" aria-live="polite">
          <span className="topbar-instruction-main" data-testid="action-prompt" title={instruction}>
            {instruction}
          </span>
        </div>

        <div className="topbar-menu-wrap">
          {state.matchEndsAt != null && <PartyClock deadline={state.matchEndsAt} />}
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '5px 11px', fontSize: 14, fontFamily: 'var(--font-ui)', fontWeight: 700 }}
            onClick={() => setMenuOpen((o) => !o)}
            data-testid="game-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="game-menu-dropdown"
          >
            Меню ▾
          </button>

          {menuOpen && (
            <div
              className="wood-panel topbar-dropdown"
              id="game-menu-dropdown"
              data-testid="game-menu-dropdown"
            >
              <button
                type="button"
                className="btn btn-ghost"
                style={{ justifyContent: 'flex-start', padding: '8px 12px', fontSize: 14, fontFamily: 'var(--font-ui)', fontWeight: 700 }}
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  audioEngine.setMuted(next);
                }}
              >
                <HeraldicIcon kind={muted ? 'mute' : 'sound'} size={17} /> {muted ? 'Звук: Изключен' : 'Звук: Включен'}
              </button>
              <button
                type="button"
                className="btn"
                style={{ justifyContent: 'flex-start', padding: '8px 12px', fontSize: 14, fontFamily: 'var(--font-ui)', fontWeight: 700, borderColor: '#9e262e' }}
                onClick={() => resignDialog.current?.showModal()}
              >
                Откажи се от мача
              </button>
            </div>
          )}
        </div>
      </header>

      <dialog ref={resignDialog} className="wood-panel resign-dialog" aria-labelledby="resign-title">
        <h2 id="resign-title">Отказ от мача</h2>
        <p>Отказът се брои за загуба. Няма да можеш да се върнеш в този мач.</p>
        <form method="dialog" className="resign-dialog-actions">
          <button className="btn btn-ghost" autoFocus>Продължи играта</button>
          <button className="btn" onClick={() => { setMenuOpen(false); onResign(); }}>Потвърди отказа</button>
        </form>
      </dialog>

      {/* MAIN RESPONSIVE BODY: Left Map Viewport (78-80%) + Right-Side Player Turn Tracker (20-22%) */}
      <div className="game-body" inert={Boolean(state.currentQuestion || state.lastResolution || state.state === 'MATCH_INTRO')}>
        <div className="atlas-desk">
        <div className="map-viewport">
          <div className="map-canvas-host" ref={hostRef} />
          {mapError && <p className="atlas-error" role="alert">Картата не можа да се зареди. Можеш да избереш област от списъка по-долу.</p>}

          {/* Non-obstructive Last Action / Turn Transition Notification */}
          {feedToast && !state.currentQuestion && !state.lastResolution && (
            <div
              className="parchment-panel action-feed-toast"
              data-testid="action-feed-toast"
              role="status"
              aria-live="polite"
            >
              {feedToast}
            </div>
          )}

          {/* Collapsible Compact Map Legend */}
          <div className="map-legend-dock">
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '5px 10px', fontSize: 12, width: 'fit-content', fontFamily: 'var(--font-ui)' }}
              onClick={() => setLegendOpen((o) => !o)}
              data-testid="legend-toggle"
              aria-expanded={legendOpen}
              aria-controls="map-legend-panel"
            >
              Легенда {legendOpen ? '▴' : '▾'}
            </button>
            {legendOpen && (
              <div
                className="wood-panel map-legend-panel"
                id="map-legend-panel"
                role="region"
                aria-label="Легенда на картата"
                data-testid="map-legend-panel"
              >
                {state.players.map((p) => {
                  const theme = PLAYER_COLORS[p.colorSlot] ?? PLAYER_COLORS[0];
                  return (
                    <div key={p.id} className="legend-row">
                      <span className="legend-swatch" style={{ background: theme.primary }} />
                      <span title={`${p.displayName} (${theme.nameBg})`}>
                        {p.displayName} ({theme.nameBg})
                      </span>
                    </div>
                  );
                })}
                <div className="legend-row">
                  <HeraldicIcon kind="castle" size={14} />
                  <span>Замък на владетел</span>
                </div>
                <div className="legend-row">
                  <span className="legend-swatch" style={{ background: '#e8d8b5' }} />
                  <span>Свободна област</span>
                </div>
              </div>
            )}
          </div>

          {/* Dedicated Map Navigation Controls (Zoom In, Zoom Out, Center, Reset, Fullscreen) */}
          <div
            className="wood-panel map-controls-dock"
            data-testid="map-controls"
            role="group"
            aria-label="Управление на картата"
          >
            <button
              type="button"
              className="btn btn-ghost map-ctrl-btn"
              onClick={() => rendererRef.current?.zoomBy(0.25)}
              title="Приближи"
              aria-label="Приближи"
            >
              <HeraldicIcon kind="zoom-in" size={18} />
            </button>
            <button
              type="button"
              className="btn btn-ghost map-ctrl-btn"
              onClick={() => rendererRef.current?.zoomBy(-0.25)}
              title="Отдалечи"
              aria-label="Отдалечи"
            >
              <HeraldicIcon kind="zoom-out" size={18} />
            </button>
            <button
              type="button"
              className="btn btn-ghost map-ctrl-btn"
              onClick={() => rendererRef.current?.centerMap()}
              title="Центрирай картата"
              aria-label="Центрирай картата"
            >
              <HeraldicIcon kind="center" size={18} />
            </button>
            <button
              type="button"
              className="btn btn-ghost map-ctrl-btn"
              onClick={() => rendererRef.current?.resetCamera()}
              title="Нулирай мащаба"
              aria-label="Нулирай мащаба"
            >
              <HeraldicIcon kind="reset" size={18} />
            </button>
            <button
              type="button"
              className="btn btn-ghost map-ctrl-btn"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Изход от цял екран' : 'Цял екран'}
              aria-label={isFullscreen ? 'Изход от цял екран' : 'Цял екран'}
              aria-pressed={isFullscreen}
            >
              <HeraldicIcon kind="fullscreen" size={18} />
            </button>
          </div>
        </div>
        </div>

        {/* DEDICATED RIGHT-SIDE PLAYER TURN TRACKER */}
        <PlayerTurnTracker state={state} myPlayerId={myPlayerId} />
      </div>

      {/* CINEMATIC MATCH INTRO OVERLAY */}
      {state.state === 'MATCH_INTRO' && (
        <div
          className="question-backdrop match-intro-backdrop"
          data-testid="match-intro-overlay"
          role="status"
          aria-live="polite"
          aria-labelledby="match-intro-title"
        >
          <div className="wood-panel match-intro-panel match-intro-cinematic">
            <div className="match-intro-mode">
              {state.mode === 'quick' ? 'БЪРЗ МАЧ • 11 ОБЛАСТИ' : 'КЛАСИЧЕСКИ МАЧ • 18 ОБЛАСТИ'}
            </div>
            <h1 className="royal-title match-intro-title" id="match-intro-title">
              BULGARIUM
            </h1>
            <div className="match-intro-subtitle">Царството се пробужда</div>

            <div className="match-intro-players">
              {state.players.map((p, idx) => (
                <div
                  key={p.id}
                  className="match-intro-player-card"
                  style={
                    {
                      '--intro-delay': `${140 + idx * 110}ms`,
                      borderColor: PLAYER_COLORS[p.colorSlot].primary,
                    } as React.CSSProperties
                  }
                >
                  <IllustratedPortrait
                    characterId={p.characterId}
                    outfitId={p.outfitId}
                    size="avatar"
                    ringColor={PLAYER_COLORS[p.colorSlot].primary}
                  />
                  <strong>{p.displayName}</strong>
                  <span>{PLAYER_COLORS[p.colorSlot].nameBg}</span>
                </div>
              ))}
            </div>

            <div className="match-intro-progress" aria-hidden="true">
              <span
                className="match-intro-progress-fill"
                style={{ animationDuration: `${state.rules.introDurationSec}s` }}
              />
            </div>
            <div className="match-intro-foot">Изборът на замъци започва…</div>
          </div>
        </div>
      )}

      {/* Cinematic phase opener for each new stage */}
      {state.state !== 'MATCH_INTRO' && state.state !== 'MATCH_FINISHED' && (
        <PhaseAnnouncement state={state} />
      )}

      {/* Non-blocking attack march banner while troops march across the map */}
      {marchBanner && (
        <div
          className={`attack-march-banner ${marchBanner.isYouAttacked ? 'under-attack' : ''}`}
          style={{ '--march-color': marchBanner.attackerColor } as React.CSSProperties}
          role="status"
          aria-live="assertive"
          data-testid="attack-march-banner"
        >
          <span className="attack-march-kicker">
            {marchBanner.isYouAttacked
              ? marchBanner.isSiege
                ? 'ЗАМЪКЪТ ТИ Е ПОД ОБСАДА!'
                : 'АТАКУВАТ ТЕ!'
              : marchBanner.isSiege
                ? 'ЩУРМ НА КРЕПОСТ'
                : 'ПОХОД В АТАКА'}
          </span>
          <strong>
            {marchBanner.attackerName} атакува {marchBanner.defenderName} в {marchBanner.targetName}
          </strong>
        </div>
      )}

      {/* Question & Battle Resolution Overlay (held briefly during troop march & post-battle cheer/fall) */}
      {!marchBanner && resolutionBeatSeq !== state.lastResolution?.seq && (
        <QuestionOverlay
          state={state}
          myPlayerId={myPlayerId}
          onAnswerMc={onAnswerMc}
          onAnswerNum={onAnswerNum}
          onReportQuestion={onReportQuestion}
        />
      )}
    </div>
  );
};
