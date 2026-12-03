# SPOTPOP V1 — Bug & Defect Tracker

| ID | Severity | File / Endpoint | Root Cause | Status | Fix / Test Evidence |
|---|---|---|---|---|---|
| **BUG-001** | High | `server/api.ts` (`sanitizeUser`) | `totpSecret` not stripped from sanitized user object | **NOT STARTED** | — |
| **BUG-002** | High | `server/database.ts` (`resolveSpotForViewer`) | `isOwner` falls back to mutable `creatorName` even when `ownerId` is set | **NOT STARTED** | — |
| **BUG-003** | High | `server/api.ts` (`/api/webhooks/razorpay`) | Missing payment amount/currency/status validation, event deduplication, and refund/failure handling | **NOT STARTED** | — |
| **BUG-004** | Medium | `server/database.ts` (`getPersonalizedActivity`) | Pending follow requests grant access to private activity events | **NOT STARTED** | — |
| **BUG-005** | Medium | `server/database.ts` (`canUserConnectSpot`) | Followers can connect spots without owner consent | **NOT STARTED** | — |
| **BUG-006** | Medium | `server/imageService.ts`, `server/safetyService.ts` | Animated GIFs bypass pixel limits & multi-frame NSFW inspection | **NOT STARTED** | — |
| **BUG-007** | Medium | `server/api.ts` (`/api/orders/create`, `finalizePaidOrder`) | `spotDraft.content.layers` / `audio.url` not validated with `isSafeMediaUrl` | **NOT STARTED** | — |
| **BUG-008** | Medium | `server/api.ts` (`/api/orders/verify`) | Allows re-fulfilling refunded orders; lacks `razorpayPaymentId` uniqueness check | **NOT STARTED** | — |
| **BUG-009** | Medium | `server/api.ts` (orders & social mutations) | Missing rate limiters on `/orders/*`, `/like`, `/comments`, `/react`, `/follow` | **NOT STARTED** | — |
| **BUG-010** | Medium | `server/api.ts` (`/api/spots/live`) | Global SSE cap (500) without per-IP cap allows connection exhaustion | **NOT STARTED** | — |
| **BUG-011** | Medium | `server.ts` (`migrateBase64Images` + `db`) | `db` loads `server-db.json` before `migrateBase64Images()` runs; `ImageService.saveRegistry` non-atomic | **NOT STARTED** | — |
| **BUG-012** | Medium | `src/components/modals/editor/RetouchTab.tsx`, `src/utils/photoFilters.ts` | `hairTint` IDs mismatch filter map; `Auto Glow` stacks uncapped | **NOT STARTED** | — |
| **BUG-013** | Medium | `src/App.tsx` (`liveNotificationToast`) | State set on SSE `user_follow_updated` but never rendered in JSX | **NOT STARTED** | — |
| **BUG-014** | Medium | `src/components/pwa/PWAInstallButton.tsx` | iOS install guide unreachable in `card` variant | **NOT STARTED** | — |
| **BUG-015** | Medium | `src/components/modals/ViralShareKitModal.tsx` | Conditional `return null` before hooks violates Rules of Hooks | **NOT STARTED** | — |
| **BUG-016** | Medium | `src/components/reels/PopReelsModal.tsx`, `src/App.tsx` | Missing empty/loading/error states for Stories & initial Canvas load | **NOT STARTED** | — |
| **BUG-017** | Low | `server/database.ts`, `server/api.ts` | `likedUserIds` in `redactLockedSpot`; private `bio`/`avatarUrl` in search/creator profile; comment like visibility/dedup; `PUT /api/admin/orders/:id` status enum | **NOT STARTED** | — |
| **BUG-018** | Low | `server.ts` | Unknown `/api/*` routes return `index.html` instead of JSON 404; no gzip/immutable headers on `dist/` | **NOT STARTED** | — |
