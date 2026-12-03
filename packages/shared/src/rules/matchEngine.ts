import {
  areNeighbors,
  getTerritoriesForMode,
  getTerritoryMapForMode,
} from '../map/bulgariaMap.js';
import type {
  CombatContext,
  GameMode,
  MatchPlayer,
  MatchRulesConfig,
  MatchStateName,
  PlayerAnswerSubmission,
  PublicMatchState,
  PublicQuestion,
  QuestionRecord,
  QuestionType,
  QueueType,
  ResolutionBanner,
  TerritoryAnimationEvent,
  TerritoryDefinition,
  TerritoryState,
} from '../types/index.js';
import { DEFAULT_RULES_BY_MODE } from './gameRules.js';
import {
  evaluateMultipleChoiceAnswer,
  evaluateNumericalAnswer,
  resolveNumericalTiebreakerWinner,
} from './scoring.js';

export interface ActiveServerQuestion {
  record: QuestionRecord;
  shuffledOptions?: string[];
  shuffledCorrectIndex?: number;
  startedAt: number;
  timerMs: number;
}

export interface AbilityHook {
  id: string;
  onBeforeCombatResolve?: (engine: MatchEngine, combat: CombatContext) => void;
}

/**
 * Definitive 8-State Server-Authoritative BULGARIUM Match Engine:
 *
 *  MATCH_INTRO
 *      ↓
 *  CASTLE_SELECTION  (randomized turn order, no questions, any available territory)
 *      ↓
 *  EXPANSION         (turn-based: pick adjacent unclaimed territory → 10s question → claim if correct)
 *      ↓ (when 0 unclaimed territories remain)
 *  WAR               (consistent turn order, 1 attack per turn against adjacent enemy territory/castle)
 *      ├─ normal territory → TERRITORY_COMBAT (10s MC) ──(both right)──> NUMERICAL_TIEBREAKER (10s)
 *      └─ enemy castle     → CASTLE_ASSAULT   (up to 3 consecutive wins, each may enter NUMERICAL_TIEBREAKER)
 *      ↓ (when only 1 player retains an active castle — NO match timer!)
 *  MATCH_FINISHED
 */
export class MatchEngine {
  readonly matchId: string;
  readonly mode: GameMode;
  readonly queueType: QueueType;
  readonly rules: MatchRulesConfig;
  readonly territoryDefs: readonly TerritoryDefinition[];
  readonly territoryDefMap: ReadonlyMap<string, TerritoryDefinition>;

  state: MatchStateName = 'MATCH_INTRO';
  turnNumber = 0;
  turnOrder: string[] = [];
  private turnCursor = 0;

  activePlayerId: string | null = null;
  selectedTerritoryId: string | null = null;
  players: MatchPlayer[] = [];
  territories: Record<string, TerritoryState> = {};

  /** Pending territory picks (playerId -> territoryId) for the current EXPANSION round */
  expansionPicks = new Map<string, string>();
  private expansionSkipped = new Set<string>();
  /** Ordered list of winner playerIds waiting to pick a remaining territory after a numerical scarcity question */
  private expansionPickQueue: string[] = [];
  private expansionScarcityMode = false;

  combat: CombatContext | null = null;
  activeQuestion: ActiveServerQuestion | null = null;
  stepEndsAt: number | null = null;
  matchEndsAt: number | null = null;
  private endedByTime = false;
  submissions = new Map<string, PlayerAnswerSubmission>();
  lastResolution: ResolutionBanner | null = null;
  phaseAnnouncementBg: string | null = null;
  lastEvent: TerritoryAnimationEvent | null = null;
  winnerId: string | null = null;

  /** When true, engine is displaying a brief resolution banner before advancing */
  awaitingResolutionAck = false;
  private pendingNextAction: (() => void) | null = null;
  private readonly resignedPlayers = new Set<string>();

  private eventSeq = 0;
  private resolutionSeq = 0;
  private usedQuestionIds = new Set<string>();
  private questionPool: QuestionRecord[];
  private rng: () => number;
  private readonly durationMinutes: number;
  private abilityHooks: AbilityHook[] = [];

  constructor(params: {
    matchId: string;
    mode: GameMode;
    queueType: QueueType;
    players: Array<
      Omit<
        MatchPlayer,
        | 'score'
        | 'correctAnswers'
        | 'totalAnswers'
        | 'totalResponseMs'
        | 'eliminated'
        | 'castleTerritoryId'
      >
    >;
    questions: QuestionRecord[];
    rulesOverride?: Partial<MatchRulesConfig>;
    durationMinutes?: number;
    seed?: number;
  }) {
    this.matchId = params.matchId;
    this.mode = params.mode;
    this.queueType = params.queueType;
    this.durationMinutes = params.queueType === 'private' ? params.durationMinutes ?? 0 : 0;
    this.rules = {
      ...DEFAULT_RULES_BY_MODE[params.mode],
      ...params.rulesOverride,
      maxPlayers: params.players.length,
    };
    this.territoryDefs = getTerritoriesForMode(this.mode);
    this.territoryDefMap = getTerritoryMapForMode(this.mode);
    this.questionPool = [...params.questions];
    this.rng = createSeededRng(params.seed ?? Date.now());

    this.players = params.players.map((p) => ({
      ...p,
      score: 0,
      correctAnswers: 0,
      totalAnswers: 0,
      totalResponseMs: 0,
      eliminated: false,
      castleTerritoryId: null,
    }));

    // Initialize all territories as unclaimed: every non-castle territory starts at 200 pts
    for (const def of this.territoryDefs) {
      this.territories[def.id] = {
        id: def.id,
        ownerId: null,
        isCastle: false,
        baseValue: 200,
        value: 200,
        conquestBonusApplied: false,
      };
    }

    // Randomized turn order (Fisher-Yates with seeded RNG)
    const order = this.players.map((p) => p.id);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    this.turnOrder = order;
  }

  registerAbilityHook(hook: AbilityHook): void {
    this.abilityHooks.push(hook);
  }

  /**
   * 1. MATCH_INTRO
   */
  startMatch(now = Date.now()): void {
    this.state = 'MATCH_INTRO';
    this.phaseAnnouncementBg = 'Царството се пробужда';
    this.activePlayerId = null;
    this.selectedTerritoryId = null;
    this.activeQuestion = null;
    this.combat = null;
    this.lastResolution = null;
    this.matchEndsAt = this.durationMinutes ? now + this.durationMinutes * 60_000 : null;
    this.stepEndsAt = now + this.rules.introDurationSec * 1000;
  }

  /**
   * Transitions from MATCH_INTRO → CASTLE_SELECTION.
   */
  beginCastleSelection(now = Date.now()): void {
    if (this.state !== 'MATCH_INTRO') return;
    this.state = 'CASTLE_SELECTION';
    this.turnNumber = 1;
    this.selectedTerritoryId = null;
    this.activeQuestion = null;
    this.combat = null;
    this.phaseAnnouncementBg = 'Избор на замъци — всеки владетел избира начална крепост';
    this.advanceCastleSelection(now);
  }

