import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  CHARACTERS,
  type BotDifficulty,
  type GameMode,
  type PublicMatchState,
  type QueueType,
  type UserProfile,
} from '@bulgarium/shared';
import type { PartySettings } from '@bulgarium/shared';
import { apiRequest, gameSocket, getStoredToken, setStoredToken } from './net/api.js';
import { audioEngine } from './audio/audioEngine.js';
import type { GraphicsQuality } from './engine/BulgariaMapRenderer.js';
import {
  AchievementsScreen,
  CustomizationScreen,
  HeroesScreen,
  HistoryScreen,
  JoinRoomScreen,
  LeaderboardScreen,
  MainMenuScreen,
  MatchmakingScreen,
  ModeSelectionScreen,
  PrivateLobbyScreen,
  ProfileScreen,
  ResultsScreen,
  SettingsScreen,
  type AchievementView,
  type DailyChallengeView,
  type HistoryView,
} from './screens/MenuScreens.js';
import { AdminDashboard } from './admin/AdminDashboard.js';
import { AuthScene } from './components/AuthScene.js';

const GameScreen = lazy(() =>
  import('./screens/GameScreen.js').then((module) => ({ default: module.GameScreen })),
);

const REDUCE_MOTION_KEY = 'bulgarium_reduce_motion';
const GRAPHICS_QUALITY_KEY = 'bulgarium_graphics_quality';

