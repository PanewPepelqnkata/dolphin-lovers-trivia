import React, { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../audio/audioEngine.js';

interface Props {
  unit?: string | null;
  disabled: boolean;
  onSubmit: (value: number) => void;
}

/**
 * Mandatory original on-screen numerical keypad (0-9, Backspace, Clear, Submit).
 * NEVER renders a native <input> element so mobile OS keyboards never open.
 * Desktop keyboard shortcuts (0-9, Backspace, Escape, Enter) also drive this state directly.
 */
export const NumericalKeypad: React.FC<Props & { children?: React.ReactNode }> = ({ unit, disabled, onSubmit, children }) => {
  const [digits, setDigits] = useState('');
  const digitsRef = useRef('');
  const onSubmitRef = useRef(onSubmit);
  digitsRef.current = digits;
  onSubmitRef.current = onSubmit;

  const appendDigit = (d: string) => {
    if (disabled) return;
    setDigits((prev) => {
      if (prev.length >= 9) return prev;
      if (prev === '0') return d;
      return prev + d;
    });
  };

  const handleBackspace = () => {
    if (disabled) return;
    setDigits((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    if (disabled) return;
    setDigits('');
  };

  const handleSubmit = (shortcut = false) => {
    const current = digitsRef.current;
    if (disabled || current.length === 0) return;
    const val = Number(current);
    if (!Number.isFinite(val)) return;
    if (shortcut) audioEngine.playClick();
    onSubmitRef.current(val);
  };

  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
        audioEngine.playClick();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
        audioEngine.playClick();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
        audioEngine.playClick();
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        handleSubmit(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled]);

  return (
    <div className="num-layout" data-testid="numerical-keypad">
      <div className="num-entry">
        <div
          className="num-readout"
          data-testid="keypad-readout"
          aria-live="polite"
          aria-atomic="true"
          aria-label={`Въведено: ${digits || 'нищо'}${unit ? ` ${unit}` : ''}`}
        >
          <span>{digits || '—'}</span>
          {unit && <span className="num-unit">{unit}</span>}
        </div>
        <button
          type="button"
          className="btn btn-gold num-submit"
          disabled={disabled || digits.length === 0}
          onClick={() => handleSubmit()}
          data-testid="keypad-submit"
        >
          Потвърди отговора
        </button>
      </div>

      <div className="num-keypad" role="group" aria-label="Цифри и действия">
        {['7', '8', '9', '4', '5', '6', '1', '2', '3'].map((d) => (
          <button
            key={d}
            type="button"
            className="keypad-key"
            disabled={disabled}
            onClick={() => appendDigit(d)}
            data-testid={`key-${d}`}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          className="keypad-key action"
          disabled={disabled}
          onClick={handleClear}
          data-testid="key-clear"
        >
          Изчисти
        </button>
        <button
          type="button"
          className="keypad-key"
          disabled={disabled}
          onClick={() => appendDigit('0')}
          data-testid="key-0"
        >
          0
        </button>
        <button
          type="button"
          className="keypad-key action"
          disabled={disabled}
          aria-label="Изтрий последната цифра"
          onClick={handleBackspace}
          data-testid="key-backspace"
        >
          ⌫
        </button>
      </div>
      {children}
    </div>
  );
};
