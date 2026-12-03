import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { LocalAuthAdapter } from '../apps/server/src/adapters/localAuth.js';
import { MemoryDatabaseAdapter } from '../apps/server/src/adapters/memory/memoryDb.js';
import { createServer, type ServerBundle } from '../apps/server/src/server.js';

let bundle: ServerBundle;
let baseUrl: string;
let wsBaseUrl: string;
let adminToken: string;
let playerToken: string;
let playerUserId: string;

beforeAll(async () => {
  const db = new MemoryDatabaseAdapter();
  await db.init();
  const auth = new LocalAuthAdapter();

  await db.createUser({
    username: 'TestAdmin',
    email: 'admin@test.bg',
    passwordHash: auth.hashPassword('AdminPass123!'),
    role: 'admin',
  });

  // Seed 6 MC + 6 Numerical questions for WS match tests
  for (let i = 0; i < 6; i++) {
    await db.createQuestion({
      externalCode: `INT-MC-${i}`,
      type: 'multiple_choice',
      language: 'bg',
      category: i < 3 ? 'Българска история' : 'Българска география',
      difficulty: 'easy',
      prompt: `Кой е основател ${i}?`,
      options: ['Хан Аспарух', 'Хан Крум', 'Цар Симеон', 'Княз Борис'],
      correctOptionIndex: 0,
      explanation: 'Хан Аспарух основава България през 681 г.',
      sourceTitle: 'БАН',
      sourceUrl: 'https://www.bas.bg',
      verificationStatus: 'published',
    });
    await db.createQuestion({
      externalCode: `INT-NUM-${i}`,
      type: 'numerical',
      language: 'bg',
      category: 'Българска география',
      difficulty: 'medium',
      prompt: `Колко метра е висок връх Мусала (${i})?`,
      correctValue: 2925,
      toleranceExact: 0,
      toleranceClose: 40,
      toleranceModerate: 150,
      unit: 'м',
      explanation: 'Мусала е 2925 м.',
      sourceTitle: 'НСИ',
      sourceUrl: 'https://www.nsi.bg',
      verificationStatus: 'published',
    });
  }

  bundle = await createServer({ db, auth });
  await bundle.app.listen({ port: 0, host: '127.0.0.1' });
  const addr = bundle.app.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 3099;
  baseUrl = `http://127.0.0.1:${port}`;
  wsBaseUrl = `ws://127.0.0.1:${port}/ws`;
});

afterAll(async () => {
  bundle.wss.close();
  await bundle.app.close();
});

