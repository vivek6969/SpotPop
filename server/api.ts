import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import zlib from 'zlib';
import { db, type SessionRecord } from './database.ts';
import { createRazorpayOrder, verifyPaymentSignature, verifyWebhookSignature } from './razorpay.ts';
import { getSettings } from './settings.ts';
import {
  IS_PROD_HTTPS,
  USER_COOKIE_NAME,
  ADMIN_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  hashPassword,
  verifyPassword,
  validatePasswordStrength,
  generateOpaqueToken,
  hashToken,
  hashIp,
  parseCookies,
  buildCookieHeader,
  generateCsrfToken,
  verifyCsrfToken,
  verifyTotp,
  isSafeMediaUrl,
  isSafeWebsiteUrl,
} from './security.ts';
import type { ProductTier, Spot, Order, User, ModerationReport } from '../src/types/index.ts';
import { PRODUCTS } from '../src/types/index.ts';
import { imageService } from './imageService.ts';
import { audioService } from './audioService.ts';
import { validateInstagramUsername } from '../src/utils/instagramUsername.ts';
import { checkAndSoftenVulgarity, softenVulgarText } from './vulgarityFilter.ts';
import { sanitizeSocialLinks } from '../src/utils/socialLinks.ts';

export { hashPassword, verifyPassword };

export interface AuthSession extends SessionRecord {
  isAdminSession: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: User;
      authSession?: AuthSession;
      rawBody?: Buffer;
    }
  }
}

export const apiRouter = Router();

const USER_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const USER_MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const ADMIN_IDLE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const ADMIN_MAX_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getClientIpHash(req: Request): string {
  return hashIp(getClientIp(req));
}

function getLockoutDurationMs(failuresAfterIncrement: number): number {
  if (failuresAfterIncrement >= 7) return 24 * 60 * 60 * 1000; // 24 hours
  if (failuresAfterIncrement === 6) return 60 * 60 * 1000; // 1 hour
  return 15 * 60 * 1000; // 15 minutes
}

function createPersistedSession(params: {
  userId: string;
  role: 'user' | 'admin';
  req: Request;
}): { rawToken: string; csrfToken: string; session: AuthSession } {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const csrfToken = generateCsrfToken();
  const idleMs = params.role === 'admin' ? ADMIN_IDLE_TTL_MS : USER_IDLE_TTL_MS;
  const expiresAt = new Date(Date.now() + idleMs).toISOString();
  const record = db.createSession({
    tokenHash,
    userId: params.userId,
    role: params.role,
    csrfToken,
    expiresAt,
    ipHash: getClientIpHash(params.req),
    userAgent: typeof params.req.headers['user-agent'] === 'string'
      ? params.req.headers['user-agent'].slice(0, 256)
      : undefined,
  });
  return {
    rawToken,
    csrfToken,
    session: {
      ...record,
      isAdminSession: record.role === 'admin',
    },
  };
}

export function generateSessionToken(userId: string): string {
  const token = `tok_${crypto.randomBytes(32).toString('hex')}`;
  const tokenHash = hashToken(token);
  const csrfToken = generateCsrfToken();
  const expiresAt = new Date(Date.now() + USER_IDLE_TTL_MS).toISOString();
  db.createSession({
    tokenHash,
    userId,
    role: 'user',
    csrfToken,
    expiresAt,
  });
  return token;
}

function attachAuth(req: Request, _res: Response, next: NextFunction) {
  const cookies = parseCookies(req.headers.cookie);
  const isAdminRoute = req.path.startsWith('/admin') && req.path !== '/admin/auth/login';
  const rawToken = isAdminRoute ? cookies[ADMIN_COOKIE_NAME] : cookies[USER_COOKIE_NAME];

  if (!rawToken) {
    return next();
  }

  const tokenHash = hashToken(rawToken);
  const session = db.getSessionByHash(tokenHash);
  if (!session) {
    return next();
  }

  if (isAdminRoute && session.role !== 'admin') {
    return next();
  }
  if (!isAdminRoute && session.role !== 'user') {
    return next();
  }

  const now = Date.now();
  const isAdminSession = session.role === 'admin';
  const idleMs = isAdminSession ? ADMIN_IDLE_TTL_MS : USER_IDLE_TTL_MS;
  const maxMs = isAdminSession ? ADMIN_MAX_TTL_MS : USER_MAX_TTL_MS;
  const createdMs = Date.parse(session.createdAt);
  const absoluteMaxMs = Number.isFinite(createdMs) ? createdMs + maxMs : now;

  if (Date.parse(session.expiresAt) <= now || now >= absoluteMaxMs) {
    db.deleteSessionByHash(tokenHash);
    return next();
  }

  const user = db.getUserById(session.userId);
  if (!user) {
    db.deleteSessionByHash(tokenHash);
    return next();
  }

  if (isAdminSession && user.role !== 'admin') {
    db.deleteSessionByHash(tokenHash);
    return next();
  }

  const nextExpiresAt = new Date(Math.min(now + idleMs, absoluteMaxMs)).toISOString();
  db.touchSession(tokenHash, nextExpiresAt);

  req.authUser = user;
  req.authSession = {
    ...session,
    expiresAt: nextExpiresAt,
    isAdminSession,
  };
  next();
}

function isAllowedOriginOrReferer(req: Request): boolean {
  const allowedEnv = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  const reqHost = (req.headers.host || '').toLowerCase();

  const checkUrl = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      const originLower = parsed.origin.toLowerCase();
      if (allowedEnv.includes(originLower)) return true;
      if (reqHost && parsed.host.toLowerCase() === reqHost) return true;
      return false;
    } catch {
      return false;
    }
  };

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin) {
    return checkUrl(origin);
  }

  const referer = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  if (referer) {
    return checkUrl(referer);
  }

  return true;
}

function requireCsrf(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  if (req.path === '/webhooks/razorpay') {
    return next();
  }

  const headerToken = typeof req.headers['x-csrf-token'] === 'string'
    ? req.headers['x-csrf-token'].trim()
    : '';

  if (req.authSession) {
    if (!verifyCsrfToken(req.authSession.csrfToken, headerToken)) {
      return res.status(403).json({ error: 'Invalid or missing CSRF token' });
    }
    return next();
  }

  if (!isAllowedOriginOrReferer(req)) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  const cookies = parseCookies(req.headers.cookie);
  const csrfCookie = cookies[CSRF_COOKIE_NAME];
  if (csrfCookie && !verifyCsrfToken(csrfCookie, headerToken)) {
    return res.status(403).json({ error: 'Invalid CSRF token' });
  }

  return next();
}

function getAuthenticatedUser(req: Request): User | null {
  return req.authUser || null;
}

function sanitizeUser(user: User): Omit<User, 'passwordHash' | 'totpSecret'> {
  const { passwordHash: _passwordHash, totpSecret: _totpSecret, ...safe } = user as User & { totpSecret?: string };
  return safe;
}

function isSameUser(authUser: User | null, targetInput: string): boolean {
  if (!authUser || !targetInput) return false;
  const clean = targetInput.trim().replace(/^@/, '').toLowerCase();
  const targetUser = db.getUserById(clean) || db.getUserByUsername(clean);
  if (targetUser) {
    return targetUser.id === authUser.id;
  }
  return (
    authUser.id.toLowerCase() === clean ||
    authUser.username.toLowerCase() === clean
  );
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.authSession || !req.authUser) {
    return res.status(401).json({ error: 'Authentication required. Please sign in as administrator.' });
  }
  if (!req.authSession.isAdminSession || req.authUser.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Administrator privileges required.' });
  }
  next();
}

// In-Memory Sliding-Window Rate Limiting Middleware
export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message?: string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const { windowMs, max, message = 'Too many requests, please try again later.' } = options;
  const requests = new Map<string, { count: number; resetTime: number }>();

  // Periodic cleanup of stale IP records every 5 minutes
  setInterval(() => {
    const now = Date.now();
    for (const [ip, record] of requests.entries()) {
      if (now > record.resetTime) {
        requests.delete(ip);
      }
    }
  }, 300000).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const rawIp = getClientIp(req);
    const now = Date.now();
    const record = requests.get(rawIp);

    if (!record || now > record.resetTime) {
      if (requests.size >= 10000) {
        const oldestKey = requests.keys().next().value;
        if (oldestKey !== undefined) requests.delete(oldestKey);
      }
      requests.set(rawIp, { count: 1, resetTime: now + windowMs });
      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', max - 1);
      res.setHeader('X-RateLimit-Reset', Math.ceil((now + windowMs) / 1000));
      return next();
    }

    if (record.count >= max) {
      const retryAfterSeconds = Math.ceil((record.resetTime - now) / 1000);
      res.setHeader('Retry-After', retryAfterSeconds);
      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', 0);
      res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetTime / 1000));
      return res.status(429).json({ error: message, retryAfterSeconds });
    }

    record.count++;
    res.setHeader('X-RateLimit-Limit', max);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, max - record.count));
    res.setHeader('X-RateLimit-Reset', Math.ceil(record.resetTime / 1000));
    next();
  };
}

// Rate limiters for sensitive endpoints
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // 20 attempts per 15 min
  message: 'Too many authentication attempts. Please try again after 15 minutes.',
});

export const uploadRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 30, // 30 uploads per 10 min
  message: 'Upload rate limit exceeded. Please try again after 10 minutes.',
});

const reportRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many report submissions. Please try again after 15 minutes.',
});

const adminRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: 'Too many admin requests. Please try again later.',
});

const searchRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many search requests. Please slow down.',
});

const orderRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: 'Too many payment order requests. Please try again shortly.',
});

const socialRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many social interactions. Please slow down.',
});

apiRouter.use(attachAuth);
apiRouter.use(requireCsrf);
apiRouter.use('/auth', authRateLimiter);
apiRouter.use('/admin', adminRateLimiter);
apiRouter.use('/orders', orderRateLimiter);
apiRouter.use('/spots/:id/like', socialRateLimiter);
apiRouter.use('/spots/:id/comments', socialRateLimiter);
apiRouter.use('/spots/:id/react', socialRateLimiter);
apiRouter.use('/users/:username/follow', socialRateLimiter);

// Public non-secret runtime configuration flags
apiRouter.get('/config', (_req: Request, res: Response) => {
  const s = getSettings();
  res.json({
    acceptPayment: s.ACCEPT_PAYMENT,
    debug: s.DEBUG,
    maintenanceMode: s.MAINTENANCE_MODE,
    allowNewClaims: s.ALLOW_NEW_CLAIMS,
    allowRegistrations: s.ALLOW_REGISTRATIONS,
    miniPopPriceINR: s.MINI_POP_PRICE_INR,
    bigPopPriceINR: s.BIG_POP_PRICE_INR,
  });
});

function getViewerIdentifier(req: Request): string | undefined {
  const user = getAuthenticatedUser(req);
  return user?.id;
}

// =================== REAL-TIME LIVE STREAM (SSE) ===================
const liveClients = new Set<Response>();
const userLiveClients = new Map<string, Set<Response>>();
const ipLiveClients = new Map<string, Set<Response>>();
const MAX_SSE_CLIENTS = 500;
const MAX_SSE_PER_IP = 8;

export function broadcastSpotEvent(
  event: 'spot_created' | 'spot_updated' | 'spot_deleted' | 'user_follow_updated',
  data: unknown
) {
  if (event === 'user_follow_updated') {
    const payloadObj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    let targetUserId = typeof payloadObj.targetUserId === 'string' ? payloadObj.targetUserId : undefined;
    if (!targetUserId && typeof payloadObj.targetUsername === 'string') {
      const targetUser = db.getUserByUsername(payloadObj.targetUsername);
      targetUserId = targetUser?.id;
    }
    if (!targetUserId) return;
    const targets = userLiveClients.get(targetUserId);
    if (!targets || targets.size === 0) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of targets) {
      try {
        client.write(payload);
      } catch {
        targets.delete(client);
      }
    }
    if (targets.size === 0) {
      userLiveClients.delete(targetUserId);
    }
    return;
  }

  const outbound = data;
  if (data && typeof data === 'object' && 'spot' in (data as Record<string, unknown>)) {
    const spotObj = (data as { spot?: Spot }).spot;
    if (spotObj) {
      const owner = spotObj.ownerId ? db.getUserById(spotObj.ownerId) : db.getUserByUsername(spotObj.creatorName);
      const isPrivateOrRestricted =
        spotObj.visibility === 'private' ||
        spotObj.visibility === 'friends_only' ||
        spotObj.status !== 'published' ||
        spotObj.moderationStatus !== 'approved' ||
        Boolean(owner?.isPrivate);

      // Never broadcast private, friends-only, hidden, or unmoderated spot payloads over public unauthenticated SSE
      if (isPrivateOrRestricted && !spotObj.isPermanentCenter) {
        return;
      }
    }
  }

  const payload = `event: ${event}\ndata: ${JSON.stringify(outbound)}\n\n`;
  for (const client of liveClients) {
    try {
      client.write(payload);
    } catch {
      liveClients.delete(client);
    }
  }
}

// 25-second keepalive ping to prevent reverse proxies and browsers from timing out
setInterval(() => {
  for (const client of liveClients) {
    try {
      client.write(': keep-alive\n\n');
    } catch {
      liveClients.delete(client);
    }
  }
}, 25000).unref();