  /**
   * 2. CASTLE_SELECTION — Any unclaimed territory can be chosen; NO question required.
   */
  getLegalCastleSelections(): string[] {
    if (this.state !== 'CASTLE_SELECTION') return [];
    return Object.values(this.territories)
      .filter((t) => t.ownerId === null)
      .map((t) => t.id);
  }

  selectStartingCastle(
    playerId: string,
    territoryId: string,
    now = Date.now()
  ): { ok: boolean; reason?: string } {
    if (this.state !== 'CASTLE_SELECTION') {
      return { ok: false, reason: 'Не е фаза за избор на замък.' };
    }
    if (this.activePlayerId !== playerId) {
      return { ok: false, reason: 'Не е вашият ред за избор на замък.' };
    }
    const t = this.territories[territoryId];
    if (!t) {
      return { ok: false, reason: 'Несъществуваща територия.' };
    }
    if (t.ownerId !== null) {
      return { ok: false, reason: 'Тази територия вече е заета от друг владетел.' };
    }

    const player = this.players.find((p) => p.id === playerId)!;
    t.ownerId = playerId;
    t.isCastle = true;
    t.value = this.rules.castleBaseValue;
    player.castleTerritoryId = territoryId;
    player.score += t.value;

    this.emitEvent('castle_placed', territoryId, playerId, player.colorSlot, null, t.value);

    this.advanceCastleSelection(now);
    return { ok: true };
  }

  private advanceCastleSelection(now: number): void {
    const nextIdx = this.turnOrder.findIndex((id) =>
      this.players.some((p) => p.id === id && !p.eliminated && !p.castleTerritoryId)
    );
    if (nextIdx === -1) {
      this.beginExpansionPhase(now);
      return;
    }
    this.turnCursor = nextIdx;
    this.activePlayerId = this.turnOrder[nextIdx];
    this.stepEndsAt = now + this.rules.turnActionTimerSec * 1000;
  }

  /**
   * 3. EXPANSION — All eligible players pick an adjacent unclaimed territory in turn,
   * then everyone answers the SAME multiple-choice question together.
   * Each player who answers correctly claims their picked territory; wrong answers leave it unclaimed.
   */
  private beginExpansionPhase(now: number): void {
    this.state = 'EXPANSION';
    this.turnNumber = 1;
    this.turnCursor = 0;
    this.expansionPicks.clear();
    this.expansionSkipped.clear();
    this.expansionPickQueue = [];
    this.expansionScarcityMode = false;
    this.selectedTerritoryId = null;
    this.activeQuestion = null;
    this.combat = null;
    this.phaseAnnouncementBg = 'Разширение на царството — всеки избира област, после всички отговарят заедно';
    this.advanceToNextEligibleExpander(now, true);
  }

  /**
   * Returns unclaimed territories strictly adjacent to player's existing kingdom
   * (or any unclaimed territory during scarcity fallback if none are adjacent)
   * and not already picked by another player in the current expansion round.
   */
  getLegalExpansionTargets(playerId: string): string[] {
    const owned = Object.values(this.territories)
      .filter((t) => t.ownerId === playerId)
      .map((t) => t.id);
    const reserved = new Set(this.expansionPicks.values());

    const eligible = new Set<string>();
    for (const id of owned) {
      const def = this.territoryDefMap.get(id);
      if (!def) continue;
      for (const nId of def.neighbors) {
        if (this.territories[nId]?.ownerId === null && !reserved.has(nId)) {
          eligible.add(nId);
        }
      }
    }
    // A landlocked kingdom (every neighbor already claimed) may still pick any
    // free territory; without this it would be skipped for the whole expansion.
    if (eligible.size === 0) {
      return this.getUnclaimedTerritoryIds().filter((id) => !reserved.has(id));
    }
    return [...eligible];
  }

  private getUnclaimedTerritoryIds(): string[] {
    return Object.values(this.territories)
      .filter((t) => t.ownerId === null)
      .map((t) => t.id);
  }

  /** Answer recap hold: numerical answers need longer to read than multiple choice. */
  private revealMsFor(type: QuestionType): number {
    const configured =
      type === 'numerical' ? this.rules.revealNumericalSec : this.rules.revealMultipleChoiceSec;
    const seconds =
      Number.isFinite(configured) && configured > 0 ? configured : this.rules.revealDurationSec;
    return Math.max(1, seconds) * 1000;
  }

  private startExpansionScarcityQuestion(now: number): void {
    const unclaimed = this.getUnclaimedTerritoryIds();
    if (unclaimed.length === 0) {
      this.expansionScarcityMode = false;
      this.expansionPickQueue = [];
      this.beginWarPhase(now);
      return;
    }
    const activePlayers = this.players.filter((p) => !p.eliminated);
    if (activePlayers.length === 0) {
      this.beginWarPhase(now);
      return;
    }
    this.expansionScarcityMode = true;
    this.expansionPicks.clear();
    this.expansionSkipped.clear();
    this.expansionPickQueue = [];
    this.activePlayerId = null;
    this.selectedTerritoryId = unclaimed[0];
    this.combat = {
      kind: 'expansion',
      attackerId: activePlayers[0].id,
      defenderId: null,
      fromTerritoryId: null,
      targetTerritoryId: unclaimed[0],
      siegeWins: 0,
      siegeRequiredWins: 1,
    };

    const q = this.drawQuestion('numerical');
    this.activeQuestion = this.prepareActiveQuestion(q, this.rules.tiebreakerTimerSec, now);
    this.submissions.clear();
    this.lastResolution = null;
    this.phaseAnnouncementBg = 'Оспорвани свободни области — по-точният и по-бърз числов отговор печели!';
    this.stepEndsAt = now + this.rules.tiebreakerTimerSec * 1000;
  }

  private advanceExpansionScarcityPicker(now: number): void {
    const unclaimed = this.getUnclaimedTerritoryIds();
    if (unclaimed.length === 0) {
      this.expansionScarcityMode = false;
      this.expansionPickQueue = [];
      this.beginWarPhase(now);
      return;
    }
    while (this.expansionPickQueue.length > 0) {
      const nextPid = this.expansionPickQueue[0];
      const pl = this.players.find((p) => p.id === nextPid && !p.eliminated);
      if (pl && this.getLegalExpansionTargets(nextPid).length > 0) {
        this.activePlayerId = nextPid;
        this.selectedTerritoryId = null;
        this.activeQuestion = null;
        this.combat = null;
        this.stepEndsAt = now + this.rules.turnActionTimerSec * 1000;
        return;
      }
      this.expansionPickQueue.shift();
    }
    this.startExpansionScarcityQuestion(now);
  }