describe('Server Auth, RBAC, Admin & Multiplayer WS', () => {
  it('registers a player, logs in admin, and enforces RBAC on /api/admin/*', async () => {
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'BoyarinTest',
        email: 'boyarin@test.bg',
        password: 'Password123!',
      }),
    });
    expect(reg.status).toBe(201);
    const regJson = (await reg.json()) as { token: string; user: { id: string } };
    playerToken = regJson.token;
    playerUserId = regJson.user.id;

    // Non-admin must receive 403 on admin endpoints
    const forbidden = await fetch(`${baseUrl}/api/admin/questions`, {
      headers: { Authorization: `Bearer ${playerToken}` },
    });
    expect(forbidden.status).toBe(403);

    // Admin login
    const adm = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@test.bg', password: 'AdminPass123!' }),
    });
    expect(adm.status).toBe(200);
    adminToken = ((await adm.json()) as { token: string }).token;

    // Admin creates & publishes a question
    const createRes = await fetch(`${baseUrl}/api/admin/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        type: 'numerical',
        category: 'Българска история',
        difficulty: 'easy',
        prompt: 'През коя година е роден Васил Левски?',
        correctValue: 1837,
        toleranceExact: 0,
        toleranceClose: 3,
        toleranceModerate: 10,
        unit: 'г.',
        explanation: 'Васил Левски е роден през 1837 г.',
        sourceTitle: 'НМ Васил Левски',
        sourceUrl: 'https://vlevskimuseum-bg.org',
        verificationStatus: 'draft',
      }),
    });
    expect(createRes.status).toBe(201);
    const createdId = ((await createRes.json()) as { question: { id: string } }).question.id;

    const verifyRes = await fetch(`${baseUrl}/api/admin/questions/${createdId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ verificationStatus: 'published' }),
    });
    expect(verifyRes.status).toBe(200);

    // Admin analytics returns valid payload
    const analytics = await fetch(`${baseUrl}/api/admin/analytics`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(analytics.status).toBe(200);
  });

  it('runs private room creation, bot addition, match start, answer validation & reconnection via WebSocket', async () => {
    const ws = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(playerToken)}`);
    const received: Array<Record<string, unknown>> = [];

    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => resolve());
      ws.on('error', reject);
    });

    ws.on('message', (data) => {
      received.push(JSON.parse(String(data)) as Record<string, unknown>);
    });

    const waitForType = (type: string, minCount = 1) =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const start = Date.now();
        const timer = setInterval(() => {
          const matches = received.filter((m) => m.type === type);
          if (matches.length >= minCount) {
            clearInterval(timer);
            resolve(matches[matches.length - 1]);
          } else if (Date.now() - start > 5000) {
            clearInterval(timer);
            reject(new Error(`Timeout waiting for ${type}`));
          }
        }, 30);
      });

    ws.send(JSON.stringify({ type: 'room:create', mode: 'quick', maxPlayers: 2, botDifficulty: 'easy' }));
    const roomMsg = await waitForType('room:state', 1);
    expect((roomMsg.room as { roomCode: string }).roomCode.length).toBe(6);

    ws.send(JSON.stringify({ type: 'room:add_bot', difficulty: 'easy' }));
    await waitForType('room:state', 2);

    ws.send(JSON.stringify({ type: 'room:ready', ready: true }));
    const readyRoom = (await waitForType('room:state', 3)).room as { slots: { userId: string | null; ready: boolean }[] };
    expect(readyRoom.slots.find(slot => slot.userId === playerUserId)?.ready).toBe(true);
    ws.send(JSON.stringify({ type: 'room:ready', ready: false }));
    const waitingRoom = (await waitForType('room:state', 4)).room as typeof readyRoom;
    expect(waitingRoom.slots.find(slot => slot.userId === playerUserId)?.ready).toBe(false);
    expect(waitingRoom.slots.find(slot => slot.userId === null)?.ready).toBe(true);

    const topics = await fetch(`${baseUrl}/api/party/topics`, { headers: { Authorization: `Bearer ${playerToken}` } });
    expect(await topics.json()).toEqual({ topics: ['Българска история', 'Българска география'] });
    const roomCode = (roomMsg.room as { roomCode: string }).roomCode;
    const config = { type: 'room:configure', roomCode, mode: 'classic', maxPlayers: 2 };
    ws.send(JSON.stringify({ ...config, settings: { durationMinutes: 5, categories: ['Математика'] } }));
    await waitForType('room:state', 5);
    ws.send(JSON.stringify({ type: 'room:start' }));
    expect((await waitForType('error')).message).toContain('числови въпроси');
    ws.send(JSON.stringify({ ...config, settings: { durationMinutes: 5, categories: ['Българска география'] } }));
    expect((await waitForType('room:state', 6)).room).toMatchObject({
      roomCode, mode: 'classic', settings: { durationMinutes: 5, categories: ['Българска география'] },
    });

    ws.send(JSON.stringify({ type: 'room:start' }));
    const matchMsg = await waitForType('match:state', 1);
    const state = matchMsg.state as {
      matchId: string;
      state: string;
      currentQuestion: Record<string, unknown> | null;
      matchEndsAt: number;
      mode: string;
    };
    expect(state.state).toBe('MATCH_INTRO');
    expect(state.currentQuestion).toBeNull();
    expect(state.mode).toBe('classic');
    expect(state.matchEndsAt - Date.now()).toBeGreaterThan(290000);

    ws.send(JSON.stringify({ type: 'match:skip_intro' }));
    const castleMsg = await waitForType('match:state', 2);
    const castleState = castleMsg.state as { state: string; currentQuestion: unknown };
    expect(castleState.state).toBe('CASTLE_SELECTION');
    expect(castleState.currentQuestion).toBeNull();
    // Disconnect and reconnect — server must auto-restore match state
    ws.close();
    await new Promise((r) => setTimeout(r, 100));

    const ws2 = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(playerToken)}`);
    const restored = await new Promise<Record<string, unknown>>((resolve, reject) => {
      ws2.on('message', (data) => {
        const parsed = JSON.parse(String(data)) as Record<string, unknown>;
        if (parsed.type === 'match:state') resolve(parsed);
      });
      ws2.on('error', reject);
      setTimeout(() => reject(new Error('Reconnect timeout')), 4000);
    });
    expect((restored.state as { matchId: string }).matchId).toBe(state.matchId);
    const reply = new Promise<Record<string, unknown>>((resolve) => {
      ws2.once('message', (data) => resolve(JSON.parse(String(data))));
    });
    ws2.send(JSON.stringify({ type: 'match:resign', matchId: state.matchId }));
    expect(await reply).toMatchObject({ type: 'match:resigned', matchId: state.matchId });
    ws2.close();

    const ws3 = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(playerToken)}`);
    try {
      const nextMessage = new Promise<Record<string, unknown>>((resolve, reject) => {
        ws3.once('message', (data) => resolve(JSON.parse(String(data))));
        ws3.once('error', reject);
      });
      ws3.once('open', () => ws3.send(JSON.stringify({ type: 'match:reconnect', matchId: state.matchId })));
      expect(await nextMessage).toMatchObject({ type: 'error' });
    } finally {
      ws3.close();
    }

    await expect.poll(async () => {
      const response = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${playerToken}` } });
      const { user } = await response.json();
      return { games: user.casualGames, wins: user.casualWins, xp: user.xp };
    }).toEqual({ games: 1, wins: 0, xp: 0 });
  });

  it('suspends a player and immediately rejects their session', async () => {
    const sus = await fetch(`${baseUrl}/api/admin/players/${playerUserId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'suspended' }),
    });
    expect(sus.status).toBe(200);

    const me = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${playerToken}` },
    });
    expect(me.status).toBe(401);
  });
});
