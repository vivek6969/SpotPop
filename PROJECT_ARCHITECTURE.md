# SPOTPOP V1 — Project Architecture

**Verified On**: 2026-12-03  
**Branch**: `v1-complete-release`  
**Stack**: Node.js ESM (`"type": "module"`), TypeScript `^7.0.2`, Express `^4.21.2`, React `^19.0.1`, Vite `^8.3.0`, Tailwind CSS `^4.3.3`, Workbox `vite-plugin-pwa` `^2.0.0`, `sharp` `^0.35.5`, `@tensorflow/tfjs` `^4.22.0`, `nsfwjs` `^4.3.0`, `heic2any` `^0.0.4`, `heic-decode` `^2.1.0`, Razorpay REST API & Checkout.

---

## 1. System Architecture

```
Client (React 19 SPA + PWA)
  ├─ src/App.tsx (Session init, SSE /api/spots/live, lazy-loaded modals)
  ├─ src/components/canvas/SpotCanvas.tsx (2D infinite canvas, spatial hash culling, 2D overview LOD)
  ├─ src/services/api.ts (CSRF-aware fetch client)
  └─ src/services/imageOptimizer.ts + nsfwSafety.ts (client HEIC/WebP + TFJS NSFW pre-check)
        │
        ▼ HTTP/REST + SSE
Server (Node.js + Express — server.ts)
  ├─ Security headers, CSP, rawBody capture (for Razorpay webhooks)
  ├─ /uploads/* (path-traversal-safe image/audio serving + .json block)
  ├─ Crawler OpenGraph SSR (WhatsApp, Twitterbot, Facebook, Telegram, Slack, Discord)
  ├─ server/api.ts (apiRouter: auth, CSRF, rate limiters, spots, social, orders, webhooks, admin)
  ├─ server/security.ts (scrypt password hashing, SHA-256 session tokens, TOTP MFA)
  ├─ server/razorpay.ts (Razorpay order API, HMAC-SHA256 payment & webhook verification)
  ├─ server/imageService.ts + audioService.ts + safetyService.ts (Sharp WebP/GIF, magic bytes, fail-closed NSFWJS)
  └─ server/database.ts + spatialIndex.ts (in-memory JSON store -> server-db.json, rolling 7-snapshot backups/)
```

## 2. Entry Points & Scripts
- **Server Entry**: `server.ts` (`npm run dev` runs `tsx server.ts`; `npm start` runs `node server.ts`)
- **Client Entry**: `index.html` -> `src/main.tsx` -> `src/App.tsx`
- **Build**: `npm run build` (`vite build` -> `dist/`)
- **Type Check**: `npm run lint` (`tsc --noEmit`)
- **Test Suite**: `npm test` (`tsx --test tests/*.test.ts`)

## 3. Database Schema (`server-db.json`)
Collections in `DatabaseSchema` (`server/database.ts`):
- `users`: User accounts, hashed passwords (`scrypt`), roles (`user` | `admin`), `isPrivate`, optional `totpSecret`, profile metadata
- `spots`: Canvas billboards (`mini_pop` ₹29 / `big_pop` ₹99), coordinates `(x, y)`, `ownerId`, `visibility` (`public` | `friends_only` | `private`), `content` (text, image, audio, stickers, layers), `moderationStatus`, `connectedSpotIds`
- `orders`: Razorpay orders (`pending` | `paid` | `failed` | `refunded`), `razorpayOrderId`, `razorpayPaymentId`, `allocatedSpotId`, `spotDraft`
- `reports`: User/moderation reports
- `activity`: Activity feed events (`claimed`, `liked`, `shared`, `commented`, `connected`, `followed`)
- `comments`: Spot comments & replies
- `follows`: Follower/following edges (`accepted` | `pending`)
- `sessions`: Hashed session tokens (`user` / `admin`) + `csrfToken` + idle/absolute TTLs
- `loginAttempts`: Progressive lockout tracking
- `auditLogs`: Admin action audit trail
- `systemSettings`: `maintenanceMode`, `allowNewClaims`, `testPaymentMode`, `maxCanvasSize`, `initialOffsetClaims`

## 4. Known Architectural & Operational Notes
- Single-process in-memory JSON database (`server-db.json`) with `SpatialIndex` (`CELL_SIZE = 500`); not horizontally scalable across multiple Node workers without external DB/coordination.
- `server.ts` does not auto-load `.env` via `dotenv`; environment variables must be provided by the process environment.
- Production `app.get('*', ...)` fallback in `server.ts` currently catches unknown `/api/*` paths and returns `index.html` instead of JSON 404.
