import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { isConfusableCodeMatch, roomCodeCandidates } from '@bulgarium/shared';
import {
  DEFAULT_PARTY_SETTINGS,
  MatchEngine,
  computeLevelFromXp,
  computeMultiplayerElo,
  computeRankTitle,
  decideBotAnswer,
  decideBotAttackTarget,
  decideBotCastleSelection,
  decideBotExpansionTerritory,
  pickBotPersona,
  type BotDifficulty,
  type GameMode,
  type MatchPlayer,
  type MatchRulesConfig,
  type PartySettings,
  type QuestionRecord,
  type QueueType,
  type WsClientMessage,
} from '@bulgarium/shared';
import type { IDatabaseAdapter, StoredUser } from '../adapters/interfaces.js';

export interface ConnectedClient {
  socket: WebSocket;
  clientId: string;
  user: StoredUser;
  roomCode: string | null;
  matchId: string | null;
}

export interface RoomSlot {
  playerId: string;
  userId: string | null;
  displayName: string;
  isBot: boolean;
  ready: boolean;
  botDifficulty?: BotDifficulty;
  characterId: string;
  outfitId: string;
  bannerId: string;
  shieldId: string;
}

export interface PrivateRoom {
  roomCode: string;
  hostUserId: string;
  mode: GameMode;
  maxPlayers: number;
  botDifficulty: BotDifficulty;
  settings?: PartySettings;
  slots: RoomSlot[];
  createdAt: number;
  /** Set when the last human socket leaves; the room is pruned after a grace period. */
  emptySince: number | null;
}

interface ActiveMatch {
  engine: MatchEngine;
  roomCode: string | null;
  startedAt: number;
  stepTimer: ReturnType<typeof setTimeout> | null;
  botTimers: Array<ReturnType<typeof setTimeout>>;
  finalizing?: boolean;
  participantsByUserId: Map<string, string>;
}