  private advanceToNextEligibleExpander(now: number, startAtCursor: boolean): void {
    const unclaimed = this.getUnclaimedTerritoryIds();
    if (unclaimed.length === 0) {
      this.expansionPicks.clear();
      this.expansionSkipped.clear();
      this.expansionPickQueue = [];
      this.expansionScarcityMode = false;
      this.beginWarPhase(now);
      return;
    }

    if (this.expansionPickQueue.length > 0) {
      this.advanceExpansionScarcityPicker(now);
      return;
    }

    // Scarcity rule: when fewer unclaimed territories remain than active players (e.g., 3 players & 2 territories),
    // launch a numerical question for everyone — closest and fastest wins the territory!
    const activePlayers = this.players.filter((p) => !p.eliminated);
    if (this.expansionPicks.size === 0 && this.expansionSkipped.size === 0 && unclaimed.length < activePlayers.length) {
      this.startExpansionScarcityQuestion(now);
      return;
    }

    this.expansionScarcityMode = false;

    const total = this.turnOrder.length;
    for (let step = 0; step < total; step++) {
      const idx = startAtCursor
        ? (this.turnCursor + step) % total
        : (this.turnCursor + 1 + step) % total;
      const pid = this.turnOrder[idx];
      if (this.expansionPicks.has(pid) || this.expansionSkipped.has(pid)) continue;
      const pl = this.players.find((p) => p.id === pid && !p.eliminated);
      if (pl && this.getLegalExpansionTargets(pid).length > 0) {
        this.turnCursor = idx;
        this.activePlayerId = pid;
        this.selectedTerritoryId = null;
        this.activeQuestion = null;
        this.combat = null;
        this.stepEndsAt = now + this.rules.turnActionTimerSec * 1000;
        return;
      }
    }

    // All eligible players have picked (or timed out) for this round
    if (this.expansionPicks.size > 0) {
      this.startSharedExpansionQuestion(now);
      return;
    }

    // If everyone skipped/timed out with 0 picks, reset skips once if anyone still has legal moves
    if (this.expansionSkipped.size > 0) {
      this.expansionSkipped.clear();
      const anyEligible = this.turnOrder.some((pid) => {
        const pl = this.players.find((p) => p.id === pid && !p.eliminated);
        return pl && this.getLegalExpansionTargets(pid).length > 0;
      });
      if (anyEligible) {
        this.advanceToNextEligibleExpander(now, true);
        return;
      }
    }

    // No player has an eligible unclaimed neighbor (safety fallback if map split) → begin WAR
    this.beginWarPhase(now);
  }

  private startSharedExpansionQuestion(now: number): void {
    const firstEntry = this.expansionPicks.entries().next().value as [string, string] | undefined;
    if (!firstEntry) {
      this.beginWarPhase(now);
      return;
    }
    const [firstPid, firstTid] = firstEntry;
    this.activePlayerId = null;
    this.selectedTerritoryId = firstTid;
    this.combat = {
      kind: 'expansion',
      attackerId: firstPid,
      defenderId: null,
      fromTerritoryId: null,
      targetTerritoryId: firstTid,
      siegeWins: 0,
      siegeRequiredWins: 1,
    };

    const q = this.drawQuestion('multiple_choice');
    this.activeQuestion = this.prepareActiveQuestion(q, this.rules.questionTimerSec, now);
    this.submissions.clear();
    this.lastResolution = null;
    this.phaseAnnouncementBg = null;
    this.stepEndsAt = now + this.rules.questionTimerSec * 1000;
  }

  /**
   * Player selects an eligible unclaimed neighboring territory during EXPANSION.
   * - Normal round: once all eligible players pick, one shared MC question appears for everyone.
   * - Scarcity round winner pick: winning player immediately claims the selected territory.
   */
  selectExpansionTerritory(
    playerId: string,
    territoryId: string,
    now = Date.now()
  ): { ok: boolean; reason?: string } {
    if (this.state !== 'EXPANSION') {
      return { ok: false, reason: 'Не е фаза Разширение.' };
    }
    if (this.activeQuestion || this.awaitingResolutionAck) {
      return { ok: false, reason: 'Вече има активен въпрос.' };
    }
    if (this.activePlayerId !== playerId) {
      return { ok: false, reason: 'Не е вашият ред.' };
    }
    const target = this.territories[territoryId];
    if (!target || target.ownerId !== null) {
      return { ok: false, reason: 'Можете да избирате само свободна територия.' };
    }
    const legal = this.getLegalExpansionTargets(playerId);
    if (!legal.includes(territoryId)) {
      return { ok: false, reason: 'Територията трябва да граничи с вашето царство и да не е избрана.' };
    }

    if (this.expansionScarcityMode && this.expansionPickQueue[0] === playerId) {
      const player = this.players.find((p) => p.id === playerId)!;
      target.ownerId = playerId;
      player.score += target.value;
      this.selectedTerritoryId = territoryId;
      this.lastResolution = null;
      this.phaseAnnouncementBg = null;
      this.emitEvent('expansion_claimed', target.id, playerId, player.colorSlot, null, target.value);
      this.expansionPickQueue.shift();
      this.advanceExpansionScarcityPicker(now);
      return { ok: true };
    }

    this.expansionPicks.set(playerId, territoryId);
    this.selectedTerritoryId = territoryId;
    this.lastResolution = null;
    this.phaseAnnouncementBg = null;

    this.advanceToNextEligibleExpander(now, false);
    return { ok: true };
  }

  /**
   * 4. WAR — Territorial warfare begins once all territories are claimed.
   * Consistent turn order; each player gets EXACTLY ONE attack per turn.
   */
  private beginWarPhase(now: number): void {
    this.state = 'WAR';
    this.turnNumber = 1;
    this.turnCursor = 0;
    this.selectedTerritoryId = null;
    this.activeQuestion = null;
    this.combat = null;
    this.phaseAnnouncementBg = 'Започва войната за България! Изберете вражеска територия за атака.';
    this.advanceToNextWarAttacker(now, true);
  }

  /**
   * Returns enemy territories (regular or castle) strictly adjacent to attacker's kingdom.
   */
  getLegalAttackTargets(attackerId: string): Array<{ fromTerritoryId: string; targetTerritoryId: string; isCastle: boolean }> {
    const owned = Object.values(this.territories).filter((t) => t.ownerId === attackerId);
    const pairs: Array<{ fromTerritoryId: string; targetTerritoryId: string; isCastle: boolean }> = [];
    const seen = new Set<string>();

    for (const src of owned) {
      const def = this.territoryDefMap.get(src.id);
      if (!def) continue;
      for (const nId of def.neighbors) {
        const nt = this.territories[nId];
        if (nt && nt.ownerId && nt.ownerId !== attackerId && !seen.has(nId)) {
          seen.add(nId);
          pairs.push({
            fromTerritoryId: src.id,
            targetTerritoryId: nId,
            isCastle: nt.isCastle,
          });
        }
      }
    }
    return pairs;
  }

