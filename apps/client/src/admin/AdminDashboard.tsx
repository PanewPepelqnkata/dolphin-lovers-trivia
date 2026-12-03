import { ScreenFrame } from '../components/MenuWorld.js';
import React, { useEffect, useState } from 'react';
import {
  QUESTION_CATEGORIES,
  type QuestionCategory,
  type QuestionDifficulty,
  type QuestionRecord,
  type QuestionType,
  type UserProfile,
  type VerificationStatus,
} from '@bulgarium/shared';
import { apiRequest } from '../net/api.js';

interface Props {
  onBack: () => void;
}

type AdminTab = 'questions' | 'reports' | 'players' | 'matches' | 'config' | 'analytics';

interface AnalyticsPayload {
  analytics: {
    totalPlayers: number;
    activePlayers7d: number;
    matchesPlayed: number;
    avgMatchDurationSec: number;
    overallQuestionAccuracy: number;
    categoryStats: Array<{ category: string; totalQuestions: number; timesAsked: number; accuracyPct: number }>;
    hardestQuestions: Array<{ id: string; prompt: string; category: string; timesAsked: number; accuracyPct: number }>;
    modeBreakdown: Array<{ mode: string; queueType: string; count: number }>;
  };
}

export const AdminDashboard: React.FC<Props> = ({ onBack }) => {
  const [tab, setTab] = useState<AdminTab>('questions');
  const [message, setMessage] = useState<string | null>(null);

  // Questions state
  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [qSearch, setQSearch] = useState('');
  const [qType, setQType] = useState<string>('');
  const [qStatus, setQStatus] = useState<string>('');
  const [qCategory, setQCategory] = useState<string>('');
  const [showNewForm, setShowNewForm] = useState(false);

  // New question form
  const [newQ, setNewQ] = useState<{
    type: QuestionType;
    category: QuestionCategory;
    difficulty: QuestionDifficulty;
    prompt: string;
    opt0: string;
    opt1: string;
    opt2: string;
    opt3: string;
    correctOptionIndex: number;
    correctValue: string;
    toleranceClose: string;
    toleranceModerate: string;
    unit: string;
    explanation: string;
    sourceTitle: string;
    sourceUrl: string;
    verificationStatus: VerificationStatus;
  }>({
    type: 'multiple_choice',
    category: 'Българска история',
    difficulty: 'medium',
    prompt: '',
    opt0: '',
    opt1: '',
    opt2: '',
    opt3: '',
    correctOptionIndex: 0,
    correctValue: '1837',
    toleranceClose: '3',
    toleranceModerate: '10',
    unit: 'г.',
    explanation: '',
    sourceTitle: 'БАН — Българска енциклопедия',
    sourceUrl: 'https://www.bas.bg',
    verificationStatus: 'pending_verification',
  });

  // Reports, Players, Matches, Config, Analytics
  const [reports, setReports] = useState<
    Array<{ id: string; questionId: string; questionPrompt?: string; reason: string; status: string; createdAt: string }>
  >([]);
  const [players, setPlayers] = useState<UserProfile[]>([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [matchesData, setMatchesData] = useState<{
    active: Array<{ matchId: string; mode: string; phase: string; roundNumber: number; players: string[] }>;
    completed: Array<{ id: string; mode: string; queueType: string; durationSeconds: number | null; players: Array<{ displayName: string; finalScore: number; placement: number }> }>;
  }>({ active: [], completed: [] });
  const [configObj, setConfigObj] = useState<Record<string, Record<string, unknown>>>({});
  const [analytics, setAnalytics] = useState<AnalyticsPayload['analytics'] | null>(null);

  const loadQuestions = async () => {
    const params = new URLSearchParams({ limit: '40' });
    if (qSearch) params.set('search', qSearch);
    if (qType) params.set('type', qType);
    if (qStatus) params.set('status', qStatus);
    if (qCategory) params.set('category', qCategory);
    const res = await apiRequest<{ items: QuestionRecord[]; total: number }>(`/api/admin/questions?${params}`);
    setQuestions(res.items);
    setTotalQuestions(res.total);
  };

  const loadTab = async (t: AdminTab) => {
    setMessage(null);
    try {
      if (t === 'questions') await loadQuestions();
      else if (t === 'reports') {
        const r = await apiRequest<{ reports: typeof reports }>('/api/admin/reports');
        setReports(r.reports);
      } else if (t === 'players') {
        const p = await apiRequest<{ players: UserProfile[] }>(
          `/api/admin/players${playerSearch ? `?search=${encodeURIComponent(playerSearch)}` : ''}`
        );
        setPlayers(p.players);
      } else if (t === 'matches') {
        const m = await apiRequest<typeof matchesData>('/api/admin/matches');
        setMatchesData(m);
      } else if (t === 'config') {
        const c = await apiRequest<{ config: Record<string, Record<string, unknown>> }>('/api/admin/config');
        setConfigObj(c.config);
      } else if (t === 'analytics') {
        const a = await apiRequest<AnalyticsPayload>('/api/admin/analytics');
        setAnalytics(a.analytics);
      }
    } catch (err) {
      setMessage((err as Error).message);
    }
  };

  useEffect(() => {
    void loadTab(tab);
  }, [tab]);

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload =
        newQ.type === 'multiple_choice'
          ? {
              type: 'multiple_choice',
              language: 'bg',
              category: newQ.category,
              difficulty: newQ.difficulty,
              prompt: newQ.prompt,
              options: [newQ.opt0, newQ.opt1, newQ.opt2, newQ.opt3],
              correctOptionIndex: newQ.correctOptionIndex,
              explanation: newQ.explanation,
              sourceTitle: newQ.sourceTitle,
              sourceUrl: newQ.sourceUrl,
              verificationStatus: newQ.verificationStatus,
            }
          : {
              type: 'numerical',
              language: 'bg',
              category: newQ.category,
              difficulty: newQ.difficulty,
              prompt: newQ.prompt,
              correctValue: Number(newQ.correctValue),
              toleranceExact: 0,
              toleranceClose: Number(newQ.toleranceClose),
              toleranceModerate: Number(newQ.toleranceModerate),
              unit: newQ.unit || null,
              explanation: newQ.explanation,
              sourceTitle: newQ.sourceTitle,
              sourceUrl: newQ.sourceUrl,
              verificationStatus: newQ.verificationStatus,
            };

      await apiRequest('/api/admin/questions', { method: 'POST', body: payload });
      setShowNewForm(false);
      setMessage('Въпросът е създаден успешно.');
      await loadQuestions();
    } catch (err) {
      setMessage((err as Error).message);
    }
  };

  const handleStatusChange = async (id: string, verificationStatus: VerificationStatus) => {
    await apiRequest(`/api/admin/questions/${id}`, {
      method: 'PATCH',
      body: { verificationStatus },
    });
    setMessage(`Статусът е обновен на "${verificationStatus}".`);
    await loadQuestions();
  };

  const handleExport = async () => {
    const data = await apiRequest<{ items: QuestionRecord[] }>('/api/admin/questions/export');
    const blob = new Blob([JSON.stringify(data.items, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bulgarium-questions-export.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveConfig = async () => {
    await apiRequest('/api/admin/config', { method: 'PUT', body: configObj });
    setMessage('Правилата на играта са запазени.');
  };

  const tabs: [AdminTab, string][] = [
    ['questions', `Въпроси (${totalQuestions})`], ['reports', 'Сигнали'], ['players', 'Играчи'],
    ['matches', 'Мачове'], ['config', 'Правила и баланс'], ['analytics', 'Аналитика'],
  ];

  return (
    <ScreenFrame
      title="Кралски архив"
      subtitle="Въпроси, владетели и кампании"
      onBack={onBack}
      wide
      testId="admin-dashboard"
    >
      <div className="admin-archive">
        <nav className="tab-seals" aria-label="Раздели на архива">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={tab === key ? 'active' : ''}
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </nav>

        {message && (
          <div className="parchment-panel admin-message" role="status">
            {message}
          </div>
        )}

        {/* QUESTIONS TAB */}
        {tab === 'questions' && (
          <div className="wood-panel admin-panel">
            <div className="admin-toolbar">
              <input
                className="input-field"
                style={{ maxWidth: 240 }}
                placeholder="Търси въпрос или код..."
                aria-label="Търси въпрос или код"
                value={qSearch}
                onChange={(e) => setQSearch(e.target.value)}
              />
              <select
                className="input-field"
                style={{ maxWidth: 160 }}
                aria-label="Тип въпрос"
                value={qType}
                onChange={(e) => setQType(e.target.value)}
              >
                <option value="">Всички типове</option>
                <option value="multiple_choice">С избор (MC)</option>
                <option value="numerical">Числови</option>
              </select>
              <select
                className="input-field"
                style={{ maxWidth: 180 }}
                aria-label="Категория"
                value={qCategory}
                onChange={(e) => setQCategory(e.target.value)}
              >
                <option value="">Всички категории</option>
                {QUESTION_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                className="input-field"
                style={{ maxWidth: 170 }}
                aria-label="Статус на въпрос"
                value={qStatus}
                onChange={(e) => setQStatus(e.target.value)}
              >
                <option value="">Всички статуси</option>
                <option value="draft">Draft</option>
                <option value="pending_verification">Pending</option>
                <option value="verified">Verified</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
              <button type="button" className="btn btn-gold" onClick={() => void loadQuestions()}>
                Филтрирай
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setShowNewForm(!showNewForm)}>
                + Нов въпрос
              </button>
              <button type="button" className="btn" onClick={() => void handleExport()}>
                Експорт JSON
              </button>
            </div>

            {showNewForm && (
              <form onSubmit={handleCreateQuestion} className="parchment-panel admin-form">
                <div className="admin-form-row">
                  <label className="admin-field">
                    Тип въпрос
                    <select
                      className="input-field"
                      value={newQ.type}
                      onChange={(e) => setNewQ({ ...newQ, type: e.target.value as QuestionType })}
                    >
                      <option value="multiple_choice">С избор (MC)</option>
                      <option value="numerical">Числов</option>
                    </select>
                  </label>
                  <label className="admin-field">
                    Категория
                    <select
                      className="input-field"
                      value={newQ.category}
                      onChange={(e) => setNewQ({ ...newQ, category: e.target.value as QuestionCategory })}
                    >
                      {QUESTION_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="admin-field">
                    Трудност
                    <select
                      className="input-field"
                      value={newQ.difficulty}
                      onChange={(e) => setNewQ({ ...newQ, difficulty: e.target.value as QuestionDifficulty })}
                    >
                      <option value="easy">Лесен</option>
                      <option value="medium">Среден</option>
                      <option value="hard">Труден</option>
                    </select>
                  </label>
                </div>
                <label className="admin-field">
                  Текст на въпроса
                  <input
                    className="input-field"
                    required
                    placeholder="Текст на въпроса на български"
                    value={newQ.prompt}
                    onChange={(e) => setNewQ({ ...newQ, prompt: e.target.value })}
                  />
                </label>
                {newQ.type === 'multiple_choice' ? (
                  <div className="admin-form-row">
                    <label className="admin-field">
                      Опция А
                      <input
                        className="input-field"
                        required
                        placeholder="Опция А"
                        value={newQ.opt0}
                        onChange={(e) => setNewQ({ ...newQ, opt0: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      Опция Б
                      <input
                        className="input-field"
                        required
                        placeholder="Опция Б"
                        value={newQ.opt1}
                        onChange={(e) => setNewQ({ ...newQ, opt1: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      Опция В
                      <input
                        className="input-field"
                        required
                        placeholder="Опция В"
                        value={newQ.opt2}
                        onChange={(e) => setNewQ({ ...newQ, opt2: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      Опция Г
                      <input
                        className="input-field"
                        required
                        placeholder="Опция Г"
                        value={newQ.opt3}
                        onChange={(e) => setNewQ({ ...newQ, opt3: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      Верен отговор
                      <select
                        className="input-field"
                        value={newQ.correctOptionIndex}
                        onChange={(e) => setNewQ({ ...newQ, correctOptionIndex: Number(e.target.value) })}
                      >
                        <option value={0}>Верен: А</option>
                        <option value={1}>Верен: Б</option>
                        <option value={2}>Верен: В</option>
                        <option value={3}>Верен: Г</option>
                      </select>
                    </label>
                  </div>
                ) : (
                  <div className="admin-form-row">
                    <label className="admin-field">
                      Верен отговор
                      <input
                        className="input-field"
                        type="number"
                        required
                        placeholder="Верен отговор"
                        value={newQ.correctValue}
                        onChange={(e) => setNewQ({ ...newQ, correctValue: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      Толеранс близо
                      <input
                        className="input-field"
                        type="number"
                        placeholder="Толеранс близо"
                        value={newQ.toleranceClose}
                        onChange={(e) => setNewQ({ ...newQ, toleranceClose: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      Толеранс умерено
                      <input
                        className="input-field"
                        type="number"
                        placeholder="Толеранс умерено"
                        value={newQ.toleranceModerate}
                        onChange={(e) => setNewQ({ ...newQ, toleranceModerate: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      Мерна единица
                      <input
                        className="input-field"
                        placeholder="Мерна единица"
                        value={newQ.unit}
                        onChange={(e) => setNewQ({ ...newQ, unit: e.target.value })}
                      />
                    </label>
                  </div>
                )}
                <label className="admin-field">
                  Обяснение
                  <input
                    className="input-field"
                    required
                    placeholder="Обяснение"
                    value={newQ.explanation}
                    onChange={(e) => setNewQ({ ...newQ, explanation: e.target.value })}
                  />
                </label>
                <div className="admin-form-row">
                  <label className="admin-field">
                    Източник (заглавие)
                    <input
                      className="input-field"
                      required
                      placeholder="Източник (заглавие)"
                      value={newQ.sourceTitle}
                      onChange={(e) => setNewQ({ ...newQ, sourceTitle: e.target.value })}
                    />
                  </label>
                  <label className="admin-field">
                    Източник URL
                    <input
                      className="input-field"
                      type="url"
                      required
                      placeholder="https://..."
                      value={newQ.sourceUrl}
                      onChange={(e) => setNewQ({ ...newQ, sourceUrl: e.target.value })}
                    />
                  </label>
                  <label className="admin-field">
                    Статус
                    <select
                      className="input-field"
                      value={newQ.verificationStatus}
                      onChange={(e) => setNewQ({ ...newQ, verificationStatus: e.target.value as VerificationStatus })}
                    >
                      <option value="draft">Draft</option>
                      <option value="pending_verification">Pending Verification</option>
                      <option value="verified">Verified</option>
                      <option value="published">Published</option>
                    </select>
                  </label>
                </div>
                <button type="submit" className="btn btn-primary admin-save">Запази въпроса</button>
              </form>
            )}

            <div className="admin-list">
              {questions.length === 0 ? (
                <p className="admin-empty">Няма намерени въпроси по тези филтри.</p>
              ) : (
                questions.map((q) => (
                  <div key={q.id} className="admin-question">
                    <div className="admin-question-main">
                      <div className="admin-question-meta">
                        {q.externalCode} • {q.type === 'multiple_choice' ? 'MC' : 'NUM'} • {q.category} • {q.difficulty} •{' '}
                        <strong>[{q.verificationStatus}]</strong>
                      </div>
                      <div className="admin-question-prompt">{q.prompt}</div>
                      <div className="admin-question-sub">
                        Отговор:{' '}
                        {q.type === 'multiple_choice'
                          ? q.options?.[q.correctOptionIndex ?? 0]
                          : `${q.correctValue} ${q.unit ?? ''}`}{' '}
                        | Източник: {q.sourceTitle}
                      </div>
                    </div>
                    <div className="admin-actions">
                      {q.verificationStatus !== 'verified' && q.verificationStatus !== 'published' && (
                        <button type="button" className="btn" onClick={() => void handleStatusChange(q.id, 'verified')}>
                          Верифицирай
                        </button>
                      )}
                      {q.verificationStatus !== 'published' && (
                        <button type="button" className="btn btn-gold" onClick={() => void handleStatusChange(q.id, 'published')}>
                          Публикувай
                        </button>
                      )}
                      {q.verificationStatus !== 'archived' && (
                        <button type="button" className="btn" onClick={() => void handleStatusChange(q.id, 'archived')}>
                          Архивирай
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* REPORTS TAB */}
        {tab === 'reports' && (
          <div className="wood-panel admin-panel">
            <h3 className="admin-section-title">Докладвани въпроси ({reports.length})</h3>
            {reports.length === 0 ? (
              <p className="admin-empty">Няма подадени сигнали.</p>
            ) : (
              reports.map((r) => (
                <div key={r.id} className="admin-report">
                  <div className="admin-report-main">
                    <div className="admin-report-title">{r.questionPrompt ?? r.questionId}</div>
                    <div className="admin-report-meta">Причина: {r.reason} • Статус: {r.status}</div>
                  </div>
                  <div className="admin-actions">
                    <button
                      type="button"
                      className="btn btn-gold"
                      onClick={async () => {
                        await apiRequest(`/api/admin/reports/${r.id}`, { method: 'PATCH', body: { status: 'resolved' } });
                        await loadTab('reports');
                      }}
                    >
                      Решен
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        await apiRequest(`/api/admin/reports/${r.id}`, { method: 'PATCH', body: { status: 'dismissed' } });
                        await loadTab('reports');
                      }}
                    >
                      Отхвърли
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* PLAYERS TAB */}
        {tab === 'players' && (
          <div className="wood-panel admin-panel">
            <div className="admin-toolbar">
              <input
                className="input-field"
                placeholder="Търси играч по име или имейл..."
                aria-label="Търси играч по име или имейл"
                value={playerSearch}
                onChange={(e) => setPlayerSearch(e.target.value)}
              />
              <button type="button" className="btn btn-gold" onClick={() => void loadTab('players')}>
                Търси
              </button>
            </div>
            <div className="admin-list">
              {players.length === 0 ? (
                <p className="admin-empty">Няма намерени играчи.</p>
              ) : (
                players.map((p) => (
                  <div key={p.id} className="admin-row">
                    <div className="admin-row-main">
                      <strong>{p.username}</strong> ({p.email}) •{' '}
                      <span style={{ color: '#f0c96e' }}>{p.role}</span> • {p.rankTitle} (Ниво {p.level})
                      <div className="admin-row-meta">
                        Elo: {p.eloRating} | Ранкови: {p.rankedWins}/{p.rankedGames} | Свободни: {p.casualWins}/{p.casualGames} | Статус: {p.status}
                      </div>
                    </div>
                    {p.role !== 'admin' && (
                      <div className="admin-actions">
                        <button
                          type="button"
                          className="btn"
                          onClick={async () => {
                            const next = p.status === 'active' ? 'suspended' : 'active';
                            await apiRequest(`/api/admin/players/${p.id}/status`, { method: 'PATCH', body: { status: next } });
                            await loadTab('players');
                          }}
                        >
                          {p.status === 'active' ? 'Спри профила' : 'Възстанови'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* MATCHES TAB */}
        {tab === 'matches' && (
          <div className="wood-panel admin-panel admin-stack">
            <div>
              <h3 className="admin-section-title">Активни мачове ({matchesData.active.length})</h3>
              {matchesData.active.length === 0 ? (
                <p className="admin-empty">Няма активни мачове в момента.</p>
              ) : (
                <div className="admin-list">
                  {matchesData.active.map((m) => (
                    <div key={m.matchId} className="admin-row">
                      <div className="admin-row-main">
                        <strong>{m.mode.toUpperCase()}</strong> • Рунд {m.roundNumber} • {m.phase}
                        <div className="admin-row-meta">Играчи: {m.players.join(', ')}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h3 className="admin-section-title">Завършени мачове ({matchesData.completed.length})</h3>
              {matchesData.completed.length === 0 ? (
                <p className="admin-empty">Още няма завършени мачове.</p>
              ) : (
                <div className="admin-list">
                  {matchesData.completed.map((m) => (
                    <div key={m.id} className="admin-row">
                      <div className="admin-row-main">
                        <strong>{m.mode.toUpperCase()} ({m.queueType})</strong> • {m.durationSeconds ?? 0} сек.
                        <div className="admin-row-meta">
                          {m.players.map((pl) => `#${pl.placement} ${pl.displayName} (${pl.finalScore})`).join(' | ')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* CONFIG TAB */}
        {tab === 'config' && (
          <div className="wood-panel admin-panel admin-stack">
            <h3 className="admin-section-title">Конфигурация на правила и бонуси</h3>
            {(['rules_quick', 'rules_classic'] as const).map((key) => {
              const cfg = configObj[key];
              if (!cfg) return null;
              return (
                <div key={key} className="parchment-panel admin-config-card">
                  <h4>{key === 'rules_quick' ? 'Бърз мач (Quick)' : 'Класически мач (Classic)'}</h4>
                  <div className="admin-config-grid">
                    {(
                      [
                        ['questionTimerSec', 'Таймер въпрос (сек)'],
                        ['tiebreakerTimerSec', 'Таймер Числов двубой (сек)'],
                        ['turnActionTimerSec', 'Таймер избор на ход (сек)'],
                        ['revealMultipleChoiceSec', 'Преглед на отговор — затворен (сек)'],
                        ['revealNumericalSec', 'Преглед на отговор — числов (сек)'],
                        ['castleAssaultRequiredWins', 'Победи за превземане на замък'],
                        ['bothWrongDefenderBonus', 'Защитен бонус при 2 грешни (т.)'],
                        ['castleBaseValue', 'Базова стойност на замък (т.)'],
                      ] as const
                    ).map(([field, label]) => (
                      <label key={field} className="admin-field">
                        {label}
                        <input
                          type="number"
                          className="input-field"
                          value={Number(cfg[field] ?? 0)}
                          onChange={(e) =>
                            setConfigObj({
                              ...configObj,
                              [key]: { ...cfg, [field]: Number(e.target.value) },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
            <button type="button" className="btn btn-gold admin-save" onClick={() => void handleSaveConfig()}>
              Запази конфигурацията
            </button>
          </div>
        )}

        {/* ANALYTICS TAB */}
        {tab === 'analytics' && analytics && (
          <div className="admin-stack">
            <div className="admin-metrics">
              {[
                ['Общо играчи', analytics.totalPlayers],
                ['Активни играчи', analytics.activePlayers7d],
                ['Изиграни мачове', analytics.matchesPlayed],
                ['Средна продължителност', `${analytics.avgMatchDurationSec} сек`],
                ['Точност на въпроси', `${analytics.overallQuestionAccuracy}%`],
              ].map(([label, val]) => (
                <div key={String(label)} className="parchment-panel admin-metric">
                  <div className="admin-metric-label">{label}</div>
                  <div className="admin-metric-value">{val}</div>
                </div>
              ))}
            </div>

            <div className="wood-panel admin-panel">
              <h3 className="admin-section-title">Въпроси по категории</h3>
              <div className="admin-list">
                {analytics.categoryStats.length === 0 ? (
                  <p className="admin-empty">Още няма статистика по категории.</p>
                ) : (
                  analytics.categoryStats.map((c) => (
                    <div key={c.category} className="admin-row">
                      <div className="admin-row-main">
                        <strong>{c.category}</strong>
                        <div className="admin-row-meta">
                          {c.totalQuestions} въпроса | Зададени: {c.timesAsked} | Точност: {c.accuracyPct}%
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="wood-panel admin-panel">
              <h3 className="admin-section-title">Най-трудни въпроси</h3>
              <div className="admin-list">
                {analytics.hardestQuestions.length === 0 ? (
                  <p className="admin-empty">Още няма достатъчно отговори за анализ.</p>
                ) : (
                  analytics.hardestQuestions.map((q) => (
                    <div key={q.id} className="admin-row">
                      <div className="admin-row-main">
                        <strong>{q.prompt}</strong>
                        <div className="admin-row-meta">
                          {q.category} • Зададен {q.timesAsked} пъти • Точност {q.accuracyPct}%
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="wood-panel admin-panel">
              <h3 className="admin-section-title">Мачове по режим</h3>
              <div className="admin-list">
                {analytics.modeBreakdown.length === 0 ? (
                  <p className="admin-empty">Още няма изиграни мачове.</p>
                ) : (
                  analytics.modeBreakdown.map((m) => (
                    <div key={`${m.mode}-${m.queueType}`} className="admin-row">
                      <div className="admin-row-main">
                        <strong>{m.mode.toUpperCase()}</strong> • {m.queueType}
                      </div>
                      <span className="admin-row-meta">{m.count} мача</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ScreenFrame>
  );
};
