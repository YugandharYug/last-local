import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer } from 'ws';
import { z } from 'zod';
import { AVATAR_OPTIONS, OUTFIT_OPTIONS } from './shared/gameTypes.ts';
import { cleanNickname } from './server/profanity.ts';
import { roomManager } from './server/roomManager.ts';
import { store } from './server/store.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE = 'll_session';
const VALID_AVATAR_IDS = new Set(AVATAR_OPTIONS.map((a) => a.id));
const VALID_OUTFIT_IDS = new Set(OUTFIT_OPTIONS.map((o) => o.id));

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function extractToken(req: http.IncomingMessage): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE];
}

function setSessionCookie(res: express.Response, token: string): void {
  const encoded = encodeURIComponent(token);
  const parts = [
    `${SESSION_COOKIE}=${encoded}`,
    'Path=/',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
    `Max-Age=${60 * 60 * 24 * 30}`,
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  return ALLOWED_ORIGINS.has(normalized);
}

function isSameOriginRequest(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser or same-origin fetch omitting Origin
  if (isAllowedOrigin(origin)) return true;
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim();
    const host = forwardedHost || String(req.headers.host ?? '');
    return originHost === host;
  } catch {
    return false;
  }
}

const guestSchema = z.object({
  nickname: z.string().min(2).max(24),
  avatarId: z.string().optional(),
  outfitId: z.string().optional(),
});

const registerSchema = z.object({
  username: z.string().min(3).max(20).regex(/^[a-zA-Z0-9_]+$/),
  password: z.string().min(6).max(64),
  nickname: z.string().min(2).max(24),
  avatarId: z.string().optional(),
  outfitId: z.string().optional(),
});

const loginSchema = z.object({
  username: z.string().min(3).max(20),
  password: z.string().min(1).max(64),
});

const createRoomSchema = z.object({
  name: z.string().max(40).optional(),
  isPrivate: z.boolean().optional(),
  settings: z
    .object({
      mode: z.enum(['normal', 'chaos', 'no_trust', 'friends']).optional(),
      difficulty: z.enum(['relaxed', 'standard', 'intense']).optional(),
      matchDurationMinutes: z.number().int().min(4).max(20).optional(),
      minPlayers: z.number().int().min(2).max(24).optional(),
      maxPlayers: z.number().int().min(2).max(24).optional(),
      powerOutagesEnabled: z.boolean().optional(),
      ticketSwappingEnabled: z.boolean().optional(),
      falseAccusationPenalty: z.boolean().optional(),
      announcementBluffingEnabled: z.boolean().optional(),
    })
    .optional(),
});

function pickAvatar(id?: string): string {
  return id && VALID_AVATAR_IDS.has(id) ? id : AVATAR_OPTIONS[0].id;
}