  private advanceToNextWarAttacker(now: number, startAtCursor: boolean): void {
    if (this.checkVictory()) return;

    const total = this.turnOrder.length;
    for (let step = 0; step < total; step++) {
      const idx = startAtCursor
        ? (this.turnCursor + step) % total
        : (this.turnCursor + 1 + step) % total;
      const pid = this.turnOrder[idx];
      const pl = this.players.find((p) => p.id === pid && !p.eliminated);
      if (pl && this.getLegalAttackTargets(pid).length > 0) {
        if (!startAtCursor && idx <= this.turnCursor) {
          this.turnNumber += 1;
        }
        this.turnCursor = idx;
        this.state = 'WAR';
        this.activePlayerId = pid;
        this.selectedTerritoryId = null;
        this.activeQuestion = null;
        this.combat = null;
        this.stepEndsAt = now + this.rules.turnActionTimerSec * 1000;
        return;
      }
    }

    this.checkVictory();
  }

  /**
   * Player initiates their ONE attack for this WAR turn.
   * Regular enemy territory → TERRITORY_COMBAT
   * Enemy castle            → CASTLE_ASSAULT (3 consecutive victories required)
   */
  selectAttackTarget(
    attackerId: string,
    targetTerritoryId: string,
    fromTerritoryId?: string,
    now = Date.now()
  ): { ok: boolean; reason?: string } {
    if (this.state !== 'WAR') {
      return { ok: false, reason: 'Не е фаза за избор на атака.' };
    }
    if (this.awaitingResolutionAck) {
      return { ok: false, reason: 'Изчакайте приключването на предишната битка.' };
    }
    if (this.activePlayerId !== attackerId) {
      return { ok: false, reason: 'Не е вашият ред за атака.' };
    }

    const legal = this.getLegalAttackTargets(attackerId);
    const match = legal.find(
      (p) =>
        p.targetTerritoryId === targetTerritoryId &&
        (!fromTerritoryId ||
          (p.fromTerritoryId === fromTerritoryId && areNeighbors(fromTerritoryId, targetTerritoryId, this.mode)))
    );
    if (!match) {
      return { ok: false, reason: 'Можете да атакувате само съседна вражеска територия или замък.' };
    }

    const target = this.territories[targetTerritoryId];
    const isCastle = target.isCastle;

    this.selectedTerritoryId = targetTerritoryId;
    this.phaseAnnouncementBg = null;
    this.lastResolution = null;
    this.combat = {
      kind: isCastle ? 'castle' : 'territory',
      attackerId,
      defenderId: target.ownerId!,
      fromTerritoryId: match.fromTerritoryId,
      targetTerritoryId,
      siegeWins: 0,
      siegeRequiredWins: isCastle ? this.rules.castleAssaultRequiredWins : 1,
    };

    this.state = isCastle ? 'CASTLE_ASSAULT' : 'TERRITORY_COMBAT';
    this.startCombatMcQuestion(now);
    return { ok: true };
  }

  private startCombatMcQuestion(now: number): void {
    const q = this.drawQuestion('multiple_choice');
    this.activeQuestion = this.prepareActiveQuestion(q, this.rules.questionTimerSec, now);
    this.submissions.clear();
    this.stepEndsAt = now + this.rules.questionTimerSec * 1000;
  }

  private startNumericalTiebreaker(returnContext: 'territory' | 'castle', now: number): void {
    if (!this.combat) return;
    this.combat.returnContext = returnContext;
    this.state = 'NUMERICAL_TIEBREAKER';
    const q = this.drawQuestion('numerical');
    this.activeQuestion = this.prepareActiveQuestion(q, this.rules.tiebreakerTimerSec, now);
    this.submissions.clear();
    this.stepEndsAt = now + this.rules.tiebreakerTimerSec * 1000;
  }

  /**
   * Returns the exact player IDs who are required to answer the currently active question.
   * - EXPANSION: ALL players answer the same question together
   * - TERRITORY_COMBAT / CASTLE_ASSAULT / NUMERICAL_TIEBREAKER: attacker + defender
   */
  getRequiredAnswerPlayerIds(): string[] {
    if (!this.activeQuestion || !this.combat) return [];
    if (this.combat.kind === 'expansion') {
      if (this.expansionScarcityMode && this.activeQuestion.record.type === 'numerical') {
        return this.players.filter((p) => !p.eliminated).map((p) => p.id);
      }
      return [...this.expansionPicks.keys()];
    }
    return [this.combat.attackerId, this.combat.defenderId!];
  }

  submitAnswer(
    playerId: string,
    payload: { optionIndex?: number; numericValue?: number },
    now = Date.now()
  ): { accepted: boolean; reason?: string; allSubmitted: boolean } {
    if (!this.activeQuestion || !this.combat || this.awaitingResolutionAck) {
      return { accepted: false, reason: 'Няма активен въпрос.', allSubmitted: false };
    }
    const required = this.getRequiredAnswerPlayerIds();
    if (!required.includes(playerId)) {
      return { accepted: false, reason: 'Не участвате в този въпрос.', allSubmitted: false };
    }
    if (this.submissions.has(playerId)) {
      return { accepted: false, reason: 'Вече сте изпратили отговор.', allSubmitted: false };
    }

    if (this.activeQuestion.record.type === 'multiple_choice') {
      if (payload.optionIndex === undefined || payload.optionIndex < 0 || payload.optionIndex > 3) {
        return { accepted: false, reason: 'Невалиден избор.', allSubmitted: false };
      }
    } else {
      if (payload.numericValue === undefined || !Number.isFinite(payload.numericValue)) {
        return { accepted: false, reason: 'Невалиден числов отговор.', allSubmitted: false };
      }
    }

    const elapsedMs = Math.max(0, Math.min(this.activeQuestion.timerMs, now - this.activeQuestion.startedAt));
    this.submissions.set(playerId, {
      playerId,
      optionIndex: payload.optionIndex,
      numericValue: payload.numericValue,
      submittedAt: now,
      elapsedMs,
    });

    const allSubmitted = required.every((id) => this.submissions.has(id));
    return { accepted: true, allSubmitted };
  }

