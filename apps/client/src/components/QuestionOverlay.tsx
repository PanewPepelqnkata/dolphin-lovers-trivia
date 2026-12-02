import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  PLAYER_COLORS,
  getTerritoryMapForMode,
  type MatchPlayer,
  type PublicMatchState,
  type PublicQuestion,
  type ResolutionBanner,
} from '@bulgarium/shared';
import { audioEngine } from '../audio/audioEngine.js';
import { IllustratedPortrait } from './IllustratedPortrait.js';
import { NumericalKeypad } from './NumericalKeypad.js';

interface Props {
  state: PublicMatchState;
  myPlayerId: string;
  onAnswerMc: (optionIndex: number) => void;
  onAnswerNum: (value: number) => void;
  onReportQuestion?: (questionId: string) => void;
}

const LETTERS = ['А', 'Б', 'В', 'Г'];

function Contestant({
  player,
  role,
  submitted,
  side,
  isYou,
  outcome,
}: {
  player: MatchPlayer;
  role: string;
  submitted: boolean;
  side: 'left' | 'right';
  isYou: boolean;
  outcome?: 'winner' | 'loser' | null;
}) {
  const theme = PLAYER_COLORS[player.colorSlot];
  return (
    <aside
      className={`duel-contestant duel-contestant-${side} ${isYou ? 'is-you' : ''} ${submitted ? 'is-ready' : ''} ${outcome ? `outcome-${outcome}` : ''}`}
      style={
        {
          '--ruler-color': theme.primary,
          '--ruler-glow': `#${theme.borderHex.toString(16).padStart(6, '0')}`,
        } as CSSProperties
      }
      data-ready={submitted ? 'true' : 'false'}
    >
      <div className="contestant-portrait">
        <IllustratedPortrait
          characterId={player.characterId}
          outfitId={player.outfitId}
          size="card"
          ringColor={theme.primary}
          alt={player.displayName}
        />
        {submitted && !outcome && (
          <span className="contestant-ready-badge" aria-hidden="true">
            ✓ Готов
          </span>
        )}
      </div>
      <div className="contestant-info">
        <div className="contestant-role">{role}</div>
        <div className="contestant-name" title={player.displayName}>
          {player.displayName}
          {isYou ? ' (Ти)' : ''}
        </div>
        <div className={`contestant-status ${submitted ? 'is-submitted' : ''}`} aria-live="polite">
          {outcome === 'winner'
            ? 'Победител'
            : outcome === 'loser'
              ? 'Поразен'
              : submitted
                ? 'Готов с отговор'
                : 'Обмисля…'}
        </div>
      </div>
    </aside>
  );
}

