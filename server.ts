import './server/settings.ts';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './server/api.ts';
import { db } from './server/database.ts';
import { migrateBase64Images } from './server/migrateImages.ts';
import { getSettings } from './server/settings.ts';
import { isR2Configured } from './server/storage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const PORT = parseInt(process.env.PORT || '3000', 10);
  const isProd = process.env.NODE_ENV === 'production';
  const scriptSrc = isProd
    ? "script-src 'self' https://checkout.razorpay.com"
    : "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com";

  // Lightweight built-in gzip compression for text/JSON/JS/CSS responses in production
  if (isProd) {
    app.use((req, res, next) => {
      if (
        req.path === '/api/spots/live' ||
        req.path === '/api/events' ||
        !(req.headers['accept-encoding'] || '').includes('gzip')
      ) {
        return next();
      }
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      let gzipStream: zlib.Gzip | null = null;
      let bypassed = false;

      const initGzipIfCompressible = () => {
        if (gzipStream || bypassed) return;
        const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
        const ce = res.getHeader('Content-Encoding');
        const isCompressible =
          !ce &&
          (ct.includes('text/') ||
            ct.includes('javascript') ||
            ct.includes('json') ||
            ct.includes('svg'));
        if (!isCompressible) {
          bypassed = true;
          return;
        }
        res.removeHeader('Content-Length');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        gzipStream = zlib.createGzip({ level: 6 });
        gzipStream.on('data', (chunk) => origWrite(chunk));
        gzipStream.on('end', () => origEnd());
      };

      res.write = ((chunk: any, encoding?: any, cb?: any) => {
        initGzipIfCompressible();
        if (gzipStream) return gzipStream.write(chunk, encoding, cb);
        return origWrite(chunk, encoding, cb);
      }) as typeof res.write;

      res.end = ((chunk?: any, encoding?: any, cb?: any) => {
        initGzipIfCompressible();
        if (gzipStream) {
          if (chunk) gzipStream.write(chunk, encoding);
          gzipStream.end(cb);
          return res;
        }
        return origEnd(chunk, encoding, cb);
      }) as typeof res.end;

      next();
    });
  }

  // Global Security Headers (applied to all routes including /uploads and /api)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' data: blob:; connect-src 'self' ws: wss: https:; frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self';`
    );
    next();
  });

  // Automatically migrate any legacy Base64 images to content-addressed object storage
  await migrateBase64Images().catch(err => console.warn('Image migration notice:', err));

  // Purge any orphaned uploads / media files not referenced by active spots
  try {
    const cleaned = db.cleanupUnreferencedMedia();
    if (cleaned.deletedImages > 0 || cleaned.deletedAudio > 0) {
      console.log(`[MediaManager] Cleaned ${cleaned.deletedImages} orphaned image folders, ${cleaned.deletedAudio} audio files (${(cleaned.freedBytes / 1024).toFixed(1)} KB freed).`);
    }
  } catch (err) {
    console.warn('[MediaManager] Startup cleanup error:', err);
  }

  // Static uploads directory with 1-year immutable caching for zero-egress/low-latency delivery
  const uploadsPath = path.resolve(getSettings().SPOTPOP_UPLOADS_DIR);
  if (!isR2Configured() && !fs.existsSync(uploadsPath)) {
    fs.mkdirSync(uploadsPath, { recursive: true });
  }

  const HASH_REGEX = /^[a-f0-9]{12,64}$/i;
  const ALLOWED_IMAGE_EXTENSIONS = ['.webp', '.gif', '.jpg', '.jpeg', '.png'];
  const ALLOWED_AUDIO_EXTENSIONS = ['.webm', '.m4a', '.ogg', '.mp3', '.wav'];

  // Intercept any request for an animated GIF asset requested as a static webp variant (e.g. from legacy caches)
  app.get('/uploads/images/:hash/:variant.webp', (req, res, next) => {
    const { hash, variant } = req.params;
    if (!HASH_REGEX.test(hash)) {
      return res.status(400).json({ error: 'Invalid asset hash format' });
    }
    const cleanVariant = path.basename(variant);
    if (cleanVariant !== variant || variant.includes('..')) {
      return res.status(400).json({ error: 'Invalid variant parameter' });
    }
    const animPath = path.resolve(uploadsPath, 'images', hash, 'animated.gif');
    const origPath = path.resolve(uploadsPath, 'images', hash, 'original.gif');
    if (fs.existsSync(animPath)) {
      res.setHeader('Content-Type', 'image/gif');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(animPath);
    }
    if (fs.existsSync(origPath)) {
      res.setHeader('Content-Type', 'image/gif');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(origPath);
    }
    next();
  });

  // Strict route for serving audio uploads with path traversal protection
  app.get('/uploads/audio/:file', (req, res, next) => {
    const { file } = req.params;
    const cleanFile = path.basename(file);
    const ext = path.extname(cleanFile).toLowerCase();
    if (cleanFile !== file || file.includes('..') || !ALLOWED_AUDIO_EXTENSIONS.includes(ext) || !cleanFile.startsWith('aud_')) {
      return res.status(400).json({ error: 'Invalid audio asset request' });
    }
    const audioDir = path.resolve(uploadsPath, 'audio');
    const audioPath = path.resolve(audioDir, cleanFile);
    if (!audioPath.startsWith(audioDir + path.sep)) {
      return res.status(400).json({ error: 'Access denied' });
    }
    if (fs.existsSync(audioPath)) {
      const mime = ext === '.webm' ? 'audio/webm' : ext === '.mp3' ? 'audio/mpeg' : ext === '.ogg' ? 'audio/ogg' : 'audio/mp4';
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(audioPath);
    }
    next();
  });

  // Block direct public reads of internal upload registry metadata files
  app.use('/uploads', (req, res, next) => {
    if (req.path.toLowerCase().endsWith('.json')) {
      return res.status(403).json({ error: 'Access denied' });
    }
    next();
  });

  app.use('/uploads', express.static(uploadsPath, {
    maxAge: '1y',
    immutable: true,
  }));

  // Resilient fallback for any missing upload image: return a sleek SVG placeholder instead of 404/HTML
  const FALLBACK_IMAGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#181824"/>
        <stop offset="50%" stop-color="#241a3e"/>
        <stop offset="100%" stop-color="#121024"/>
      </linearGradient>
      <linearGradient id="neon" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#FF2E93"/>
        <stop offset="100%" stop-color="#FF8A00"/>
      </linearGradient>
    </defs>
    <rect width="600" height="600" fill="url(#g)"/>
    <circle cx="300" cy="270" r="80" fill="url(#neon)" opacity="0.15"/>
    <rect x="230" y="225" width="140" height="100" rx="14" fill="none" stroke="url(#neon)" stroke-width="5"/>
    <circle cx="300" cy="275" r="28" fill="none" stroke="#FFFFFF" stroke-width="4"/>
    <circle cx="340" cy="245" r="6" fill="#00F2FE"/>
    <text x="300" y="380" fill="#FFFFFF" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="20" font-weight="700" text-anchor="middle" letter-spacing="3">SPOTPOP</text>
    <text x="300" y="410" fill="#94A3B8" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="14" text-anchor="middle">Photo Preview</text>
  </svg>`;

  app.get('/uploads/images/:hash/:file', (req, res) => {
    const { hash, file } = req.params;
    if (!HASH_REGEX.test(hash)) {
      return res.status(400).json({ error: 'Invalid asset hash format' });
    }
    const cleanFile = path.basename(file);
    const ext = path.extname(cleanFile).toLowerCase();
    if (cleanFile !== file || file.includes('..') || !ALLOWED_IMAGE_EXTENSIONS.includes(ext)) {
      return res.status(400).json({ error: 'Invalid asset file parameter' });
    }
    const imagesDir = path.resolve(uploadsPath, 'images');
    const requestedPath = path.resolve(imagesDir, hash, cleanFile);
    if (!requestedPath.startsWith(imagesDir + path.sep)) {
      return res.status(400).json({ error: 'Access denied' });
    }
    if (fs.existsSync(requestedPath)) {
      return res.sendFile(requestedPath);
    }
    // Check if any variant exists in the asset folder
    const hashDir = path.resolve(imagesDir, hash);
    if (fs.existsSync(hashDir)) {
      try {
        const files = fs.readdirSync(hashDir);
        for (const candidate of ['animated.gif', 'preview.webp', 'highres.webp', 'thumb.webp', 'original.gif', 'original.jpg', 'original.png']) {
          if (files.includes(candidate)) {
            const candidatePath = path.join(hashDir, candidate);
            const mime = candidate.endsWith('.gif') ? 'image/gif' : candidate.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
            res.setHeader('Content-Type', mime);
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            return res.sendFile(candidatePath);
          }
        }
      } catch { }
    }
    // If not found at all, return the clean SVG placeholder with HTTP 200 (never broken image)
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'no-cache');
    return res.status(200).send(FALLBACK_IMAGE_SVG);
  });

  // Automatically create a rolling snapshot backup of database on boot
  try {
    const backupFile = db.createBackup();
    if (backupFile) console.log(`[BackupManager] Automatic database snapshot created: ${path.basename(backupFile)}`);
  } catch (e) {
    console.warn('[BackupManager] Snapshot warning:', e);
  }

  // Operational Health Check Endpoint for Container Liveness & SRE Monitoring
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      memoryUsageMB: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      databaseSpots: db.getSpots().length,
      timestamp: new Date().toISOString(),
    });
  });

  // Body parser with 30MB limit for up to 16MB binary image/GIF uploads (base64 +33%)
  // Capture rawBody for Razorpay webhook HMAC verification
  app.use(express.json({
    limit: '30mb',
    verify: (req, _res, buf) => {
      if ((req as express.Request).originalUrl?.startsWith('/api/webhooks/razorpay')) {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      }
    },
  }));
  app.use(express.urlencoded({ extended: true, limit: '30mb' }));

  // API router & JSON 404 fallback for unmatched /api/* paths
  app.use('/api', apiRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Dynamic OpenGraph SSR Crawler Interception Middleware
  // Intercepts social platform crawlers (WhatsApp, Facebook, Twitter/X, Telegram, etc.)
  // and injects high-impact OpenGraph / Twitter Card preview meta tags with absolute image URLs.
  const CRAWLER_USER_AGENTS = /WhatsApp|facebookexternalhit|Twitterbot|TelegramBot|Slackbot|Discordbot|Applebot|LinkedInBot/i;

  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();

    // Skip API, static assets, uploads, and Vite internal development requests
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/uploads') ||
      req.path.startsWith('/@vite') ||
      req.path.startsWith('/@fs') ||
      req.path.startsWith('/src') ||
      req.path.startsWith('/node_modules') ||
      req.path.includes('.')
    ) {
      return next();
    }

    const userAgent = req.headers['user-agent'] || '';
    const isCrawler = CRAWLER_USER_AGENTS.test(userAgent);
    if (!isCrawler) return next();

    // Check for spot route: /?spot=:id, /spot/:id
    let spotId = (req.query.spot as string) || '';
    if (!spotId) {
      const spotMatch = req.path.match(/^\/spot\/([^/]+)/i);
      if (spotMatch) spotId = decodeURIComponent(spotMatch[1]);
    }

    const configuredAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const origin = /^https?:\/\//i.test(configuredAppUrl)
      ? configuredAppUrl
      : `http://localhost:${PORT}`;

    if (spotId) {
      const spot = db.getPublicSpotForViewer(spotId, undefined);
      if (spot && !spot.isLocked && spot.visibility === 'public') {
        const title = spot.content?.headline
          ? `${spot.content.headline} - by ${spot.creatorName} | SPOTPOP`
          : `${spot.creatorName} on SPOTPOP`;
        const description = spot.content?.text || 'Claim your spot on the permanent living canvas. An infinite 2D world where creativity lives forever.';

        let imageUrl = `${origin}/og-image.png`;
        if (spot.content?.imageUrl) {
          imageUrl = spot.content.imageUrl.startsWith('http')
            ? spot.content.imageUrl
            : `${origin}${spot.content.imageUrl.startsWith('/') ? '' : '/'}${spot.content.imageUrl}`;
        }

        const canonicalUrl = `${origin}/?spot=${encodeURIComponent(spot.slug || spot.id)}`;

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">

  <!-- OpenGraph / Facebook / WhatsApp -->
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="SPOTPOP">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(imageUrl)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:site" content="@SpotPop">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}">
</head>
<body style="background:#0c0d14;color:#fff;font-family:sans-serif;padding:40px;text-align:center;">
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(description)}</p>
  <img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" style="max-width:500px;border-radius:12px;margin:20px auto;display:block;" />
  <p><a href="${escapeHtml(canonicalUrl)}" style="color:#FF2E93;font-weight:bold;">View live on SPOTPOP Canvas &rarr;</a></p>
</body>
</html>`);
      }
    }

    // Check for user profile route: /@:username
    const userMatch = req.path.match(/^\/@([^/]+)/);
    if (userMatch) {
      const username = decodeURIComponent(userMatch[1]);
      const user = db.getUserByUsername(username);
      if (user) {
        const title = `${user.displayName || user.username} (@${user.username}) on SPOTPOP`;
        const description = user.isPrivate
          ? `This SPOTPOP creator account is private.`
          : (user.bio || `Explore ${user.displayName}'s creative spots on SPOTPOP, the infinite living canvas.`);
        const imageUrl = user.isPrivate ? `${origin}/og-image.png` : (user.avatarUrl || `${origin}/og-image.png`);
        const canonicalUrl = `${origin}/@${encodeURIComponent(user.username)}`;

        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}">

  <!-- OpenGraph / Facebook / WhatsApp -->
  <meta property="og:type" content="profile">
  <meta property="og:site_name" content="SPOTPOP">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}">
  <meta property="og:image" content="${escapeHtml(imageUrl)}">

  <!-- Twitter / X -->
  <meta name="twitter:card" content="summary">
  <meta name="twitter:site" content="@SpotPop">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}">