  /**
   * Resolves the currently active question deterministically using server timestamps.
   */
  resolveActiveQuestion(now = Date.now()): ResolutionBanner | null {
    if (!this.activeQuestion || !this.combat) return null;
    const q = this.activeQuestion;
    const combat = this.combat;

    for (const hook of this.abilityHooks) {
      hook.onBeforeCombatResolve?.(this, combat);
    }

    // --- CASE A0: EXPANSION SCARCITY NUMERICAL CONTEST (unclaimed < active players) ---
    if (this.state === 'EXPANSION' && combat.kind === 'expansion' && this.expansionScarcityMode && q.record.type === 'numerical') {
      const activePlayers = this.players.filter((p) => !p.eliminated);
      const evaluations = activePlayers.map((player) => {
        const ev = evaluateNumericalAnswer(player.id, q.record, this.submissions.get(player.id), q.timerMs);
        player.totalAnswers += 1;
        player.totalResponseMs += ev.elapsedMs;
        if (ev.isCorrect) player.correctAnswers += 1;
        player.score += ev.pointsEarned;
        return ev;
      });

      // Rank everyone by smallest absolute distance first, then fastest server submission time
      const ranked = [...evaluations].sort((a, b) => {
        const da = a.distance ?? Number.POSITIVE_INFINITY;
        const db = b.distance ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
        if (a.submittedAt !== b.submittedAt) return a.submittedAt - b.submittedAt;
        return a.elapsedMs - b.elapsedMs;
      });

      const unclaimed = this.getUnclaimedTerritoryIds();
      const submittedRanked = ranked.filter((e) => Number.isFinite(e.distance ?? Number.POSITIVE_INFINITY));
      const winnerPool = submittedRanked.length > 0 ? submittedRanked : ranked;
      const winners = winnerPool.slice(0, Math.min(unclaimed.length, winnerPool.length));
      const topWinner = winners[0] ? this.players.find((p) => p.id === winners[0].playerId) : null;

      let outcomeSummaryBg = '';
      let nextStepBg = '';
      let directClaimed = false;

      if (unclaimed.length === 1 && topWinner) {
        const lastTid = unclaimed[0];
        const target = this.territories[lastTid];
        const def = this.territoryDefMap.get(lastTid)!;
        target.ownerId = topWinner.id;
        topWinner.score += target.value;
        this.emitEvent('expansion_claimed', target.id, topWinner.id, topWinner.colorSlot, null, target.value);
        directClaimed = true;
        outcomeSummaryBg = `${topWinner.displayName} беше най-точен и най-бърз и печели ${def.nameBg} (+${target.value} т.)!`;
        nextStepBg = 'Всички земи са завладени! Започва фаза Война.';
      } else {
        const winnerNames = winners
          .map((w) => this.players.find((p) => p.id === w.playerId)?.displayName)
          .filter((n): n is string => Boolean(n));
        outcomeSummaryBg =
          winnerNames.length > 0
            ? `Най-точни и бързи: ${winnerNames.join(' · ')} — избират свободните области!`
            : 'Никой не изпрати числов отговор.';
        nextStepBg =
          winnerNames.length > 0
            ? `${winnerNames[0]} избира свободна област пръв.`
            : 'Започва нов числов въпрос за свободните области.';
      }

      const banner: ResolutionBanner = {
        seq: ++this.resolutionSeq,
        questionType: 'numerical',
        prompt: q.record.prompt,
        correctValue: q.record.correctValue,
        unit: q.record.unit,
        explanation: q.record.explanation,
        sourceTitle: q.record.sourceTitle,
        evaluations: ranked,
        winnerPlayerId: topWinner?.id ?? null,
        outcomeSummaryBg,
        nextStepBg,
      };

      this.activeQuestion = null;
      this.lastResolution = banner;
      this.awaitingResolutionAck = true;
      this.stepEndsAt = now + this.revealMsFor('numerical');
      this.pendingNextAction = () => {
        this.turnNumber += 1;
        if (directClaimed) {
          this.expansionScarcityMode = false;
          this.expansionPickQueue = [];
          this.beginWarPhase(Date.now());
        } else {
          this.expansionPickQueue = winners.map((w) => w.playerId);
          this.advanceExpansionScarcityPicker(Date.now());
        }
      };
      return banner;
    }

    // --- CASE A: EXPANSION QUESTION (shared simultaneous MC question for all players who picked) ---
    if (this.state === 'EXPANSION' && combat.kind === 'expansion') {
      const evaluations = [];
      const claimedSummaries: string[] = [];
      let singleWinnerId: string | null = null;
      let winnersCount = 0;

      for (const [pid, tid] of this.expansionPicks.entries()) {
        const sub = this.submissions.get(pid);
        const ev = evaluateMultipleChoiceAnswer(pid, sub, q.shuffledCorrectIndex ?? 0, q.timerMs);
        evaluations.push(ev);

        const player = this.players.find((p) => p.id === pid)!;
        const target = this.territories[tid];
        const def = this.territoryDefMap.get(tid)!;

        player.totalAnswers += 1;
        player.totalResponseMs += ev.elapsedMs;
        if (ev.isCorrect && target.ownerId === null) {
          player.correctAnswers += 1;
          target.ownerId = pid;
          player.score += target.value + ev.pointsEarned;
          this.emitEvent('expansion_claimed', target.id, pid, player.colorSlot, null, target.value);
          claimedSummaries.push(`${player.displayName} → ${def.nameBg}`);
          winnersCount += 1;
          singleWinnerId = pid;
        } else {
          this.emitEvent('expansion_failed', target.id, pid, player.colorSlot, null, 0);
        }
      }

      const outcomeSummaryBg =
        claimedSummaries.length > 0
          ? `Присъединени области: ${claimedSummaries.join(' · ')}`
          : 'Никой не отговори вярно — избраните области остават свободни.';

      const banner: ResolutionBanner = {
        seq: ++this.resolutionSeq,
        questionType: 'multiple_choice',
        prompt: q.record.prompt,
        options: q.shuffledOptions ? [...q.shuffledOptions] : undefined,
        correctOptionIndex: q.shuffledCorrectIndex,
        correctOptionText: q.shuffledOptions?.[q.shuffledCorrectIndex ?? 0],
        explanation: q.record.explanation,
        sourceTitle: q.record.sourceTitle,
        evaluations,
        winnerPlayerId: winnersCount === 1 ? singleWinnerId : null,
        outcomeSummaryBg,
        nextStepBg:
          this.getUnclaimedTerritoryIds().length === 0
            ? 'Всички земи са завладени! Започва фаза Война.'
            : 'Започва нов рунд за разширение.',
      };

      this.activeQuestion = null;
      this.lastResolution = banner;
      this.awaitingResolutionAck = true;
      this.stepEndsAt = now + this.revealMsFor('multiple_choice');
      this.pendingNextAction = () => {
        this.expansionPicks.clear();
        this.expansionSkipped.clear();
        this.turnNumber += 1;
        this.turnCursor = (this.turnNumber - 1) % this.turnOrder.length;
        this.advanceToNextEligibleExpander(Date.now(), true);
      };
      return banner;
    }

    // --- CASE B: TERRITORY_COMBAT or CASTLE_ASSAULT (Multiple Choice Duel) ---
    if (this.state === 'TERRITORY_COMBAT' || this.state === 'CASTLE_ASSAULT') {
      const attId = combat.attackerId;
      const defId = combat.defenderId!;
      const attEval = evaluateMultipleChoiceAnswer(attId, this.submissions.get(attId), q.shuffledCorrectIndex ?? 0, q.timerMs);
      const defEval = evaluateMultipleChoiceAnswer(defId, this.submissions.get(defId), q.shuffledCorrectIndex ?? 0, q.timerMs);

      const attacker = this.players.find((p) => p.id === attId)!;
      const defender = this.players.find((p) => p.id === defId)!;

      attacker.totalAnswers += 1;
      attacker.totalResponseMs += attEval.elapsedMs;
      if (attEval.isCorrect) {
        attacker.correctAnswers += 1;
        attacker.score += attEval.pointsEarned;
      }

      defender.totalAnswers += 1;
      defender.totalResponseMs += defEval.elapsedMs;
      if (defEval.isCorrect) {
        defender.correctAnswers += 1;
        defender.score += defEval.pointsEarned;
      }

      // Both Correct → Immediate Numerical Tie-Breaker!
      if (attEval.isCorrect && defEval.isCorrect) {
        const returnCtx: 'territory' | 'castle' = this.state === 'CASTLE_ASSAULT' ? 'castle' : 'territory';
        const banner: ResolutionBanner = {
          seq: ++this.resolutionSeq,
          questionType: 'multiple_choice',
          prompt: q.record.prompt,
          options: q.shuffledOptions ? [...q.shuffledOptions] : undefined,
          correctOptionIndex: q.shuffledCorrectIndex,
          correctOptionText: q.shuffledOptions?.[q.shuffledCorrectIndex ?? 0],
          explanation: q.record.explanation,
          sourceTitle: q.record.sourceTitle,
          evaluations: [attEval, defEval],
          winnerPlayerId: null,
          outcomeSummaryBg: 'И двамата владетели отговориха вярно! Започва числов двубой!',
          nextStepBg: 'По-точният числов отговор печели схватката.',
        };
        this.lastResolution = banner;
        this.startNumericalTiebreaker(returnCtx, now);
        return banner;
      }

      // Both Incorrect → Defender keeps territory AND receives configurable defensive bonus
      const bothWrong = !attEval.isCorrect && !defEval.isCorrect;
      if (bothWrong) {
        defEval.defensiveBonusPoints = this.rules.bothWrongDefenderBonus;
        defender.score += this.rules.bothWrongDefenderBonus;
      }

      const attackerWon = attEval.isCorrect && !defEval.isCorrect;
      return this.applyCombatDuelOutcome(
        attackerWon,
        bothWrong,
        [attEval, defEval],
        q,
        this.state === 'CASTLE_ASSAULT' ? 'castle' : 'territory',
        now
      );
    }

    // --- CASE C: NUMERICAL_TIEBREAKER ---
    if (this.state === 'NUMERICAL_TIEBREAKER') {
      const attId = combat.attackerId;
      const defId = combat.defenderId!;
      const attEval = evaluateNumericalAnswer(attId, q.record, this.submissions.get(attId), q.timerMs);
      const defEval = evaluateNumericalAnswer(defId, q.record, this.submissions.get(defId), q.timerMs);

      const attacker = this.players.find((p) => p.id === attId)!;
      const defender = this.players.find((p) => p.id === defId)!;

      attacker.totalAnswers += 1;
      attacker.totalResponseMs += attEval.elapsedMs;
      if (attEval.isCorrect) attacker.correctAnswers += 1;
      attacker.score += attEval.pointsEarned;

      defender.totalAnswers += 1;
      defender.totalResponseMs += defEval.elapsedMs;
      if (defEval.isCorrect) defender.correctAnswers += 1;
      defender.score += defEval.pointsEarned;

      const winnerSide = resolveNumericalTiebreakerWinner(attEval, defEval);
      const returnCtx = combat.returnContext ?? (combat.kind === 'castle' ? 'castle' : 'territory');

      return this.applyCombatDuelOutcome(
        winnerSide === 'attacker',
        false,
        [attEval, defEval],
        q,
        returnCtx,
        now
      );
    }

    return null;
  }