function handleSseStream(req: Request, res: Response) {
  if (liveClients.size >= MAX_SSE_CLIENTS) {
    return res.status(503).json({ error: 'Live stream capacity reached' });
  }
  const ipHash = getClientIpHash(req);
  const ipSockets = ipLiveClients.get(ipHash) || new Set<Response>();
  if (ipSockets.size >= MAX_SSE_PER_IP) {
    return res.status(429).json({ error: 'Too many concurrent live stream connections' });
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: {"status":"connected","timestamp":${Date.now()}}\n\n`);
  liveClients.add(res);
  ipSockets.add(res);
  ipLiveClients.set(ipHash, ipSockets);

  const authUser = getAuthenticatedUser(req);
  if (authUser) {
    let userSockets = userLiveClients.get(authUser.id);
    if (!userSockets) {
      userSockets = new Set<Response>();
      userLiveClients.set(authUser.id, userSockets);
    }
    userSockets.add(res);
  }

  req.on('close', () => {
    liveClients.delete(res);
    const currentIpSockets = ipLiveClients.get(ipHash);
    if (currentIpSockets) {
      currentIpSockets.delete(res);
      if (currentIpSockets.size === 0) {
        ipLiveClients.delete(ipHash);
      }
    }
    if (authUser) {
      const userSockets = userLiveClients.get(authUser.id);
      if (userSockets) {
        userSockets.delete(res);
        if (userSockets.size === 0) {
          userLiveClients.delete(authUser.id);
        }
      }
    }
  });
}

apiRouter.get('/spots/live', handleSseStream);
apiRouter.get('/events', handleSseStream);

// =================== SPOTS ===================

function sendOptimizedJson(req: Request, res: Response, payload: unknown) {
  const jsonStr = JSON.stringify(payload);
  const acceptEnc = String(req.headers['accept-encoding'] || '');
  if (jsonStr.length > 4096 && acceptEnc.includes('gzip')) {
    zlib.gzip(Buffer.from(jsonStr, 'utf8'), (err, compressed) => {
      if (err) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.send(jsonStr);
      }
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.send(compressed);
    });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.send(jsonStr);
}

// GET spots: backward-compatible full list OR high-performance bounding box viewport query
apiRouter.get('/spots', (req: Request, res: Response) => {
  try {
    const minX = req.query.minX !== undefined ? parseFloat(req.query.minX as string) : undefined;
    const minY = req.query.minY !== undefined ? parseFloat(req.query.minY as string) : undefined;
    const maxX = req.query.maxX !== undefined ? parseFloat(req.query.maxX as string) : undefined;
    const maxY = req.query.maxY !== undefined ? parseFloat(req.query.maxY as string) : undefined;
    const zoom = req.query.zoom !== undefined ? parseFloat(req.query.zoom as string) : 1;
    const limit = req.query.limit !== undefined ? parseInt(req.query.limit as string, 10) : 2000;
    const viewer = getViewerIdentifier(req);

    // Viewport-based query if bounding coordinates are provided
    if (minX !== undefined && minY !== undefined && maxX !== undefined && maxY !== undefined) {
      let spots = db.queryViewport(minX, minY, maxX, maxY, limit, viewer);

      // Level of Detail (LOD) optimization: when zoomed far out, strip heavy asset payloads
      if (zoom < 0.4) {
        spots = spots.map(s => ({
          ...s,
          content: {
            ...s.content,
            drawingData: undefined, // remove heavy freehand vector paths
            stickers: s.content.stickers?.slice(0, 2) || [], // truncate stickers for overview
          },
        }));
      }

      res.setHeader(
        'Cache-Control',
        viewer ? 'private, no-store' : 'public, max-age=5, stale-while-revalidate=15'
      );
      return sendOptimizedJson(req, res, {
        spots,
        stats: db.getStats(),
        bbox: { minX, minY, maxX, maxY },
        count: spots.length,
      });
    }

    // Default backward-compatible fallback: returns full spots and stats exactly as before
    const spots = db.getSpots(viewer);
    const stats = db.getStats();
    res.setHeader(
      'Cache-Control',
      viewer ? 'private, no-store' : 'public, max-age=5, stale-while-revalidate=15'
    );
    return sendOptimizedJson(req, res, { spots, stats });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Dedicated GET /spots/viewport for explicit spatial chunk loading
apiRouter.get('/spots/viewport', (req: Request, res: Response) => {
  try {
    const minX = parseFloat((req.query.minX as string) || '-1000');
    const minY = parseFloat((req.query.minY as string) || '-1000');
    const maxX = parseFloat((req.query.maxX as string) || '1000');
    const maxY = parseFloat((req.query.maxY as string) || '1000');
    const zoom = req.query.zoom ? parseFloat(req.query.zoom as string) : 1;
    const limit = req.query.limit ? Math.min(2000, parseInt(req.query.limit as string, 10)) : 1000;
    const viewer = getViewerIdentifier(req);

    let spots = db.queryViewport(minX, minY, maxX, maxY, limit, viewer);

    // Level of Detail (LOD) filtering
    if (zoom < 0.4) {
      spots = spots.map(s => ({
        ...s,
        content: {
          ...s.content,
          drawingData: undefined,
          stickers: s.content.stickers?.slice(0, 2) || [],
        },
      }));
    }

    res.setHeader(
      'Cache-Control',
      viewer ? 'private, no-store' : 'public, max-age=5, stale-while-revalidate=15'
    );
    return sendOptimizedJson(req, res, {
      spots,
      stats: db.getStats(),
      bbox: { minX, minY, maxX, maxY },
      count: spots.length,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== IMAGE ASSET OPTIMIZATION & THUMBNAILS ===================
apiRouter.get('/images/thumbnail', (req: Request, res: Response) => {
  try {
    const rawUrl = ((req.query.url as string) || '').trim();
    const parsedWidth = parseInt((req.query.w as string) || '800', 10);
    const parsedQuality = parseInt((req.query.q as string) || '85', 10);
    const targetWidth = Math.min(2048, Math.max(64, Number.isFinite(parsedWidth) ? parsedWidth : 800));
    const quality = Math.min(100, Math.max(10, Number.isFinite(parsedQuality) ? parsedQuality : 85));

    if (!rawUrl) {
      return res.status(400).json({ error: 'Missing image url' });
    }

    // Strict allowlist: local /uploads/ path OR HTTPS Unsplash image URL only (prevents Open Redirect)
    if (rawUrl.startsWith('/uploads/') && !rawUrl.startsWith('//') && !rawUrl.includes('\\')) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.redirect(302, rawUrl);
    }

    let urlObj: URL;
    try {
      urlObj = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid image URL' });
    }

    if (urlObj.protocol !== 'https:' || urlObj.hostname !== 'images.unsplash.com') {
      return res.status(400).json({ error: 'Disallowed external image host' });
    }

    urlObj.searchParams.set('w', targetWidth.toString());
    urlObj.searchParams.set('q', quality.toString());
    urlObj.searchParams.set('auto', 'format');
    urlObj.searchParams.set('fit', 'crop');
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    return res.redirect(302, urlObj.toString());
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== EXPLORE FILTERS ===================

apiRouter.get('/spots/explore', (req: Request, res: Response) => {
  try {
    const sort = (req.query.sort as string) || 'newest';
    const tier = (req.query.tier as string) || 'all';
    const category = (req.query.category as string) || 'all';
    const time = (req.query.time as string) || 'all';
    const limit = Math.min(100, parseInt((req.query.limit as string) || '24', 10));
    const offset = parseInt((req.query.offset as string) || '0', 10);
    const viewer = getViewerIdentifier(req);

    let spots = db.getSpots(viewer).filter(s => s.status === 'published' && s.moderationStatus === 'approved' && !s.isLocked);

    // Tier filter
    if (tier === 'mini_pop' || tier === 'mini') {
      spots = spots.filter(s => s.tier === 'mini_pop');
    } else if (tier === 'big_pop' || tier === 'big') {
      spots = spots.filter(s => s.tier === 'big_pop');
    }

    // Category filter
    if (category === 'photo' || category === 'photography') {
      spots = spots.filter(s => !!s.content?.imageUrl);
    } else if (category === 'art' || category === 'artwork' || category === 'drawings') {
      spots = spots.filter(s => !!s.content?.drawingData || (s.content?.stickers && s.content.stickers.length > 1) || s.shape === 'graffiti' || s.shape === 'poster');
    } else if (category === 'notes') {
      spots = spots.filter(s => s.shape === 'sticky' || (!s.content?.imageUrl && !s.content?.drawingData));
    } else if (category === 'quotes') {
      spots = spots.filter(s => !!s.content?.author || (s.content?.text && (s.content.text.includes('"') || s.content.text.length > 20)));
    } else if (category === 'memories') {
      spots = spots.filter(s => (s.content?.headline?.toLowerCase().includes('memory') || s.content?.text?.toLowerCase().includes('memory') || s.shape === 'polaroid'));
    }

    // Time filter
    if (time !== 'all') {
      const now = Date.now();
      let threshold = 0;
      if (time === 'today') threshold = now - 24 * 60 * 60 * 1000;
      else if (time === 'week') threshold = now - 7 * 24 * 60 * 60 * 1000;
      else if (time === 'month') threshold = now - 30 * 24 * 60 * 60 * 1000;

      if (threshold > 0) {
        spots = spots.filter(s => new Date(s.createdAt).getTime() >= threshold);
      }
    }

    // Sorting
    if (sort === 'views') {
      spots.sort((a, b) => (b.viewsCount || 0) - (a.viewsCount || 0));
    } else if (sort === 'shares') {
      spots.sort((a, b) => (b.sharesCount || 0) - (a.sharesCount || 0));
    } else if (sort === 'trending') {
      spots.sort((a, b) => ((b.viewsCount || 0) + (b.sharesCount || 0) * 3) - ((a.viewsCount || 0) + (a.sharesCount || 0) * 3));
    } else {
      // Newest
      spots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    const total = spots.length;
    const paginated = spots.slice(offset, offset + limit);

    res.json({
      spots: paginated,
      total,
      hasMore: offset + limit < total,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET connectable pops for the authenticated user (must precede /spots/:idOrSlug)
apiRouter.get('/spots/connectable', (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required to view connectable Pops' });
    }
    const currentSpotId = (req.query.currentSpotId as string) || undefined;
    const spots = db.getConnectableSpots(user.id, currentSpotId);
    res.json({ success: true, spots });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET single spot by ID or Slug
apiRouter.get('/spots/:idOrSlug', (req: Request, res: Response) => {
  try {
    const viewer = getViewerIdentifier(req);
    const spot = db.getPublicSpotForViewer(req.params.idOrSlug, viewer);
    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }

    db.incrementSpotViews(spot.id);
    if (viewer) {
      res.setHeader('Cache-Control', 'private, no-store');
    }

    res.json({ spot });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST claim preview coordinates (non-blocking coordinate reservation preview)
apiRouter.post('/spots/claim-preview', searchRateLimiter, (req: Request, res: Response) => {
  try {
    const { tier, nearSpotId } = req.body as { tier: ProductTier; nearSpotId?: string };
    const product = PRODUCTS[tier] || PRODUCTS.mini_pop;
    const allocation = db.allocateCoordinate(product.width, product.height, false, nearSpotId);
    res.json({ allocation, product });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST record view event
apiRouter.post('/spots/:id/view', (req: Request, res: Response) => {
  try {
    const viewer = getViewerIdentifier(req);
    const visible = db.getPublicSpotForViewer(req.params.id, viewer);
    if (!visible || visible.isLocked) {
      return res.status(visible ? 403 : 404).json({ error: visible ? 'Spot is locked' : 'Spot not found' });
    }
    const updated = db.incrementSpotViews(req.params.id);
    if (updated) {
      // Return updated count without broadcasting full SSE event to avoid client re-render storms
      res.json({ success: true, viewsCount: updated.viewsCount });
    } else {
      res.status(404).json({ error: 'Spot not found' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST record share event
apiRouter.post('/spots/:id/share', (req: Request, res: Response) => {
  try {
    const viewer = getViewerIdentifier(req);
    const visible = db.getPublicSpotForViewer(req.params.id, viewer);
    if (!visible || visible.isLocked) {
      return res.status(visible ? 403 : 404).json({ error: visible ? 'Spot is locked' : 'Spot not found' });
    }
    db.incrementSpotShares(req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST record like event
apiRouter.post('/spots/:id/like', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required. Please sign in to like Pops.' });
    }
    const visibleSpot = db.getPublicSpotForViewer(req.params.id, authUser.id);
    if (!visibleSpot || visibleSpot.isLocked) {
      return res.status(visibleSpot ? 403 : 404).json({ error: visibleSpot ? 'Cannot interact with a locked Pop' : 'Spot not found' });
    }
    const { action } = req.body || {};
    const increment = action !== 'unlike';
    const updatedSpot = db.toggleSpotLike(req.params.id, increment, authUser.id);
    if (updatedSpot) {
      broadcastSpotEvent('spot_updated', { spot: updatedSpot });
      res.json({ success: true, likesCount: updatedSpot.likesCount || 0, spot: updatedSpot });
    } else {
      res.status(404).json({ error: 'Spot not found' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== CONNECTED POPS & MEMORY THREADS ===================

// GET connected pops for a spot
apiRouter.get('/spots/:id/connected', (req: Request, res: Response) => {
  try {
    const viewerKey = getViewerIdentifier(req);
    const connectedSpots = db.getConnectedSpots(req.params.id, viewerKey);
    res.json({ success: true, connectedSpots });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST connect two pops together
apiRouter.post('/spots/:id/connect', (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required to connect Pops' });
    }
    const userKey = user.username || user.id;
    const { targetSpotId } = req.body;
    if (!targetSpotId) {
      return res.status(400).json({ error: 'Target Pop ID is required' });
    }

    const result = db.connectSpots(req.params.id, targetSpotId, userKey);
    if (!result.success) {
      return res.status(403).json({ error: result.error });
    }

    if (result.spotA) broadcastSpotEvent('spot_updated', { spot: result.spotA });
    if (result.spotB) broadcastSpotEvent('spot_updated', { spot: result.spotB });

    const connectedSpots = db.getConnectedSpots(req.params.id, userKey);
    res.json({ success: true, spot: result.spotA, connectedSpots });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST disconnect two pops
apiRouter.post('/spots/:id/disconnect', (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required to disconnect Pops' });
    }
    const userKey = user.username || user.id;
    const { targetSpotId } = req.body;
    if (!targetSpotId) {
      return res.status(400).json({ error: 'Target Pop ID is required' });
    }

    const result = db.disconnectSpots(req.params.id, targetSpotId, userKey);
    if (!result.success) {
      return res.status(403).json({ error: result.error });
    }

    if (result.spotA) broadcastSpotEvent('spot_updated', { spot: result.spotA });
    if (result.spotB) broadcastSpotEvent('spot_updated', { spot: result.spotB });

    const connectedSpots = db.getConnectedSpots(req.params.id, userKey);
    res.json({ success: true, spot: result.spotA, connectedSpots });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET comments for a spot
apiRouter.get('/spots/:id/comments', (req: Request, res: Response) => {
  try {
    const viewer = getViewerIdentifier(req);
    const visibleSpot = db.getPublicSpotForViewer(req.params.id, viewer);
    if (!visibleSpot || visibleSpot.isLocked) {
      return res.status(visibleSpot ? 403 : 404).json({
        error: visibleSpot ? 'Comments are hidden for locked Pops' : 'Spot not found',
      });
    }
    const comments = db.getCommentsBySpotId(req.params.id);
    res.json({ comments });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST add comment or reply
apiRouter.post('/spots/:id/comments', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required. Please sign in to comment.' });
    }

    const { text, replyToId } = req.body || {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Comment text cannot be empty' });
    }

    const visibleSpot = db.getPublicSpotForViewer(req.params.id, authUser.id);
    if (!visibleSpot || visibleSpot.isLocked) {
      return res.status(visibleSpot ? 403 : 404).json({
        error: visibleSpot ? 'You do not have access to comment on this Pop' : 'Spot not found',
      });
    }

    if (visibleSpot.allowComments === false) {
      return res.status(403).json({ error: 'Comments are turned off for this Pop' });
    }

    const finalAuthorName = (authUser.displayName || authUser.username).trim();
    const finalAuthorAvatar = authUser.avatarUrl;

    // Reduce & soften vulgar language with gentle masking (e.g. f**k) without hard-blocking
    const { cleanText, hasVulgarity: textWasSoftened, warningMessage } = checkAndSoftenVulgarity(text.trim());

    const comment = db.addComment(req.params.id, {
      authorName: softenVulgarText(finalAuthorName),
      text: cleanText,
      replyToId,
      authorAvatar: finalAuthorAvatar,
    });

    const updatedSpot = db.getSpotById(req.params.id);
    if (updatedSpot) {
      broadcastSpotEvent('spot_updated', { spot: updatedSpot });
    }

    res.json({
      success: true,
      comment,
      warningMessage: textWasSoftened ? warningMessage : undefined,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST like a comment
apiRouter.post('/comments/:id/like', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const existing = (db.getAllComments() || []).find(c => c.id === req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Comment not found' });
    }
    const visibleSpot = db.getPublicSpotForViewer(existing.spotId, authUser.id);
    if (!visibleSpot || visibleSpot.isLocked) {
      return res.status(visibleSpot ? 403 : 404).json({ error: visibleSpot ? 'Cannot interact with a locked Pop' : 'Spot not found' });
    }
    const updated = db.likeComment(req.params.id, authUser.id);
    if (updated) {
      res.json({ success: true, likesCount: updated.likesCount });
    } else {
      res.status(404).json({ error: 'Comment not found' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST react with emoji to a spot
apiRouter.post('/spots/:id/react', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to react to Pops' });
    }
    const visibleSpot = db.getPublicSpotForViewer(req.params.id, authUser.id);
    if (!visibleSpot || visibleSpot.isLocked) {
      return res.status(visibleSpot ? 403 : 404).json({ error: visibleSpot ? 'Cannot react to a locked Pop' : 'Spot not found' });
    }
    const { emoji } = req.body || {};
    if (!emoji || typeof emoji !== 'string') {
      return res.status(400).json({ error: 'Valid emoji required' });
    }
    const result = db.addReaction(req.params.id, emoji.trim());
    if (result) {
      broadcastSpotEvent('spot_updated', { spot: result.spot });
      res.json({ success: true, reactions: result.reactions });
    } else {
      res.status(404).json({ error: 'Spot not found' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== SEARCH & DISCOVERY ===================

// Global Location Auto-Suggest Cache (30 min TTL, max 500 entries)
const GLOBAL_LOCATION_CACHE = new Map<string, { items: Array<{ name: string; spotCount: number }>; expiresAt: number }>();

function formatUniqueLocationParts(parts: Array<string | undefined>): string {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of parts) {
    const val = (raw || '').trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      clean.push(val);
    }
  }
  return clean.join(', ');
}

async function fetchGlobalLocations(query: string, limit: number): Promise<Array<{ name: string; spotCount: number }>> {
  const cleanQ = query.trim();
  if (cleanQ.length < 2) return [];

  const cacheKey = `${cleanQ.toLowerCase()}::${limit}`;
  const cached = GLOBAL_LOCATION_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  let items: Array<{ name: string; spotCount: number }> = [];

  // 1. Primary: OpenStreetMap Photon (Komoot) — free, no API key, worldwide places & cities
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(cleanQ)}&limit=${limit}&lang=en`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'SpotPop/1.0 (https://spotpop.app)' },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (res.ok) {
      const json: any = await res.json();
      const features = Array.isArray(json?.features) ? json.features : [];
      const seenNames = new Set<string>();
      for (const f of features) {
        const p = f?.properties || {};
        const label = formatUniqueLocationParts([
          p.name || p.city || p.town || p.village,
          p.city && p.city !== p.name ? p.city : undefined,
          p.state,
          p.country,
        ]);
        if (label && !seenNames.has(label.toLowerCase())) {
          seenNames.add(label.toLowerCase());
          items.push({ name: label, spotCount: 0 });
        }
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  // 2. Fallback: Open-Meteo Geocoding API — free, no API key, global CDN
  if (items.length === 0) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanQ)}&count=${limit}&language=en&format=json`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'SpotPop/1.0' },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const json: any = await res.json();
        const results = Array.isArray(json?.results) ? json.results : [];
        const seenNames = new Set<string>();
        for (const r of results) {
          const label = formatUniqueLocationParts([r.name, r.admin1, r.country]);
          if (label && !seenNames.has(label.toLowerCase())) {
            seenNames.add(label.toLowerCase());
            items.push({ name: label, spotCount: 0 });
          }
        }
      }
    } catch {
      // Both providers unavailable — return empty so local/default fallback is used
    }
  }

  if (items.length > 0) {
    if (GLOBAL_LOCATION_CACHE.size >= 500) {
      const firstKey = GLOBAL_LOCATION_CACHE.keys().next().value;
      if (firstKey) GLOBAL_LOCATION_CACHE.delete(firstKey);
    }
    GLOBAL_LOCATION_CACHE.set(cacheKey, {
      items: items.slice(0, limit),
      expiresAt: Date.now() + 30 * 60 * 1000,
    });
  }

  return items.slice(0, limit);
}

// Universal auto-suggestions for @mentions, #hashtags, locations, and spots
apiRouter.get('/suggestions', searchRateLimiter, async (req: Request, res: Response) => {
  try {
    const rawQ = ((req.query.q as string) || '').trim();
    const type = ((req.query.type as string) || 'all').toLowerCase();
    const limit = Math.min(25, Math.max(1, parseInt((req.query.limit as string) || '8', 10)));
    const authUser = getAuthenticatedUser(req);
    const viewer = authUser?.username || '';

    const result = db.getSuggestions(rawQ, type, limit, viewer);

    if ((type === 'locations' || type === 'all') && rawQ.length >= 2) {
      const globalLocs = await fetchGlobalLocations(rawQ, limit);
      if (globalLocs.length > 0) {
        const localLocs = result.locations || [];
        const seen = new Set(localLocs.map((l) => l.name.toLowerCase()));
        const merged = [...localLocs];
        for (const g of globalLocs) {
          if (!seen.has(g.name.toLowerCase())) {
            seen.add(g.name.toLowerCase());
            merged.push(g);
          }
        }
        result.locations = merged.slice(0, limit);
      }
    }

    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/search', searchRateLimiter, (req: Request, res: Response) => {
  try {
    const q = ((req.query.q as string) || '').toLowerCase().trim();
    const filter = (req.query.filter as string) || 'all';
    const limit = Math.min(100, parseInt((req.query.limit as string) || '30', 10));

    const viewer = getViewerIdentifier(req);
    const allSpots = db.getSpots(viewer).filter(s => s.status === 'published' && s.moderationStatus === 'approved' && !s.isLocked);
    const allUsers = db.getUsers();

    let matchingSpots = allSpots;

    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      matchingSpots = matchingSpots.filter(s => {
        const title = (s.title || s.content?.title || '').toLowerCase();
        const description = (s.description || s.content?.description || '').toLowerCase();
        const location = (s.location || s.content?.location || '').toLowerCase();
        const headline = (s.content?.headline || '').toLowerCase();
        const text = (s.content?.text || '').toLowerCase();
        const author = (s.content?.author || '').toLowerCase();
        const creator = (s.creatorName || '').toLowerCase();
        const id = s.id.toLowerCase();
        const slug = (s.slug || '').toLowerCase();
        const tags = [
          ...(s.tags || []),
          ...(s.content?.tags || []),
        ].map(t => t.toLowerCase()).join(' ');
        const taggedUsers = [
          ...(s.taggedUsers || []),
          ...(s.content?.taggedUsers || []),
        ].map(u => `@${u.replace(/^@/, '').toLowerCase()}`).join(' ');
        const badge = (s.content?.badge || '').toLowerCase();

        const corpus = `${id} ${slug} ${creator} ${author} ${title} ${description} ${location} ${headline} ${text} ${tags} ${taggedUsers} ${badge}`;

        return tokens.every(tok => {
          const cleanTok = tok.replace(/^[@#]/, '');
          return corpus.includes(tok) || (cleanTok.length > 0 && corpus.includes(cleanTok));
        });
      });
    }

    if (filter === 'mini') {
      matchingSpots = matchingSpots.filter(s => s.tier === 'mini_pop');
    } else if (filter === 'big') {
      matchingSpots = matchingSpots.filter(s => s.tier === 'big_pop');
    } else if (filter === 'photo') {
      matchingSpots = matchingSpots.filter(s => !!s.content?.imageUrl);
    } else if (filter === 'notes') {
      matchingSpots = matchingSpots.filter(s => s.tier === 'mini_pop' && !s.content?.imageUrl);
    } else if (filter === 'trending') {
      matchingSpots = matchingSpots.sort((a, b) => (b.viewsCount + b.sharesCount * 2) - (a.viewsCount + a.sharesCount * 2));
    } else if (filter === 'featured') {
      matchingSpots = matchingSpots.filter(s => s.content?.badge || s.tier === 'big_pop');
    } else {
      matchingSpots = matchingSpots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }

    // Matching creators
    let matchingCreators: Array<{
      username: string;
      displayName: string;
      avatarUrl?: string;
      bio?: string;
      spotCount: number;
      totalViews: number;
    }> = [];

    if (q) {
      const creatorMap = new Map<string, { username: string; displayName: string; avatarUrl?: string; bio?: string; spotCount: number; totalViews: number }>();

      // Check registered users
      for (const u of allUsers) {
        if (u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)) {
          const userSpots = allSpots.filter(s => s.ownerId === u.id || s.creatorName.toLowerCase() === u.displayName.toLowerCase() || s.creatorName.toLowerCase() === u.username.toLowerCase());
          creatorMap.set(u.username.toLowerCase(), {
            username: u.username,
            displayName: u.displayName,
            avatarUrl: u.isPrivate ? undefined : u.avatarUrl,
            bio: u.isPrivate ? undefined : u.bio,
            spotCount: userSpots.length,
            totalViews: userSpots.reduce((acc, s) => acc + (s.viewsCount || 0), 0),
          });
        }
      }

      // Also check creators from spots
      for (const s of allSpots) {
        const cName = s.creatorName;
        if (cName && cName.toLowerCase().includes(q)) {
          const uname = cName.toLowerCase().replace(/[^a-z0-9_]/g, '_');
          if (!creatorMap.has(uname)) {
            const sameCreatorSpots = allSpots.filter(sp => sp.creatorName.toLowerCase() === cName.toLowerCase());
            creatorMap.set(uname, {
              username: uname,
              displayName: cName,
              avatarUrl: s.content?.imageUrl || undefined,
              spotCount: sameCreatorSpots.length,
              totalViews: sameCreatorSpots.reduce((acc, sp) => acc + (sp.viewsCount || 0), 0),
            });
          }
        }
      }

      matchingCreators = Array.from(creatorMap.values()).slice(0, 8);
    }

    res.json({
      results: matchingSpots.slice(0, limit),
      spots: matchingSpots.slice(0, limit),
      creators: matchingCreators,
      total: matchingSpots.length,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== CREATOR PROFILES ===================

apiRouter.get('/creators/:username', (req: Request, res: Response) => {
  try {
    const rawUsername = (req.params.username || '').trim().replace(/^@/, '');
    if (!rawUsername) {
      return res.status(400).json({ error: 'Username required' });
    }

    const allUsers = db.getUsers();
    const viewer = getViewerIdentifier(req);
    const allSpots = db.getSpots(viewer).filter(s => s.status === 'published' && s.moderationStatus === 'approved');

    // Find matched user
    const user = allUsers.find(
      u => u.username.toLowerCase() === rawUsername.toLowerCase() ||
        u.displayName.toLowerCase() === rawUsername.toLowerCase()
    );

    // Find all spots belonging to this creator
    const creatorSpots = allSpots.filter(s => {
      if (user && s.ownerId === user.id) return true;
      if (s.creatorName.toLowerCase() === rawUsername.toLowerCase()) return true;
      if (user && s.creatorName.toLowerCase() === user.displayName.toLowerCase()) return true;
      return false;
    });

    if (!user && creatorSpots.length === 0) {
      return res.status(404).json({ error: 'Creator not found' });
    }

    const displayName = user?.displayName || (creatorSpots[0]?.creatorName) || rawUsername;
    const username = user?.username || rawUsername.toLowerCase().replace(/[^a-z0-9_]/g, '_');
    const bio = user?.bio || `Creator on SpotPop. Claimed ${creatorSpots.length} spot${creatorSpots.length === 1 ? '' : 's'} on the permanent canvas.`;
    const websiteUrl = user?.websiteUrl;
    const category = user?.category || 'Creator';
    const isPrivate = user?.isPrivate ?? false;
    const createdAt = user?.createdAt || creatorSpots[creatorSpots.length - 1]?.createdAt || new Date().toISOString();

    const followCounts = db.getFollowCounts(username);
    const rawViewer = (viewer || '').trim().toLowerCase();
    const viewerUser = rawViewer ? db.getUserById(rawViewer) : null;
    const viewerUsername = viewerUser?.username?.toLowerCase() || rawViewer;
    const isOwner = Boolean(
      rawViewer &&
      (user?.id?.toLowerCase() === rawViewer ||
        username.toLowerCase() === viewerUsername ||
        displayName.toLowerCase() === viewerUsername)
    );
    const followStatus = viewer ? db.getFollowStatus(viewer, username) : 'not_following';
    const isFollowing = followStatus === 'accepted';
    const isRequested = followStatus === 'pending';
    const isLockedAccount = isPrivate && !isOwner && !isFollowing;
    const avatarUrl = isLockedAccount
      ? undefined
      : (user?.avatarUrl || creatorSpots.find(s => !s.isLocked && s.content?.imageUrl)?.content?.imageUrl);
    const totalViews = isLockedAccount ? 0 : creatorSpots.reduce((sum, s) => sum + (s.viewsCount || 0), 0);
    const totalShares = isLockedAccount ? 0 : creatorSpots.reduce((sum, s) => sum + (s.sharesCount || 0), 0);

    const spots = isLockedAccount
      ? []
      : creatorSpots.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({
      user: {
        id: user?.id || `usr_${username}`,
        username,
        displayName,
        avatarUrl,
        bio: isLockedAccount ? undefined : bio,
        websiteUrl: isLockedAccount ? undefined : websiteUrl,
        category,
        isPrivate,
        createdAt,
        role: user?.role || 'user',
        followersCount: followCounts.followersCount,
        followingCount: followCounts.followingCount,
      },
      stats: {
        totalSpots: isLockedAccount ? 0 : creatorSpots.length,
        totalViews,
        totalShares,
        followersCount: followCounts.followersCount,
        followingCount: followCounts.followingCount,
      },
      followStatus,
      isFollowing,
      isRequested,
      isLockedAccount,
      spots,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET check Instagram username availability
apiRouter.get('/users/check-username', (req: Request, res: Response) => {
  try {
    const rawUsername = (req.query.username as string || '').trim();
    const validation = validateInstagramUsername(rawUsername);
    if (!validation.isValid) {
      return res.json({ available: false, error: validation.error, cleanUsername: validation.cleanUsername });
    }

    const authUser = getAuthenticatedUser(req);
    const existing = db.getUserByUsername(validation.cleanUsername);

    if (existing) {
      if (authUser && existing.id === authUser.id) {
        return res.json({ available: true, isCurrent: true, cleanUsername: validation.cleanUsername });
      }
      return res.json({
        available: false,
        error: `The username '@${validation.cleanUsername}' isn't available. Please choose another.`,
        cleanUsername: validation.cleanUsername,
      });
    }

    return res.json({ available: true, cleanUsername: validation.cleanUsername });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.put('/creators/me', (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const { username, displayName, bio, avatarUrl, websiteUrl, category, isPrivate } = req.body;
    const updates: Partial<User> = {};

    // Instagram username validation and uniqueness check
    if (username && typeof username === 'string') {
      const validation = validateInstagramUsername(username);
      if (!validation.isValid) {
        return res.status(400).json({ error: validation.error });
      }
      const existing = db.getUserByUsername(validation.cleanUsername);
      if (existing && existing.id !== user.id) {
        return res.status(400).json({
          error: `The username '@${validation.cleanUsername}' isn't available. Please choose another.`,
        });
      }
      updates.username = validation.cleanUsername;
    }

    if (displayName && typeof displayName === 'string') updates.displayName = softenVulgarText(displayName.trim().slice(0, 40));
    if (bio !== undefined && typeof bio === 'string') updates.bio = softenVulgarText(bio.trim().slice(0, 280));
    if (avatarUrl !== undefined && typeof avatarUrl === 'string') {
      const trimmedAvatar = avatarUrl.trim();
      if (trimmedAvatar && !isSafeMediaUrl(trimmedAvatar)) {
        return res.status(400).json({ error: 'Invalid avatar URL. Only /uploads/ or https:// URLs are allowed.' });
      }
      updates.avatarUrl = trimmedAvatar || undefined;
    }
    if (websiteUrl !== undefined && typeof websiteUrl === 'string') {
      const trimmedWebsite = websiteUrl.trim().slice(0, 150);
      if (trimmedWebsite && !isSafeWebsiteUrl(trimmedWebsite)) {
        return res.status(400).json({ error: 'Invalid website URL. Only http:// or https:// URLs are allowed.' });
      }
      updates.websiteUrl = trimmedWebsite || undefined;
    }
    if (category !== undefined && typeof category === 'string') updates.category = category.trim().slice(0, 50);
    if (isPrivate !== undefined && typeof isPrivate === 'boolean') updates.isPrivate = isPrivate;

    const updated = db.updateUser(user.id, updates);
    res.json({ user: updated ? sanitizeUser(updated) : null });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== FOLLOWERS & SOCIAL GRAPH ===================

// POST toggle follow/unfollow user (or cancel request)
apiRouter.post('/users/:username/follow', (req: Request, res: Response) => {
  try {
    const targetUsername = (req.params.username || '').trim().replace(/^@/, '');
    if (!targetUsername) {
      return res.status(400).json({ error: 'Username is required' });
    }

    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required. Please sign in to follow users.' });
    }
    const resolvedUser = authUser;

    const viewerId = resolvedUser.id;
    const cleanTarget = targetUsername.toLowerCase();
    if (
      viewerId.toLowerCase() === cleanTarget ||
      resolvedUser.username.toLowerCase() === cleanTarget ||
      (resolvedUser.displayName && resolvedUser.displayName.toLowerCase() === cleanTarget) ||
      db.normalizeUserKey(targetUsername).toLowerCase() === viewerId.toLowerCase()
    ) {
      return res.status(400).json({ error: 'You cannot follow yourself' });
    }

    const result = db.followUser(viewerId, targetUsername);

    // Broadcast SSE event
    broadcastSpotEvent('user_follow_updated', {
      targetUsername: (result as any).targetUsername || targetUsername,
      followerId: viewerId,
      followerUsername: (result as any).followerUsername || authUser?.username || viewerId,
      followerDisplayName: (result as any).followerDisplayName || authUser?.displayName || viewerId,
      followerAvatar: (result as any).followerAvatar || authUser?.avatarUrl,
      followStatus: result.followStatus,
      isFollowing: result.isFollowing,
      isRequested: result.isRequested,
      followersCount: result.followersCount,
      followingCount: result.followingCount,
    });

    res.json({
      success: true,
      followStatus: result.followStatus,
      isFollowing: result.isFollowing,
      isRequested: result.isRequested,
      followersCount: result.followersCount,
      followingCount: result.followingCount,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST / DELETE explicit unfollow user (idempotent unfollow)
const handleUnfollow = (req: Request, res: Response) => {
  try {
    const targetUsername = (req.params.username || '').trim().replace(/^@/, '');
    if (!targetUsername) {
      return res.status(400).json({ error: 'Username is required' });
    }

    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required. Please sign in to unfollow users.' });
    }
    const resolvedUser = authUser;

    const viewerId = resolvedUser.id;
    const result = db.unfollowUser(viewerId, targetUsername);

    // Broadcast SSE update
    broadcastSpotEvent('user_follow_updated', {
      targetUsername,
      followerId: viewerId,
      followStatus: 'not_following',
      isFollowing: false,
      isRequested: false,
      followersCount: result.followersCount,
      followingCount: result.followingCount,
    });

    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
};

apiRouter.post('/users/:username/unfollow', handleUnfollow);
apiRouter.delete('/users/:username/follow', handleUnfollow);

// GET pending follow requests for a user
// GET pending follow requests for a user (owner or admin only)
apiRouter.get('/users/:username/follow-requests', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const targetUsername = (req.params.username || '').trim().replace(/^@/, '');
    if (!targetUsername) {
      return res.status(400).json({ error: 'Username is required' });
    }
    if (!isSameUser(authUser, targetUsername) && authUser.role !== 'admin') {
      return res.status(403).json({ error: 'You do not have permission to view follow requests for this account' });
    }

    const requests = db.getFollowRequests(targetUsername);
    res.json({ requests, count: requests.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST accept follow request (authenticated target user only)
apiRouter.post('/users/follow-requests/:requestId/accept', (req: Request, res: Response) => {
  try {
    const requestId = req.params.requestId;
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to accept follow requests' });
    }
    const targetUsername =
      authUser.role === 'admin' && req.body?.targetUsername
        ? String(req.body.targetUsername).trim().replace(/^@/, '')
        : (authUser.username || authUser.id);

    const result = db.acceptFollowRequest(requestId, targetUsername);
    if (!result) {
      return res.status(404).json({ error: 'Follow request not found or already processed' });
    }

    broadcastSpotEvent('user_follow_updated', {
      targetUsername: (result as any).targetUsername || targetUsername,
      followerId: result.followerId,
      followerUsername: (result as any).followerUsername || result.followerName,
      followerDisplayName: result.followerName,
      followStatus: 'accepted',
      isFollowing: true,
      isRequested: false,
      followersCount: result.followersCount,
      followingCount: result.followingCount,
    });

    res.json({
      success: true,
      followerName: result.followerName,
      followersCount: result.followersCount,
      followingCount: result.followingCount,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST decline follow request (authenticated target user only)
apiRouter.post('/users/follow-requests/:requestId/decline', (req: Request, res: Response) => {
  try {
    const requestId = req.params.requestId;
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to decline follow requests' });
    }
    const targetUsername =
      authUser.role === 'admin' && req.body?.targetUsername
        ? String(req.body.targetUsername).trim().replace(/^@/, '')
        : (authUser.username || authUser.id);

    const success = db.declineFollowRequest(requestId, targetUsername);
    if (!success) {
      return res.status(404).json({ error: 'Follow request not found or unauthorized' });
    }
    res.json({ success });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE remove a follower (account owner or admin only)
apiRouter.delete('/users/:username/followers/:followerId', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const targetUsername = (req.params.username || '').trim().replace(/^@/, '');
    if (!isSameUser(authUser, targetUsername) && authUser.role !== 'admin') {
      return res.status(403).json({ error: 'You do not have permission to manage followers for this account' });
    }
    const followerId = req.params.followerId;

    const success = db.removeFollower(followerId, targetUsername);
    const counts = db.getFollowCounts(targetUsername);

    broadcastSpotEvent('user_follow_updated', {
      targetUsername,
      followerId,
      followStatus: 'not_following',
      isFollowing: false,
      isRequested: false,
      followersCount: counts.followersCount,
      followingCount: counts.followingCount,
    });

    res.json({ success, followersCount: counts.followersCount });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// PUT update account privacy (account owner or admin only)
apiRouter.put('/users/:username/privacy', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const targetUsername = (req.params.username || '').trim().replace(/^@/, '');
    if (!isSameUser(authUser, targetUsername) && authUser.role !== 'admin') {
      return res.status(403).json({ error: 'You do not have permission to change privacy for this account' });
    }
    const { isPrivate } = req.body;

    db.setAccountPrivacy(targetUsername, Boolean(isPrivate));
    res.json({ success: true, isPrivate: Boolean(isPrivate) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// GET user followers and following network
apiRouter.get('/users/:username/network', (req: Request, res: Response) => {
  try {
    const targetUsername = (req.params.username || '').trim().replace(/^@/, '');
    if (!targetUsername) {
      return res.status(400).json({ error: 'Username is required' });
    }

    const authUser = getAuthenticatedUser(req);
    const viewerId = authUser?.id;
    const targetUser = db.getUserByUsername(targetUsername) || db.getUserById(targetUsername);
    const isOwner = Boolean(authUser && (isSameUser(authUser, targetUsername) || authUser.role === 'admin'));

    const counts = db.getFollowCounts(targetUsername);
    const followStatus = viewerId ? db.getFollowStatus(viewerId, targetUsername) : 'not_following';
    const isFollowing = followStatus === 'accepted';
    const isRequested = followStatus === 'pending';

    const canViewLists = !targetUser?.isPrivate || isOwner || isFollowing;
    const followers = canViewLists ? db.getUserFollowers(targetUsername) : [];
    const following = canViewLists ? db.getUserFollowing(targetUsername) : [];
    const followRequests = isOwner ? db.getFollowRequests(targetUsername) : undefined;
    const outgoingRequestedUsernames = isOwner ? db.getOutgoingRequestedUsernames(targetUsername) : undefined;

    res.json({
      followers,
      following,
      followersCount: counts.followersCount,
      followingCount: counts.followingCount,
      followStatus,
      isFollowing,
      isRequested,
      ...(isOwner && followRequests ? { pendingRequestsCount: followRequests.length, followRequests } : {}),
      ...(isOwner && outgoingRequestedUsernames ? { outgoingRequestedUsernames } : {}),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== ACTIVITY & STATS ===================

apiRouter.get('/stats', (req: Request, res: Response) => {
  try {
    const stats = db.getStats();
    res.json({ stats });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/activity', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    const scope = (req.query.scope as string) || '';

    if (scope === 'all') {
      if (!authUser || authUser.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required for global activity stream' });
      }
      const activity = db.getActivity();
      return res.json({ activity });
    }

    const activity = db.getPersonalizedActivity(authUser?.username);
    res.json({ activity });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== AUTHENTICATION ===================

function setAuthCookies(res: Response, cookieName: string, rawToken: string, csrfToken: string, options: { sameSite: 'Lax' | 'Strict'; maxAgeSec: number }) {
  const sessionCookie = buildCookieHeader(cookieName, rawToken, {
    httpOnly: true,
    secure: IS_PROD_HTTPS,
    sameSite: options.sameSite,
    maxAgeSec: options.maxAgeSec,
    path: '/',
  });
  const csrfCookie = buildCookieHeader(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: IS_PROD_HTTPS,
    sameSite: 'Lax',
    maxAgeSec: options.maxAgeSec,
    path: '/',
  });
  res.setHeader('Set-Cookie', [sessionCookie, csrfCookie]);
}

function clearAuthCookie(res: Response, cookieName: string, sameSite: 'Lax' | 'Strict') {
  res.append('Set-Cookie', buildCookieHeader(cookieName, '', {
    httpOnly: true,
    secure: IS_PROD_HTTPS,
    sameSite,
    maxAgeSec: 0,
    path: '/',
  }));
}

apiRouter.get('/auth/csrf', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const csrfToken = req.authSession?.csrfToken || cookies[CSRF_COOKIE_NAME] || generateCsrfToken();
  res.setHeader('Set-Cookie', buildCookieHeader(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: IS_PROD_HTTPS,
    sameSite: 'Lax',
    maxAgeSec: USER_IDLE_TTL_MS / 1000,
    path: '/',
  }));
  res.json({ csrfToken });
});

apiRouter.post('/auth/register', (req: Request, res: Response) => {
  try {
    if (!getSettings().ALLOW_REGISTRATIONS) {
      return res.status(403).json({ error: 'New user registrations are currently disabled.' });
    }
    const { email, username, displayName, password } = req.body;
    if (!email || !username || !displayName) {
      return res.status(400).json({ error: 'Display name, username, and email are required' });
    }
    const pwdCheck = validatePasswordStrength(password, false);
    if (!pwdCheck.valid) {
      return res.status(400).json({ error: pwdCheck.error || 'Password does not meet strength requirements' });
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }
    const validation = validateInstagramUsername(username);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }
    const cleanUsername = validation.cleanUsername;

    const existingEmail = db.getUserByEmail(cleanEmail);
    if (existingEmail) {
      return res.status(400).json({ error: 'An account with this email already exists. Please sign in.' });
    }

    const existingUsername = db.getUserByUsername(cleanUsername);
    if (existingUsername) {
      return res.status(400).json({ error: `The username '@${cleanUsername}' isn't available. Please choose another.` });
    }

    const newUser: User = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      email: cleanEmail,
      username: cleanUsername,
      displayName: softenVulgarText(displayName.trim()),
      role: 'user',
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
    };

    db.addUser(newUser);

    const { rawToken, csrfToken } = createPersistedSession({
      userId: newUser.id,
      role: 'user',
      req,
    });
    setAuthCookies(res, USER_COOKIE_NAME, rawToken, csrfToken, {
      sameSite: 'Lax',
      maxAgeSec: USER_IDLE_TTL_MS / 1000,
    });

    res.json({ user: sanitizeUser(newUser), csrfToken });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/auth/login', (req: Request, res: Response) => {
  try {
    const rawIdentifier = req.body?.email ?? req.body?.identifier ?? req.body?.username;
    const { password } = req.body || {};
    if (!rawIdentifier || typeof rawIdentifier !== 'string') {
      return res.status(400).json({ error: 'Email or username is required' });
    }
    if (!password || typeof password !== 'string') {
      return res.status(401).json({ error: 'Password is required' });
    }

    const query = rawIdentifier.trim().toLowerCase();
    const ipHash = getClientIpHash(req);
    const lockoutKey = `user:${query}:${ipHash}`;
    const attempt = db.getLoginAttempt(lockoutKey);
    if (attempt?.lockedUntil && Date.parse(attempt.lockedUntil) > Date.now()) {
      const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(attempt.lockedUntil) - Date.now()) / 1000));
      res.setHeader('Retry-After', retryAfterSeconds);
      return res.status(429).json({
        error: 'Too many failed login attempts. Account temporarily locked.',
        retryAfterSeconds,
      });
    }

    let user = db.getUserByEmail(query);
    if (!user) {
      user = db.getUserByUsername(query);
    }

    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      const nextFailures = (attempt?.failures ?? 0) + 1;
      const lockDurationMs = getLockoutDurationMs(nextFailures);
      const updatedAttempt = db.recordLoginFailure(lockoutKey, 5, lockDurationMs);
      if (updatedAttempt.lockedUntil && Date.parse(updatedAttempt.lockedUntil) > Date.now()) {
        const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(updatedAttempt.lockedUntil) - Date.now()) / 1000));
        res.setHeader('Retry-After', retryAfterSeconds);
        return res.status(429).json({
          error: 'Too many failed login attempts. Account temporarily locked.',
          retryAfterSeconds,
        });
      }
      return res.status(401).json({ error: 'Invalid credentials. Please check your email/username and password.' });
    }

    db.clearLoginAttempt(lockoutKey);

    // Strictly assign spot ownership by immutable ownerId, eliminating IDOR via creatorName
    const allSpots = db.getSpots(user.id);
    for (const s of allSpots) {
      if (s.ownerId === user.id) {
        if (!user.ownedSpotIds.includes(s.id)) {
          user.ownedSpotIds.push(s.id);
        }
      }
    }
    db.save();

    // NEVER set isAdminSession: true (role: 'admin') on regular /api/auth/login
    const { rawToken, csrfToken } = createPersistedSession({
      userId: user.id,
      role: 'user',
      req,
    });
    setAuthCookies(res, USER_COOKIE_NAME, rawToken, csrfToken, {
      sameSite: 'Lax',
      maxAgeSec: USER_IDLE_TTL_MS / 1000,
    });

    res.json({ user: sanitizeUser(user), csrfToken });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/auth/logout', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[USER_COOKIE_NAME];
  if (rawToken) {
    db.deleteSessionByHash(hashToken(rawToken));
  }
  const rawAdminToken = cookies[ADMIN_COOKIE_NAME];
  if (rawAdminToken) {
    db.deleteSessionByHash(hashToken(rawAdminToken));
  }
  clearAuthCookie(res, USER_COOKIE_NAME, 'Lax');
  clearAuthCookie(res, ADMIN_COOKIE_NAME, 'Strict');
  res.json({ success: true });
});

apiRouter.post('/auth/logout-all', (req: Request, res: Response) => {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  db.revokeUserSessions(user.id);
  clearAuthCookie(res, USER_COOKIE_NAME, 'Lax');
  res.json({ success: true });
});

apiRouter.get('/auth/me', (req: Request, res: Response) => {
  const user = getAuthenticatedUser(req);
  if (!user || !req.authSession) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  res.json({ user: sanitizeUser(user), csrfToken: req.authSession.csrfToken });
});

// GET all spots owned by current authenticated user
apiRouter.get('/user/my-spots', (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const allSpots = db.getSpots(user.id);
    const mySpots = allSpots.filter(s =>
      s.ownerId === user.id || user.ownedSpotIds?.includes(s.id)
    );
    res.json({ spots: mySpots });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// UPDATE user's own spot
apiRouter.put('/spots/:id', (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'You must be logged in to update your Pop' });
    }

    const spot = db.getSpotByIdOrSlug(req.params.id);
    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }

    const isOwner =
      Boolean(req.authSession?.isAdminSession) ||
      spot.ownerId === user.id;

    if (!isOwner) {
      return res.status(403).json({ error: 'You do not have permission to edit this Pop' });
    }

    const { content, background, borderColor, shape, creatorName, allowComments, visibility, title, description, location, tags, taggedUsers, connectedSpotIds, socialLinks } = req.body;
    const updates: Partial<Spot> = {};

    // Explicitly strip privileged/system fields from user updates
    const strippedKeys = ['x', 'y', 'tier', 'ownerId', 'isPermanentCenter', 'moderationStatus', 'status', 'viewsCount', 'sharesCount', 'likesCount'] as const;
    for (const k of strippedKeys) {
      delete (updates as Record<string, unknown>)[k];
    }

    if (background) updates.background = background;
    if (borderColor !== undefined) updates.borderColor = borderColor;
    if (shape) updates.shape = shape;
    if (creatorName) updates.creatorName = creatorName.trim();
    if (allowComments !== undefined) updates.allowComments = allowComments;
    if (visibility !== undefined) updates.visibility = visibility;
    if (title !== undefined) updates.title = softenVulgarText(title);
    if (description !== undefined) updates.description = softenVulgarText(description);
    if (location !== undefined) updates.location = location;
    if (tags !== undefined) updates.tags = tags;
    if (taggedUsers !== undefined) updates.taggedUsers = taggedUsers;
    if (connectedSpotIds !== undefined) updates.connectedSpotIds = connectedSpotIds;
    const rawSocial = socialLinks !== undefined ? socialLinks : content?.socialLinks;
    const hasSocialUpdate = socialLinks !== undefined || (content && 'socialLinks' in content);
    const cleanedSocialLinks = hasSocialUpdate ? sanitizeSocialLinks(rawSocial) : undefined;
    if (hasSocialUpdate) {
      updates.socialLinks = cleanedSocialLinks;
    }
    if (content) {
      if (typeof content.imageUrl === 'string' && content.imageUrl.trim() && !isSafeMediaUrl(content.imageUrl)) {
        return res.status(400).json({ error: 'Invalid media URL. Only /uploads/ or https:// URLs are allowed.' });
      }
      if (Array.isArray(content.layers)) {
        for (const layer of content.layers) {
          const layerUrl = layer?.src || layer?.imageUrl;
          if (typeof layerUrl === 'string' && layerUrl.trim() && !isSafeMediaUrl(layerUrl)) {
            return res.status(400).json({ error: 'Invalid layer media URL. Only /uploads/ or https:// URLs are allowed.' });
          }
        }
      }

      const cleanContentHeadline = content.headline !== undefined ? softenVulgarText(content.headline) : undefined;
      const cleanContentText = content.text !== undefined ? softenVulgarText(content.text) : undefined;
      const cleanContentTitle = content.title !== undefined ? softenVulgarText(content.title) : undefined;
      const cleanContentDescription = content.description !== undefined ? softenVulgarText(content.description) : undefined;

      const mergedContent = {
        ...spot.content,
        ...content,
        ...(cleanContentHeadline !== undefined ? { headline: cleanContentHeadline } : {}),
        ...(cleanContentText !== undefined ? { text: cleanContentText } : {}),
        ...(cleanContentTitle !== undefined ? { title: cleanContentTitle } : {}),
        ...(cleanContentDescription !== undefined ? { description: cleanContentDescription } : {}),
      };

      // If photo was cleared or removed (Audio-Only pop or user removed image)
      if (
        content.imageUrl === null ||
        content.imageUrl === '' ||
        content.removeImage === true ||
        ('imageUrl' in content && !content.imageUrl)
      ) {
        delete (mergedContent as any).imageUrl;
      }

      // If audio was explicitly removed in Edit Mode
      if (content.audio === null || ('audio' in content && !content.audio)) {
        delete (mergedContent as any).audio;
      }

      // Enforce tier boundary: strip imageUrl, audio, and layers on mini_pop
      if (spot.tier === 'mini_pop') {
        delete (mergedContent as any).imageUrl;
        delete (mergedContent as any).audio;
        delete (mergedContent as any).layers;
      }
      if (hasSocialUpdate) {
        if (cleanedSocialLinks) {
          (mergedContent as any).socialLinks = cleanedSocialLinks;
        } else {
          delete (mergedContent as any).socialLinks;
        }
      }

      updates.content = mergedContent;
      if (content.title !== undefined) updates.title = cleanContentTitle;
      if (content.description !== undefined) updates.description = content.description;
      if (content.location !== undefined) updates.location = content.location;
      if (content.tags !== undefined) updates.tags = content.tags;
      if (content.taggedUsers !== undefined) updates.taggedUsers = content.taggedUsers;
      if (content.connectedSpotIds !== undefined) updates.connectedSpotIds = content.connectedSpotIds;
    }

    const updated = db.updateSpot(spot.id, updates);
    if (!updated) {
      return res.status(500).json({ error: 'Failed to update Pop' });
    }

    broadcastSpotEvent('spot_updated', { spot: updated });

    res.json({ success: true, spot: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE user's own spot
apiRouter.delete('/spots/:id', (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'You must be logged in to delete your Pop' });
    }

    const spot = db.getSpotByIdOrSlug(req.params.id);
    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }

    if (spot.id === 'sp_spotpop_hero' || spot.isPermanentCenter) {
      return res.status(403).json({ error: 'Cannot delete permanent centerpiece spot' });
    }

    const isOwner =
      Boolean(req.authSession?.isAdminSession) ||
      spot.ownerId === user.id;

    if (!isOwner) {
      return res.status(403).json({ error: 'You do not have permission to delete this Pop' });
    }

    const deleted = db.deleteSpot(spot.id);
    if (!deleted) {
      return res.status(500).json({ error: 'Failed to delete Pop from canvas' });
    }

    if (user.ownedSpotIds) {
      user.ownedSpotIds = user.ownedSpotIds.filter(id => id !== spot.id);
      db.save();
    }

    broadcastSpotEvent('spot_deleted', { id: spot.id, stats: db.getStats() });

    res.json({ success: true, spotId: spot.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== PAYMENTS & ORDERS ===================

// Create a pending order for Razorpay - strictly enforces login
apiRouter.post('/orders/create', async (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'You must be logged in to claim a spot. Please sign in or create an account.' });
    }

    const settings = getSettings();
    if (settings.MAINTENANCE_MODE) {
      return res.status(503).json({ error: 'SpotPop is currently in maintenance mode. Please try again shortly.' });
    }
    if (!settings.ALLOW_NEW_CLAIMS) {
      return res.status(403).json({ error: 'New Pop claims are temporarily paused.' });
    }

    const { productId, spotDraft, creatorName } = req.body;
    if (!productId || !PRODUCTS[productId as ProductTier]) {
      return res.status(400).json({ error: 'Invalid product selection' });
    }

    if (spotDraft?.content) {
      if (typeof spotDraft.content.imageUrl === 'string' && spotDraft.content.imageUrl.trim() && !isSafeMediaUrl(spotDraft.content.imageUrl)) {
        return res.status(400).json({ error: 'Invalid media URL. Only /uploads/ or https:// URLs are allowed.' });
      }
      if (typeof spotDraft.content.audio?.url === 'string' && spotDraft.content.audio.url.trim() && !isSafeMediaUrl(spotDraft.content.audio.url)) {
        return res.status(400).json({ error: 'Invalid audio URL. Only /uploads/ or https:// URLs are allowed.' });
      }
      if (Array.isArray(spotDraft.content.layers)) {
        for (const layer of spotDraft.content.layers) {
          const layerUrl = layer?.src || layer?.imageUrl;
          if (typeof layerUrl === 'string' && layerUrl.trim() && !isSafeMediaUrl(layerUrl)) {
            return res.status(400).json({ error: 'Invalid layer media URL. Only /uploads/ or https:// URLs are allowed.' });
          }
        }
      }
    }

    const tier = productId as ProductTier;
    const product = PRODUCTS[tier];
    const userId = user.id;

    const orderId = `ord_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    // Bypass payment gateway when ACCEPT_PAYMENT=false (for testing / staging)
    if (!settings.ACCEPT_PAYMENT) {
      const bypassOrder: Order = {
        id: orderId,
        userId,
        productId: tier,
        amountINR: 0,
        currency: 'INR',
        status: 'pending',
        razorpayOrderId: `bypass_${orderId}`,
        spotDraft: {
          ...spotDraft,
          creatorName: creatorName || spotDraft?.creatorName || 'Anonymous Pop',
        },
        createdAt: new Date().toISOString(),
      };
      db.addOrder(bypassOrder);
      const finalized = finalizePaidOrder(bypassOrder, `bypass_pay_${orderId}`, 'bypass_testing');
      return res.json({
        bypassPayment: true,
        order: finalized.order,
        spot: finalized.spot,
      });
    }

    const rzpOrder = await createRazorpayOrder(orderId, tier);

    const order: Order = {
      id: orderId,
      userId,
      productId: tier,
      amountINR: product.priceINR,
      currency: 'INR',
      status: 'pending',
      razorpayOrderId: rzpOrder.razorpayOrderId,
      spotDraft: {
        ...spotDraft,
        creatorName: creatorName || spotDraft?.creatorName || 'Anonymous Pop',
      },
      createdAt: new Date().toISOString(),
    };

    db.addOrder(order);

    res.json({
      order,
      razorpayConfig: {
        keyId: rzpOrder.keyId,
        orderId: order.id,
        razorpayOrderId: rzpOrder.razorpayOrderId,
        amountINR: rzpOrder.amountINR,
        amountPaise: rzpOrder.amountPaise,
        currency: rzpOrder.currency,
        name: rzpOrder.name,
        description: rzpOrder.description,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

function finalizePaidOrder(order: Order, razorpayPaymentId: string, razorpaySignature: string): { spot: Spot | null; order: Order } {
  if (order.status === 'paid') {
    const existingSpot = order.allocatedSpotId ? db.getSpotByIdOrSlug(order.allocatedSpotId) || null : null;
    return { spot: existingSpot, order };
  }
  if (order.status === 'refunded') {
    return { spot: null, order };
  }

  // Calculate non-overlapping coordinates on canvas using concurrency reservation lock
  const product = PRODUCTS[order.productId];
  const draft = order.spotDraft || {};
  const nearSpotId = draft.nearSpotId || (draft as any).targetNearSpotId;
  const { x, y, rotation, reservationId } = db.allocateCoordinate(product.width, product.height, true, nearSpotId);
  const slugBase = (draft.creatorName || 'spot')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 20);
  const slug = `${slugBase}-${Math.random().toString(36).substring(2, 6)}`;

  // Soften any vulgar language in headline, body text, title, and description
  const cleanHeadline = softenVulgarText(draft.content?.headline !== undefined ? draft.content.headline : '');
  const cleanText = softenVulgarText(draft.content?.text !== undefined ? draft.content.text : '');
  const rawTitle = draft.title || draft.content?.title || draft.content?.headline || undefined;
  const cleanTitle = rawTitle ? softenVulgarText(rawTitle) : undefined;
  const rawDesc = draft.description || draft.content?.description || undefined;
  const cleanDesc = rawDesc ? softenVulgarText(rawDesc) : undefined;

  const safeImageUrl =
    order.productId === 'big_pop' &&
      typeof draft.content?.imageUrl === 'string' &&
      !draft.content?.removeImage &&
      isSafeMediaUrl(draft.content.imageUrl)
      ? draft.content.imageUrl
      : undefined;

  const newSpot: Spot = {
    id: `sp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    ownerId: order.userId,
    creatorName: draft.creatorName || 'Pop Creator',
    slug,
    tier: order.productId,
    title: cleanTitle,
    description: cleanDesc,
    location: draft.location || draft.content?.location || undefined,
    tags: draft.tags || draft.content?.tags || [],
    taggedUsers: draft.taggedUsers || draft.content?.taggedUsers || [],
    connectedSpotIds: draft.connectedSpotIds || draft.content?.connectedSpotIds || [],
    nearSpotId,
    socialLinks: sanitizeSocialLinks(draft.socialLinks || draft.content?.socialLinks),
    x,
    y,
    width: product.width,
    height: product.height,
    rotation,
    shape: draft.shape || (order.productId === 'big_pop' ? 'polaroid' : 'sticky'),
    background: draft.background || '#FFF8E7',
    borderColor: draft.borderColor,
    content: {
      ...(draft.content || {}),
      title: cleanTitle,
      description: cleanDesc,
      location: draft.location || draft.content?.location || undefined,
      tags: draft.tags || draft.content?.tags || [],
      taggedUsers: draft.taggedUsers || draft.content?.taggedUsers || [],
      connectedSpotIds: draft.connectedSpotIds || draft.content?.connectedSpotIds || [],
      nearSpotId,
      socialLinks: sanitizeSocialLinks(draft.socialLinks || draft.content?.socialLinks),
      headline: cleanHeadline,
      headlineX: draft.content?.headlineX,
      headlineY: draft.content?.headlineY,
      text: cleanText,
      subtextX: draft.content?.subtextX,
      subtextY: draft.content?.subtextY,
      subtextSize: draft.content?.subtextSize,
      subtextFontFamily: draft.content?.subtextFontFamily,
      subtextColor: draft.content?.subtextColor,
      subtextOpacity: draft.content?.subtextOpacity,
      subtextStroke: draft.content?.subtextStroke,
      subtextGlow: draft.content?.subtextGlow,
      subtext3D: draft.content?.subtext3D,
      subtextGradient: draft.content?.subtextGradient,
      subtextLetterSpacing: draft.content?.subtextLetterSpacing,
      author: draft.content?.author !== undefined ? draft.content.author : (draft.creatorName || ''),
      authorX: draft.content?.authorX,
      authorY: draft.content?.authorY,
      authorSize: draft.content?.authorSize,
      authorOpacity: draft.content?.authorOpacity,
      authorFontFamily: draft.content?.authorFontFamily,
      authorColor: draft.content?.authorColor,
      authorStroke: draft.content?.authorStroke,
      authorGlow: draft.content?.authorGlow,
      author3D: draft.content?.author3D,
      textColor: draft.content?.textColor || '#1E293B',
      fontFamily: draft.content?.fontFamily || 'Caveat',
      fontSize: draft.content?.fontSize || 24,
      textOpacity: draft.content?.textOpacity ?? 1,
      alignment: draft.content?.alignment || 'center',
      imageUrl: safeImageUrl,
      imageFit: draft.content?.imageFit || 'cover',
      photoOpacity: draft.content?.photoOpacity ?? 1,
      photoZoom: draft.content?.photoZoom ?? 1,
      photoOffsetX: draft.content?.photoOffsetX ?? 0,
      photoOffsetY: draft.content?.photoOffsetY ?? 0,
      stickers: draft.content?.stickers || [],
      drawingData: draft.content?.drawingData || undefined,
      drawingOpacity: draft.content?.drawingOpacity ?? 1,
      frameStyle: draft.content?.frameStyle || 'tape',
      badge: 'NEW',
      photoAdjustments: draft.content?.photoAdjustments || undefined,
      layers: order.productId === 'mini_pop'
        ? []
        : (Array.isArray(draft.content?.layers)
          ? draft.content.layers.filter((l: any) => {
            const u = l?.src || l?.imageUrl;
            return !u || typeof u !== 'string' || !u.trim() || isSafeMediaUrl(u);
          })
          : []),
      isCurvedText: draft.content?.isCurvedText || false,
      curveRadius: draft.content?.curveRadius,
      textStroke: draft.content?.textStroke,
      textGlow: draft.content?.textGlow,
      text3D: draft.content?.text3D,
      textGradient: draft.content?.textGradient,
      letterSpacing: draft.content?.letterSpacing || 0,
      lineHeight: draft.content?.lineHeight,
      badgeColor: draft.content?.badgeColor,
      audio:
        order.productId === 'big_pop' &&
          draft.content?.audio &&
          (!draft.content.audio.url || isSafeMediaUrl(draft.content.audio.url))
          ? draft.content.audio
          : undefined,
    },
    createdAt: new Date().toISOString(),
    status: 'published',
    visibility: draft.visibility || 'public',
    allowComments: draft.allowComments ?? true,
    moderationStatus: 'approved',
    viewsCount: 1,
    sharesCount: 0,
    orderId: order.id,
  };

  db.addSpot(newSpot);

  // Establish mutual connection links if creator chained existing pops (strictly verified owner)
  if (newSpot.connectedSpotIds && newSpot.connectedSpotIds.length > 0) {
    for (const targetId of newSpot.connectedSpotIds) {
      db.connectSpots(newSpot.id, targetId, order.userId);
    }
  }

  broadcastSpotEvent('spot_created', { spot: newSpot, stats: db.getStats() });
  if (reservationId) {
    db.releaseReservation(reservationId);
  }

  // Update order with paid status and link allocated spot
  const updatedOrder = db.updateOrder(order.id, {
    status: 'paid',
    razorpayPaymentId,
    razorpaySignature,
    allocatedSpotId: newSpot.id,
    paidAt: new Date().toISOString(),
  }) || order;

  // Update user's owned spots if logged in
  const user = db.getUserById(order.userId);
  if (user && !user.ownedSpotIds.includes(newSpot.id)) {
    user.ownedSpotIds.push(newSpot.id);
    db.save();
  }

  return { spot: newSpot, order: updatedOrder };
}

// Verify payment and place the Spot onto the canvas
apiRouter.post('/orders/verify', (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to verify payment' });
    }

    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body;
    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ error: 'Missing payment verification parameters' });
    }

    const order = db.getOrderById(orderId);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.userId !== authUser.id) {
      return res.status(403).json({ error: 'You do not have permission to verify this order' });
    }

    if (order.razorpayOrderId !== razorpayOrderId) {
      return res.status(400).json({ error: 'Payment order mismatch' });
    }

    if (order.status === 'paid') {
      const existingSpot = order.allocatedSpotId ? db.getSpotByIdOrSlug(order.allocatedSpotId) : null;
      return res.json({ success: true, spot: existingSpot, order });
    }

    if (order.status === 'refunded') {
      return res.status(409).json({ error: 'Order has been refunded and cannot be fulfilled' });
    }

    const duplicatePaymentOrder = db.getOrders().find(
      o => o.id !== order.id && o.status === 'paid' && o.razorpayPaymentId === razorpayPaymentId
    );
    if (duplicatePaymentOrder) {
      return res.status(409).json({ error: 'Payment ID has already been claimed by another order' });
    }

    const isValid = verifyPaymentSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });

    if (!isValid) {
      db.updateOrder(orderId, { status: 'failed' });
      return res.status(400).json({ error: 'Payment signature verification failed' });
    }

    const result = finalizePaidOrder(order, razorpayPaymentId, razorpaySignature);
    res.json({
      success: true,
      spot: result.spot,
      order: result.order,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const processedWebhookEvents = new Set<string>();

// Razorpay server-to-server webhook reconciliation (CSRF-exempt, HMAC-SHA256 verified)
apiRouter.post('/webhooks/razorpay', (req: Request, res: Response) => {
  try {
    const sig = typeof req.headers['x-razorpay-signature'] === 'string'
      ? req.headers['x-razorpay-signature'].trim()
      : '';
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
    if (!Buffer.isBuffer(req.rawBody)) {
      return res.status(400).json({ error: 'Raw webhook body required for signature verification' });
    }

    if (!webhookSecret || !sig || !verifyWebhookSignature(req.rawBody, sig, webhookSecret)) {
      return res.status(400).json({ error: 'Invalid webhook signature' });
    }

    const eventId = typeof req.headers['x-razorpay-event-id'] === 'string'
      ? req.headers['x-razorpay-event-id'].trim()
      : '';
    if (eventId) {
      if (processedWebhookEvents.has(eventId)) {
        return res.json({ received: true, duplicate: true });
      }
      if (processedWebhookEvents.size >= 10000) {
        processedWebhookEvents.clear();
      }
      processedWebhookEvents.add(eventId);
    }

    const event = req.body?.event;
    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = req.body?.payload?.payment?.entity;
      const orderEntity = req.body?.payload?.order?.entity;
      const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
      const razorpayPaymentId = paymentEntity?.id || '';

      if (razorpayOrderId) {
        const order = db.getOrders().find(o => o.razorpayOrderId === razorpayOrderId);
        if (order && (order.status === 'pending' || order.status === 'failed')) {
          const expectedPaise = PRODUCTS[order.productId]?.pricePaise;
          const paidAmount = paymentEntity?.amount ?? orderEntity?.amount;
          const paidCurrency = (paymentEntity?.currency || orderEntity?.currency || '').toUpperCase();
          const paymentStatusValid = event !== 'payment.captured' || paymentEntity?.status === 'captured';
          const duplicatePayment = razorpayPaymentId
            ? db.getOrders().some(o => o.id !== order.id && o.status === 'paid' && o.razorpayPaymentId === razorpayPaymentId)
            : false;

          if (
            paymentStatusValid &&
            paidAmount === expectedPaise &&
            paidCurrency === 'INR' &&
            !duplicatePayment
          ) {
            finalizePaidOrder(order, razorpayPaymentId, sig);
          } else {
            console.warn('[Webhook] Rejected mismatched or duplicate payment payload for order:', order.id);
          }
        }
      }
    } else if (event === 'payment.failed') {
      const paymentEntity = req.body?.payload?.payment?.entity;
      const razorpayOrderId = paymentEntity?.order_id;
      if (razorpayOrderId) {
        const order = db.getOrders().find(o => o.razorpayOrderId === razorpayOrderId);
        if (order && order.status === 'pending') {
          db.updateOrder(order.id, { status: 'failed' });
        }
      }
    } else if (event === 'refund.processed' || event === 'refund.created') {
      const refundEntity = req.body?.payload?.refund?.entity;
      const paymentEntity = req.body?.payload?.payment?.entity;
      const paymentId = refundEntity?.payment_id || paymentEntity?.id;
      const razorpayOrderId = paymentEntity?.order_id;
      const order = db.getOrders().find(
        o => (razorpayOrderId && o.razorpayOrderId === razorpayOrderId) ||
          (paymentId && o.razorpayPaymentId === paymentId)
      );
      if (order && order.status !== 'refunded') {
        db.updateOrder(order.id, { status: 'refunded' });
        if (order.allocatedSpotId) {
          const spot = db.getSpotByIdOrSlug(order.allocatedSpotId);
          if (spot) {
            db.updateSpot(spot.id, { status: 'hidden' });
            broadcastSpotEvent('spot_deleted', { id: spot.id, stats: db.getStats() });
          }
        }
      }
    }

    res.json({ received: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// High-performance image upload with deduplication, metadata stripping, WebP compression & object storage
apiRouter.post('/upload', uploadRateLimiter, async (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to upload images' });
    }
    const { imageBase64, filename } = req.body;
    if (!imageBase64) {
      return res.status(400).json({ error: 'Image data is required' });
    }

    // Process through extreme cost-optimised image pipeline
    const result = await imageService.processAndStore(imageBase64, filename || 'user_upload.jpg');

    res.json({
      success: true,
      imageUrl: result.imageUrl, // WebP preview asset (~20-55KB)
      thumbnailUrl: result.thumbnailUrl, // Tiny WebP thumbnail (~8-18KB)
      highResUrl: result.highResUrl,
      hash: result.hash,
      width: result.width,
      height: result.height,
      size: result.size,
      isDuplicate: result.isDuplicate,
      filename: filename || 'user_upload.webp',
    });
  } catch (err: any) {
    console.error('Image upload error:', err);
    res.status(400).json({ error: err.message || 'Image processing failed. Please try another photo.' });
  }
});

// High-performance, isolated audio upload for Big Pop voice messages & sound clips
// Strictly enforces max 15 seconds and max 500 KB limits
apiRouter.post('/upload-audio', uploadRateLimiter, async (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to upload audio' });
    }
    const { audioBase64, duration, mimeType, type } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: 'Audio data is required' });
    }

    const audio = await audioService.processAndStoreAudio(
      audioBase64,
      typeof duration === 'number' ? duration : 0,
      mimeType || 'audio/webm',
      type === 'music' ? 'music' : 'voice'
    );

    res.json({
      success: true,
      audio,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Audio upload failed' });
  }
});

// =================== DEDICATED ADMIN AUTHENTICATION ===================

apiRouter.post('/admin/auth/login', authRateLimiter, (req: Request, res: Response) => {
  try {
    const rawIdentifier = req.body?.identifier ?? req.body?.username ?? req.body?.email;
    const { password, totpCode } = req.body || {};
    const ipHash = getClientIpHash(req);

    if (!rawIdentifier || typeof rawIdentifier !== 'string' || !password || typeof password !== 'string') {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const query = rawIdentifier.trim().toLowerCase();
    const lockoutKey = `admin:${query}:${ipHash}`;
    const attempt = db.getLoginAttempt(lockoutKey);

    if (attempt?.lockedUntil && Date.parse(attempt.lockedUntil) > Date.now()) {
      const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(attempt.lockedUntil) - Date.now()) / 1000));
      res.setHeader('Retry-After', retryAfterSeconds);
      return res.status(429).json({
        error: 'Too many failed admin login attempts. Account temporarily locked.',
        retryAfterSeconds,
      });
    }

    const user = db.getUserByEmail(query) || db.getUserByUsername(query);
    const passwordOk = Boolean(user && user.role === 'admin' && user.passwordHash && verifyPassword(password, user.passwordHash));

    if (!passwordOk || !user) {
      const nextFailures = (attempt?.failures ?? 0) + 1;
      const lockDurationMs = getLockoutDurationMs(nextFailures);
      const updatedAttempt = db.recordLoginFailure(lockoutKey, 5, lockDurationMs);
      db.appendAuditLog({
        actorId: user?.id,
        actorUsername: user?.username,
        action: 'admin_login_failed',
        targetType: 'session',
        ipHash,
        details: { identifier: query, reason: 'invalid_credentials' },
      });
      if (updatedAttempt.lockedUntil && Date.parse(updatedAttempt.lockedUntil) > Date.now()) {
        const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(updatedAttempt.lockedUntil) - Date.now()) / 1000));
        res.setHeader('Retry-After', retryAfterSeconds);
        return res.status(429).json({
          error: 'Too many failed admin login attempts. Account temporarily locked.',
          retryAfterSeconds,
        });
      }
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const totpSecret = ((user as User & { totpSecret?: string }).totpSecret || process.env.SPOTPOP_ADMIN_TOTP_SECRET || '').trim();
    if (totpSecret) {
      const codeStr = typeof totpCode === 'string' || typeof totpCode === 'number' ? String(totpCode) : '';
      if (!verifyTotp(totpSecret, codeStr)) {
        const nextFailures = (attempt?.failures ?? 0) + 1;
        const lockDurationMs = getLockoutDurationMs(nextFailures);
        const updatedAttempt = db.recordLoginFailure(lockoutKey, 5, lockDurationMs);
        db.appendAuditLog({
          actorId: user.id,
          actorUsername: user.username,
          action: 'admin_login_failed',
          targetType: 'session',
          ipHash,
          details: { identifier: query, reason: 'invalid_totp' },
        });
        if (updatedAttempt.lockedUntil && Date.parse(updatedAttempt.lockedUntil) > Date.now()) {
          const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(updatedAttempt.lockedUntil) - Date.now()) / 1000));
          res.setHeader('Retry-After', retryAfterSeconds);
          return res.status(429).json({
            error: 'Too many failed admin login attempts. Account temporarily locked.',
            retryAfterSeconds,
          });
        }
        return res.status(401).json({ error: 'Invalid credentials' });
      }
    }

    db.clearLoginAttempt(lockoutKey);

    const { rawToken, csrfToken } = createPersistedSession({
      userId: user.id,
      role: 'admin',
      req,
    });
    setAuthCookies(res, ADMIN_COOKIE_NAME, rawToken, csrfToken, {
      sameSite: 'Strict',
      maxAgeSec: ADMIN_IDLE_TTL_MS / 1000,
    });

    db.appendAuditLog({
      actorId: user.id,
      actorUsername: user.username,
      action: 'admin_login_success',
      targetType: 'session',
      ipHash,
      details: { mfaVerified: Boolean(totpSecret) },
    });

    res.json({
      user: sanitizeUser(user),
      csrfToken,
      mfaRequired: false,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/admin/auth/me', (req: Request, res: Response) => {
  if (!req.authSession?.isAdminSession || !req.authUser || req.authUser.role !== 'admin') {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  res.json({
    authenticated: true,
    user: sanitizeUser(req.authUser),
    csrfToken: req.authSession.csrfToken,
  });
});

apiRouter.post('/admin/auth/logout', (req: Request, res: Response) => {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[ADMIN_COOKIE_NAME];
  if (rawToken) {
    db.deleteSessionByHash(hashToken(rawToken));
  }
  clearAuthCookie(res, ADMIN_COOKIE_NAME, 'Strict');
  db.appendAuditLog({
    actorId: req.authUser?.id,
    actorUsername: req.authUser?.username,
    action: 'admin_logout',
    targetType: 'session',
    ipHash: getClientIpHash(req),
  });
  res.json({ success: true });
});

// Router-level RBAC guard for all /admin endpoints
apiRouter.use('/admin', requireAdmin);

// Admin endpoint: safely delete orphaned audio not referenced by any published Big Pop
apiRouter.delete('/admin/clean-orphaned-audio', requireAdmin, (req: Request, res: Response) => {
  try {
    const spots = db.getSpots();
    const activeKeys = new Set<string>();
    for (const s of spots) {
      if (s.content?.audio?.storageKey) {
        activeKeys.add(s.content.audio.storageKey);
      }
    }

    const result = audioService.cleanOrphanedAudio(activeKeys);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Storage & Cost Intelligence Report
apiRouter.get('/admin/storage-stats', requireAdmin, (req: Request, res: Response) => {
  try {
    const report = imageService.getStorageReport();
    res.json(report);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== MODERATION & REPORTS ===================

apiRouter.post('/reports', reportRateLimiter, (req: Request, res: Response) => {
  try {
    const authUser = getAuthenticatedUser(req);
    const { spotId, reason, details, reporterEmail, reporterUsername, type } = req.body;
    if (!details && !reason) {
      return res.status(400).json({ error: 'Please describe your issue or select a reason' });
    }

    const report: ModerationReport = {
      id: `rep_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      spotId: spotId || 'General',
      reporterEmail: reporterEmail || authUser?.email || undefined,
      reporterUsername: authUser?.username || reporterUsername || undefined,
      reason: reason || type || 'other',
      type: type || 'issue',
      details: (details || '').trim(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    db.addReport(report);
    res.json({ success: true, report });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== ADMIN MANAGEMENT ===================

apiRouter.get('/admin/metrics', requireAdmin, (req: Request, res: Response) => {
  try {
    db.purgeOrphanedData();
    const stats = db.getStats();
    const orders = db.getOrders();
    const spots = db.getAllSpotsForAdmin();
    const users = db.getUsers();
    const reports = db.getReports();

    const pendingOrders = orders.filter(o => o.status === 'pending').length;
    const failedOrders = orders.filter(o => o.status === 'failed').length;
    const paidOrders = orders.filter(o => o.status === 'paid').length;

    res.json({
      stats,
      totalUsers: users.length,
      totalOrders: orders.length,
      paidOrders,
      pendingOrders,
      failedOrders,
      totalSpots: spots.length,
      pendingReports: reports.filter(r => r.status === 'pending').length,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/admin/purge-orphaned', requireAdmin, (req: Request, res: Response) => {
  try {
    const result = db.purgeOrphanedData();
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/admin/spots', requireAdmin, (req: Request, res: Response) => {
  try {
    const spots = db.getAllSpotsForAdmin();
    res.json({ spots });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/admin/spots/:id/moderate', requireAdmin, (req: Request, res: Response) => {
  try {
    const { status, moderationStatus } = req.body;
    const updated = db.updateSpot(req.params.id, {
      ...(status ? { status } : {}),
      ...(moderationStatus ? { moderationStatus } : {}),
    });
    if (!updated) {
      return res.status(404).json({ error: 'Spot not found' });
    }
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_spot_moderate',
      targetType: 'spot',
      targetId: req.params.id,
      ipHash: getClientIpHash(req),
      details: { status, moderationStatus },
    });
    broadcastSpotEvent('spot_updated', { spot: updated });
    res.json({ success: true, spot: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Single spot delete
apiRouter.delete('/admin/spots/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const target = db.getSpotById(req.params.id);
    if (target && (target.id === 'sp_spotpop_hero' || target.isPermanentCenter)) {
      return res.status(403).json({ error: 'Cannot delete permanent centerpiece spot' });
    }
    const deleted = db.deleteSpot(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Spot not found' });
    }
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_spot_delete',
      targetType: 'spot',
      targetId: req.params.id,
      ipHash: getClientIpHash(req),
    });
    broadcastSpotEvent('spot_deleted', { id: req.params.id, stats: db.getStats() });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Multiple spots batch delete
apiRouter.post('/admin/spots/batch-delete', requireAdmin, (req: Request, res: Response) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'IDs array required' });
    }
    const count = db.deleteSpots(ids);
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_spot_batch_delete',
      targetType: 'spot',
      ipHash: getClientIpHash(req),
      details: { idsCount: ids.length, deletedCount: count },
    });
    for (const id of ids) {
      broadcastSpotEvent('spot_deleted', { id, stats: db.getStats() });
    }
    res.json({ success: true, deletedCount: count });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete all spots
apiRouter.post('/admin/spots/delete-all', requireAdmin, (req: Request, res: Response) => {
  try {
    const count = db.deleteAllSpots();
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_spot_delete_all',
      targetType: 'spot',
      ipHash: getClientIpHash(req),
      details: { deletedCount: count },
    });
    res.json({ success: true, deletedCount: count });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Add new spot directly from admin
apiRouter.post('/admin/spots/create', requireAdmin, (req: Request, res: Response) => {
  try {
    const { tier = 'mini_pop', creatorName = 'SpotPop Admin', shape = 'sticky', background = '#FFF8E7', headline = 'Admin Spot', text = '', imageUrl } = req.body;
    const product = PRODUCTS[tier as ProductTier] || PRODUCTS.mini_pop;
    const { x, y, rotation, reservationId } = db.allocateCoordinate(product.width, product.height, true);

    const newSpot: Spot = {
      id: `sp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      ownerId: 'usr_admin',
      creatorName,
      slug: `${creatorName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Math.random().toString(36).substring(2, 6)}`,
      tier: tier as ProductTier,
      x,
      y,
      width: product.width,
      height: product.height,
      rotation,
      shape,
      background,
      content: {
        headline,
        text,
        imageUrl: tier === 'big_pop' ? imageUrl : undefined,
        fontFamily: 'Caveat',
        fontSize: 20,
        textColor: '#1E293B',
        alignment: 'center',
        frameStyle: 'tape',
        stickers: [],
      },
      createdAt: new Date().toISOString(),
      status: 'published',
      moderationStatus: 'approved',
      viewsCount: 0,
      sharesCount: 0,
    };

    db.addSpot(newSpot);

    // Establish mutual connection links if admin chained existing pops
    if (newSpot.connectedSpotIds && newSpot.connectedSpotIds.length > 0) {
      const adminActorId = getAuthenticatedUser(req)?.id || 'usr_admin';
      for (const targetId of newSpot.connectedSpotIds) {
        db.connectSpots(newSpot.id, targetId, adminActorId);
      }
    }

    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_spot_create',
      targetType: 'spot',
      targetId: newSpot.id,
      ipHash: getClientIpHash(req),
      details: { tier: newSpot.tier },
    });

    broadcastSpotEvent('spot_created', { spot: newSpot, stats: db.getStats() });
    if (reservationId) {
      db.releaseReservation(reservationId);
    }
    res.json({ success: true, spot: newSpot });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/admin/reports', requireAdmin, (req: Request, res: Response) => {
  try {
    const reports = db.getReports();
    res.json({ reports });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/admin/reports/:id/resolve', requireAdmin, (req: Request, res: Response) => {
  try {
    const { action } = req.body; // 'dismiss', 'resolve', or 'hide_spot'
    const report = db.getReports().find(r => r.id === req.params.id);
    if (!report) {
      return res.status(404).json({ error: 'Report not found' });
    }

    if (action === 'hide_spot' && report.spotId && report.spotId !== 'General') {
      db.updateSpot(report.spotId, { status: 'hidden', moderationStatus: 'removed' });
    }

    db.updateReport(report.id, {
      status: action === 'hide_spot' || action === 'resolve' ? 'resolved' : 'dismissed',
      reviewedBy: 'Admin',
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/admin/reports/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const success = db.deleteReport(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Report not found' });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/admin/orders', requireAdmin, (req: Request, res: Response) => {
  try {
    const orders = db.getOrders();
    res.json({ orders });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.get('/admin/users', requireAdmin, (req: Request, res: Response) => {
  try {
    const users = db.getUsers().map(sanitizeUser);
    res.json({ users });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =================== ADVANCED GOD-MODE ADMIN ENDPOINTS ===================

// Create user as Admin
apiRouter.post('/admin/users', requireAdmin, (req: Request, res: Response) => {
  try {
    const { email, username, displayName, role = 'user', bio, website, password, isPrivate = false, avatarUrl } = req.body;
    if (!email || !username) {
      return res.status(400).json({ error: 'Email and username are required' });
    }

    const targetRole = role === 'admin' ? 'admin' : 'user';
    const pwdCheck = validatePasswordStrength(password, targetRole === 'admin');
    if (!pwdCheck.valid) {
      return res.status(400).json({ error: pwdCheck.error || 'Password does not meet strength requirements' });
    }

    let safeAvatarUrl: string | undefined;
    if (typeof avatarUrl === 'string' && avatarUrl.trim()) {
      if (!isSafeMediaUrl(avatarUrl.trim())) {
        return res.status(400).json({ error: 'Invalid avatar URL' });
      }
      safeAvatarUrl = avatarUrl.trim();
    }

    let safeWebsiteUrl = '';
    if (typeof website === 'string' && website.trim()) {
      if (!isSafeWebsiteUrl(website.trim())) {
        return res.status(400).json({ error: 'Invalid website URL' });
      }
      safeWebsiteUrl = website.trim();
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().toLowerCase();

    if (db.getUserByEmail(cleanEmail)) {
      return res.status(409).json({ error: 'Email already exists' });
    }
    if (db.getUserByUsername(cleanUsername)) {
      return res.status(409).json({ error: 'Username already taken' });
    }

    const newUser: User = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      email: cleanEmail,
      username: cleanUsername,
      displayName: (displayName || username).trim(),
      role: targetRole,
      avatarUrl: safeAvatarUrl,
      bio: (bio || '').trim(),
      websiteUrl: safeWebsiteUrl || undefined,
      isPrivate: Boolean(isPrivate),
      createdAt: new Date().toISOString(),
      ownedSpotIds: [],
      passwordHash: hashPassword(password),
    };

    db.addUser(newUser);
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_user_create',
      targetType: 'user',
      targetId: newUser.id,
      ipHash: getClientIpHash(req),
      details: { username: newUser.username, role: newUser.role },
    });
    res.json({ success: true, user: sanitizeUser(newUser) });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update user as Admin
apiRouter.put('/admin/users/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const user = db.getUserById(id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { email, username, displayName, role, bio, website, isPrivate, password, avatarUrl } = req.body;
    const updates: Partial<User> = {};

    const nextRole = role !== undefined ? (role === 'admin' ? 'admin' : 'user') : user.role;
    const roleChanged = role !== undefined && nextRole !== user.role;
    const passwordChanged = Boolean(password);

    if (user.role === 'admin' && nextRole !== 'admin') {
      const adminCount = db.getUsers().filter(u => u.role === 'admin').length;
      if (adminCount <= 1) {
        return res.status(400).json({ error: 'Cannot demote the last administrator' });
      }
    }

    if (password) {
      const pwdCheck = validatePasswordStrength(password, nextRole === 'admin');
      if (!pwdCheck.valid) {
        return res.status(400).json({ error: pwdCheck.error || 'Password does not meet strength requirements' });
      }
    }

    if (email) {
      const cleanEmail = email.trim().toLowerCase();
      const existing = db.getUserByEmail(cleanEmail);
      if (existing && existing.id !== id) {
        return res.status(409).json({ error: 'Email already in use by another account' });
      }
      updates.email = cleanEmail;
    }

    if (username) {
      const cleanUsername = username.trim().toLowerCase();
      const existing = db.getUserByUsername(cleanUsername);
      if (existing && existing.id !== id) {
        return res.status(409).json({ error: 'Username already in use by another account' });
      }
      updates.username = cleanUsername;
    }

    if (displayName !== undefined) updates.displayName = displayName.trim();
    if (role !== undefined) updates.role = nextRole;
    if (bio !== undefined) updates.bio = bio.trim();
    if (website !== undefined) {
      const trimmedWebsite = String(website).trim();
      if (trimmedWebsite && !isSafeWebsiteUrl(trimmedWebsite)) {
        return res.status(400).json({ error: 'Invalid website URL' });
      }
      updates.websiteUrl = trimmedWebsite || undefined;
    }
    if (isPrivate !== undefined) updates.isPrivate = Boolean(isPrivate);
    if (avatarUrl !== undefined) {
      const trimmedAvatar = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
      if (trimmedAvatar && !isSafeMediaUrl(trimmedAvatar)) {
        return res.status(400).json({ error: 'Invalid avatar URL' });
      }
      updates.avatarUrl = trimmedAvatar || undefined;
    }
    if (password) updates.passwordHash = hashPassword(password);

    const updated = db.updateUser(id, updates);
    if (passwordChanged || roleChanged) {
      db.revokeUserSessions(id);
    }

    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_user_update',
      targetType: 'user',
      targetId: id,
      ipHash: getClientIpHash(req),
      details: { roleChanged, passwordChanged },
    });

    res.json({ success: true, user: updated ? sanitizeUser(updated) : null });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete user as Admin (with full spot cascade & SSE broadcast)
apiRouter.delete('/admin/users/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (id === 'usr_admin' || id === req.authUser?.id) {
      return res.status(403).json({ error: 'Cannot delete primary root or currently authenticated administrator account' });
    }
    const targetUser = db.getUserById(id);
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }
    if (targetUser.role === 'admin') {
      const adminCount = db.getUsers().filter(u => u.role === 'admin').length;
      if (adminCount <= 1) {
        return res.status(400).json({ error: 'Cannot delete the last administrator' });
      }
    }

    db.revokeUserSessions(id);
    const success = db.deleteUser(id);
    if (!success) {
      return res.status(404).json({ error: 'User not found' });
    }
    const deletedSpotIds = db.lastDeletedSpotIds || [];
    for (const spotId of deletedSpotIds) {
      broadcastSpotEvent('spot_deleted', { id: spotId, stats: db.getStats() });
    }
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_user_delete',
      targetType: 'user',
      targetId: id,
      ipHash: getClientIpHash(req),
      details: { deletedSpotCount: deletedSpotIds.length },
    });
    res.json({ success: true, deletedSpotIds });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Batch delete users as Admin (with full spot cascade & SSE broadcast)
apiRouter.post('/admin/users/batch-delete', requireAdmin, (req: Request, res: Response) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'IDs array required' });
    }
    const adminUsers = db.getUsers().filter(u => u.role === 'admin');
    const safeIds = ids.filter(id => id !== 'usr_admin' && id !== req.authUser?.id);
    const remainingAdmins = adminUsers.filter(a => !safeIds.includes(a.id));
    if (remainingAdmins.length === 0) {
      return res.status(400).json({ error: 'Cannot delete all administrator accounts' });
    }
    for (const uid of safeIds) {
      db.revokeUserSessions(uid);
    }
    const deletedCount = db.deleteUsers(safeIds);
    const deletedSpotIds = db.lastDeletedSpotIds || [];
    for (const spotId of deletedSpotIds) {
      broadcastSpotEvent('spot_deleted', { id: spotId, stats: db.getStats() });
    }
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_user_batch_delete',
      targetType: 'user',
      ipHash: getClientIpHash(req),
      details: { deletedCount, deletedSpotCount: deletedSpotIds.length },
    });
    res.json({ success: true, deletedCount, deletedSpotIds });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// User deletes their own account (GDPR complete data & spot erasure)
apiRouter.delete('/users/me', (req: Request, res: Response) => {
  try {
    const user = getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (user.id === 'usr_admin') {
      return res.status(403).json({ error: 'Primary administrator account cannot be deleted' });
    }
    db.revokeUserSessions(user.id);
    clearAuthCookie(res, USER_COOKIE_NAME, 'Lax');
    const success = db.deleteUser(user.id);
    if (!success) {
      return res.status(404).json({ error: 'User not found' });
    }
    const deletedSpotIds = db.lastDeletedSpotIds || [];
    for (const spotId of deletedSpotIds) {
      broadcastSpotEvent('spot_deleted', { id: spotId, stats: db.getStats() });
    }
    res.json({ success: true, message: 'Account and all associated spots permanently deleted', deletedSpotIds });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// God-Mode Edit Spot: Update any spot property (coordinates, rotation, content, styling, status)
apiRouter.put('/admin/spots/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const existing = db.getSpotById(id) || db.getAllSpotsForAdmin().find(s => s.id === id);
    if (!existing) {
      return res.status(404).json({ error: 'Spot not found' });
    }

    const {
      title,
      creatorName,
      ownerId,
      tier,
      shape,
      background,
      borderColor,
      x,
      y,
      rotation,
      status,
      moderationStatus,
      visibility,
      allowComments,
      content,
    } = req.body;

    const updates: Partial<Spot> = {};
    if (title !== undefined) updates.title = title;
    if (creatorName !== undefined) updates.creatorName = creatorName;
    if (ownerId !== undefined) updates.ownerId = ownerId;
    if (tier !== undefined) updates.tier = tier;
    if (shape !== undefined) updates.shape = shape;
    if (background !== undefined) updates.background = background;
    if (borderColor !== undefined) updates.borderColor = borderColor;
    if (typeof x === 'number') updates.x = x;
    if (typeof y === 'number') updates.y = y;
    if (typeof rotation === 'number') updates.rotation = rotation;
    if (status !== undefined) updates.status = status;
    if (moderationStatus !== undefined) updates.moderationStatus = moderationStatus;
    if (visibility !== undefined) updates.visibility = visibility;
    if (allowComments !== undefined) updates.allowComments = allowComments;

    if (content) {
      updates.content = {
        ...existing.content,
        ...content,
      };
    }

    const updated = db.updateSpot(id, updates);
    if (!updated) {
      return res.status(404).json({ error: 'Failed to update spot' });
    }

    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_spot_update',
      targetType: 'spot',
      targetId: id,
      ipHash: getClientIpHash(req),
    });

    broadcastSpotEvent('spot_updated', { spot: updated });
    res.json({ success: true, spot: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Reposition Spot
apiRouter.post('/admin/spots/:id/reposition', requireAdmin, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { x, y, rotation } = req.body;
    if (typeof x !== 'number' || typeof y !== 'number') {
      return res.status(400).json({ error: 'x and y numeric coordinates required' });
    }
    const updated = db.updateSpot(id, {
      x,
      y,
      rotation: typeof rotation === 'number' ? rotation : 0,
    });
    if (!updated) return res.status(404).json({ error: 'Spot not found' });
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_spot_reposition',
      targetType: 'spot',
      targetId: id,
      ipHash: getClientIpHash(req),
      details: { x, y, rotation },
    });
    broadcastSpotEvent('spot_updated', { spot: updated });
    res.json({ success: true, spot: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Update Order as Admin
apiRouter.put('/admin/orders/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const ALLOWED_ORDER_STATUSES = ['pending', 'paid', 'failed', 'refunded'];
    if (status && !ALLOWED_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid order status' });
    }
    const updates: Partial<Order> = {};
    if (status) updates.status = status;

    const updated = db.updateOrder(id, updates);
    if (!updated) return res.status(404).json({ error: 'Order not found' });
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_order_update',
      targetType: 'order',
      targetId: id,
      ipHash: getClientIpHash(req),
      details: { status },
    });
    res.json({ success: true, order: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Delete Order as Admin
apiRouter.delete('/admin/orders/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const success = db.deleteOrder(id);
    if (!success) return res.status(404).json({ error: 'Order not found' });
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_order_delete',
      targetType: 'order',
      targetId: id,
      ipHash: getClientIpHash(req),
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Comments Admin Management
apiRouter.get('/admin/comments', requireAdmin, (_req: Request, res: Response) => {
  try {
    const comments = db.getAllComments();
    res.json({ comments });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.delete('/admin/comments/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const success = db.deleteComment(id);
    if (!success) return res.status(404).json({ error: 'Comment not found' });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Database Backups Admin Management
apiRouter.get('/admin/backups', requireAdmin, (_req: Request, res: Response) => {
  try {
    const backups = db.getBackupsList();
    res.json({ backups });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/admin/backups/create', requireAdmin, (req: Request, res: Response) => {
  try {
    const backupPath = db.createBackup();
    if (!backupPath) return res.status(500).json({ error: 'Failed to create backup' });
    const filename = path.basename(backupPath);
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_backup_create',
      targetType: 'backup',
      targetId: filename,
      ipHash: getClientIpHash(req),
    });
    res.json({ success: true, path: backupPath, filename });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

apiRouter.post('/admin/backups/restore', requireAdmin, (req: Request, res: Response) => {
  try {
    const { filename } = req.body;
    if (
      typeof filename !== 'string' ||
      !filename ||
      path.basename(filename) !== filename ||
      !/^backup-[a-zA-Z0-9_.-]+\.json$/.test(filename)
    ) {
      return res.status(400).json({ error: 'Invalid backup filename' });
    }
    const backupDir = path.resolve(process.cwd(), 'backups');
    const resolvedPath = path.resolve(backupDir, filename);
    if (!resolvedPath.startsWith(backupDir + path.sep)) {
      return res.status(400).json({ error: 'Invalid backup path' });
    }
    const success = db.restoreBackup(filename);
    if (!success) return res.status(500).json({ error: 'Failed to restore backup snapshot' });
    db.appendAuditLog({
      actorId: req.authUser?.id,
      actorUsername: req.authUser?.username,
      action: 'admin_backup_restore',
      targetType: 'backup',
      targetId: filename,
      ipHash: getClientIpHash(req),
    });
    res.json({ success: true, message: `Successfully restored database snapshot ${filename}` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Audit Logs
apiRouter.get('/admin/audit-logs', requireAdmin, (_req: Request, res: Response) => {
  try {
    const logs = db.getAuditLogs(200);
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// System Activity Log
apiRouter.get('/admin/activities', requireAdmin, (_req: Request, res: Response) => {
  try {
    const activities = db.getActivity();
    res.json({ activities });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
