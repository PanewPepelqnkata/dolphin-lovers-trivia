import { useEffect, useRef, useState } from 'react';
import {
  PARTY_DURATION_MINUTES,
  QUESTION_CATEGORIES,
  type GameMode,
  type PartySettings,
  type QuestionCategory,
} from '@bulgarium/shared';
import { apiRequest } from '../net/api.js';

interface Props {
  mode: GameMode;
  maxPlayers: number;
  occupied: number;
  settings: PartySettings;
  onClose: () => void;
  onSave: (mode: GameMode, maxPlayers: number, settings: PartySettings) => void;
}

export function PartySetup({ mode, maxPlayers, occupied, settings, onClose, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [map, setMap] = useState(mode);
  const [seats, setSeats] = useState(maxPlayers);
  const [minutes, setMinutes] = useState(settings.durationMinutes);
  const [categories, setCategories] = useState(settings.categories);
  const [published, setPublished] = useState<QuestionCategory[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    let current = true;
    void apiRequest<{ topics: QuestionCategory[] }>('/api/party/topics').then(({ topics }) => {
      if (current) setPublished(QUESTION_CATEGORIES.filter((topic) => topics.includes(topic)));
    }, () => {
      if (current) setLoadFailed(true);
    });
    return () => { current = false; };
  }, []);

  const selected = published?.filter((topic) => !categories || categories.includes(topic)) ?? [];

  return (
    <dialog ref={dialog} className="wood-panel party-setup" aria-labelledby="party-setup-title" onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (!published || selected.length === 0 || seats < occupied) return;
        onSave(map, seats, { durationMinutes: minutes, categories: selected.length === published.length ? null : selected });
        dialog.current?.close();
      }}>
        <h2 id="party-setup-title">Настройки на приятелската игра</h2>
        <div className="party-form-options">
          <label>Продължителност
            <select autoFocus value={minutes} onChange={(e) => {
              const value = PARTY_DURATION_MINUTES.find((minutes) => minutes === Number(e.target.value));
              if (value !== undefined) setMinutes(value);
            }}>
              {PARTY_DURATION_MINUTES.map((value) => <option key={value} value={value}>{value ? `${value} минути` : 'Без лимит'}</option>)}
            </select>
          </label>
          <label>Карта
            <select value={map} onChange={(e) => setMap(e.target.value === 'classic' ? 'classic' : 'quick')}>
              <option value="quick">Бърза · 11 области</option>
              <option value="classic">Класическа · 18 области</option>
            </select>
          </label>
          <label>Места (играчи и ботове)
            <select value={seats} onChange={(e) => setSeats(Number(e.target.value))}>
              {[2, 3, 4].map((count) => <option key={count} value={count} disabled={count < occupied}>{count}</option>)}
            </select>
          </label>
        </div>
        <p>При изтичане на времето класирането е по резултата на оцелелите владетели.</p>
        <fieldset>
          <legend>Теми на въпросите</legend>
          {published ? (
            <>
              <div className="party-topics-actions">
                <button type="button" className="btn btn-ghost" onClick={() => setCategories(null)}>Избери всички</button>
                <button type="button" className="btn btn-ghost" onClick={() => setCategories([])}>Изчисти избора</button>
                <span aria-live="polite">{selected.length} от {published.length} избрани</span>
              </div>
              <div className="party-topics-grid">
                {QUESTION_CATEGORIES.map((topic) => {
                  const available = published.includes(topic);
                  return (
                    <label key={topic} data-available={available}>
                      <input type="checkbox" disabled={!available} checked={selected.includes(topic)} onChange={(e) => {
                        setCategories(e.target.checked ? [...selected, topic] : selected.filter((value) => value !== topic));
                      }} />
                      <span>{topic}{!available && <small>Няма публикувани въпроси</small>}</span>
                    </label>
                  );
                })}
              </div>
              {!selected.length && <p role="status">Избери поне една тема.</p>}
            </>
          ) : <p role="status">{loadFailed ? 'Темите не се заредиха. Затвори и отвори настройките отново.' : 'Зареждане на темите…'}</p>}
        </fieldset>
        <div className="party-topics-actions">
          <button type="button" className="btn btn-ghost" onClick={() => dialog.current?.close()}>Отказ</button>
          <button type="submit" className="btn btn-gold" disabled={!selected.length || seats < occupied}>Запази настройките</button>
        </div>
      </form>
    </dialog>
  );
}