  private applyCombatDuelOutcome(
    attackerWon: boolean,
    bothWrong: boolean,
    evaluations: ReturnType<typeof evaluateMultipleChoiceAnswer>[],
    q: ActiveServerQuestion,
    contextKind: 'territory' | 'castle',
    now: number
  ): ResolutionBanner {
    const combat = this.combat!;
    const attacker = this.players.find((p) => p.id === combat.attackerId)!;
    const defender = this.players.find((p) => p.id === combat.defenderId!)!;
    const target = this.territories[combat.targetTerritoryId];
    const targetDef = this.territoryDefMap.get(target.id)!;

    let outcomeSummaryBg = '';
    let nextStepBg = 'Ред на следващия владетел.';
    let eliminatedPlayerName: string | undefined;

    if (contextKind === 'territory') {
      if (attackerWon) {
        // First war capture raises territory value from 200 to 400 (once)
        const wasFirstCapture = !target.conquestBonusApplied;
        let doubledValue: number | undefined;
        if (wasFirstCapture) {
          target.value = 400;
          target.conquestBonusApplied = true;
          doubledValue = target.value;
        }
        target.ownerId = attacker.id;
        attacker.score += target.value;
        this.emitEvent(
          'territory_captured',
          target.id,
          attacker.id,
          attacker.colorSlot,
          combat.fromTerritoryId,
          target.value,
          doubledValue
        );
        outcomeSummaryBg = wasFirstCapture
          ? `${attacker.displayName} завладя ${targetDef.nameBg}! Стойността се удвои на ${target.value} т.!`
          : `${attacker.displayName} завладя ${targetDef.nameBg} (+${target.value} т.)!`;
      } else {
        this.emitEvent(
          'territory_defended',
          target.id,
          defender.id,
          defender.colorSlot,
          combat.fromTerritoryId,
          bothWrong ? this.rules.bothWrongDefenderBonus : 0
        );
        outcomeSummaryBg = bothWrong
          ? `И двамата сгрешиха — ${defender.displayName} запазва ${targetDef.nameBg} и получава +${this.rules.bothWrongDefenderBonus} т. защитен бонус!`
          : `${defender.displayName} защити успешно ${targetDef.nameBg}!`;
      }

      this.activeQuestion = null;
      this.awaitingResolutionAck = true;
      this.stepEndsAt = now + this.revealMsFor(q.record.type);
      this.pendingNextAction = () => this.advanceToNextWarAttacker(Date.now(), false);
    } else {
      // CASTLE_ASSAULT: requires 3 consecutive victories in the SAME assault
      if (attackerWon) {
        combat.siegeWins += 1;
        if (combat.siegeWins >= combat.siegeRequiredWins) {
          // Castle captured → Defender eliminated, ALL defender territories transfer to attacker
          let transferredCount = 0;
          for (const t of Object.values(this.territories)) {
            if (t.ownerId === defender.id) {
              t.ownerId = attacker.id;
              t.isCastle = false;
              transferredCount += 1;
            }
          }
          defender.eliminated = true;
          defender.castleTerritoryId = null;
          attacker.score += this.rules.castleBaseValue;
          eliminatedPlayerName = defender.displayName;

          this.emitEvent(
            'castle_conquered',
            target.id,
            attacker.id,
            attacker.colorSlot,
            combat.fromTerritoryId,
            this.rules.castleBaseValue,
            undefined,
            defender.id
          );

          outcomeSummaryBg = `${attacker.displayName} превзе замъка в ${targetDef.nameBg}! ${defender.displayName} е елиминиран и всички негови ${transferredCount} земи преминават към победителя!`;
          const isMatchOver = this.countSurvivingCastles() <= 1;
          nextStepBg = isMatchOver
            ? `${attacker.displayName} остава единствен владетел на България!`
            : 'Войната продължава между оцелелите царства.';

          this.activeQuestion = null;
          this.awaitingResolutionAck = true;
          this.stepEndsAt = now + this.revealMsFor(q.record.type) + 1000;
          this.pendingNextAction = () => {
            if (!this.checkVictory()) {
              this.advanceToNextWarAttacker(Date.now(), false);
            }
          };
        } else {
          // Siege continues immediately with next question (consecutive win 1 or 2)
          this.emitEvent(
            'siege_victory',
            target.id,
            attacker.id,
            attacker.colorSlot,
            combat.fromTerritoryId,
            150
          );
          attacker.score += 150;
          outcomeSummaryBg = `Обсадна победа ${combat.siegeWins}/${combat.siegeRequiredWins} за ${attacker.displayName} при ${targetDef.nameBg}!`;
          nextStepBg = `Започва рунд ${combat.siegeWins + 1}/${combat.siegeRequiredWins} от щурма на замъка.`;

          this.activeQuestion = null;
          this.awaitingResolutionAck = true;
          this.stepEndsAt = now + 2200;
          this.pendingNextAction = () => {
            this.state = 'CASTLE_ASSAULT';
            this.startCombatMcQuestion(Date.now());
          };
        }
      } else {
        // Attacker lost ANY battle in the castle assault → assault ends immediately, NO partial progress carried
        combat.siegeWins = 0;
        this.emitEvent(
          'siege_failed',
          target.id,
          defender.id,
          defender.colorSlot,
          combat.fromTerritoryId,
          bothWrong ? this.rules.bothWrongDefenderBonus : 0
        );
        outcomeSummaryBg = bothWrong
          ? `И двамата сгрешиха — щурмът е отбит! ${defender.displayName} запазва замъка в ${targetDef.nameBg} (+${this.rules.bothWrongDefenderBonus} т.).`
          : `Щурмът е отбит! ${defender.displayName} защити замъка си в ${targetDef.nameBg}.`;
        nextStepBg = 'Обсадният напредък се нулира. Ред на следващия владетел.';

        this.activeQuestion = null;
        this.awaitingResolutionAck = true;
        this.stepEndsAt = now + this.revealMsFor(q.record.type);
        this.pendingNextAction = () => this.advanceToNextWarAttacker(Date.now(), false);
      }
    }

    const banner: ResolutionBanner = {
      seq: ++this.resolutionSeq,
      questionType: q.record.type,
      prompt: q.record.prompt,
      options: q.shuffledOptions ? [...q.shuffledOptions] : undefined,
      correctOptionIndex: q.shuffledCorrectIndex,
      correctOptionText: q.shuffledOptions?.[q.shuffledCorrectIndex ?? 0],
      correctValue: q.record.correctValue,
      unit: q.record.unit,
      explanation: q.record.explanation,
      sourceTitle: q.record.sourceTitle,
      evaluations,
      winnerPlayerId: attackerWon ? attacker.id : defender.id,
      outcomeSummaryBg,
      nextStepBg,
      eliminatedPlayerName,
    };
    this.lastResolution = banner;
    return banner;
  }

