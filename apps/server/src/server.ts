import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { WebSocketServer } from 'ws';
import {
  DEFAULT_RULES_BY_MODE,
  GUEST_EMAIL_DOMAIN,
  loginSchema,
  nicknameSchema,
  questionCreateSchema,
  registerSchema,
  updateCustomizationSchema,
  wsClientMessageSchema,
  type QuestionRecord,
  type UserProfile,
} from '@bulgarium/shared';
import type { IAuthAdapter, IDatabaseAdapter, StoredUser } from './adapters/interfaces.js';
import { GameServerManager } from './game/gameServerManager.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: StoredUser;
    authTokenHash?: string;
  }
}

export interface ServerBundle {
  app: FastifyInstance;
  gameManager: GameServerManager;
  wss: WebSocketServer;
}

function toPublicUser(u: StoredUser): UserProfile {
  const { passwordHash: _, ...rest } = u;
  return rest.isGuest ? { ...rest, email: '' } : rest;
}

async function issueSession(
  db: IDatabaseAdapter,
  auth: IAuthAdapter,
  userId: string
): Promise<{ rawToken: string; tokenHash: string }> {
  const { rawToken, tokenHash } = auth.generateSessionToken();
  await db.createSession(userId, tokenHash, new Date(Date.now() + 7 * 86400_000));
  return { rawToken, tokenHash };
}

