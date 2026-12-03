import React from 'react';
import { BookOpen, ChartNoAxesColumnIncreasing, Crown, KeyRound, LogOut, Settings, Shield, Swords, Trophy, UserRound, Users, Zap } from 'lucide-react';
import '../styles/kingdom-menu.css';
import {
  CHARACTERS,
  COSMETICS,
  PLAYER_COLORS,
  DEFAULT_PARTY_SETTINGS,
  type PartySettings,
  BULGARIA_GEO_FEATURES,
  getTerritoriesForMode,
  getTerritoryOwnerTheme,
  type AchievementDefinition,
  xpForNextLevel,
  type BotDifficulty,
  type GameMode,
  type PublicMatchState,
  type QueueType,
  type UserProfile,
} from '@bulgarium/shared';
import { IllustratedPortrait } from '../components/IllustratedPortrait.js';
import { MenuWorld, RoyalButton, ScreenFrame } from '../components/MenuWorld.js';
import { PartySetup } from '../components/PartySetup.js';
import type { GraphicsQuality } from '../engine/BulgariaMapRenderer.js';

export interface DailyChallengeView {
  id: string;
  titleBg: string;
  progressValue: number;
  targetValue: number;
  xpReward: number;
  completed: boolean;
}

export interface AchievementView extends AchievementDefinition {
  unlocked: boolean;
}

export interface HistoryView {
  id: string;
  mode: string;
  queueType: string;
  durationSeconds: number | null;
  endedAt: string | null;
  players: Array<{
    userId: string | null;
    displayName: string;
    finalScore: number;
    placement: number;
    xpEarned: number;
    eloBefore: number | null;
    eloAfter: number | null;
    characterId: string;
    territoriesOwned: number;
  }>;
}

