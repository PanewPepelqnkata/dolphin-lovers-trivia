import React, { useEffect, useRef } from 'react';

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number;
  phase: number;
}

/**
 * Living backdrop for the auth screens: painted gates, drifting fog, golden
 * embers and a subtle pointer parallax. Everything is transform/opacity only,
 * capped at 46 particles and skipped entirely under prefers-reduced-motion.
 */
export const AuthScene: React.FC = () => {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    let frame = 0;
    let targetX = 0;
    let targetY = 0;
    let x = 0;
    let y = 0;

    const applyTilt = () => {
      frame = 0;
      x += (targetX - x) * 0.08;
      y += (targetY - y) * 0.08;
      root.style.setProperty('--tilt-x', x.toFixed(3));
      root.style.setProperty('--tilt-y', y.toFixed(3));
      if (Math.abs(targetX - x) > 0.002 || Math.abs(targetY - y) > 0.002) {
        frame = requestAnimationFrame(applyTilt);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      targetX = (event.clientX / window.innerWidth - 0.5) * 2;
      targetY = (event.clientY / window.innerHeight - 0.5) * 2;
      if (!frame) frame = requestAnimationFrame(applyTilt);
    };

    if (window.matchMedia('(pointer: fine)').matches) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }

    const ctx = canvas.getContext('2d');
    let emberFrame = 0;
    let embers: Ember[] = [];
    let width = 0;
    let height = 0;
    let last = performance.now();

    const spawn = (anywhere: boolean): Ember => ({
      x: Math.random() * (width || 1),
      y: anywhere ? Math.random() * (height || 1) : (height || 1) + 8,
      vx: (Math.random() - 0.5) * 0.14,
      vy: -(0.16 + Math.random() * 0.42),
      r: 0.5 + Math.random() * 1.5,
      a: 0.12 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
    });

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(14, Math.min(46, Math.round(width / 32)));
      embers = Array.from({ length: count }, () => spawn(true));
    };

    const loop = (now: number) => {
      const dt = Math.min(40, now - last);
      last = now;
      if (ctx) {
        ctx.clearRect(0, 0, width, height);
        ctx.shadowBlur = 5;
        ctx.shadowColor = 'rgba(243, 190, 94, 0.55)';
        for (let i = 0; i < embers.length; i++) {
          const ember = embers[i];
          ember.phase += dt * 0.0022;
          ember.x += (ember.vx + Math.sin(ember.phase) * 0.07) * (dt / 16);
          ember.y += ember.vy * (dt / 16);
          if (ember.y < -12 || ember.x < -12 || ember.x > width + 12) {
            embers[i] = spawn(false);
            continue;
          }
          const alpha = ember.a * (0.62 + 0.38 * Math.sin(ember.phase * 2.1));
          ctx.beginPath();
          ctx.fillStyle = `rgba(248, 205, 118, ${alpha.toFixed(3)})`;
          ctx.arc(ember.x, ember.y, ember.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      emberFrame = requestAnimationFrame(loop);
    };

    resize();
    emberFrame = requestAnimationFrame(loop);
    window.addEventListener('resize', resize);

    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(emberFrame);
      } else {
        last = performance.now();
        emberFrame = requestAnimationFrame(loop);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(emberFrame);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div className="auth-scene" ref={rootRef} aria-hidden="true">
      <div className="auth-scene-sky" />
      <div className="auth-scene-castle" />
      <div className="auth-scene-glow" />
      <div className="auth-scene-fog auth-scene-fog--far" />
      <div className="auth-scene-fog auth-scene-fog--near" />
      <div className="auth-scene-gate auth-scene-gate--left" />
      <div className="auth-scene-gate auth-scene-gate--right" />
      <canvas className="auth-scene-embers" ref={canvasRef} />
      <div className="auth-scene-vignette" />
    </div>
  );
};