function ActiveQuestion({
  state,
  question,
  myPlayerId,
  onAnswerMc,
  onAnswerNum,
  onReportQuestion,
}: Props & { question: PublicQuestion }) {
  const [now, setNow] = useState(Date.now);
  const [selected, setSelected] = useState<number | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const mountFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    mountFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    titleRef.current?.focus({ preventScroll: true });
    const section = sectionRef.current;
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !section) return;
      const focusable = section.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === titleRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    section?.addEventListener('keydown', trapFocus);
    const timer = window.setInterval(() => setNow(Date.now()), 125);
    return () => {
      window.clearInterval(timer);
      section?.removeEventListener('keydown', trapFocus);
      if (mountFocus.current?.isConnected) mountFocus.current.focus({ preventScroll: true });
    };
  }, []);

  const { combat, submittedPlayerIds } = state;
  const expansionPicks = state.expansionPicks ?? {};
  const isExpansion = combat?.kind === 'expansion';
  const isScarcityNumerical = Boolean(isExpansion && state.expansionScarcityContest && question.type === 'numerical');
  const attacker = state.players.find((p) => p.id === combat?.attackerId);
  const defender = state.players.find((p) => p.id === combat?.defenderId);
  const myPlayer = state.players.find((p) => p.id === myPlayerId);
  const territoryMap = getTerritoryMapForMode(state.mode);
  const unclaimedCount = Object.values(state.territories).filter((t) => t.ownerId === null).length;
  const myExpansionTerritoryId = isExpansion ? expansionPicks[myPlayerId] : undefined;
  const area = isScarcityNumerical
    ? unclaimedCount === 1
      ? 'Последна свободна област'
      : `Остават ${unclaimedCount} свободни области`
    : isExpansion
      ? myExpansionTerritoryId
        ? `Твоята област: ${territoryMap.get(myExpansionTerritoryId)?.nameBg ?? myExpansionTerritoryId}`
        : 'Избрани области'
      : combat
        ? territoryMap.get(combat.targetTerritoryId)?.nameBg
        : undefined;
  const numerical = question.type === 'numerical';
  const siege = combat?.kind === 'castle';
  const isCombat = !isExpansion && Boolean(attacker && defender);
  const duration = (numerical ? state.rules.tiebreakerTimerSec : state.rules.questionTimerSec) * 1000;
  const remaining = Math.max(0, (state.stepEndsAt ?? now) - now);
  const urgent = remaining > 0 && remaining <= Math.min(5000, duration * 0.25);
  const participant = isScarcityNumerical
    ? Boolean(myPlayer && !myPlayer.eliminated)
    : isExpansion
      ? Object.prototype.hasOwnProperty.call(expansionPicks, myPlayerId)
      : attacker?.id === myPlayerId || defender?.id === myPlayerId;
  const submitted = submittedPlayerIds.includes(myPlayerId);
  const canAnswer = participant && !submitted && remaining > 0;
  const phase = isScarcityNumerical
    ? 'Разширение — числов дуел'
    : numerical
      ? 'Числов двубой'
      : siege
        ? 'Обсада на крепост'
        : isCombat
          ? 'Битка за област'
          : 'Разширение — общ въпрос';
  const footer = (
    <footer className="question-footer">
      <span role="status">
        {!participant
          ? 'Наблюдаваш хода.'
          : submitted
            ? 'Отговорът е приет.'
            : !remaining
              ? 'Времето изтече.'
              : isScarcityNumerical
                ? 'Най-точният и най-бърз взима свободната област.'
                : numerical
                  ? 'По-близкият отговор печели.'
                  : isExpansion
                    ? 'Верният отговор ти дава избраната област.'
                    : 'Избери един отговор.'}
      </span>
      {onReportQuestion && (
        <button type="button" onClick={() => onReportQuestion(question.id)}>
          Докладвай въпрос
        </button>
      )}
    </footer>
  );

  return (
    <div className={`question-backdrop ${isCombat ? 'question-layout-with-combatants' : ''}`}>
      {isCombat && attacker && (
        <div className="combatant-slot attacker-slot">
          <Contestant
            player={attacker}
            role="Нападател"
            submitted={submittedPlayerIds.includes(attacker.id)}
            side="left"
            isYou={attacker.id === myPlayerId}
          />
        </div>
      )}
      <section
        ref={sectionRef}
        className={`parchment-panel question-modal ${numerical ? 'question-numerical' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="battle-question"
        data-testid="question-modal"
      >
        <header className="duel-heading">
          <div className="duel-title">
            <span>{phase}</span>
            <strong>{area ?? 'България'}</strong>
          </div>
          {siege && (
            <div
              className="siege-medals"
              aria-label={`Обсада: ${combat.siegeWins} от ${combat.siegeRequiredWins} победи`}
            >
              <span>Обсада</span>
              <b>
                {combat.siegeWins}/{combat.siegeRequiredWins}
              </b>
            </div>
          )}
        </header>
        <div className="question-measures">
          <span>{question.category}</span>
          <progress
            aria-label="Оставащо време"
            max={duration}
            value={Math.min(duration, remaining)}
            aria-valuetext={`${Math.ceil(remaining / 1000)} сек.`}
          />
          <strong className={urgent ? 'timer-urgent' : undefined}>
            {Math.ceil(remaining / 1000)} сек.
          </strong>
        </div>
        <h2 id="battle-question" ref={titleRef} tabIndex={-1}>
          {question.prompt}
        </h2>
        {numerical ? (
          <NumericalKeypad unit={question.unit} disabled={!canAnswer} onSubmit={onAnswerNum}>
            {footer}
          </NumericalKeypad>
        ) : (
          <div className="mc-grid" role="group" aria-label="Отговори">
            {question.options?.map((option, index) => (
              <button
                key={index}
                type="button"
                className={`mc-option ${selected === index ? 'selected' : ''}`}
                disabled={!canAnswer}
                data-testid={`mc-option-${index}`}
                aria-pressed={selected === index}
                onClick={() => {
                  setSelected(index);
                  audioEngine.playClick();
                  onAnswerMc(index);
                }}
              >
                <span className="mc-badge">{LETTERS[index]}</span>
                {option}
              </button>
            ))}
          </div>
        )}
        {!numerical && footer}
      </section>
      {isCombat && defender && (
        <div className="combatant-slot defender-slot">
          <Contestant
            player={defender}
            role={siege ? 'Защитник на крепостта' : 'Защитник'}
            submitted={submittedPlayerIds.includes(defender.id)}
            side="right"
            isYou={defender.id === myPlayerId}
          />
        </div>
      )}
    </div>
  );
}

function ResultPanel({
  state,
  result,
  myPlayerId,
}: {
  state: PublicMatchState;
  result: ResolutionBanner;
  myPlayerId: string;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    titleRef.current?.focus({ preventScroll: true });
    const section = sectionRef.current;
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !section) return;
      const focusable = section.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) {
        event.preventDefault();
        titleRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === titleRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    section?.addEventListener('keydown', trapFocus);
    return () => {
      section?.removeEventListener('keydown', trapFocus);
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    };
  }, []);

  const numeric = result.questionType === 'numerical';
  const siege = state.combat?.kind === 'castle';
  const victor = state.players.find((p) => p.id === result.winnerPlayerId);
  const attacker = state.combat?.kind !== 'expansion' ? state.players.find((p) => p.id === state.combat?.attackerId) : undefined;
  const defender = state.combat?.kind !== 'expansion' ? state.players.find((p) => p.id === state.combat?.defenderId) : undefined;
  const isCombat = Boolean(attacker && defender);
  const showMcOptions = !numeric && Array.isArray(result.options) && result.options.length > 0;
  const unansweredPlayers = showMcOptions
    ? result.evaluations
        .filter((e) => e.optionIndex === undefined)
        .map((e) => state.players.find((p) => p.id === e.playerId))
        .filter((p): p is MatchPlayer => Boolean(p))
    : [];

  return (
    <div
      className={`question-backdrop ${isCombat ? 'question-layout-with-combatants' : ''} ${result.eliminatedPlayerName ? 'conquest-finale' : ''}`}
      data-testid="resolution-modal"
    >
      {isCombat && attacker && (
        <div className="combatant-slot attacker-slot">
          <Contestant
            player={attacker}
            role="Нападател"
            submitted={true}
            side="left"
            isYou={attacker.id === myPlayerId}
            outcome={victor ? (victor.id === attacker.id ? 'winner' : 'loser') : null}
          />
        </div>
      )}
      <section
        ref={sectionRef}
        className="parchment-panel question-modal result-ledger"
        role="dialog"
        aria-modal="true"
        aria-labelledby="battle-result-title"
      >
        <header className="battle-result-title">
          {result.eliminatedPlayerName
            ? 'Крепостта падна'
            : siege
              ? 'Резултат от обсадата'
              : 'Резултат от хода'}
        </header>
        <h2 id="battle-result-title" ref={titleRef} tabIndex={-1}>
          {result.outcomeSummaryBg}
        </h2>
        <p className="result-answer">
          {result.prompt}
          {numeric && (
            <>
              <br />
              <strong>
                Верен отговор: {[result.correctValue, result.unit].filter((v) => v != null).join(' ')}
              </strong>
            </>
          )}
        </p>

        {showMcOptions ? (
          <>
            <div className="mc-grid mc-grid-reveal" role="list" aria-label="Отговори и избори на играчите">
              {result.options!.map((option, index) => {
                const isCorrectOpt = index === result.correctOptionIndex;
                const pickers = result.evaluations
                  .filter((e) => e.optionIndex === index)
                  .map((e) => ({
                    eval: e,
                    player: state.players.find((p) => p.id === e.playerId),
                  }))
                  .filter((x): x is { eval: (typeof result.evaluations)[number]; player: MatchPlayer } => Boolean(x.player));

                return (
                  <div
                    key={index}
                    role="listitem"
                    className={`mc-option mc-option-reveal ${isCorrectOpt ? 'is-correct' : pickers.length > 0 ? 'is-wrong-picked' : 'is-unpicked'}`}
                    data-testid={`mc-reveal-${index}`}
                  >
                    <div className="mc-reveal-main">
                      <span className="mc-badge">{LETTERS[index]}</span>
                      <span className="mc-reveal-text">{option}</span>
                      {isCorrectOpt && <span className="mc-correct-mark" aria-label="Верен отговор">✓</span>}
                    </div>
                    {pickers.length > 0 && (
                      <div className="mc-option-voters">
                        {pickers.map(({ player }) => {
                          const color = PLAYER_COLORS[player.colorSlot] ?? PLAYER_COLORS[0];
                          return (
                            <span
                              key={player.id}
                              className="mc-voter-chip"
                              style={{ '--voter-color': color.primary } as CSSProperties}
                              title={`${player.displayName} (${color.nameBg})`}
                              data-testid={`mc-voter-${index}-${player.id}`}
                            >
                              <i className="mc-voter-dot" aria-hidden="true" />
                              <span>{player.displayName}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {unansweredPlayers.length > 0 && (
              <div className="mc-unanswered-note">
                Без отговор:{' '}
                {unansweredPlayers.map((p) => {
                  const color = PLAYER_COLORS[p.colorSlot] ?? PLAYER_COLORS[0];
                  return (
                    <span
                      key={p.id}
                      className="mc-voter-chip"
                      style={{ '--voter-color': color.primary } as CSSProperties}
                    >
                      <i className="mc-voter-dot" aria-hidden="true" />
                      <span>{p.displayName}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="result-contestants">
            {result.evaluations.map((answer, idx) => {
              const player = state.players.find((p) => p.id === answer.playerId);
              if (!player) return null;
              const won = player.id === victor?.id;
              return (
                <div
                  key={player.id}
                  className={`result-contestant ${won ? 'winner' : ''}`}
                  style={{ '--ruler-color': PLAYER_COLORS[player.colorSlot].primary } as CSSProperties}
                >
                  <IllustratedPortrait
                    characterId={player.characterId}
                    outfitId={player.outfitId}
                    size="avatar"
                    alt=""
                  />
                  <div>
                    <strong>
                      {numeric ? `#${idx + 1} ` : ''}
                      {player.displayName}
                      {won && ' · Победител'}
                    </strong>
                    <span>
                      {numeric && answer.numericValue !== undefined
                        ? `${answer.numericValue}${result.unit ? ` ${result.unit}` : ''} · разлика ${answer.distance} · ${(answer.elapsedMs / 1000).toFixed(2)} сек.`
                        : numeric
                          ? 'Без отговор'
                          : answer.isCorrect
                            ? 'Верен'
                            : answer.optionIndex === undefined
                              ? 'Без отговор'
                              : 'Грешен'}
                    </span>
                  </div>
                  <b>+{answer.pointsEarned + answer.defensiveBonusPoints} т.</b>
                </div>
              );
            })}
          </div>
        )}
        <p className="result-source">
          {result.explanation} <cite>{result.sourceTitle}</cite>
        </p>
        <footer className="question-footer">{result.nextStepBg}</footer>
      </section>
      {isCombat && defender && (
        <div className="combatant-slot defender-slot">
          <Contestant
            player={defender}
            role={siege ? 'Защитник на крепостта' : 'Защитник'}
            submitted={true}
            side="right"
            isYou={defender.id === myPlayerId}
            outcome={victor ? (victor.id === defender.id ? 'winner' : 'loser') : null}
          />
        </div>
      )}
    </div>
  );
}

export function QuestionOverlay(props: Props) {
  const { state, myPlayerId } = props;
  if (state.currentQuestion)
    return <ActiveQuestion key={state.currentQuestion.id} {...props} question={state.currentQuestion} />;
  const result = state.lastResolution;
  if (!result) return null;
  return <ResultPanel key={result.seq} state={state} result={result} myPlayerId={myPlayerId} />;
}