  hasResigned(playerId: string): boolean {
    return this.resignedPlayers.has(playerId);
  }

  resign(playerId: string, now = Date.now()): boolean {
    const player = this.players.find((p) => p.id === playerId);
    if (this.state === 'MATCH_FINISHED' || !player || this.hasResigned(playerId)) return false;
    this.resignedPlayers.add(playerId);
    player.connected = false;
    if (player.eliminated) return true;

    player.eliminated = true;
    player.castleTerritoryId = null;
    this.expansionPicks.delete(playerId);
    this.expansionSkipped.delete(playerId);
    this.expansionPickQueue = this.expansionPickQueue.filter((id) => id !== playerId);
    this.submissions.delete(playerId);

    const opening = this.state === 'MATCH_INTRO' || this.state === 'CASTLE_SELECTION' || this.state === 'EXPANSION';
    const territories = Object.values(this.territories);
    const lands = territories.filter((t) => t.ownerId === playerId);
    // In war, transfer the realm as a unit so neutral land cannot cut off surviving kingdoms.
    const recipient = opening || lands.length === 0 ? undefined :
      territories.find((t) => t.ownerId && t.ownerId !== playerId &&
        lands.some((land) => this.territoryDefMap.get(land.id)?.neighbors.includes(t.id))) ??
      territories.find((t) => t.ownerId && t.ownerId !== playerId);
    for (const territory of lands) {
      territory.ownerId = recipient?.ownerId ?? null;
      if (territory.isCastle) territory.value = 200;
      territory.isCastle = false;
    }

    if (this.checkVictory()) return true;
    if (!this.players.some((p) => !p.isBot && !p.eliminated)) {
      this.finishMatch(this.getStandings()[0].id);
      return true;
    }
    if (this.state === 'CASTLE_SELECTION' && this.activePlayerId === playerId) {
      this.advanceCastleSelection(now);
    } else if (this.state === 'EXPANSION') {
      if (!this.activeQuestion && !this.awaitingResolutionAck && this.activePlayerId === playerId) {
        if (this.expansionScarcityMode) this.advanceExpansionScarcityPicker(now);
        else this.advanceToNextEligibleExpander(now, false);
      }
    } else if (this.state === 'WAR'
      ? this.activePlayerId === playerId || (this.activePlayerId !== null && this.getLegalAttackTargets(this.activePlayerId).length === 0)
      : this.combat?.attackerId === playerId || this.combat?.defenderId === playerId) {
      this.clearResolution();
      this.submissions.clear();
      this.advanceToNextWarAttacker(now, false);
    }
    return true;
  }

  private clearResolution(): void {
    this.awaitingResolutionAck = false;
    this.pendingNextAction = null;
    this.lastResolution = null;
  }

  /**
   * Advances out of the brief post-resolution display into the next deterministic state.
   */
  advanceAfterResolution(): void {
    if (!this.awaitingResolutionAck) return;
    this.awaitingResolutionAck = false;
    const fn = this.pendingNextAction;
    this.pendingNextAction = null;
    if (fn) fn();
  }