export async function createServer(deps: {
  db: IDatabaseAdapter;
  auth: IAuthAdapter;
  clientOrigin?: string;
}): Promise<ServerBundle> {
  const { db, auth } = deps;
  const app = Fastify({ logger: false });

  await app.register(cors, {
    origin: deps.clientOrigin ?? true,
    credentials: true,
    // @fastify/cors defaults to GET,HEAD,POST only; the client PATCHes profile and customization.
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  const gameManager = new GameServerManager(db);
  await gameManager.restoreRooms();

  async function resolveAuth(req: FastifyRequest): Promise<StoredUser | null> {
    const header = req.headers.authorization;
    const rawToken = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!rawToken) return null;
    const tokenHash = auth.hashToken(rawToken);
    const session = await db.findSessionByTokenHash(tokenHash);
    if (!session) return null;
    const user = await db.findUserById(session.userId);
    if (!user || user.status === 'suspended') return null;
    req.authUser = user;
    req.authTokenHash = tokenHash;
    return user;
  }

  async function requireAuth(req: FastifyRequest, reply: FastifyReply): Promise<StoredUser | null> {
    const user = await resolveAuth(req);
    if (!user) {
      reply.code(401).send({ error: 'Необходим е вход в профила.' });
      return null;
    }
    return user;
  }

  async function requireAdmin(req: FastifyRequest, reply: FastifyReply): Promise<StoredUser | null> {
    const user = await requireAuth(req, reply);
    if (!user) return null;
    if (user.role !== 'admin' && user.role !== 'moderator') {
      reply.code(403).send({ error: 'Необходими са администраторски права.' });
      return null;
    }
    return user;
  }

  // Health
  app.get('/api/health', async () => ({
    status: 'ok',
    db: db.kind,
    activeMatches: gameManager.getActiveMatchesSummary().length,
    activeRooms: gameManager.getActiveRoomsCount(),
  }));

  // --- AUTH ---
  app.post('/api/auth/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Невалидни данни' });
    }
    try {
      // The form asks only for email + password; the nickname is chosen right after.
      const username =
        parsed.data.username ??
        `Владетел${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const user = await db.createUser({
        username,
        email: parsed.data.email,
        passwordHash: auth.hashPassword(parsed.data.password),
        characterId: parsed.data.characterId ?? 'tsar_kaloyan',
      });
      const { rawToken } = await issueSession(db, auth, user.id);
      return reply.code(201).send({ token: rawToken, user: toPublicUser(user) });
    } catch (err) {
      return reply.code(409).send({ error: (err as Error).message });
    }
  });

  app.post('/api/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: parsed.error.issues[0]?.message ?? 'Невалиден имейл или парола.' });
    }
    const user = await db.findUserByEmailOrUsername(parsed.data.email);
    const validPassword = user
      ? auth.verifyPassword(parsed.data.password, user.passwordHash)
      : false;
    if (!user || user.email.toLowerCase() !== parsed.data.email || !validPassword) {
      return reply.code(401).send({ error: 'Грешен имейл или парола.' });
    }
    if (user.status === 'suspended') {
      return reply.code(403).send({ error: 'Този профил е временно спрян.' });
    }
    const { rawToken } = await issueSession(db, auth, user.id);
    return { token: rawToken, user: toPublicUser(user) };
  });

  // Guests are throwaway accounts: private rooms by code only, never ranked.
  app.post('/api/auth/guest', async (_req, reply) => {
    await db.pruneGuests(24).catch(() => 0);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
        const user = await db.createUser({
          username: `Гост-${suffix}`,
          email: `guest-${crypto.randomUUID()}@${GUEST_EMAIL_DOMAIN}`,
          passwordHash: auth.hashPassword(crypto.randomBytes(24).toString('hex')),
          characterId: 'voevoda_momchil',
        });
        const { rawToken } = await issueSession(db, auth, user.id);
        return reply.code(201).send({ token: rawToken, user: toPublicUser(user) });
      } catch {
        // Nickname collision: retry with a fresh suffix.
      }
    }
    return reply.code(500).send({ error: 'Неуспешно създаване на гост профил.' });
  });

  app.post('/api/auth/logout', async (req) => {
    const user = await resolveAuth(req);
    if (user && req.authTokenHash) {
      await db.deleteSessionByTokenHash(req.authTokenHash);
    }
    return { ok: true };
  });

  app.get('/api/auth/me', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    return { user: toPublicUser(user) };
  });

  // --- PLAYER PROFILE, PROGRESSION, CUSTOMIZATION, LEADERBOARD ---
  app.patch('/api/profile/username', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    if (user.isGuest) {
      return reply.code(403).send({ error: 'Гостите не могат да променят името си.' });
    }
    const parsed = nicknameSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Невалидно име.' });
    }
    const existing = await db.findUserByEmailOrUsername(parsed.data.username);
    if (existing && existing.id !== user.id) {
      return reply.code(409).send({ error: 'Това име вече е заето.' });
    }
    const updated = await db.updateUserProfile(user.id, { username: parsed.data.username });
    return { user: updated ? toPublicUser(updated) : toPublicUser(user) };
  });

  app.patch('/api/profile/customization', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    const parsed = updateCustomizationSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Невалиден избор на външен вид.' });
    const updated = await db.updateUserProfile(user.id, parsed.data);
    return { user: updated ? toPublicUser(updated) : toPublicUser(user) };
  });

  app.get('/api/profile/achievements', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    const [all, unlockedIds] = await Promise.all([
      db.listAchievements(),
      db.getUserAchievementIds(user.id),
    ]);
    const unlockedSet = new Set(unlockedIds);
    return {
      achievements: all.map((a) => ({ ...a, unlocked: unlockedSet.has(a.id) })),
    };
  });

  app.get('/api/profile/daily-challenges', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    const today = new Date().toISOString().slice(0, 10);
    const challenges = await db.getUserDailyChallenges(user.id, today);
    return { challenges };
  });

  app.get('/api/party/topics', async (req, reply) => {
    if (!(await requireAuth(req, reply))) return;
    const topics = [...new Set((await db.getPublishedQuestions()).map((question) => question.category))];
    return { topics };
  });

  app.get('/api/profile/matches', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    const matches = await db.listMatchesForUser(user.id, 25);
    return { matches };
  });

  app.get('/api/leaderboard', async (req) => {
    const q = req.query as { mode?: string };
    const mode = q.mode === 'casual' ? 'casual' : 'ranked';
    const players = await db.getLeaderboard(mode, 50);
    return { mode, players };
  });

  // --- QUESTION REPORT (from players) ---
  app.post('/api/questions/:id/report', async (req, reply) => {
    const user = await requireAuth(req, reply);
    if (!user) return;
    const { id } = req.params as { id: string };
    const body = req.body as { reason?: string; details?: string };
    if (!body?.reason || body.reason.trim().length < 3) {
      return reply.code(400).send({ error: 'Посочете причина за сигнала.' });
    }
    const report = await db.createQuestionReport({
      questionId: id,
      reporterId: user.id,
      reason: body.reason.trim(),
      details: body.details?.trim() ?? null,
    });
    return reply.code(201).send({ report });
  });

  // --- ADMIN DASHBOARD API (Protected RBAC) ---
  app.get('/api/admin/questions', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const q = req.query as Record<string, string | undefined>;
    const result = await db.listQuestions({
      search: q.search,
      type: q.type as QuestionRecord['type'] | undefined,
      category: q.category as QuestionRecord['category'] | undefined,
      difficulty: q.difficulty as QuestionRecord['difficulty'] | undefined,
      status: q.status as QuestionRecord['verificationStatus'] | undefined,
      limit: q.limit ? Number(q.limit) : 50,
      offset: q.offset ? Number(q.offset) : 0,
    });
    return result;
  });

  app.post('/api/admin/questions', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const parsed = questionCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Невалиден въпрос' });
    }
    const data = parsed.data;
    const created = await db.createQuestion({
      ...data,
      externalCode: data.externalCode ?? `BG-CUSTOM-${Date.now()}`,
      verifiedBy:
        data.verificationStatus === 'verified' || data.verificationStatus === 'published'
          ? admin.id
          : null,
      verifiedAt:
        data.verificationStatus === 'verified' || data.verificationStatus === 'published'
          ? new Date().toISOString()
          : null,
    });
    return reply.code(201).send({ question: created });
  });

  app.patch('/api/admin/questions/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { id } = req.params as { id: string };
    const patch = req.body as Partial<QuestionRecord>;
    if (patch.verificationStatus === 'verified' || patch.verificationStatus === 'published') {
      patch.verifiedBy = admin.id;
      patch.verifiedAt = new Date().toISOString();
    }
    const updated = await db.updateQuestion(id, patch);
    if (!updated) return reply.code(404).send({ error: 'Въпросът не е намерен.' });
    return { question: updated };
  });

  app.delete('/api/admin/questions/:id', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const { id } = req.params as { id: string };
    const ok = await db.deleteQuestion(id);
    if (!ok) return reply.code(404).send({ error: 'Въпросът не е намерен.' });
    return { ok: true };
  });

  app.post('/api/admin/questions/import', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const body = req.body as { items?: unknown[] };
    if (!Array.isArray(body?.items)) {
      return reply.code(400).send({ error: 'Очаква се масив items.' });
    }
    let imported = 0;
    const errors: string[] = [];
    for (let i = 0; i < body.items.length; i++) {
      const parsed = questionCreateSchema.safeParse(body.items[i]);
      if (!parsed.success) {
        errors.push(`Ред ${i + 1}: ${parsed.error.issues[0]?.message}`);
        continue;
      }
      await db.createQuestion({
        ...parsed.data,
        externalCode: parsed.data.externalCode ?? `BG-IMP-${Date.now()}-${i}`,
        verificationStatus: 'pending_verification',
      });
      imported++;
    }
    return { imported, errors };
  });

  app.get('/api/admin/questions/export', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const all = await db.listQuestions({ limit: 5000, offset: 0 });
    return { total: all.total, items: all.items };
  });

  app.get('/api/admin/reports', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const q = req.query as { status?: string };
    const reports = await db.listQuestionReports(q.status);
    return { reports };
  });

  app.patch('/api/admin/reports/:id', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const { id } = req.params as { id: string };
    const body = req.body as { status?: 'open' | 'reviewed' | 'resolved' | 'dismissed' };
    if (!body?.status) return reply.code(400).send({ error: 'Липсва статус.' });
    const updated = await db.updateQuestionReportStatus(id, body.status);
    if (!updated) return reply.code(404).send({ error: 'Сигналът не е намерен.' });
    return { report: updated };
  });

  app.get('/api/admin/players', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const q = req.query as { search?: string; status?: 'active' | 'suspended' };
    const players = await db.listUsers({ search: q.search, status: q.status, limit: 100 });
    return { players };
  });

  app.patch('/api/admin/players/:id/status', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const { id } = req.params as { id: string };
    const body = req.body as { status?: 'active' | 'suspended' };
    if (body?.status !== 'active' && body?.status !== 'suspended') {
      return reply.code(400).send({ error: 'Невалиден статус.' });
    }
    const updated = await db.updateUserProfile(id, { status: body.status });
    if (!updated) return reply.code(404).send({ error: 'Играчът не е намерен.' });
    if (body.status === 'suspended') {
      await db.deleteSessionsForUser(id);
    }
    return { player: toPublicUser(updated) };
  });

  app.get('/api/admin/matches', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const completed = await db.listRecentMatches(30);
    return {
      active: gameManager.getActiveMatchesSummary(),
      activeRoomsCount: gameManager.getActiveRoomsCount(),
      queuedPlayers: gameManager.getQueuedPlayersCount(),
      completed,
    };
  });

  app.get('/api/admin/config', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const stored = await db.getGameConfig();
    return {
      config: {
        rules_quick: { ...DEFAULT_RULES_BY_MODE.quick, ...(stored.rules_quick as object) },
        rules_classic: { ...DEFAULT_RULES_BY_MODE.classic, ...(stored.rules_classic as object) },
      },
    };
  });

  app.put('/api/admin/config', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const body = req.body as Record<string, unknown>;
    for (const [k, v] of Object.entries(body)) {
      await db.setGameConfig(k, v);
    }
    return { ok: true };
  });

  app.get('/api/admin/analytics', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const analytics = await db.getAnalytics();
    return { analytics };
  });

  // --- WEBSOCKET SERVER (/ws) ---
  const wss = new WebSocketServer({ noServer: true });

  app.server.on('upgrade', async (request, socket, head) => {
    const reqUrl = new URL(request.url ?? '/', 'http://localhost');
    if (reqUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const token = reqUrl.searchParams.get('token');
    if (!token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const session = await db.findSessionByTokenHash(auth.hashToken(token));
    const user = session ? await db.findUserById(session.userId) : null;
    if (!user || user.status === 'suspended') {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      const client = gameManager.registerClient(ws, user);
      ws.on('message', async (raw) => {
        try {
          const json = JSON.parse(String(raw));
          const parsed = wsClientMessageSchema.safeParse(json);
          if (!parsed.success) {
            ws.send(JSON.stringify({ type: 'error', message: 'Невалидно съобщение.' }));
            return;
          }
          await gameManager.handleMessage(client, parsed.data);
        } catch {
          ws.send(JSON.stringify({ type: 'error', message: 'Грешка при обработка на заявката.' }));
        }
      });

      ws.on('close', () => {
        gameManager.disconnectClient(client);
      });
    });
  });

  return { app, gameManager, wss };
}