const RomanIcon = ({
  kind,
}: {
  kind:
    | 'play'
    | 'ranked'
    | 'room'
    | 'profile'
    | 'heroes'
    | 'custom'
    | 'leader'
    | 'achievement'
    | 'history'
    | 'settings';
}) => {
  const paths: Record<typeof kind, React.ReactNode> = {
    play: (
      <>
        <path d="M14 7L33 20 14 33Z" />
        <path d="M8 5H14V35H8Z" />
      </>
    ),
    ranked: (
      <>
        <path d="M10 31V20H17V31M21 31V12H28V31M32 31V6H39V31" />
        <path d="M7 34H42" />
      </>
    ),
    room: (
      <>
        <path d="M6 32V14L24 5 42 14V32" />
        <path d="M15 32V20H33V32M24 5V20" />
      </>
    ),
    profile: (
      <>
        <circle cx="24" cy="15" r="8" />
        <path d="M8 40Q10 26 24 26T40 40" />
      </>
    ),
    heroes: (
      <>
        <path d="M24 5L37 11V23Q37 35 24 42 11 35 11 23V11Z" />
        <path d="M17 22L22 27 32 16" />
      </>
    ),
    custom: (
      <>
        <path d="M9 34L34 9 40 15 15 40Z" />
        <path d="M29 8L41 20M8 30L18 40" />
      </>
    ),
    leader: (
      <>
        <path d="M9 38V19H18V38M20 38V10H29V38M31 38V24H40V38" />
        <path d="M7 41H42" />
      </>
    ),
    achievement: (
      <>
        <circle cx="24" cy="20" r="13" />
        <path d="M15 31L12 44 24 38 36 44 33 31" />
        <path d="M24 10L27 17 34 18 29 23 30 30 24 27 18 30 19 23 14 18 21 17Z" />
      </>
    ),
    history: (
      <>
        <circle cx="24" cy="24" r="17" />
        <path d="M24 13V25L33 30M10 9L5 16 13 17" />
      </>
    ),
    settings: (
      <>
        <circle cx="24" cy="24" r="7" />
        <path d="M24 5V11M24 37V43M5 24H11M37 24H43M10 10L15 15M33 33L38 38M38 10L33 15M15 33L10 38" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      {paths[kind]}
    </svg>
  );
};

export const MainMenuScreen: React.FC<{
  user: UserProfile;
  mode: GameMode | 'ranked';
  onSelectMode: (mode: GameMode | 'ranked') => void;
  onStart: () => void;
  onModes: () => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onProfile: () => void;
  onHeroes: () => void;
  onCustomize: () => void;
  onLeaderboard: () => void;
  onAchievements: () => void;
  onHistory: () => void;
  onSettings: () => void;
  onAdmin?: () => void;
  onLogout: () => void;
  onCreateAccount?: () => void;
  activeRoomCode?: string | null;
  onReturnToRoom?: () => void;
}> = ({
  user,
  mode,
  onSelectMode,
  onStart,
  onModes,
  onCreateRoom,
  onJoinRoom,
  onProfile,
  onHeroes,
  onCustomize,
  onLeaderboard,
  onAchievements,
  onHistory,
  onSettings,
  onAdmin,
  onLogout,
  onCreateAccount,
  activeRoomCode,
  onReturnToRoom,
}) => {
  const nextXp = xpForNextLevel(user.level);
  const prevXp = user.level > 1 ? xpForNextLevel(user.level - 1) : 0;
  const progress = Math.max(0, Math.min(100, ((user.xp - prevXp) / Math.max(1, nextXp - prevXp)) * 100));
  const character = CHARACTERS.find((c) => c.id === user.characterId) ?? CHARACTERS[0];

  const outfit = COSMETICS.find((item) => item.kind === 'outfit' && item.id === user.outfitId);
  const rulerArt = `/assets/art/court-rulers/${character.id}${outfit ? `-${outfit.id}` : ''}.webp`;
  const guest = user.isGuest;
  const modes = [
    { id: 'quick', label: 'Бърз', detail: '11 области', Icon: Zap },
    { id: 'classic', label: 'Класически', detail: '18 области', Icon: Crown },
    { id: 'ranked', label: 'Рангов', detail: `${user.eloRating} Elo`, Icon: Trophy },
  ] as const;
  const navigation = [
    { label: 'Профил', Icon: UserRound, open: onProfile },
    { label: 'Герои', Icon: Crown, open: onHeroes },
    { label: 'Хералдика', Icon: Shield, open: onCustomize },
    { label: 'Класация', Icon: ChartNoAxesColumnIncreasing, open: onLeaderboard },
    { label: 'Постижения', Icon: Trophy, open: onAchievements },
    { label: 'Хроники', Icon: BookOpen, open: onHistory },
    ...(onAdmin ? [{ label: 'Управление', Icon: Settings, open: onAdmin }] : []),
  ];
  const account = (
    <>
      <IllustratedPortrait characterId={user.characterId} outfitId={user.outfitId} size="avatar" alt="" />
      <span className="kingdom-account-copy">
        <strong>{user.username}</strong>
        <span>{guest ? 'Гост профил' : `${user.rankTitle} · Ниво ${user.level}`}</span>
      </span>
    </>
  );

  return (
    <MenuWorld screenKey={guest ? 'guest-hall' : 'main-menu'}>
      <div className={`kingdom-menu${guest ? ' kingdom-menu--guest' : ''}`} lang="bg" data-testid={guest ? 'guest-menu' : 'main-menu'}>
        <header className="kingdom-header">
          <div className="kingdom-brand">
            <img src="/assets/art/ui/royal-crest.webp" alt="" />
            <div><p>Царство на знанието</p><h1>BULGARIUM</h1></div>
          </div>
          <div className="kingdom-account">
            {guest ? <div className="kingdom-account-profile">{account}</div> : (
              <button type="button" className="kingdom-account-profile" onClick={onProfile} aria-label={`Профил: ${user.username}`}>{account}</button>
            )}
            <button type="button" className="kingdom-icon" onClick={onSettings} aria-label="Настройки" title="Настройки"><Settings aria-hidden="true" /></button>
            <button type="button" className="kingdom-icon" onClick={onLogout} aria-label="Изход" title="Изход"><LogOut aria-hidden="true" /></button>
          </div>
        </header>

        <div className="kingdom-stage">
          <section className="kingdom-play" aria-labelledby="kingdom-title">
            <div className="kingdom-intro">
              <p className="kingdom-eyebrow">{guest ? 'Само приятелски стаи' : 'Кралски двор'}</p>
              <h2 id="kingdom-title">{guest ? 'Приятелска зала' : 'Твоето царство те очаква'}</h2>
              <p>{guest ? 'Играй с приятели по код. Публичните мачове и прогресът изискват акаунт.' : 'Избери своя път към короната.'}</p>
            </div>
            {guest ? (
              <RoyalButton dominant className="kingdom-start" onClick={onCreateRoom} data-testid="guest-create-room"><Users aria-hidden="true" /> СЪЗДАЙ СТАЯ</RoyalButton>
            ) : (
              <>
                <RoyalButton dominant className="kingdom-start" onClick={onStart} data-testid="play-main-btn"><Swords aria-hidden="true" /> ЗАПОЧНИ ИГРА</RoyalButton>
                <fieldset className="kingdom-modes" aria-label="Режим на игра">
                  {modes.map(({ id, label, detail, Icon }) => (
                    <label key={id} className="kingdom-mode">
                      <input type="radio" name="kingdom-mode" value={id} checked={mode === id} onChange={() => onSelectMode(id)} data-testid={`${id}-match-btn`} />
                      <Icon aria-hidden="true" />
                      <span><strong>{label}</strong><small>{detail}</small></span>
                    </label>
                  ))}
                </fieldset>
              </>
            )}
            <div className="kingdom-room-actions">
              {!guest && <button type="button" onClick={onCreateRoom}><Users aria-hidden="true" /> Създай стая</button>}
              <button type="button" onClick={onJoinRoom}><KeyRound aria-hidden="true" /> Влез с код</button>
              {activeRoomCode && onReturnToRoom && <button type="button" onClick={onReturnToRoom}>В стаята · {activeRoomCode}</button>}
            </div>
            {!guest && <button type="button" className="kingdom-setup" onClick={onModes}>Настройки на мача</button>}
            {guest && onCreateAccount && <button type="button" className="kingdom-setup" onClick={onCreateAccount}>Създай акаунт</button>}
          </section>

          <figure className="kingdom-ruler">
            <img className="kingdom-ruler-art" src={rulerArt} alt="" width="512" height="640" draggable={false} />
            <figcaption className="kingdom-plaque">
              <p className="kingdom-eyebrow">{character.titleBg}</p>
              <h2 title={character.loreBg}>{character.nameBg}</h2>
              {!guest && (
                <>
                  <div className="kingdom-progress-label"><span>{user.rankTitle} · Ниво {user.level}</span><span>{user.xp} / {nextXp} XP</span></div>
                  <progress max={100} value={progress} aria-label="Прогрес към следващото ниво" aria-valuetext={`${user.xp} от ${nextXp} XP`} />
                </>
              )}
            </figcaption>
          </figure>
        </div>

        {!guest && (
          <nav className="kingdom-nav" aria-label="Дворцова навигация">
            {navigation.map(({ label, Icon, open }) => (
              <button type="button" key={label} onClick={open}><Icon aria-hidden="true" /><span>{label}</span></button>
            ))}
          </nav>
        )}
      </div>
    </MenuWorld>
  );
};

export const ModeSelectionScreen: React.FC<{
  selectedMode: GameMode;
  selectedQueue: QueueType;
  playerCount: number;
  botDiff: BotDifficulty;
  setMode: (v: GameMode) => void;
  setQueue: (v: QueueType) => void;
  setPlayerCount: (v: number) => void;
  setBotDiff: (v: BotDifficulty) => void;
  onStartBots: () => void;
  onStartHumans: () => void;
  onBack: () => void;
}> = ({
  selectedMode,
  selectedQueue,
  playerCount,
  botDiff,
  setMode,
  setQueue,
  setPlayerCount,
  setBotDiff,
  onStartBots,
  onStartHumans,
  onBack,
}) => (
  <ScreenFrame
    title="Военен съвет"
    subtitle="Подреди силите, избери картата и призови владетелите."
    onBack={onBack}
    wide
    testId="mode-selection"
  >
    <div className="mode-scroll-layout">
      <div className="mode-illustration">
        <img src="/assets/art/backgrounds/auth-castle.webp" alt="Средновековна крепост преди битка" />
        <div>
          <span>Карта на похода</span>
          <strong>{selectedMode === 'quick' ? 'Бърза кампания' : 'Велика кампания'}</strong>
          <p>
            {selectedMode === 'quick'
              ? '11 големи области за напрегната война.'
              : '18 области за съюзи, обсади и дълга стратегия.'}
          </p>
        </div>
      </div>
      <div className="mode-config-column">
        <fieldset className="ornate-fieldset">
          <legend>Размах на кампанията</legend>
          <div className="choice-runes">
            <button className={selectedMode === 'quick' ? 'selected' : ''} onClick={() => setMode('quick')}>
              <b>Бърза</b>
              <span>11 области</span>
            </button>
            <button
              className={selectedMode === 'classic' ? 'selected' : ''}
              onClick={() => setMode('classic')}
            >
              <b>Класическа</b>
              <span>18 области</span>
            </button>
          </div>
        </fieldset>
        <fieldset className="ornate-fieldset">
          <legend>Слава</legend>
          <div className="choice-runes">
            <button
              className={selectedQueue === 'casual' ? 'selected' : ''}
              onClick={() => setQueue('casual')}
            >
              <b>Свободна</b>
              <span>Без промяна на Elo</span>
            </button>
            <button
              className={selectedQueue === 'ranked' ? 'selected' : ''}
              onClick={() => setQueue('ranked')}
            >
              <b>Ранкова</b>
              <span>Състезателен Elo</span>
            </button>
          </div>
        </fieldset>
        <div className="config-row">
          <div>
            <span>Владетели</span>
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                className={playerCount === n ? 'selected' : ''}
                onClick={() => setPlayerCount(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <div>
            <span>Мъдрост на AI</span>
            {(
              [
                ['easy', 'Лесен'],
                ['medium', 'Среден'],
                ['hard', 'Труден'],
                ['expert', 'Експерт'],
              ] as Array<[BotDifficulty, string]>
            ).map(([v, l]) => (
              <button key={v} className={botDiff === v ? 'selected' : ''} onClick={() => setBotDiff(v)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="screen-action-row">
          <RoyalButton dominant onClick={onStartBots}>
            Започни с владетели AI
          </RoyalButton>
          <RoyalButton onClick={onStartHumans}>Търси реални играчи</RoyalButton>
        </div>
      </div>
    </div>
  </ScreenFrame>
);

export const MatchmakingScreen: React.FC<{
  mode: GameMode;
  playerCount: number;
  onFillBots: () => void;
  onCancel: () => void;
}> = ({ mode, playerCount, onFillBots, onCancel }) => (
  <ScreenFrame
    title="Събиране на владетелите"
    subtitle={`${mode === 'quick' ? 'Бърза' : 'Класическа'} кампания · ${playerCount} места`}
    onBack={onCancel}
    testId="matchmaking-screen"
  >
    <div className="matchmaking-stage">
      <div className="searching-seal">
        <img src="/assets/art/ui/royal-crest.webp" alt="" />
        <i />
        <i />
        <i />
      </div>
      <h2>Вестоносците препускат...</h2>
      <p>Търсим достойни владетели с близка слава и готови знамена.</p>
      <div className="search-progress">
        <i />
      </div>
      <RoyalButton onClick={onFillBots}>Попълни свободните тронове с AI</RoyalButton>
    </div>
  </ScreenFrame>
);

export function ProfileScreen({
  user,
  challenges,
  recentMatches,
  onBack,
  onHistory,
  onAchievements,
}: {
  user: UserProfile;
  challenges: DailyChallengeView[];
  recentMatches: HistoryView[];
  onBack: () => void;
  onHistory: () => void;
  onAchievements: () => void;
}) {
  const wins = user.rankedWins + user.casualWins;
  const games = user.rankedGames + user.casualGames;
  return (
    <ScreenFrame title="Кралска летопис" onBack={onBack} wide testId="profile-screen">
      <div className="profile-tapestry">
        <div className="profile-hero">
          <IllustratedPortrait characterId={user.characterId} outfitId={user.outfitId} size="hero" />
          <div className="rank-medallion">
            <img src="/assets/art/achievements/crown.webp" alt="" />
            <span>{user.rankTitle}</span>
            <b>Ниво {user.level}</b>
          </div>
        </div>
        <div className="profile-ledger">
          <h2>{user.username}</h2>
          <span className="elo-ribbon">{user.eloRating} Elo</span>
          <label className="xp-meter">
            {user.xp} / {xpForNextLevel(user.level)} XP{' '}
            <progress max={xpForNextLevel(user.level)} value={user.xp} />
          </label>
          <div className="stat-gems">
            {[
              [wins, 'Победи'],
              [games - wins, 'Загуби'],
              [user.territoriesConquered, 'Завладени области'],
              [`${user.questionsCorrect}/${user.questionsAnswered}`, 'Верни отговори'],
            ].map(([value, name]) => (
              <div key={name}>
                <b>{value}</b>
                <span>{name}</span>
              </div>
            ))}
          </div>
          {challenges.length > 0 && (
            <>
              <h3>Дневни повели</h3>
              <div className="challenge-list">
                {challenges.map((c) => (
                  <div key={c.id}>
                    <span>{c.titleBg}</span>
                    <progress max={c.targetValue} value={c.progressValue} />
                    <b>
                      {c.progressValue}/{c.targetValue} · +{c.xpReward} XP
                    </b>
                  </div>
                ))}
              </div>
            </>
          )}
          {recentMatches.length > 0 && (
            <section>
              <h3>Последни походи</h3>
              <ul>
                {recentMatches.slice(0, 3).map((m) => (
                  <li key={m.id}>
                    {m.mode === 'quick' ? 'Бърз поход' : 'Класическа кампания'} ·{' '}
                    {m.endedAt && new Date(m.endedAt).toLocaleDateString('bg-BG')} · Място{' '}
                    {m.players.find((p) => p.userId === user.id)?.placement}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="screen-action-row">
            <RoyalButton onClick={onAchievements}>Постижения</RoyalButton>
            <RoyalButton onClick={onHistory}>Хроника на мачовете</RoyalButton>
          </div>
        </div>
      </div>
    </ScreenFrame>
  );
}

export const HeroesScreen: React.FC<{
  user: UserProfile;
  onSelect: (id: string) => void;
  onBack: () => void;
}> = ({ user, onSelect, onBack }) => (
  <ScreenFrame
    title="Зала на владетелите"
    subtitle="Избери лицето, което ще поведе твоето царство."
    onBack={onBack}
    wide
    testId="heroes-screen"
  >
    <div className="hero-gallery">
      {CHARACTERS.map((c) => {
        const unlocked = user.level >= c.unlockLevel;
        const active = user.characterId === c.id;
        return (
          <article key={c.id} className={`hero-card ${active ? 'active' : ''} ${!unlocked ? 'locked' : ''}`}>
            <IllustratedPortrait characterId={c.id} size="card" />
            <div>
              <span>{c.titleBg}</span>
              <h2>{c.nameBg}</h2>
              <p>{c.loreBg}</p>
            </div>
            <button
              type="button"
              disabled={!unlocked || active}
              aria-pressed={active}
              onClick={() => onSelect(c.id)}
            >
              {active ? 'Избран владетел' : unlocked ? 'Избери' : `Ниво ${c.unlockLevel}`}
            </button>
          </article>
        );
      })}
    </div>
  </ScreenFrame>
);

export function CustomizationScreen({
  user,
  onApply,
  onBack,
}: {
  user: UserProfile;
  onApply: (patch: { outfitId?: string; bannerId?: string; shieldId?: string }) => void;
  onBack: () => void;
}) {
  const banner = COSMETICS.find((item) => item.id === user.bannerId && item.kind === 'banner');
  const shield = COSMETICS.find((item) => item.id === user.shieldId && item.kind === 'shield');
  return (
    <ScreenFrame title="Кралска хералдика" onBack={onBack} wide testId="customization-screen">
      <div className="customization-layout">
        <div className="custom-preview">
          {banner && (
            <div
              className="preview-banner"
              style={{ backgroundColor: banner.primaryColor, color: banner.secondaryColor }}
              title={banner.nameBg}
            >
              <RomanIcon kind="room" />
            </div>
          )}
          <IllustratedPortrait characterId={user.characterId} outfitId={user.outfitId} size="hero" />
          {shield && (
            <div
              className="shield-preview"
              style={{ backgroundColor: shield.primaryColor, color: shield.secondaryColor }}
              title={shield.nameBg}
            >
              <RomanIcon kind="heroes" />
            </div>
          )}
          <h2>{user.username}</h2>
          <span>{user.rankTitle}</span>
        </div>
        <div className="cosmetic-cabinet">
          {(['outfit', 'banner', 'shield'] as const).map((kind) => (
            <section key={kind}>
              <h3>
                {kind === 'outfit'
                  ? 'Облекло и броня'
                  : kind === 'banner'
                    ? 'Кралски знамена'
                    : 'Щитове и емблеми'}
              </h3>
              <div>
                {COSMETICS.filter((item) => item.kind === kind).map((item) => {
                  const current = item.id === user[`${kind}Id`];
                  const unlocked = user.level >= item.unlockLevel;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={current ? 'selected' : ''}
                      disabled={!unlocked}
                      aria-pressed={current}
                      onClick={() => onApply({ [`${kind}Id`]: item.id })}
                    >
                      <i style={{ background: item.primaryColor }} />
                      <b>{item.nameBg}</b>
                      <span>{current ? 'Избрано' : unlocked ? 'Отключено' : `Ниво ${item.unlockLevel}`}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </ScreenFrame>
  );
}

export const LeaderboardScreen: React.FC<{
  mode: 'ranked' | 'casual';
  players: UserProfile[];
  onMode: (m: 'ranked' | 'casual') => void;
  onBack: () => void;
}> = ({ mode, players, onMode, onBack }) => (
  <ScreenFrame
    title="Стълбата на славата"
    subtitle="Най-могъщите владетели на BULGARIUM."
    onBack={onBack}
    wide
    testId="leaderboard-screen"
    actions={
      <div className="tab-seals">
        <button className={mode === 'ranked' ? 'active' : ''} onClick={() => onMode('ranked')}>
          Ранкова
        </button>
        <button className={mode === 'casual' ? 'active' : ''} onClick={() => onMode('casual')}>
          Свободна
        </button>
      </div>
    }
  >
    <div className="leaderboard-table">
      {players.length === 0 ? (
        <div className="empty-chronicle">
          <img src="/assets/art/achievements/crown.webp" alt="" />
          <h2>Класацията още очаква своите владетели</h2>
          <p>Изгради слава в първите си походи, за да се изкачиш в списъка.</p>
        </div>
      ) : (
        players.map((p, i) => (
          <div key={p.id} className={i < 3 ? 'podium-row' : ''}>
            <span className="leader-position">{i + 1}</span>
            <IllustratedPortrait
              characterId={p.characterId}
              size="avatar"
              ringColor={i === 0 ? '#f0c96e' : '#8a6723'}
            />
            <div>
              <b>{p.username}</b>
              <span>
                {p.rankTitle} · Ниво {p.level}
              </span>
            </div>
            <div className="leader-wins">
              {p.rankedWins + p.casualWins}
              <span>победи</span>
            </div>
            <strong>{mode === 'ranked' ? `${p.eloRating} Elo` : `${p.casualWins} победи`}</strong>
          </div>
        ))
      )}
    </div>
  </ScreenFrame>
);

const ACH_ICONS = ['crown', 'scroll', 'book', 'sword', 'castle', 'shield'];
export function AchievementsScreen({
  items,
  user,
  onBack,
}: {
  items: AchievementView[];
  user: UserProfile | null;
  onBack: () => void;
}) {
  const progress: Record<string, number | undefined> = {
    first_win: (user && user.rankedWins + user.casualWins) || 0,
    scholar_10: user?.questionsCorrect,
    scholar_50: user?.questionsCorrect,
    conqueror_15: user?.territoriesConquered,
    castle_siege: (user && user.rankedGames + user.casualGames) || 0,
    ranked_1300: user?.eloRating,
  };
  return (
    <ScreenFrame title="Орден на подвизите" onBack={onBack} wide testId="achievements-screen">
      <div className="achievement-gallery">
        {items.length === 0 ? (
          <div className="empty-chronicle">
            <img src="/assets/art/achievements/shield.webp" alt="" />
            <h2>Орденът все още е запечатан</h2>
            <p>Изпълни първите си подвизи, за да отвориш залата на славата.</p>
          </div>
        ) : (
          items.map((item) => {
            const current = item.unlocked
              ? item.targetValue
              : Math.min(item.targetValue, progress[item.code] ?? 0);
            return (
              <article key={item.id} className={item.unlocked ? 'unlocked' : 'locked'}>
                <img
                  src={`/assets/art/achievements/${ACH_ICONS.includes(item.icon) ? item.icon : 'shield'}.webp`}
                  alt=""
                />
                <div>
                  <span>{item.unlocked ? 'Отключено' : 'Заключено'}</span>
                  <h2>{item.nameBg}</h2>
                  <p>{item.descriptionBg}</p>
                  <progress aria-label={`Напредък: ${item.nameBg}`} max={item.targetValue} value={current} />
                  <b>
                    {current}/{item.targetValue} · +{item.xpReward} XP
                  </b>
                </div>
              </article>
            );
          })
        )}
      </div>
    </ScreenFrame>
  );
}

export function HistoryScreen({
  user,
  matches,
  onBack,
}: {
  user: UserProfile | null;
  matches: HistoryView[];
  onBack: () => void;
}) {
  return (
    <ScreenFrame title="Хроники на войните" onBack={onBack} wide testId="history-screen">
      <div className="history-scroll">
        {matches.length === 0 ? (
          <div className="empty-chronicle">
            <img src="/assets/art/achievements/scroll.webp" alt="" />
            <h2>Още няма завършени походи</h2>
          </div>
        ) : (
          matches.map((m) => {
            const mine = m.players.find((p) => p.userId === user?.id);
            return (
              <article key={m.id} className={mine?.placement === 1 ? 'victory' : 'defeat'}>
                <div className="history-result">
                  <span>{mine?.placement === 1 ? 'Победа' : 'Поражение'}</span>
                  <b>#{mine?.placement ?? '–'}</b>
                </div>
                <div>
                  <h3>{m.mode === 'quick' ? 'Бърз поход' : 'Класическа кампания'}</h3>
                  <span>
                    {m.endedAt && new Date(m.endedAt).toLocaleDateString('bg-BG')} · {m.durationSeconds ?? 0}{' '}
                    сек. ·{' '}
                    {m.queueType === 'ranked' ? 'Ранков' : m.queueType === 'private' ? 'Частен' : 'Свободен'}
                  </span>
                  <div className="history-opponents">
                    {m.players.map((p, index) => (
                      <span key={index}>
                        <IllustratedPortrait characterId={p.characterId} size="avatar" alt="" />
                        {p.displayName} · {p.territoriesOwned} обл.
                      </span>
                    ))}
                  </div>
                </div>
                {mine && (
                  <strong>
                    {mine.finalScore} т.<small>+{mine.xpEarned} XP</small>
                  </strong>
                )}
              </article>
            );
          })
        )}
      </div>
    </ScreenFrame>
  );
}

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  high: 'Високо качество',
  balanced: 'Балансирано',
  economy: 'Пестене на енергия',
};
export function SettingsScreen({
  user,
  settings,
  reduceMotion,
  graphicsQuality,
  onSetting,
  onMute,
  onMotion,
  onQuality,
  onLogout,
  onBack,
}: {
  user: UserProfile | null;
  settings: { master: number; music: number; sfx: number; muted: boolean };
  reduceMotion: boolean;
  graphicsQuality: GraphicsQuality;
  onSetting: (k: 'master' | 'music' | 'sfx', v: number) => void;
  onMute: (v: boolean) => void;
  onMotion: (v: boolean) => void;
  onQuality: (v: GraphicsQuality) => void;
  onLogout: () => void;
  onBack: () => void;
}) {
  return (
    <ScreenFrame title="Кралски настройки" onBack={onBack} testId="settings-screen">
      <div className="settings-ledger">
        <section>
          <h2>Звук</h2>
          {(
            [
              ['master', 'Обща сила'],
              ['music', 'Музика'],
              ['sfx', 'Ефекти'],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <span>
                {label}
                <b>{Math.round(settings[key] * 100)}%</b>
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step=".05"
                value={settings[key]}
                onChange={(e) => onSetting(key, Number(e.target.value))}
              />
            </label>
          ))}
          <label className="settings-toggle">
            <input type="checkbox" checked={settings.muted} onChange={(e) => onMute(e.target.checked)} />{' '}
            Заглуши всички звуци
          </label>
        </section>
        <section>
          <h2>Картина и достъпност</h2>
          <label className="settings-toggle">
            <input type="checkbox" checked={reduceMotion} onChange={(e) => onMotion(e.target.checked)} />{' '}
            Намалено движение
          </label>
          <div className="quality-choice" role="group" aria-label="Графично качество">
            {(Object.keys(QUALITY_LABELS) as GraphicsQuality[]).map((quality) => (
              <button
                key={quality}
                type="button"
                className={quality === graphicsQuality ? 'selected' : ''}
                aria-pressed={quality === graphicsQuality}
                onClick={() => onQuality(quality)}
              >
                {QUALITY_LABELS[quality]}
              </button>
            ))}
          </div>
          {user && (
            <>
              <h2>Профил</h2>
              <p>
                {user.username} · {user.email}
              </p>
              <RoyalButton onClick={onLogout}>Изход от профила</RoyalButton>
            </>
          )}
        </section>
      </div>
    </ScreenFrame>
  );
}

const BOT_LABELS: Record<BotDifficulty, string> = {
  easy: 'Лесен',
  medium: 'Среден',
  hard: 'Труден',
  expert: 'Експерт',
};
export function PrivateLobbyScreen({
  roomCode,
  host,
  mode,
  maxPlayers,
  settings = DEFAULT_PARTY_SETTINGS,
  onConfigure,
  slots,
  myUserId,
  onReady,
  botDiff,
  setBotDiff,
  onCopyCode,
  onAddBot,
  onRemoveBot,
  onStart,
  onLeave,
  onMinimize,
}: {
  roomCode: string;
  host: boolean;
  mode: GameMode;
  maxPlayers: number;
  settings?: PartySettings;
  onConfigure: (mode: GameMode, maxPlayers: number, settings: PartySettings) => void;
  myUserId: string;
  onReady: (ready: boolean) => void;
  slots: {
    playerId: string;
    userId: string | null;
    ready: boolean;
    outfitId: string;
    displayName: string;
    isBot: boolean;
    botDifficulty?: BotDifficulty;
    characterId: string;
  }[];
  botDiff: BotDifficulty;
  setBotDiff: (v: BotDifficulty) => void;
  onCopyCode: () => void;
  onAddBot: () => void;
  onRemoveBot: (id: string) => void;
  onStart: () => void;
  onLeave: () => void;
  /** Leave the lobby view but keep the player (and room) alive. */
  onMinimize: () => void;
}) {
  const [configuring, setConfiguring] = React.useState(false);
  return (
    <ScreenFrame
      title="Съвет на владетелите"
      subtitle={`${mode === 'quick' ? 'Бърз поход' : 'Класическа кампания'} · ${slots.length}/${maxPlayers} владетели`}
      onBack={onMinimize}
      wide
      testId="private-lobby"
      actions={
        <>
          <button
            type="button"
            className="room-code-seal"
            onClick={onCopyCode}
            aria-label={`Копирай код ${roomCode}`}
          >
            <span>Копирай покана</span>
            <b>{roomCode}</b>
          </button>
          <button type="button" className="court-text-button" onClick={onLeave}>
            Напусни стаята
          </button>
        </>
      }
    >
      <div className="lobby-chamber">
        <div className="party-lobby-summary">
          <p><strong>{settings.durationMinutes ? `${settings.durationMinutes} минути` : 'Без лимит'}</strong> · {settings.categories?.join(', ') ?? 'Всички теми'}</p>
          {host && <RoyalButton onClick={() => setConfiguring(true)}>Настройки на играта</RoyalButton>}
        </div>
        {host && configuring && (
          <PartySetup mode={mode} maxPlayers={maxPlayers} occupied={slots.length} settings={settings}
            onClose={() => setConfiguring(false)} onSave={onConfigure} />
        )}
        <div className="throne-row">
          {Array.from({ length: maxPlayers }, (_, i) => {
            const slot = slots[i];
            return (
              <article key={i} className={slot ? 'occupied' : 'empty'}>
                {slot ? (
                  <>
                    <IllustratedPortrait
                      characterId={slot.characterId}
                      outfitId={slot.outfitId}
                      size="card"
                      ringColor={PLAYER_COLORS[i]?.primary}
                    />
                    <span>
                      {slot.isBot ? `AI · ${BOT_LABELS[slot.botDifficulty ?? 'medium']}` : 'В стаята'}
                    </span>
                    <h3>{slot.displayName}</h3>
                    <span className="lobby-ready" data-ready={slot.ready}>
                      {slot.ready ? 'Готов' : 'Не е готов'}
                    </span>
                    {slot.userId === myUserId && (
                      <button
                        type="button"
                        aria-pressed={slot.ready}
                        onClick={() => onReady(!slot.ready)}
                      >
                        {slot.ready ? 'Отмени готовността' : 'Отбележи готовност'}
                      </button>
                    )}
                    {host && slot.isBot && (
                      <button type="button" onClick={() => onRemoveBot(slot.playerId)}>
                        Премахни
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <img className="vacant-crest" src="/assets/art/ui/royal-crest.webp" alt="" />
                    <h3>Свободен трон</h3>
                  </>
                )}
              </article>
            );
          })}
        </div>
        {host && (
          <div className="screen-action-row">
            <label className="lobby-difficulty">
              Трудност на AI{' '}
              <select value={botDiff} onChange={(e) => setBotDiff(e.target.value as BotDifficulty)}>
                {(Object.entries(BOT_LABELS) as [BotDifficulty, string][]).map(([id, label]) => (
                  <option value={id} key={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <RoyalButton onClick={onAddBot} disabled={slots.length >= maxPlayers}>
              Добави AI
            </RoyalButton>
            <RoyalButton dominant onClick={onStart} disabled={slots.length < 2}>
              Започни похода
            </RoyalButton>
          </div>
        )}
      </div>
    </ScreenFrame>
  );
}

export const JoinRoomScreen: React.FC<{
  code: string;
  setCode: (v: string) => void;
  onJoin: () => void;
  onBack: () => void;
}> = ({ code, setCode, onJoin, onBack }) => (
  <ScreenFrame
    title="Влез във военен съвет"
    subtitle="Въведи руническия код от своя съюзник."
    onBack={onBack}
    testId="join-room-screen"
  >
    <form
      className="join-room-altar"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim().length >= 4) onJoin();
      }}
    >
      <img src="/assets/art/ui/royal-crest.webp" alt="" />
      <label>
        Код на стаята
        <input
          name="roomCode"
          value={code}
          maxLength={6}
          placeholder="K7M9PQ"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
      </label>
      <RoyalButton dominant type="submit" disabled={code.trim().length < 4}>
        Отвори портите
      </RoyalButton>
    </form>
  </ScreenFrame>
);

const CASTLE_ART = ['royal-blue', 'forest-green', 'garnet-red', 'antique-gold'];

export function ResultsScreen({
  state,
  myPlayerId,
  rewards,
  onRematch,
  onMenu,
}: {
  state: PublicMatchState;
  myPlayerId: string;
  rewards: { xpEarned: number; eloDelta: number; newRank: string } | null;
  onRematch: () => void;
  onMenu: () => void;
}) {
  const winner = state.players.find((p) => p.id === state.winnerId);
  const won = winner?.id === myPlayerId;
  const placement = state.placementOrder;
  const standings = [...state.players].sort((a, b) => placement
    ? placement.indexOf(a.id) - placement.indexOf(b.id)
    : Number(b.id === state.winnerId) - Number(a.id === state.winnerId) || b.score - a.score);
  const geometry = BULGARIA_GEO_FEATURES;
  const territories = getTerritoriesForMode(state.mode);
  return (
    <MenuWorld screenKey="results">
      <div className={`victory-screen ${won ? 'won' : 'lost'}`} data-testid="results-screen">
        <div className="victory-character">
          {winner && (
            <IllustratedPortrait characterId={winner.characterId} outfitId={winner.outfitId} size="hero" />
          )}
          <svg
            className="victory-atlas"
            role="img"
            aria-label="Владения в края на мача"
            viewBox={`0 0 ${geometry.worldWidth} ${geometry.worldHeight}`}
          >
            <polygon
              points={geometry.outline.map((pt) => pt.join(',')).join(' ')}
              fill="#d5bf90"
              stroke="#9f7840"
              strokeWidth="6"
            />
            {territories.map((area) => {
              const owner = getTerritoryOwnerTheme(state.territories[area.id], state.players);
              return (
                <polygon
                  key={area.id}
                  points={area.polygon.map((pt) => pt.join(',')).join(' ')}
                  fill={owner?.theme.primary ?? '#d5bf90'}
                  stroke="#ead5a9"
                  strokeWidth="2"
                >
                  <title>{`${area.nameBg} · ${owner?.owner.displayName ?? 'Свободна'}`}</title>
                </polygon>
              );
            })}
            {winner &&
              territories
                .filter((t) => t.id === winner.castleTerritoryId)
                .map((t) => {
                  const flagColor = PLAYER_COLORS[winner.colorSlot]?.primary ?? '#cfa041';
                  const flagX = t.center[0] - 34;
                  const flagTop = t.center[1] - 102;
                  return (
                    <g key={t.id}>
                      <image
                        href={`/assets/art/buildings/castle-${CASTLE_ART[winner.colorSlot]}.webp`}
                        x={t.center[0] - 50}
                        y={t.center[1] - 74}
                        width="100"
                        height="85"
                      />
                      <g aria-hidden="true">
                        <line
                          x1={flagX}
                          y1={flagTop}
                          x2={flagX}
                          y2={t.center[1] - 66}
                          stroke="#f0e2bd"
                          strokeWidth="2.5"
                        />
                        <polygon
                          points={`${flagX},${flagTop} ${flagX + 30},${flagTop + 8} ${flagX},${flagTop + 18}`}
                          fill={flagColor}
                          stroke="#2a180d"
                          strokeWidth="1.5"
                        />
                      </g>
                    </g>
                  );
                })}
          </svg>
        </div>
        <section className="victory-scroll">
          <span>{won ? 'Велика победа' : 'Край на похода'}</span>
          <h1>{winner ? `${winner.displayName} спечели короната` : 'Походът приключи'}</h1>
          {state.endedByTime && <p>Времето изтече. Класирането е според резултата.</p>}
          {rewards && (
            <div className="reward-ribbon">
              +{rewards.xpEarned} XP · {rewards.eloDelta >= 0 ? '+' : ''}
              {rewards.eloDelta} Elo · {rewards.newRank}
            </div>
          )}
          <div className="final-standings">
            {standings.map((p, i) => (
              <div key={p.id}>
                <b>#{i + 1}</b>
                <IllustratedPortrait
                  characterId={p.characterId}
                  outfitId={p.outfitId}
                  size="avatar"
                  ringColor={PLAYER_COLORS[p.colorSlot].primary}
                  alt=""
                />
                <span>
                  {p.displayName}
                  <small>
                    {p.correctAnswers}/{p.totalAnswers} верни ·{' '}
                    {Object.values(state.territories).filter((t) => t.ownerId === p.id).length} обл.
                  </small>
                </span>
                <strong>{p.score} т.</strong>
              </div>
            ))}
          </div>
          <div className="screen-action-row">
            <RoyalButton dominant onClick={onRematch}>
              Нов поход
            </RoyalButton>
            <RoyalButton onClick={onMenu}>Кралски двор</RoyalButton>
          </div>
        </section>
      </div>
    </MenuWorld>
  );
}