  /**
   * Handles step-level timeouts (intro finish, answer 10s expiry, or turn-selection expiry).
   * A timeout advances play; it never forfeits a player.
   */
  handleStepTimeout(now = Date.now()): void {
    if (this.state === 'MATCH_FINISHED') return;

    if (this.state === 'MATCH_INTRO') {
      this.beginCastleSelection(now);
      return;
    }

    if (this.awaitingResolutionAck) {
      this.advanceAfterResolution();
      return;
    }

    if (this.activeQuestion) {
      this.resolveActiveQuestion(now);
      return;
    }

    if (this.state === 'CASTLE_SELECTION' && this.activePlayerId) {
      const legal = this.getLegalCastleSelections();
      if (legal.length > 0) {
        this.selectStartingCastle(this.activePlayerId, legal[0], now);
      }
      return;
    }

    if (this.state === 'EXPANSION' && this.activePlayerId) {
      if (this.expansionScarcityMode && this.expansionPickQueue[0] === this.activePlayerId) {
        const legal = this.getLegalExpansionTargets(this.activePlayerId);
        if (legal.length > 0) {
          this.selectExpansionTerritory(this.activePlayerId, legal[0], now);
        } else {
          this.expansionPickQueue.shift();
          this.advanceExpansionScarcityPicker(now);
        }
        return;
      }
      // On turn-pick timeout, skip this player for the current expansion round
      this.expansionSkipped.add(this.activePlayerId);
      this.advanceToNextEligibleExpander(now, false);
      return;
    }

    if (this.state === 'WAR' && this.activePlayerId) {
      // On attack-pick timeout, pass turn to next attacker
      this.advanceToNextWarAttacker(now, false);
    }
  }

  private countSurvivingCastles(): number {
    return this.players.filter((p) => !p.eliminated && p.castleTerritoryId !== null).length;
  }

  finishIfTimeExpired(now = Date.now()): boolean {
    if (this.matchEndsAt === null || now < this.matchEndsAt || this.state === 'MATCH_FINISHED') return false;
    this.finishMatch(this.getStandings()[0]?.id ?? null);
    this.endedByTime = true;
    this.phaseAnnouncementBg = 'Времето изтече. Класирането е според резултата.';
    return true;
  }

  private checkVictory(): boolean {
    const survivors = this.players.filter((p) => !p.eliminated);
    if (survivors.length > 1) return false;
    this.finishMatch(survivors[0]?.id ?? null);
    return true;
  }

  private finishMatch(winnerId: string | null): void {
    this.state = 'MATCH_FINISHED';
    this.winnerId = winnerId;
    this.activePlayerId = null;
    this.activeQuestion = null;
    this.combat = null;
    this.stepEndsAt = null;
    this.clearResolution();
    const winner = this.players.find((p) => p.id === winnerId);
    this.phaseAnnouncementBg = winner
      ? `${winner.displayName} е върховният владетел на BULGARIUM!`
      : 'Мачът приключи.';
  }

  getStandings(): MatchPlayer[] {
    return [...this.players].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (b.score !== a.score) return b.score - a.score;
      const terrA = this.countOwnedTerritories(a.id);
      const terrB = this.countOwnedTerritories(b.id);
      if (terrB !== terrA) return terrB - terrA;
      return b.correctAnswers - a.correctAnswers;
    });
  }

  countOwnedTerritories(playerId: string): number {
    return Object.values(this.territories).filter((t) => t.ownerId === playerId).length;
  }

  private drawQuestion(type: 'multiple_choice' | 'numerical'): QuestionRecord {
    const unused = this.questionPool.filter(
      (q) => q.type === type && !this.usedQuestionIds.has(q.id)
    );
    const pool = unused.length > 0 ? unused : this.questionPool.filter((q) => q.type === type);
    if (pool.length === 0) {
      throw new Error(`No questions available for type ${type}`);
    }
    const idx = Math.floor(this.rng() * pool.length);
    const chosen = pool[idx];
    this.usedQuestionIds.add(chosen.id);
    return chosen;
  }

  private prepareActiveQuestion(
    record: QuestionRecord,
    timerSec: number,
    now: number
  ): ActiveServerQuestion {
    const timerMs = timerSec * 1000;
    if (record.type === 'multiple_choice' && record.options) {
      const indices = [0, 1, 2, 3];
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [indices[i], indices[j]] = [indices[j], indices[i]];
      }
      return {
        record,
        shuffledOptions: indices.map((i) => record.options![i]),
        shuffledCorrectIndex: indices.indexOf(record.correctOptionIndex ?? 0),
        startedAt: now,
        timerMs,
      };
    }
    return { record, startedAt: now, timerMs };
  }

  private emitEvent(
    kind: TerritoryAnimationEvent['kind'],
    targetTerritoryId: string,
    actorId: string,
    colorSlot: 0 | 1 | 2 | 3,
    fromTerritoryId?: string | null,
    pointsDelta?: number,
    doubledValue?: number,
    eliminatedPlayerId?: string
  ): void {
    this.lastEvent = {
      seq: ++this.eventSeq,
      kind,
      fromTerritoryId: fromTerritoryId ?? null,
      targetTerritoryId,
      actorId,
      colorSlot,
      pointsDelta,
      doubledValue,
      eliminatedPlayerId,
    };
  }

  toPublicState(): PublicMatchState {
    let currentQuestion: PublicQuestion | null = null;
    if (this.activeQuestion && !this.awaitingResolutionAck) {
      currentQuestion = {
        id: this.activeQuestion.record.id,
        type: this.activeQuestion.record.type,
        category: this.activeQuestion.record.category,
        difficulty: this.activeQuestion.record.difficulty,
        prompt: this.activeQuestion.record.prompt,
        options: this.activeQuestion.shuffledOptions,
        unit: this.activeQuestion.record.unit ?? null,
      };
    }

    return {
      matchId: this.matchId,
      mode: this.mode,
      queueType: this.queueType,
      state: this.state,
      turnNumber: this.turnNumber,
      turnOrder: [...this.turnOrder],
      activePlayerId: this.activePlayerId,
      selectedTerritoryId: this.selectedTerritoryId,
      expansionPicks: Object.fromEntries(this.expansionPicks),
      expansionScarcityContest: this.expansionScarcityMode,
      players: this.players.map((p) => ({ ...p })),
      territories: Object.fromEntries(
        Object.entries(this.territories).map(([k, v]) => [k, { ...v }])
      ),
      combat: this.combat ? { ...this.combat } : null,
      currentQuestion,
      stepEndsAt: this.stepEndsAt,
      matchEndsAt: this.matchEndsAt,
      ...(this.state === 'MATCH_FINISHED' && {
        endedByTime: this.endedByTime,
        placementOrder: this.getStandings().map((player) => player.id),
      }),
      submittedPlayerIds: [...this.submissions.keys()],
      lastResolution: this.awaitingResolutionAck ? this.lastResolution : null,
      phaseAnnouncementBg: this.phaseAnnouncementBg,
      lastEvent: this.lastEvent,
      winnerId: this.winnerId,
      rules: { ...this.rules },
    };
  }
}

export function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
