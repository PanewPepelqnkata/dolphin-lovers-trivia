import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../audio/audioEngine.js';

interface WorldProps {
  children: React.ReactNode;
  variant?: 'court' | 'castle';
  screenKey?: string;
}

export const MenuWorld: React.FC<WorldProps> = ({ children, variant = 'court', screenKey }) => {
  const rootRef = useRef<HTMLElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const targetRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (
      document.documentElement.dataset.reduceMotion === 'true' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    targetRef.current.x = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    targetRef.current.y = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const el = rootRef.current;
        if (!el) return;
        el.style.setProperty('--px', targetRef.current.x.toFixed(4));
        el.style.setProperty('--py', targetRef.current.y.toFixed(4));
      });
    }
  };

  const handlePointerLeave = () => {
    targetRef.current.x = 0;
    targetRef.current.y = 0;
    const el = rootRef.current;
    if (el) {
      el.style.setProperty('--px', '0');
      el.style.setProperty('--py', '0');
    }
  };

  return (
    <main
      ref={rootRef}
      className={`menu-world world-${variant}`}
      data-screen={screenKey}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <div className="world-sky-glow" aria-hidden="true" />
      <div className="world-far" aria-hidden="true" />
      <div className="world-mid" aria-hidden="true" />
      <div className="menu-world-content">{children}</div>
    </main>
  );
};

interface ScreenFrameProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: React.ReactNode;
  actions?: React.ReactNode;
  wide?: boolean;
  testId?: string;
}

export const ScreenFrame: React.FC<ScreenFrameProps> = ({
  title,
  subtitle,
  onBack,
  children,
  actions,
  wide = false,
  testId,
}) => (
  <MenuWorld screenKey={testId}>
    <section
      className={`screen-frame ${wide ? 'screen-frame-wide' : ''}`}
      data-testid={testId}
      aria-label={title}
    >
      <header className="screen-frame-header">
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="screen-header-actions">
          {actions}
          {onBack && (
            <button type="button" className="icon-rune-button" onClick={onBack} aria-label="Назад">
              <span aria-hidden="true">‹</span>
              Назад
            </button>
          )}
        </div>
      </header>
      <div className="screen-frame-body">{children}</div>
    </section>
  </MenuWorld>
);

export const RoyalButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { dominant?: boolean }
> = ({ dominant = false, className = '', type = 'button', children, onClick, ...props }) => (
  <button
    {...props}
    type={type}
    className={`royal-action ${dominant ? 'royal-action-dominant' : ''} ${className}`}
    onClick={(e) => {
      audioEngine.playClick();
      onClick?.(e);
    }}
  >
    <span className="royal-action-label">{children}</span>
  </button>
);
