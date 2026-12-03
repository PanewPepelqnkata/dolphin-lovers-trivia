import React, { useEffect, useRef, useState } from 'react';
import type { MatchStateName, PublicMatchState } from '@bulgarium/shared';

interface PhaseCopy {
  kicker: string;
  title: string;
  instruction: string;
}

const PHASES: Partial<Record<MatchStateName, PhaseCopy>> = {
  CASTLE_SELECTION: {
    kicker: 'Фаза I',
    title: 'Избор на замъци',
    instruction: 'Избери мястото на първата си крепост върху картата.',
  },
  EXPANSION: {
    kicker: 'Фаза II',
    title: 'Разширение',
    instruction:
      'Избери свободна област до границите си и отговори вярно, за да я присъединиш. Ако нямаш съседна, можеш да избереш всяка свободна област.',
  },
  WAR: {
    kicker: 'Фаза III',
    title: 'Войната започва',
    instruction: 'Всеки верен отговор в щурм събаря една кула. Щетите остават, а замъкът пада след третата кула.',
  },
};

const SCARCITY: PhaseCopy = {
  kicker: 'Спорна земя',
  title: 'Последни свободни области',
  instruction: 'Най-точният и бърз числов отговор печели областта.',
};

const VISIBLE_MS = 3800;

/**
 * Cinematic phase opener: a full-screen title with the instruction for the
 * stage that just began. Non-blocking (pointer-events: none) and auto-dismissed,
 * so a slow reader never loses their turn timer.
 */
export const PhaseAnnouncement: React.FC<{ state: PublicMatchState }> = ({ state }) => {
  const [current, setCurrent] = useState<{ key: string; copy: PhaseCopy } | null>(null);
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    const scarcity = state.state === 'EXPANSION' && state.expansionScarcityContest;
    const copy = scarcity ? SCARCITY : PHASES[state.state];
    if (!copy) return;
    const key = `${state.state}:${scarcity ? 'scarcity' : 'main'}`;
    if (lastKey.current === key) return;
    lastKey.current = key;
    setCurrent({ key, copy });
    const timer = setTimeout(() => {
      setCurrent((shown) => (shown?.key === key ? null : shown));
    }, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [state.state, state.expansionScarcityContest]);

  if (!current) return null;

  return (
    <div
      className="phase-announcement"
      data-testid="phase-announcement"
      role="status"
      aria-live="assertive"
    >
      <div className="phase-announcement-inner">
        <span className="phase-announcement-kicker">{current.copy.kicker}</span>
        <span className="phase-announcement-rule" aria-hidden="true" />
        <h1 className="phase-announcement-title">{current.copy.title}</h1>
        <p className="phase-announcement-instruction">{current.copy.instruction}</p>
      </div>
    </div>
  );
};