export class GameServerManager {
  private clients = new Map<string, ConnectedClient>();
  private rooms = new Map<string, PrivateRoom>();
  private matches = new Map<string, ActiveMatch>();
  private matchmakingQueues = new Map<string, ConnectedClient[]>();
  /** Rooms whose last human disconnected survive this long so a reconnect can rejoin. */
  /**
   * A shared invite code must keep working while the host is on another tab,
   * device or briefly offline, so empty rooms live for 30 minutes.
   */
  private static readonly ROOM_EMPTY_GRACE_MS = 30 * 60_000;
  private static readonly ROOMS_CONFIG_KEY = 'active_rooms_v1';
  private roomSweeper: ReturnType<typeof setInterval> | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private db: IDatabaseAdapter) {
    this.roomSweeper = setInterval(() => this.sweepRooms(), 30_000);
    this.roomSweeper.unref?.();
  }

  private sweepRooms(now = Date.now()): void {
    let removed = false;
    for (const [code, room] of this.rooms) {
      if (room.emptySince !== null && now - room.emptySince > GameServerManager.ROOM_EMPTY_GRACE_MS) {
        console.warn('[BULGARIUM] room expired', code);
        this.rooms.delete(code);
        removed = true;
      }
    }
    if (removed) this.persistRooms();
  }

  /** Restores lobbies after a restart/deploy, so invite codes keep working. */
  async restoreRooms(): Promise<void> {
    try {
      const config = await this.db.getGameConfig();
      const stored = config[GameServerManager.ROOMS_CONFIG_KEY];
      if (!Array.isArray(stored)) return;
      for (const entry of stored) {
        const room = entry as PrivateRoom;
        if (!room?.roomCode || !Array.isArray(room.slots)) continue;
        // Restored rooms get a fresh TTL window from this boot.
        room.emptySince = Date.now();
        this.rooms.set(room.roomCode, room);
      }
      if (this.rooms.size > 0) {
        console.log('[BULGARIUM] restored rooms', this.rooms.size, [...this.rooms.keys()].join(','));
      }
    } catch (error) {
      console.warn('[BULGARIUM] room restore failed', (error as Error).message);
    }
  }

  private persistRooms(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    const snapshot = [...this.rooms.values()];
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.db
        .setGameConfig(GameServerManager.ROOMS_CONFIG_KEY, snapshot)
        .catch((error: Error) => console.warn('[BULGARIUM] room persist failed', error.message));
    }, 50);
    this.persistTimer.unref?.();
  }

  registerClient(socket: WebSocket, user: StoredUser): ConnectedClient {
    const client: ConnectedClient = {
      socket,
      clientId: crypto.randomUUID(),
      user,
      roomCode: null,
      matchId: null,
    };
    this.clients.set(client.clientId, client);

    for (const [matchId, active] of this.matches.entries()) {
      const playerId = active.participantsByUserId.get(user.id);
      if (playerId && !active.engine.hasResigned(playerId) && active.engine.state !== 'MATCH_FINISHED') {
        client.matchId = matchId;
        const p = active.engine.players.find((pl) => pl.id === playerId);
        if (p) p.connected = true;
        this.send(client, {
          type: 'match:state',
          playerId,
          state: active.engine.toPublicState(),
        });
        break;
      }
    }
    return client;
  }

  disconnectClient(client: ConnectedClient): void {
    this.clients.delete(client.clientId);
    this.removeFromQueues(client);

    if (client.roomCode) {
      const room = this.rooms.get(client.roomCode);
      if (room) {
        room.slots = room.slots.filter((s) => s.userId !== client.user.id);
        if (room.slots.filter((s) => !s.isBot).length === 0) {
          console.warn('[BULGARIUM] room empty (disconnect)', room.roomCode, 'by', client.user.username);
          room.emptySince = Date.now();
        } else {
          room.emptySince = null;
          if (room.hostUserId === client.user.id) {
            const nextHuman = room.slots.find((s) => !s.isBot);
            if (nextHuman?.userId) room.hostUserId = nextHuman.userId;
          }
          this.broadcastRoom(room);
        }
      }
    }

    if (client.matchId) {
      const active = this.matches.get(client.matchId);
      if (active) {
        const playerId = active.participantsByUserId.get(client.user.id);
        const p = active.engine.players.find((pl) => pl.id === playerId);
        if (p) p.connected = false;
        this.broadcastMatch(active);
      }
    }
  }

  async handleMessage(client: ConnectedClient, msg: WsClientMessage): Promise<void> {
    if (msg.type.startsWith('match:') && msg.type !== 'match:ping' && client.matchId) {
      const active = this.matches.get(client.matchId);
      if (active?.engine.finishIfTimeExpired()) {
        await this.persistFinishedMatch(active);
        return;
      }
    }
    switch (msg.type) {
      case 'match:ping':
        this.send(client, { type: 'match:pong', ts: msg.ts, serverTs: Date.now() });
        return;

      case 'queue:join':
        await this.handleQueueJoin(client, msg);
        return;

      case 'queue:leave':
        this.removeFromQueues(client);
        this.send(client, { type: 'queue:left' });
        return;

      case 'room:create':
        this.handleRoomCreate(client, msg);
        return;

      case 'room:configure': {
        const room = client.roomCode === msg.roomCode ? this.rooms.get(msg.roomCode) : undefined;
        if (!room || room.hostUserId !== client.user.id) {
          this.send(client, { type: 'error', message: 'Само домакинът може да променя настройките.' });
          return;
        }
        if (msg.maxPlayers < room.slots.length) {
          this.send(client, { type: 'error', message: 'Местата не могат да са по-малко от заетите.' });
          return;
        }
        room.mode = msg.mode;
        room.maxPlayers = msg.maxPlayers;
        room.settings = msg.settings;
        this.broadcastRoom(room);
        return;
      }

      case 'room:join':
        this.handleRoomJoin(client, msg.roomCode);
        return;

      case 'room:add_bot':
        this.handleRoomAddBot(client, msg.difficulty);
        return;

      case 'room:remove_bot':
        this.handleRoomRemoveBot(client, msg.slotPlayerId);
        return;

      case 'room:leave':
        this.handleRoomLeave(client);
        return;

      case 'room:ready': {
        const room = client.roomCode ? this.rooms.get(client.roomCode) : undefined;
        const slot = room?.slots.find(slot => !slot.isBot && slot.userId === client.user.id);
        if (room && slot && slot.ready !== msg.ready) {
          slot.ready = msg.ready;
          this.broadcastRoom(room);
        }
        return;
      }

      case 'room:start':
        await this.handleRoomStart(client);
        return;

      case 'match:reconnect':
        this.handleMatchReconnect(client, msg.matchId);
        return;

      case 'match:resign':
        await this.handleResign(client, msg.matchId);
        return;

      case 'match:skip_intro':
        this.handleSkipIntro(client);
        return;

      case 'match:select_castle':
        this.handleSelectCastle(client, msg.territoryId);
        return;

      case 'match:select_territory':
        this.handleSelectExpansion(client, msg.territoryId);
        return;

      case 'match:select_attack':
        this.handleSelectAttack(client, msg.targetTerritoryId, msg.fromTerritoryId);
        return;

      case 'match:answer_mc':
        await this.handleAnswer(client, { optionIndex: msg.optionIndex });
        return;

      case 'match:answer_num':
        await this.handleAnswer(client, { numericValue: msg.value });
        return;
    }
  }

  private async handleQueueJoin(
    client: ConnectedClient,
    msg: Extract<WsClientMessage, { type: 'queue:join' }>
  ): Promise<void> {
    if (client.user.isGuest) {
      this.send(client, {
        type: 'error',
        message: 'Гостите играят само в стая с код. Ранковите и публичните мачове са заключени.',
      });
      return;
    }
    this.removeFromQueues(client);
    const key = `${msg.mode}:${msg.queueType}:${msg.playerCount}`;
    const q = this.matchmakingQueues.get(key) ?? [];
    q.push(client);
    this.matchmakingQueues.set(key, q);

    this.send(client, {
      type: 'queue:status',
      mode: msg.mode,
      queueType: msg.queueType,
      playersFound: q.length,
      playersNeeded: msg.playerCount,
    });

    if (q.length >= msg.playerCount) {
      const matched = q.splice(0, msg.playerCount);
      await this.launchMatch({
        mode: msg.mode,
        queueType: msg.queueType,
        roomCode: null,
        humans: matched,
        botCount: 0,
        botDifficulty: msg.botDifficulty,
      });
      return;
    }

    if (msg.fillWithBots) {
      const matched = q.splice(0, q.length);
      const botCount = Math.max(1, msg.playerCount - matched.length);
      await this.launchMatch({
        mode: msg.mode,
        queueType: msg.queueType,
        roomCode: null,
        humans: matched,
        botCount,
        botDifficulty: msg.botDifficulty,
      });
    }
  }

  private removeFromQueues(client: ConnectedClient): void {
    for (const [k, q] of this.matchmakingQueues.entries()) {
      const filtered = q.filter((c) => c.clientId !== client.clientId);
      if (filtered.length === 0) this.matchmakingQueues.delete(k);
      else this.matchmakingQueues.set(k, filtered);
    }
  }

  private handleRoomCreate(
    client: ConnectedClient,
    msg: Extract<WsClientMessage, { type: 'room:create' }>
  ): void {
    this.sweepRooms();
    this.handleRoomLeave(client);
    const code = this.generateRoomCode();
    const room: PrivateRoom = {
      roomCode: code,
      hostUserId: client.user.id,
      mode: msg.mode,
      maxPlayers: msg.maxPlayers,
      botDifficulty: msg.botDifficulty,
      slots: [
        {
          playerId: `p_${client.user.id}`,
          userId: client.user.id,
          displayName: client.user.username,
          isBot: false,
          ready: false,
          characterId: client.user.characterId,
          outfitId: client.user.outfitId,
          bannerId: client.user.bannerId,
          shieldId: client.user.shieldId,
        },
      ],
      createdAt: Date.now(),
      emptySince: null,
    };
    this.rooms.set(code, room);
    client.roomCode = code;
    console.log('[BULGARIUM] room created', code, 'by', client.user.username, 'total', this.rooms.size);
    this.persistRooms();
    this.broadcastRoom(room);
  }

  private handleRoomJoin(client: ConnectedClient, roomCodeInput: string): void {
    this.sweepRooms();
    // The code may have been typed on a Cyrillic layout; try every plausible reading.
    const candidates = roomCodeCandidates(roomCodeInput);
    let roomCode = candidates[0] ?? '';
    let room = this.rooms.get(roomCode);
    for (const candidate of candidates.slice(1)) {
      const match = this.rooms.get(candidate);
      if (match) {
        room = match;
        roomCode = candidate;
        break;
      }
    }
    if (!room) {
      // Last resort: a single misread character (J typed as G, 8 as B, ...).
      const fuzzy = [...this.rooms.values()].filter((candidate) =>
        candidates.some((typed) => isConfusableCodeMatch(typed, candidate.roomCode))
      );
      if (fuzzy.length === 1) {
        room = fuzzy[0];
        roomCode = room.roomCode;
        console.log('[BULGARIUM] room:join fuzzy match', JSON.stringify(roomCodeInput), '->', roomCode);
      }
    }
    if (!room) {
      console.warn(
        '[BULGARIUM] room:join miss',
        JSON.stringify(roomCodeInput),
        'tried',
        candidates.join('|'),
        'active rooms:',
        [...this.rooms.keys()].join(',')
      );
      this.send(client, { type: 'error', message: 'Стая с този код не е намерена.' });
      return;
    }
    room.emptySince = null;
    // The original host may be gone (closed tab, other device): whoever joins
    // an empty room takes ownership so it stays playable.
    if (room.slots.filter((s) => !s.isBot).length === 0) {
      room.hostUserId = client.user.id;
    }
    if (room.slots.some((s) => s.userId === client.user.id)) {
      client.roomCode = roomCode;
      this.broadcastRoom(room);
      return;
    }
    if (room.slots.length >= room.maxPlayers) {
      this.send(client, { type: 'error', message: 'Стаята вече е пълна.' });
      return;
    }
    this.handleRoomLeave(client);
    room.slots.push({
      playerId: `p_${client.user.id}`,
      userId: client.user.id,
      displayName: client.user.username,
      isBot: false,
      ready: false,
      characterId: client.user.characterId,
      outfitId: client.user.outfitId,
      bannerId: client.user.bannerId,
      shieldId: client.user.shieldId,
    });
    client.roomCode = roomCode;
    this.broadcastRoom(room);
  }

  private handleRoomAddBot(client: ConnectedClient, difficulty: BotDifficulty): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room || room.hostUserId !== client.user.id || room.slots.length >= room.maxPlayers) return;
    const botIndex = room.slots.filter((s) => s.isBot).length;
    const persona = pickBotPersona(difficulty, botIndex);
    room.slots.push({
      playerId: `bot_${crypto.randomBytes(4).toString('hex')}`,
      userId: null,
      displayName: persona.nameBg,
      isBot: true,
      ready: true,
      botDifficulty: difficulty,
      characterId: persona.characterId,
      outfitId: persona.outfitId,
      bannerId: persona.bannerId,
      shieldId: persona.shieldId,
    });
    this.broadcastRoom(room);
  }

  private handleRoomRemoveBot(client: ConnectedClient, slotPlayerId: string): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room || room.hostUserId !== client.user.id) return;
    room.slots = room.slots.filter((s) => !(s.isBot && s.playerId === slotPlayerId));
    this.broadcastRoom(room);
  }

  private handleRoomLeave(client: ConnectedClient): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;
    room.slots = room.slots.filter((s) => s.userId !== client.user.id);
    if (room.slots.filter((s) => !s.isBot).length === 0) {
      // Keep the invite code valid for a short while even on an explicit leave:
      // hosts often step back to copy the code before the guest arrives.
      room.emptySince = Date.now();
    } else {
      room.emptySince = null;
      this.persistRooms();
      this.broadcastRoom(room);
    }
  }

  private async handleRoomStart(client: ConnectedClient): Promise<void> {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room || room.hostUserId !== client.user.id) {
      this.send(client, { type: 'error', message: 'Само домакинът може да стартира мача.' });
      return;
    }
    if (room.slots.length < 2) {
      this.send(client, { type: 'error', message: 'Необходими са поне 2 играчи или ботове.' });
      return;
    }

    const published = await this.db.getPublishedQuestions();
    if (client.roomCode !== room.roomCode || this.rooms.get(room.roomCode) !== room || room.hostUserId !== client.user.id) return;
    const settings = room.settings ?? DEFAULT_PARTY_SETTINGS;
    const categories = settings.categories;
    const questions = categories ? published.filter((q) => categories.includes(q.category)) : published;
    if (!questions.some((q) => q.type === 'multiple_choice') || !questions.some((q) => q.type === 'numerical')) {
      this.send(client, { type: 'error', message: 'Избраните теми трябва да имат публикувани въпроси с избор и числови въпроси.' });
      return;
    }

    const connections = [...this.clients.values()].filter((c) => c.roomCode === room.roomCode);
    const humanClients = [...new Map(connections.map((c) => [c.user.id, c])).values()];
    const bots = room.slots.filter((s) => s.isBot);
    if (humanClients.length + bots.length < 2) {
      this.send(client, { type: 'error', message: 'Необходими са поне 2 играчи или ботове.' });
      return;
    }
    for (const connection of connections) connection.roomCode = null;
    this.rooms.delete(room.roomCode);
    this.persistRooms();

    await this.launchMatch({
      mode: room.mode,
      queueType: 'private',
      roomCode: room.roomCode,
      humans: humanClients,
      explicitBots: bots,
      botCount: 0,
      botDifficulty: room.botDifficulty,
      questions,
      durationMinutes: settings.durationMinutes,
    });
  }

  private async launchMatch(params: {
    mode: GameMode;
    queueType: QueueType;
    roomCode: string | null;
    humans: ConnectedClient[];
    explicitBots?: RoomSlot[];
    botCount: number;
    botDifficulty: BotDifficulty;
    questions?: QuestionRecord[];
    durationMinutes?: number;
  }): Promise<void> {
    const questions = params.questions ?? await this.db.getPublishedQuestions();
    if (!params.questions && questions.length < 4) {
      for (const h of params.humans) {
        this.send(h, { type: 'error', message: 'Базата с въпроси не е заредена.' });
      }
      return;
    }

    const dbConfig = await this.db.getGameConfig();
    const rulesOverride = (dbConfig[`rules_${params.mode}`] as Partial<MatchRulesConfig> | undefined) ?? {};

    const matchId = crypto.randomUUID();
    const participantsByUserId = new Map<string, string>();
    const players: Array<
      Omit<
        MatchPlayer,
        'score' | 'correctAnswers' | 'totalAnswers' | 'totalResponseMs' | 'eliminated' | 'castleTerritoryId'
      >
    > = [];

    params.humans.forEach((h, idx) => {
      const playerId = `p_${h.user.id}`;
      participantsByUserId.set(h.user.id, playerId);
      h.matchId = matchId;
      players.push({
        id: playerId,
        userId: h.user.id,
        displayName: h.user.username,
        isBot: false,
        characterId: h.user.characterId,
        outfitId: h.user.outfitId,
        bannerId: h.user.bannerId,
        shieldId: h.user.shieldId,
        colorSlot: (idx % 4) as 0 | 1 | 2 | 3,
        connected: true,
      });
    });

    const botsToAdd =
      params.explicitBots ??
      Array.from({ length: params.botCount }, (_, i) => {
        const persona = pickBotPersona(params.botDifficulty, i);
        return {
          playerId: `bot_${crypto.randomBytes(4).toString('hex')}`,
          userId: null,
          displayName: persona.nameBg,
          isBot: true,
          botDifficulty: params.botDifficulty,
          characterId: persona.characterId,
          outfitId: persona.outfitId,
          bannerId: persona.bannerId,
          shieldId: persona.shieldId,
        };
      });

    for (const bot of botsToAdd) {
      const slot = (players.length % 4) as 0 | 1 | 2 | 3;
      players.push({
        id: bot.playerId,
        userId: null,
        displayName: bot.displayName,
        isBot: true,
        botDifficulty: bot.botDifficulty ?? params.botDifficulty,
        characterId: bot.characterId,
        outfitId: bot.outfitId,
        bannerId: bot.bannerId,
        shieldId: bot.shieldId,
        colorSlot: slot,
        connected: true,
      });
    }

    const engine = new MatchEngine({
      matchId,
      mode: params.mode,
      queueType: params.queueType,
      players,
      questions,
      rulesOverride,
      durationMinutes: params.durationMinutes,
    });

    const active: ActiveMatch = {
      engine,
      roomCode: params.roomCode,
      startedAt: Date.now(),
      stepTimer: null,
      botTimers: [],
      participantsByUserId,
    };
    this.matches.set(matchId, active);

    engine.startMatch(Date.now());
    this.broadcastMatch(active);
    this.scheduleAutomation(active);
  }

  private handleMatchReconnect(client: ConnectedClient, matchId: string): void {
    const active = this.matches.get(matchId);
    if (!active) {
      this.send(client, { type: 'error', message: 'Мачът вече е приключил.' });
      return;
    }
    const playerId = active.participantsByUserId.get(client.user.id);
    if (!playerId || active.engine.hasResigned(playerId) || active.engine.state === 'MATCH_FINISHED') {
      this.send(client, { type: 'error', message: 'Не можете да се върнете в този мач.' });
      return;
    }
    client.matchId = matchId;
    const p = active.engine.players.find((pl) => pl.id === playerId);
    if (p) p.connected = true;
    this.send(client, { type: 'match:state', playerId, state: active.engine.toPublicState() });
  }

  private async handleResign(client: ConnectedClient, matchId: string): Promise<void> {
    if (client.matchId !== matchId) return;
    const active = this.matches.get(matchId);
    const playerId = active?.participantsByUserId.get(client.user.id);
    if (!active || !playerId || !active.engine.resign(playerId)) return;

    for (const connection of this.clients.values()) {
      if (connection.matchId === matchId && connection.user.id === client.user.id) {
        connection.matchId = null;
        this.send(connection, { type: 'match:resigned', matchId });
      }
    }
    this.clearTimers(active);
    const { engine } = active;
    if (engine.state === 'MATCH_FINISHED') {
      await this.persistFinishedMatch(active);
    } else if (engine.activeQuestion && engine.getRequiredAnswerPlayerIds().every((id) => engine.submissions.has(id))) {
      await this.resolveAndContinue(active);
    } else {
      this.broadcastMatch(active);
      this.scheduleAutomation(active);
    }
  }

  private handleSkipIntro(client: ConnectedClient): void {
    if (!client.matchId) return;
    const active = this.matches.get(client.matchId);
    if (!active || active.engine.state !== 'MATCH_INTRO') return;
    this.clearTimers(active);
    active.engine.beginCastleSelection(Date.now());
    this.broadcastMatch(active);
    this.scheduleAutomation(active);
  }

  private handleSelectCastle(client: ConnectedClient, territoryId: string): void {
    if (!client.matchId) return;
    const active = this.matches.get(client.matchId);
    if (!active) return;
    const playerId = active.participantsByUserId.get(client.user.id);
    if (!playerId) return;

    const res = active.engine.selectStartingCastle(playerId, territoryId, Date.now());
    if (!res.ok) {
      this.send(client, { type: 'error', message: res.reason ?? 'Невалиден избор на замък.' });
      return;
    }
    this.clearTimers(active);
    this.broadcastMatch(active);
    this.scheduleAutomation(active);
  }

  private handleSelectExpansion(client: ConnectedClient, territoryId: string): void {
    if (!client.matchId) return;
    const active = this.matches.get(client.matchId);
    if (!active) return;
    const playerId = active.participantsByUserId.get(client.user.id);
    if (!playerId) return;

    const res = active.engine.selectExpansionTerritory(playerId, territoryId, Date.now());
    if (!res.ok) {
      this.send(client, { type: 'error', message: res.reason ?? 'Невалидна територия.' });
      return;
    }
    this.clearTimers(active);
    this.broadcastMatch(active);
    this.scheduleAutomation(active);
  }

  private handleSelectAttack(
    client: ConnectedClient,
    targetTerritoryId: string,
    fromTerritoryId?: string
  ): void {
    if (!client.matchId) return;
    const active = this.matches.get(client.matchId);
    if (!active) return;
    const playerId = active.participantsByUserId.get(client.user.id);
    if (!playerId) return;

    const res = active.engine.selectAttackTarget(playerId, targetTerritoryId, fromTerritoryId, Date.now());
    if (!res.ok) {
      this.send(client, { type: 'error', message: res.reason ?? 'Невалидна атака.' });
      return;
    }
    this.clearTimers(active);
    this.broadcastMatch(active);
    this.scheduleAutomation(active);
  }

  private async handleAnswer(
    client: ConnectedClient,
    payload: { optionIndex?: number; numericValue?: number }
  ): Promise<void> {
    if (!client.matchId) return;
    const active = this.matches.get(client.matchId);
    if (!active) return;
    const playerId = active.participantsByUserId.get(client.user.id);
    if (!playerId) return;

    const res = active.engine.submitAnswer(playerId, payload, Date.now());
    if (!res.accepted) {
      this.send(client, { type: 'error', message: res.reason ?? 'Невалиден отговор.' });
      return;
    }

    this.send(client, { type: 'match:answer_ack', playerId });
    this.broadcastMatch(active);

    if (res.allSubmitted) {
      this.clearTimers(active);
      await this.resolveAndContinue(active);
    }
  }

  private async resolveAndContinue(active: ActiveMatch): Promise<void> {
    const qId = active.engine.activeQuestion?.record.id;
    const banner = active.engine.resolveActiveQuestion(Date.now());
    if (qId && banner) {
      for (const ev of banner.evaluations) {
        const p = active.engine.players.find((pl) => pl.id === ev.playerId);
        if (p && !p.isBot) {
          await this.db.recordQuestionAttempt(qId, ev.isCorrect);
        }
      }
    }

    if (active.finalizing) return;
    this.broadcastMatch(active);

    if (active.engine.state === 'MATCH_FINISHED') {
      await this.persistFinishedMatch(active);
      return;
    }
    this.scheduleAutomation(active);
  }

  private scheduleAutomation(active: ActiveMatch): void {
    this.clearTimers(active);
    const engine = active.engine;
    if (engine.state === 'MATCH_FINISHED') return;

    const now = Date.now();
    const remaining = engine.stepEndsAt ? Math.max(250, engine.stepEndsAt - now) : 3000;
    const delayMs = Math.min(remaining, Math.max(0, (engine.matchEndsAt ?? Infinity) - now));

    active.stepTimer = setTimeout(async () => {
      if (engine.finishIfTimeExpired()) {
        await this.persistFinishedMatch(active);
        return;
      }
      if (engine.activeQuestion && !engine.awaitingResolutionAck) {
        await this.resolveAndContinue(active);
        return;
      }
      engine.handleStepTimeout(Date.now());
      this.broadcastMatch(active);
      if (engine.state === 'MATCH_FINISHED') {
        await this.persistFinishedMatch(active);
      } else {
        this.scheduleAutomation(active);
      }
    }, delayMs);

    // If awaiting post-resolution banner, wait for stepTimer to advance
    if (engine.awaitingResolutionAck || engine.state === 'MATCH_INTRO') return;

    // Schedule bot answers if a question is active
    if (engine.activeQuestion) {
      const required = engine.getRequiredAnswerPlayerIds();
      for (const pid of required) {
        const bot = engine.players.find((p) => p.id === pid && p.isBot && !p.eliminated);
        if (!bot || engine.submissions.has(pid)) continue;
        const decision = decideBotAnswer(bot.botDifficulty ?? 'medium', engine.activeQuestion);
        const t = setTimeout(async () => {
          if (engine.matchEndsAt !== null && Date.now() >= engine.matchEndsAt) return;
          const res = engine.submitAnswer(
            bot.id,
            { optionIndex: decision.optionIndex, numericValue: decision.numericValue },
            Date.now()
          );
          if (res.accepted) {
            this.broadcastMatch(active);
            if (res.allSubmitted) {
              this.clearTimers(active);
              await this.resolveAndContinue(active);
            }
          }
        }, decision.delayMs);
        active.botTimers.push(t);
      }
      return;
    }

    // Schedule bot map selection if activePlayerId is a bot
    const activePlayer = engine.players.find((p) => p.id === engine.activePlayerId);
    if (!activePlayer || !activePlayer.isBot || activePlayer.eliminated) return;

    if (engine.state === 'CASTLE_SELECTION') {
      const t = setTimeout(() => {
        if (engine.matchEndsAt !== null && Date.now() >= engine.matchEndsAt) return;
        const legal = engine.getLegalCastleSelections();
        if (legal.length > 0) {
          const pick = decideBotCastleSelection(
            activePlayer.botDifficulty ?? 'medium',
            engine.mode,
            legal,
            engine.territories
          );
          engine.selectStartingCastle(activePlayer.id, pick, Date.now());
          this.clearTimers(active);
          this.broadcastMatch(active);
          this.scheduleAutomation(active);
        }
      }, 950);
      active.botTimers.push(t);
    } else if (engine.state === 'EXPANSION') {
      const t = setTimeout(() => {
        if (engine.matchEndsAt !== null && Date.now() >= engine.matchEndsAt) return;
        const legal = engine.getLegalExpansionTargets(activePlayer.id);
        if (legal.length > 0) {
          const pick = decideBotExpansionTerritory(
            activePlayer.botDifficulty ?? 'medium',
            engine.mode,
            legal,
            engine.territories
          );
          engine.selectExpansionTerritory(activePlayer.id, pick, Date.now());
          this.clearTimers(active);
          this.broadcastMatch(active);
          this.scheduleAutomation(active);
        }
      }, 900);
      active.botTimers.push(t);
    } else if (engine.state === 'WAR') {
      const t = setTimeout(() => {
        if (engine.matchEndsAt !== null && Date.now() >= engine.matchEndsAt) return;
        const legal = engine.getLegalAttackTargets(activePlayer.id);
        if (legal.length > 0) {
          const pair = decideBotAttackTarget(
            activePlayer.botDifficulty ?? 'medium',
            legal,
            engine.territories,
            engine.players
          );
          engine.selectAttackTarget(activePlayer.id, pair.targetTerritoryId, pair.fromTerritoryId, Date.now());
        } else {
          engine.handleStepTimeout(Date.now());
        }
        this.clearTimers(active);
        this.broadcastMatch(active);
        this.scheduleAutomation(active);
      }, 1050);
      active.botTimers.push(t);
    }
  }

  private async persistFinishedMatch(active: ActiveMatch): Promise<void> {
    if (active.finalizing) return;
    active.finalizing = true;
    this.clearTimers(active);
    const engine = active.engine;
    const standings = engine.getStandings();
    const durationSec = Math.max(1, Math.round((Date.now() - active.startedAt) / 1000));
    const todayIso = new Date().toISOString().slice(0, 10);

    const eloMap: Record<string, { before: number; after: number }> = {};
    if (engine.queueType === 'ranked') {
      const eloInputs: Array<{ id: string; elo: number; placement: number; gamesPlayed: number }> = [];
      for (let i = 0; i < standings.length; i++) {
        const p = standings[i];
        if (p.userId) {
          const u = await this.db.findUserById(p.userId);
          eloInputs.push({
            id: p.id,
            elo: u?.eloRating ?? 1200,
            placement: i + 1,
            gamesPlayed: u?.rankedGames ?? 0,
          });
          eloMap[p.id] = { before: u?.eloRating ?? 1200, after: u?.eloRating ?? 1200 };
        } else {
          const botElo =
            p.botDifficulty === 'expert' ? 1450 : p.botDifficulty === 'hard' ? 1320 : p.botDifficulty === 'medium' ? 1200 : 1050;
          eloInputs.push({ id: p.id, elo: botElo, placement: i + 1, gamesPlayed: 50 });
        }
      }
      const nextElos = computeMultiplayerElo(eloInputs);
      for (const pid of Object.keys(eloMap)) {
        eloMap[pid].after = nextElos[pid] ?? eloMap[pid].before;
      }
    }

    const achievements = await this.db.listAchievements();
    const matchPlayersRecord = [];
    const rewardsSummary: Record<string, { xpEarned: number; eloDelta: number; newRank: string }> = {};

    for (let i = 0; i < standings.length; i++) {
      const p = standings[i];
      const placement = i + 1;
      const territoriesOwned = engine.countOwnedTerritories(p.id);
      const isWinner = p.id === engine.winnerId;
      const xpEarned = engine.hasResigned(p.id) ? 0 : (isWinner ? 200 : 90) + p.correctAnswers * 15 + territoriesOwned * 10;
      const eloBefore = eloMap[p.id]?.before ?? null;
      const eloAfter = eloMap[p.id]?.after ?? null;

      matchPlayersRecord.push({
        userId: p.userId,
        displayName: p.displayName,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty ?? null,
        characterId: p.characterId,
        colorSlot: p.colorSlot,
        finalScore: p.score,
        placement,
        territoriesOwned,
        correctAnswers: p.correctAnswers,
        totalAnswers: p.totalAnswers,
        xpEarned,
        eloBefore,
        eloAfter,
      });

      if (p.userId) {
        const user = await this.db.findUserById(p.userId);
        // Guests are throwaway: their private matches must not touch rankings or progression.
        if (user && !user.isGuest) {
          const newXp = user.xp + xpEarned;
          const newLevel = computeLevelFromXp(newXp);
          const newRank = computeRankTitle(newLevel);
          const nextElo = eloAfter ?? user.eloRating;
          const isRanked = engine.queueType === 'ranked';

          const updated = await this.db.updateUserProfile(user.id, {
            xp: newXp,
            level: newLevel,
            rankTitle: newRank,
            eloRating: nextElo,
            rankedGames: user.rankedGames + (isRanked ? 1 : 0),
            rankedWins: user.rankedWins + (isRanked && isWinner ? 1 : 0),
            casualGames: user.casualGames + (!isRanked ? 1 : 0),
            casualWins: user.casualWins + (!isRanked && isWinner ? 1 : 0),
            questionsAnswered: user.questionsAnswered + p.totalAnswers,
            questionsCorrect: user.questionsCorrect + p.correctAnswers,
            territoriesConquered: user.territoriesConquered + territoriesOwned,
          });

          await this.db.incrementDailyChallenge(user.id, todayIso, 'play_2_matches', 1);
          if (p.correctAnswers > 0) {
            await this.db.incrementDailyChallenge(user.id, todayIso, 'answer_8_correct', p.correctAnswers);
          }
          if (isWinner) {
            await this.db.incrementDailyChallenge(user.id, todayIso, 'win_1_match', 1);
          }

          if (updated) {
            for (const ach of achievements) {
              const totalWins = updated.rankedWins + updated.casualWins;
              const totalGames = updated.rankedGames + updated.casualGames;
              const met =
                (ach.code === 'first_win' && totalWins >= 1) ||
                (ach.code === 'scholar_10' && updated.questionsCorrect >= 10) ||
                (ach.code === 'scholar_50' && updated.questionsCorrect >= 50) ||
                (ach.code === 'conqueror_15' && updated.territoriesConquered >= 15) ||
                (ach.code === 'castle_siege' && totalGames >= 5) ||
                (ach.code === 'ranked_1300' && updated.eloRating >= 1300);
              if (met) await this.db.unlockAchievement(user.id, ach.id);
            }
          }

          rewardsSummary[p.id] = {
            xpEarned,
            eloDelta: eloBefore !== null && eloAfter !== null ? eloAfter - eloBefore : 0,
            newRank,
          };
        }
      }
    }

    const winnerPlayer = standings.find((p) => p.id === engine.winnerId);
    await this.db.saveCompletedMatch(
      {
        id: engine.matchId,
        mode: engine.mode,
        queueType: engine.queueType,
        roomCode: active.roomCode,
        status: 'completed',
        maxPlayers: engine.players.length,
        winnerUserId: winnerPlayer?.userId ?? null,
        durationSeconds: durationSec,
        startedAt: new Date(active.startedAt).toISOString(),
        endedAt: new Date().toISOString(),
        players: matchPlayersRecord,
      },
      engine.rules
    );

    for (const c of this.clients.values()) {
      if (c.matchId === engine.matchId) {
        const pid = active.participantsByUserId.get(c.user.id);
        this.send(c, {
          type: 'match:ended',
          playerId: pid,
          state: engine.toPublicState(),
          rewards: pid ? rewardsSummary[pid] : null,
        });
        c.matchId = null;
      }
    }

    setTimeout(() => {
      this.matches.delete(engine.matchId);
    }, 30_000).unref();
  }

  private clearTimers(active: ActiveMatch): void {
    if (active.stepTimer) {
      clearTimeout(active.stepTimer);
      active.stepTimer = null;
    }
    for (const t of active.botTimers) clearTimeout(t);
    active.botTimers = [];
  }

  private broadcastRoom(room: PrivateRoom): void {
    this.persistRooms();
    for (const c of this.clients.values()) {
      if (c.roomCode === room.roomCode) {
        this.send(c, { type: 'room:state', room });
      }
    }
  }

  private broadcastMatch(active: ActiveMatch): void {
    const publicState = active.engine.toPublicState();
    for (const c of this.clients.values()) {
      if (c.matchId === active.engine.matchId) {
        const playerId = active.participantsByUserId.get(c.user.id);
        this.send(c, { type: 'match:state', playerId, state: publicState });
      }
    }
  }

  private send(client: ConnectedClient, payload: unknown): void {
    if (client.socket.readyState === 1) {
      client.socket.send(JSON.stringify(payload));
    }
  }

  private generateRoomCode(): string {
    // Letters and digits that are not easily confused in a stylised font:
    // no I/O/0/1, no J (read as G), no 2 (Z), 5 (S) or 8 (B).
    const chars = 'ABCDEFGHKLMNPQRSTUVWXYZ34679';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return this.rooms.has(code) ? this.generateRoomCode() : code;
  }

  getActiveMatchesSummary() {
    return [...this.matches.values()].map((m) => ({
      matchId: m.engine.matchId,
      mode: m.engine.mode,
      queueType: m.engine.queueType,
      phase: m.engine.state,
      roundNumber: m.engine.turnNumber,
      playerCount: m.engine.players.length,
      players: m.engine.players.map((p) => p.displayName),
    }));
  }

  getActiveRoomsCount(): number {
    return this.rooms.size;
  }

  getQueuedPlayersCount(): number {
    let n = 0;
    for (const q of this.matchmakingQueues.values()) n += q.length;
    return n;
  }
}