function readStoredReduceMotion(): boolean {
  try {
    const raw = localStorage.getItem(REDUCE_MOTION_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readStoredGraphicsQuality(): GraphicsQuality {
  try {
    const raw = localStorage.getItem(GRAPHICS_QUALITY_KEY);
    if (raw === 'high' || raw === 'balanced' || raw === 'economy') return raw;
  } catch {
    // ignore storage errors
  }
  return 'balanced';
}
type ScreenId =
  | 'loading'
  | 'login'
  | 'register'
  | 'nickname'
  | 'menu'
  | 'profile'
  | 'characters'
  | 'modes'
  | 'matchmaking'
  | 'private-create'
  | 'private-join'
  | 'game'
  | 'results'
  | 'leaderboard'
  | 'achievements'
  | 'customize'
  | 'history'
  | 'settings'
  | 'admin';

interface PrivateRoomView {
  roomCode: string;
  hostUserId: string;
  mode: GameMode;
  maxPlayers: number;
  botDifficulty: BotDifficulty;
  settings?: PartySettings;
  slots: Array<{
    playerId: string;
    userId: string | null;
    displayName: string;
    isBot: boolean;
    ready: boolean;
    outfitId: string;
    botDifficulty?: BotDifficulty;
    characterId: string;
  }>;
}

export const App: React.FC = () => {
  const [screen, setScreen] = useState<ScreenId>('loading');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Auth form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [nickname, setNickname] = useState('');
  const [nicknameChar, setNicknameChar] = useState('tsar_kaloyan');
  const [authBusy, setAuthBusy] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Match & Room state
  const [matchState, setMatchState] = useState<PublicMatchState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string>('');
  const [matchRewards, setMatchRewards] = useState<{
    xpEarned: number;
    eloDelta: number;
    newRank: string;
  } | null>(null);
  const [roomState, setRoomState] = useState<PrivateRoomView | null>(null);
  const [joinCode, setJoinCode] = useState('');

  // Mode config
  const [selectedMode, setSelectedMode] = useState<GameMode>('quick');
  const [selectedQueue, setSelectedQueue] = useState<QueueType>('casual');
  const [playerCount, setPlayerCount] = useState<number>(3);
  const [botDiff, setBotDiff] = useState<BotDifficulty>('medium');

  // Progression screens data
  const [leaderboardMode, setLeaderboardMode] = useState<'ranked' | 'casual'>('ranked');
  const [leaderboard, setLeaderboard] = useState<UserProfile[]>([]);
  const [achievements, setAchievements] = useState<AchievementView[]>([]);
  const [dailyChallenges, setDailyChallenges] = useState<DailyChallengeView[]>([]);
  const [matchHistory, setMatchHistory] = useState<HistoryView[]>([]);

  // Audio, Graphics & Accessibility settings
  const [audioCfg, setAudioCfg] = useState(() => audioEngine.getSettings());
  const [reduceMotion, setReduceMotion] = useState<boolean>(readStoredReduceMotion);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(readStoredGraphicsQuality);
  const previousScreenRef = useRef<ScreenId>('loading');
  const isMatchWinner = Boolean(myPlayerId && matchState?.winnerId === myPlayerId);

  useEffect(() => {
    audioEngine.setReduceMotion(reduceMotion);
    document.documentElement.dataset.reduceMotion = reduceMotion ? 'true' : 'false';
    try {
      localStorage.setItem(REDUCE_MOTION_KEY, String(reduceMotion));
    } catch {
      // ignore storage errors
    }
  }, [reduceMotion]);

  useEffect(() => {
    document.documentElement.dataset.graphicsQuality = graphicsQuality;
    try {
      localStorage.setItem(GRAPHICS_QUALITY_KEY, graphicsQuality);
    } catch {
      // ignore storage errors
    }
  }, [graphicsQuality]);

  useEffect(() => audioEngine.listenForActivation(), []);

  useEffect(() => {
    if (screen === 'game') {
      switch (matchState?.state) {
        case 'CASTLE_ASSAULT': audioEngine.setScene('siege'); break;
        case 'NUMERICAL_TIEBREAKER':
          audioEngine.setScene(matchState.combat?.returnContext === 'castle' ? 'siege' : 'warfare');
          break;
        case 'WAR':
        case 'TERRITORY_COMBAT': audioEngine.setScene('warfare'); break;
        case 'MATCH_FINISHED': break;
        default: audioEngine.setScene('exploration');
      }
    } else if (screen === 'results') {
      audioEngine.setScene(isMatchWinner ? 'victory' : 'defeat', matchState?.matchId);
    } else if (screen === 'matchmaking' || screen === 'private-create') {
      audioEngine.setScene('matchmaking');
    } else {
      audioEngine.setScene(screen === 'loading' ? null : 'menu');
    }
    if (previousScreenRef.current !== screen && user && screen !== 'game' && screen !== 'results') {
      audioEngine.playMenuTransition();
    }
    previousScreenRef.current = screen;
  }, [screen, user, matchState?.state, matchState?.combat?.returnContext, matchState?.matchId, isMatchWinner]);

  const changeMute = (muted: boolean) => {
    audioEngine.setMuted(muted);
    setAudioCfg(audioEngine.getSettings());
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  };
  const refreshProfile = async () => {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
      setUser(res.user);
    } catch {
      setStoredToken(null);
      setUser(null);
    }
  };

  // Boot & restore session
  useEffect(() => {
    const boot = async () => {
      const token = getStoredToken();
      if (token) {
        try {
          const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
          setUser(res.user);
          gameSocket.connect(token);
          setScreen('menu');
          return;
        } catch {
          setStoredToken(null);
        }
      }
      setTimeout(() => setScreen('login'), 500);
    };
    void boot();
  }, []);

  // Subscribe to WebSocket server events
  useEffect(() => {
    return gameSocket.subscribe((msg) => {
      if (msg.type === 'error' && typeof msg.message === 'string') {
        // A room that vanished (host left, server restarted) must not leave the
        // player stuck on a stale lobby screen.
        if (/стая с този код не е намерена/i.test(msg.message)) {
          setRoomState(null);
          setScreen('menu');
        }
        showToast(msg.message);
      } else if (msg.type === 'room:lost') {
        setRoomState(null);
        setScreen((cur) => (cur === 'private-create' ? 'menu' : cur));
        showToast('Връзката със стаята е прекъсната. Създай нова и сподели новия код.');
      } else if (msg.type === 'room:state' && msg.room) {
        setRoomState(msg.room as PrivateRoomView);
        setScreen('private-create');
      } else if (msg.type === 'match:state' && msg.state) {
        setMatchState(msg.state as PublicMatchState);
        if (typeof msg.playerId === 'string') setMyPlayerId(msg.playerId);
        setScreen('game');
      } else if (msg.type === 'match:resigned') {
        setMatchState(null);
        setMatchRewards(null);
        setRoomState(null);
        setScreen('menu');
        showToast('Отказа се от мача.');
      } else if (msg.type === 'match:ended' && msg.state) {
        const st = msg.state as PublicMatchState;
        setMatchState(st);
        if (typeof msg.playerId === 'string') setMyPlayerId(msg.playerId);
        setMatchRewards((msg.rewards as typeof matchRewards) ?? null);
        setScreen('results');
        void refreshProfile();
      }
    });
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setErrorMsg(null);
    const mail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) {
      setErrorMsg('Въведи валиден имейл адрес, например иван@пример.bg.');
      return;
    }
    if (!password) {
      setErrorMsg('Въведи паролата си.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: { email: mail, password },
        token: null,
      });
      setStoredToken(res.token);
      setUser(res.user);
      gameSocket.connect(res.token);
      setScreen('menu');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGuest = async () => {
    if (authBusy) return;
    setErrorMsg(null);
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/guest', {
        method: 'POST',
        token: null,
      });
      setStoredToken(res.token);
      setUser(res.user);
      gameSocket.connect(res.token);
      setScreen('menu');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setErrorMsg(null);
    const mail = regEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) {
      setErrorMsg('Въведи валиден имейл адрес, например иван@пример.bg.');
      return;
    }
    if (regPassword.length < 8) {
      setErrorMsg('Паролата трябва да е поне 8 знака.');
      return;
    }
    if (regPassword !== regConfirm) {
      setErrorMsg('Двете пароли не съвпадат.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: { email: mail, password: regPassword },
        token: null,
      });
      setStoredToken(res.token);
      setUser(res.user);
      setNickname('');
      setNicknameChar(res.user.characterId);
      setScreen('nickname');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const saveNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy || !user) return;
    setErrorMsg(null);
    const name = nickname.trim();
    if (name.length < 3) {
      setErrorMsg('Името трябва да е поне 3 знака.');
      return;
    }
    if (name.length > 24) {
      setErrorMsg('Името може да е най-много 24 знака.');
      return;
    }
    if (!/^[\p{L}\p{N}_ -]+$/u.test(name)) {
      setErrorMsg('Името може да съдържа букви, цифри, интервал, тире и долна черта.');
      return;
    }
    if (/^гост/i.test(name)) {
      setErrorMsg('Имената, започващи с „Гост“, са запазени.');
      return;
    }
    setAuthBusy(true);
    try {
      const named = await apiRequest<{ user: UserProfile }>('/api/profile/username', {
        method: 'PATCH',
        body: { username: name },
      });
      const customized = await apiRequest<{ user: UserProfile }>('/api/profile/customization', {
        method: 'PATCH',
        body: {
          characterId: nicknameChar,
          outfitId: named.user.outfitId,
          bannerId: named.user.bannerId,
          shieldId: named.user.shieldId,
        },
      });
      setUser(customized.user);
      const token = getStoredToken();
      if (token) gameSocket.connect(token);
      setScreen('menu');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async (next: ScreenId = 'login') => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    gameSocket.disconnect();
    setStoredToken(null);
    setUser(null);
    setScreen(next);
  };

  const openProfile = async () => {
    setScreen('profile');
    try {
      const [dc, hist] = await Promise.all([
        apiRequest<{ challenges: DailyChallengeView[] }>('/api/profile/daily-challenges'),
        apiRequest<{ matches: HistoryView[] }>('/api/profile/matches'),
        refreshProfile(),
      ]);
      setDailyChallenges(dc.challenges);
      setMatchHistory(hist.matches);
    } catch {
      // ignore
    }
  };

  const openLeaderboard = async (mode: 'ranked' | 'casual' = leaderboardMode) => {
    setLeaderboardMode(mode);
    setScreen('leaderboard');
    const res = await apiRequest<{ players: UserProfile[] }>(`/api/leaderboard?mode=${mode}`);
    setLeaderboard(res.players);
  };

  const openAchievements = async () => {
    setScreen('achievements');
    const res = await apiRequest<{ achievements: AchievementView[] }>('/api/profile/achievements');
    setAchievements(res.achievements);
  };

  const openHistory = async () => {
    setScreen('history');
    const res = await apiRequest<{ matches: HistoryView[] }>('/api/profile/matches');
    setMatchHistory(res.matches);
  };

  const copyInviteCode = async (code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(`Кодът ${code} е копиран!`);
    } catch {
      showToast(`Код за покана: ${code}`);
    }
  };
  const saveCustomization = async (patch: {
    characterId?: string;
    outfitId?: string;
    bannerId?: string;
    shieldId?: string;
  }) => {
    if (!user) return;
    const body = {
      characterId: patch.characterId ?? user.characterId,
      outfitId: patch.outfitId ?? user.outfitId,
      bannerId: patch.bannerId ?? user.bannerId,
      shieldId: patch.shieldId ?? user.shieldId,
    };
    const res = await apiRequest<{ user: UserProfile }>('/api/profile/customization', {
      method: 'PATCH',
      body,
    });
    setUser(res.user);
    showToast('Външният вид е обновен!');
  };

  const startQueue = (mode: GameMode, queueType: QueueType, fillWithBots: boolean) => {
    setSelectedMode(mode);
    setSelectedQueue(queueType);
    setScreen('matchmaking');
    gameSocket.send({
      type: 'queue:join',
      mode,
      queueType: queueType === 'private' ? 'casual' : queueType,
      playerCount,
      fillWithBots,
      botDifficulty: botDiff,
    });
  };

  // --- SCREEN 1: LOADING ---
  if (screen === 'loading') {
    return (
      <div className="loading-screen" role="status" aria-live="polite">
        <img src="/assets/art/ui/royal-crest.webp" alt="" />
        <h1 className="royal-title">BULGARIUM</h1>
        <p>Подготвяне на царските хроники и картата на България...</p>
      </div>
    );
  }

  // --- SCREEN 11/12/13: GAME SCREEN ---
  if (screen === 'game' && matchState) {
    return (
      <>
        <div className="portrait-guard">
          <h2 className="royal-title">Завъртете устройството</h2>
          <p style={{ color: '#ebdcb9', maxWidth: 320 }}>
            BULGARIUM е създадена за хоризонтален (landscape) режим на мобилни устройства.
          </p>
        </div>
        <Suspense
          fallback={
            <div className="atlas-loading" role="status">
              Зареждане на атласа…
            </div>
          }
        >
          <GameScreen
            state={matchState}
            myPlayerId={myPlayerId}
            reduceMotion={reduceMotion}
            muted={audioCfg.muted}
            onMute={changeMute}
            graphicsQuality={graphicsQuality}
            onSkipIntro={() => gameSocket.send({ type: 'match:skip_intro' })}
            onSelectCastle={(tid) => gameSocket.send({ type: 'match:select_castle', territoryId: tid })}
            onSelectTerritory={(territoryId) =>
              gameSocket.send({ type: 'match:select_territory', territoryId })
            }
            onSelectAttack={(tid) => gameSocket.send({ type: 'match:select_attack', targetTerritoryId: tid })}
            onAnswerMc={(idx) => gameSocket.send({ type: 'match:answer_mc', optionIndex: idx })}
            onAnswerNum={(val) => gameSocket.send({ type: 'match:answer_num', value: val })}
            onReportQuestion={async (qid) => {
              try {
                await apiRequest(`/api/questions/${qid}/report`, {
                  method: 'POST',
                  body: { reason: 'Съмнение за неточност във въпроса' },
                });
                showToast('Въпросът е докладван за проверка.');
              } catch {
                showToast('Докладът не беше изпратен. Опитай отново.');
              }
            }}
            onResign={() => gameSocket.send({ type: 'match:resign', matchId: matchState.matchId })}
          />
        </Suspense>
        {toast && (
          <div
            className="parchment-panel"
            style={{
              position: 'fixed',
              bottom: 16,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '8px 16px',
              zIndex: 90,
              fontWeight: 600,
            }}
          >
            {toast}
          </div>
        )}
      </>
    );
  }

  // --- SCREEN 20: ADMIN DASHBOARD ---
  if (screen === 'admin' && user && (user.role === 'admin' || user.role === 'moderator')) {
    return <AdminDashboard onBack={() => setScreen('menu')} />;
  }

  return (
    <div className="app-screen-root">
      {toast && <div className="global-royal-toast">{toast}</div>}

      {screen === 'login' && (
        <div className="auth-world" data-testid="login-screen">
          <AuthScene />
          <div className="auth-brand">
            <img src="/assets/art/ui/royal-crest.webp" alt="Герб на BULGARIUM" />
            <span>ЦАРСТВО НА ЗНАНИЕТО</span>
            <h1>BULGARIUM</h1>
            <p>Завладей България със знание и стратегия</p>
          </div>
          <form
            className="auth-parchment auth-login"
            onSubmit={handleLogin}
            noValidate
            aria-busy={authBusy}
          >
            <header className="auth-parchment-head">
              <img className="auth-mobile-crest" src="/assets/art/ui/royal-crest.webp" alt="" />
              <span className="auth-eyebrow">Портите на царството</span>
              <h2>Вход в царството</h2>
              <p className="auth-lede">Върни се на престола си и продължи своето завоевание.</p>
            </header>
            {errorMsg && (
              <div className="auth-error" role="alert">
                {errorMsg}
              </div>
            )}
            <div className="auth-field">
              <label htmlFor="login-email">Имейл</label>
              <input
                id="login-email"
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="иван@пример.bg"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={authBusy}
                autoFocus
              />
            </div>
            <div className="auth-field">
              <label htmlFor="login-password">Тайна дума</label>
              <div className="auth-input-wrap">
                <input
                  id="login-password"
                  type={showLoginPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Въведи тайната си дума"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={authBusy}
                />
                <button
                  type="button"
                  className="auth-reveal"
                  aria-pressed={showLoginPassword}
                  aria-label={showLoginPassword ? 'Скрий тайната дума' : 'Покажи тайната дума'}
                  onClick={() => setShowLoginPassword((v) => !v)}
                  disabled={authBusy}
                >
                  {showLoginPassword ? 'Скрий' : 'Покажи'}
                </button>
              </div>
            </div>
            <button
              type="submit"
              className="royal-action royal-action-dominant"
              data-testid="login-submit"
              disabled={authBusy}
            >
              <span className="royal-action-label">{authBusy ? 'Влизане…' : 'Влез в играта'}</span>
            </button>
            <div className="auth-divider" aria-hidden="true">
              <span>или</span>
            </div>
            <div className="auth-guest-row">
              <button
                type="button"
                className="auth-guest-button"
                onClick={() => void handleGuest()}
                disabled={authBusy}
                data-testid="guest-login"
              >
                {authBusy ? 'Подготовка…' : 'Влез като гост'}
              </button>
              <p className="auth-guest-note">Гост: приятелски стаи с код, без ранк и прогрес.</p>
            </div>
            <button
              type="button"
              className="auth-link auth-link-wide"
              onClick={() => {
                setErrorMsg(null);
                setScreen('register');
              }}
            >
              Нямаш герб? Създай владетел
            </button>
          </form>
        </div>
      )}

      {screen === 'register' && (
        <div className="auth-world" data-testid="register-screen">
          <AuthScene />
          <div className="auth-brand">
            <img src="/assets/art/ui/royal-crest.webp" alt="" />
            <span>НОВА ДИНАСТИЯ</span>
            <h1>BULGARIUM</h1>
            <p>Само имейл и парола. Името и героят идват след това.</p>
          </div>
          <form
            className="auth-parchment auth-register"
            onSubmit={handleRegister}
            noValidate
            aria-busy={authBusy}
            data-testid="register-form"
          >
            <header className="auth-parchment-head">
              <img className="auth-mobile-crest" src="/assets/art/ui/royal-crest.webp" alt="" />
              <span className="auth-eyebrow">Нова династия</span>
              <h2>Създай акаунт</h2>
              <p className="auth-lede">Първо портите, после гербът: име и владетел избираш веднага след регистрацията.</p>
            </header>
            {errorMsg && (
              <div className="auth-error" role="alert">
                {errorMsg}
              </div>
            )}
            <div className="auth-field">
              <label htmlFor="reg-email">Имейл</label>
              <input
                id="reg-email"
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="иван@пример.bg"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                disabled={authBusy}
                autoFocus
              />
              <p className="auth-help">Използва се за вход и за възстановяване на профила.</p>
            </div>
            <div className="auth-field">
              <label htmlFor="reg-password">Парола</label>
              <div className="auth-input-wrap">
                <input
                  id="reg-password"
                  type={showRegPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="new-password"
                  placeholder="Поне 8 знака"
                  minLength={8}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  disabled={authBusy}
                />
                <button
                  type="button"
                  className="auth-reveal"
                  aria-pressed={showRegPassword}
                  aria-label={showRegPassword ? 'Скрий паролата' : 'Покажи паролата'}
                  onClick={() => setShowRegPassword((v) => !v)}
                  disabled={authBusy}
                >
                  {showRegPassword ? 'Скрий' : 'Покажи'}
                </button>
              </div>
              <p className="auth-help">Поне 8 знака. Избягвай лесни за отгатване думи.</p>
            </div>
            <div className="auth-field">
              <label htmlFor="reg-confirm">Повтори паролата</label>
              <input
                id="reg-confirm"
                type={showRegPassword ? 'text' : 'password'}
                name="confirm"
                autoComplete="new-password"
                placeholder="Същата парола"
                value={regConfirm}
                onChange={(e) => setRegConfirm(e.target.value)}
                disabled={authBusy}
              />
            </div>
            <button
              type="submit"
              className="royal-action royal-action-dominant"
              disabled={authBusy}
              data-testid="register-submit"
            >
              <span className="royal-action-label">{authBusy ? 'Създаване…' : 'Продължи'}</span>
            </button>
            <button
              type="button"
              className="auth-link auth-link-wide"
              onClick={() => {
                setErrorMsg(null);
                setScreen('login');
              }}
            >
              Назад към портите
            </button>
          </form>
        </div>
      )}

      {screen === 'nickname' && user && (
        <div className="auth-world" data-testid="nickname-screen">
          <AuthScene />
          <div className="auth-brand">
            <img src="/assets/art/ui/royal-crest.webp" alt="" />
            <span>КЛЕТВАТА Е ПРИЕТА</span>
            <h1>BULGARIUM</h1>
            <p>Остава да избереш името, с което ще влезеш в хрониките.</p>
          </div>
          <form
            className="auth-parchment auth-register"
            onSubmit={saveNickname}
            noValidate
            aria-busy={authBusy}
            data-testid="nickname-form"
          >
            <header className="auth-parchment-head">
              <img className="auth-mobile-crest" src="/assets/art/ui/royal-crest.webp" alt="" />
              <span className="auth-eyebrow">Стъпка 2 от 2</span>
              <h2>Избери своето име</h2>
              <p className="auth-lede">Така ще те виждат съперниците в царството.</p>
            </header>
            {errorMsg && (
              <div className="auth-error" role="alert">
                {errorMsg}
              </div>
            )}
            <div className="auth-field">
              <label htmlFor="nickname-input">Име на владетеля</label>
              <input
                id="nickname-input"
                name="nickname"
                autoComplete="nickname"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="БоляринГеорги"
                minLength={3}
                maxLength={24}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                disabled={authBusy}
                autoFocus
                data-testid="nickname-input"
              />
              <p className="auth-help">3–24 знака: букви, цифри, интервал, тире или долна черта.</p>
            </div>
            <fieldset className="register-ruler-field">
              <legend>Избери своя герой</legend>
              <div className="register-rulers">
                {CHARACTERS.filter((c) => c.unlockLevel === 1).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={nicknameChar === c.id ? 'selected' : ''}
                    aria-pressed={nicknameChar === c.id}
                    onClick={() => setNicknameChar(c.id)}
                    disabled={authBusy}
                  >
                    <img src={`/assets/art/portraits/${c.id}.webp`} alt="" />
                    <span>{c.nameBg}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <button
              type="submit"
              className="royal-action royal-action-dominant"
              disabled={authBusy}
              data-testid="nickname-submit"
            >
              <span className="royal-action-label">
                {authBusy ? 'Запечатване…' : 'Запечатай клетвата'}
              </span>
            </button>
          </form>
        </div>
      )}

      {screen === 'menu' && user && (
        <MainMenuScreen
          user={user}
          mode={selectedQueue === 'ranked' ? 'ranked' : selectedMode}
          onSelectMode={(mode) => {
            setSelectedMode(mode === 'ranked' ? 'quick' : mode);
            setSelectedQueue(mode === 'ranked' ? 'ranked' : 'casual');
          }}
          onStart={() => startQueue(selectedMode, selectedQueue, true)}
          onModes={() => setScreen('modes')}
          onCreateRoom={() =>
            gameSocket.send({
              type: 'room:create',
              mode: selectedMode,
              maxPlayers: playerCount,
              botDifficulty: botDiff,
            })
          }
          onJoinRoom={() => setScreen('private-join')}
          onProfile={() => void openProfile()}
          onHeroes={() => setScreen('characters')}
          onCustomize={() => setScreen('customize')}
          onLeaderboard={() => void openLeaderboard('ranked')}
          onAchievements={() => void openAchievements()}
          onHistory={() => void openHistory()}
          onSettings={() => setScreen('settings')}
          onAdmin={user.role === 'admin' || user.role === 'moderator' ? () => setScreen('admin') : undefined}
          onLogout={() => void handleLogout()}
          onCreateAccount={() => void handleLogout('register')}
          activeRoomCode={roomState?.roomCode ?? null}
          onReturnToRoom={() => setScreen('private-create')}
        />
      )}

      {screen === 'modes' && user && (
        <ModeSelectionScreen
          selectedMode={selectedMode}
          selectedQueue={selectedQueue}
          playerCount={playerCount}
          botDiff={botDiff}
          setMode={setSelectedMode}
          setQueue={setSelectedQueue}
          setPlayerCount={setPlayerCount}
          setBotDiff={setBotDiff}
          onStartBots={() => startQueue(selectedMode, selectedQueue, true)}
          onStartHumans={() => startQueue(selectedMode, selectedQueue, false)}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'matchmaking' && (
        <MatchmakingScreen
          mode={selectedMode}
          playerCount={playerCount}
          onFillBots={() => startQueue(selectedMode, selectedQueue, true)}
          onCancel={() => {
            gameSocket.send({ type: 'queue:leave' });
            setScreen('menu');
          }}
        />
      )}

      {screen === 'private-create' && roomState && user && (
        <PrivateLobbyScreen
          roomCode={roomState.roomCode}
          host={roomState.hostUserId === user.id}
          mode={roomState.mode}
          maxPlayers={roomState.maxPlayers}
          settings={roomState.settings}
          onConfigure={(mode, maxPlayers, settings) =>
            gameSocket.send({ type: 'room:configure', roomCode: roomState.roomCode, mode, maxPlayers, settings })
          }
          slots={roomState.slots}
          myUserId={user.id}
          onReady={(ready) => gameSocket.send({ type: 'room:ready', ready })}
          botDiff={botDiff}
          setBotDiff={setBotDiff}
          onCopyCode={() => void copyInviteCode(roomState.roomCode)}
          onAddBot={() => gameSocket.send({ type: 'room:add_bot', difficulty: botDiff })}
          onRemoveBot={(id) => gameSocket.send({ type: 'room:remove_bot', slotPlayerId: id })}
          onStart={() => gameSocket.send({ type: 'room:start' })}
          onMinimize={() => setScreen('menu')}
          onLeave={() => {
            gameSocket.leaveRoom();
            setRoomState(null);
            setScreen('menu');
          }}
        />
      )}

      {screen === 'private-join' && (
        <JoinRoomScreen
          code={joinCode}
          setCode={setJoinCode}
          onJoin={() => gameSocket.send({ type: 'room:join', roomCode: joinCode.trim() })}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'results' && matchState && (
        <ResultsScreen
          state={matchState}
          myPlayerId={myPlayerId}
          rewards={matchRewards}
          onRematch={() => startQueue(selectedMode, selectedQueue, true)}
          onMenu={() => setScreen('menu')}
        />
      )}

      {screen === 'profile' && user && (
        <ProfileScreen
          user={user}
          challenges={dailyChallenges}
          recentMatches={matchHistory}
          onBack={() => setScreen('menu')}
          onHistory={() => void openHistory()}
          onAchievements={() => void openAchievements()}
        />
      )}

      {screen === 'characters' && user && (
        <HeroesScreen
          user={user}
          onSelect={(id) => void saveCustomization({ characterId: id })}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'customize' && user && (
        <CustomizationScreen
          user={user}
          onApply={(patch) => void saveCustomization(patch)}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'leaderboard' && (
        <LeaderboardScreen
          mode={leaderboardMode}
          players={leaderboard}
          onMode={(m) => void openLeaderboard(m)}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'achievements' && (
        <AchievementsScreen items={achievements} user={user} onBack={() => setScreen('menu')} />
      )}

      {screen === 'history' && user && (
        <HistoryScreen user={user} matches={matchHistory} onBack={() => setScreen('menu')} />
      )}

      {screen === 'settings' && (
        <SettingsScreen
          user={user}
          settings={audioCfg}
          reduceMotion={reduceMotion}
          graphicsQuality={graphicsQuality}
          onSetting={(k, v) => {
            if (k === 'master') audioEngine.setMaster(v);
            else if (k === 'music') audioEngine.setMusic(v);
            else audioEngine.setSfx(v);
            setAudioCfg(audioEngine.getSettings());
          }}
          onMute={changeMute}
          onMotion={setReduceMotion}
          onQuality={setGraphicsQuality}
          onLogout={() => void handleLogout()}
          onBack={() => setScreen('menu')}
        />
      )}
    </div>
  );
};