function pickOutfit(id?: string): string {
  return id && VALID_OUTFIT_IDS.has(id) ? id : OUTFIT_OPTIONS[0].id;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // CORS + Origin check on API routes (supports split frontend/backend hosting via ALLOWED_ORIGINS)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      res.status(origin && isAllowedOrigin(origin) ? 204 : 403).end();
      return;
    }
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      supabaseConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY),
    });
  });

  app.get('/api/identity/me', (req, res) => {
    const token = extractToken(req);
    const identity = store.getByToken(token);
    if (!identity) {
      res.json({ identity: null });
      return;
    }
    res.json({
      identity,
      history: store.getPlayerMatchHistory(identity.id, 8),
    });
  });

  app.post('/api/identity/guest', (req, res) => {
    const parsed = guestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid nickname (2–22 characters).' });
      return;
    }
    const nickname = cleanNickname(parsed.data.nickname);
    if (nickname.length < 2) {
      res.status(400).json({ error: 'Nickname must contain at least 2 readable characters.' });
      return;
    }
    const avatarId = pickAvatar(parsed.data.avatarId);
    const outfitId = pickOutfit(parsed.data.outfitId);

    // If caller already has a valid session, update their existing profile cleanly
    const existing = store.getByToken(extractToken(req));
    if (existing) {
      const updated = store.updateProfile(existing.id, nickname, avatarId, outfitId);
      if (updated) {
        res.json({ identity: updated });
        return;
      }
    }

    const created = store.createGuest(nickname, avatarId, outfitId);
    setSessionCookie(res, created.token);
    res.status(201).json({ identity: created.identity, token: created.token });
  });

  app.post('/api/identity/register', (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username must be 3–20 letters/numbers/underscores and password at least 6 characters.' });
      return;
    }
    const nickname = cleanNickname(parsed.data.nickname);
    if (nickname.length < 2) {
      res.status(400).json({ error: 'Enter a valid display nickname.' });
      return;
    }
    const existing = store.getByToken(extractToken(req));
    const result = store.registerAccount(
      parsed.data.username,
      parsed.data.password,
      nickname,
      pickAvatar(parsed.data.avatarId),
      pickOutfit(parsed.data.outfitId),
      existing?.id
    );
    if (!result.ok) {
      res.status(409).json({ error: result.error });
      return;
    }
    setSessionCookie(res, result.token);
    res.status(201).json({ identity: result.identity, token: result.token });
  });

  app.post('/api/identity/login', (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your username and password.' });
      return;
    }
    const result = store.loginAccount(parsed.data.username, parsed.data.password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    setSessionCookie(res, result.token);
    res.json({ identity: result.identity, token: result.token });
  });

  app.post('/api/identity/logout', (_req, res) => {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`
    );
    res.json({ ok: true });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.listPublicRooms() });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const summary = roomManager.getRoomSummary(req.params.code);
    if (!summary) {
      res.status(404).json({ error: 'Room not found or closed.' });
      return;
    }
    res.json({ room: summary });
  });

  app.post('/api/rooms', (req, res) => {
    const identity = store.getByToken(extractToken(req));
    if (!identity) {
      res.status(401).json({ error: 'Create your passenger identity first.' });
      return;
    }
    const parsed = createRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room configuration.' });
      return;
    }
    const created = roomManager.createRoom(
      identity.id,
      parsed.data.name ?? `${identity.nickname}'s Train`,
      Boolean(parsed.data.isPrivate),
      parsed.data.settings
    );
    if (!created.ok) {
      res.status(400).json({ error: created.error });
      return;
    }
    res.status(201).json({ room: created.room });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({ leaderboard: store.getLeaderboard(25) });
  });

  app.get('/api/highlights', (_req, res) => {
    res.json({ highlights: store.getHighlights(10) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const socketId = `sock_${crypto.randomBytes(8).toString('hex')}`;
    let playerId: string | null = null;

    // Attempt immediate authentication via HttpOnly session cookie
    const cookieToken = extractToken(req);
    const cookieIdentity = store.getByToken(cookieToken);
    if (cookieIdentity) {
      playerId = cookieIdentity.id;
      roomManager.registerSocket(socketId, ws, playerId);
      ws.send(JSON.stringify({ type: 'auth:ok', playerId }));
    }

    ws.on('message', (data) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (typeof parsed !== 'object' || parsed === null) return;
      const msg = parsed as Record<string, unknown>;

      if (msg.type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : extractToken(req);
        const identity = store.getByToken(token);
        if (!identity) {
          ws.send(JSON.stringify({ type: 'auth:error', message: 'Authentication required.' }));
          return;
        }
        if (playerId && playerId !== identity.id) {
          roomManager.unregisterSocket(socketId);
        }
        playerId = identity.id;
        roomManager.registerSocket(socketId, ws, playerId);
        ws.send(JSON.stringify({ type: 'auth:ok', playerId }));
        return;
      }

      if (!playerId) {
        ws.send(JSON.stringify({ type: 'error', message: 'Please sign in as a guest or passenger first.' }));
        return;
      }

      roomManager.handleClientMessage(socketId, msg);
    });

    ws.on('close', () => {
      roomManager.unregisterSocket(socketId);
    });
  });

  const apiOnly = process.env.API_ONLY === 'true';
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (apiOnly) {
    app.get('/', (_req, res) => {
      res.json({ ok: true, service: 'last-local-server' });
    });
  } else if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LAST LOCAL server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LAST LOCAL server:', err);
  process.exit(1);
});