</head>
<body style="background:#0c0d14;color:#fff;font-family:sans-serif;padding:40px;text-align:center;">
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(description)}</p>
  <img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" style="max-width:200px;border-radius:50%;margin:20px auto;display:block;" />
  <p><a href="${escapeHtml(canonicalUrl)}" style="color:#FF2E93;font-weight:bold;">View profile on SPOTPOP Canvas &rarr;</a></p>
</body>
</html>`);
      }
    }

    next();
  });

  // Automatically free port in development if a zombie instance is still running
  if (process.env.NODE_ENV !== 'production') {
    try {
      if (process.platform === 'win32') {
        execSync(
          `powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"`,
          { stdio: 'ignore' }
        );
      }
    } catch { }
  }

  const httpServer = http.createServer(app);

  // In development, hook up Vite dev server middlewares
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        watch: {
          ignored: [
            '**/uploads/**',
            '**/server-db*.json',
            '**/dev-dist/**',
            '**/.tmp/**',
            '**/dist/**',
          ],
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // In production, serve dist assets with immutable caching for hashed /assets/*
    const distPath = path.resolve(__dirname, 'dist');
    app.use('/assets', express.static(path.resolve(distPath, 'assets'), {
      maxAge: '1y',
      immutable: true,
    }));
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    const interfaces = os.networkInterfaces();
    const networkIps: string[] = [];
    for (const name of Object.keys(interfaces)) {
      for (const net of interfaces[name] || []) {
        if (net.family === 'IPv4' && !net.internal) {
          networkIps.push(net.address);
        }
      }
    }
    console.log(`🚀 SpotPop server running:`);
    console.log(`   • Local:   http://localhost:${PORT}`);
    for (const ip of networkIps) {
      console.log(`   • Network: http://${ip}:${PORT} (Open on your phone)`);
    }
  });

  // Graceful Shutdown & Uncaught Exception Handlers
  const gracefulShutdown = (signal: string) => {
    console.log(`\n[Process] Received ${signal}. Starting graceful shutdown...`);
    try {
      db.save();
      console.log('[Process] Database flushed to disk.');
    } catch (e) {
      console.error('[Process] Error saving db on shutdown:', e);
    }
    httpServer.close(() => {
      console.log('[Process] HTTP server closed cleanly. Exiting.');
      process.exit(0);
    });
    setTimeout(() => {
      console.error('[Process] Forcefully exiting after 5s timeout.');
      process.exit(1);
    }, 5000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('uncaughtException', (err) => {
    console.error('[Process] Uncaught Exception:', err);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[Process] Unhandled Rejection:', reason);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
