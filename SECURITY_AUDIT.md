# SPOTPOP V1 — Security Audit (`SECURITY_AUDIT.md`)

**Date**: 2026-12-03  
**Standards**: OWASP Top 10 (2021), OWASP ASVS v4.0.3  
**Branch**: `v1-complete-release`

---

## 1. Existing Security Controls Verified
- **Passwords & Sessions (`server/security.ts`, `server/api.ts`)**: `scrypt` (`N=16384, r=8, p=1`, 64-byte keylen) + `timingSafeEqual`; 32-byte opaque session tokens stored SHA-256 hashed; `__Host-spotpop_sid` (`SameSite=Lax`) & `__Host-spotpop_admin_sid` (`SameSite=Strict`) `HttpOnly` cookies (`Secure` in prod); idle/max TTLs; session revocation on logout, password/role change, and account deletion.
- **Admin Auth**: Env-bootstrapped only (no default credentials), optional TOTP MFA (`verifyTotp`), progressive lockout (15m / 1h / 24h), router-level `requireAdmin`.
- **CSRF**: `x-csrf-token` verified via `crypto.timingSafeEqual` for all authenticated state-changing requests (exempting `/api/webhooks/razorpay`).
- **Privacy**: `private` and `friends_only` spot filtering across `/api/spots`, `/api/spots/viewport`, `/api/spots/explore`, `/api/search`, `/api/spots/:idOrSlug`, SSE `broadcastSpotEvent`, and OpenGraph SSR (`escapeHtml`).
- **Headers & CSP (`server.ts`)**: `x-powered-by` disabled, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, HSTS (prod), strict CSP, `.json` blocked on `/uploads`.

## 2. Findings & Remediation Status

| ID | Severity | Component | Finding | Status |
|---|---|---|---|---|
| **SEC-01** | High | `server/api.ts` (`sanitizeUser`) | `totpSecret` not stripped from sanitized user objects | **FIXED** (stripped `totpSecret` alongside `passwordHash`) |
| **SEC-02** | High | `server/database.ts` (`resolveSpotForViewer`) | `isOwner` fell back to mutable `creatorName` even when `ownerId` was set | **FIXED** (strict `ownerId` check when `s.ownerId` is present) |
| **SEC-03** | High | `server/api.ts` (`/api/webhooks/razorpay`) | Missing payment amount/currency/status validation, event deduplication, and refund/failure handling | **IN PROGRESS (Phase 2)** |
| **SEC-04** | Medium | `server/database.ts` (`getPersonalizedActivity`) | Pending follow requests granted access to private activity events | **FIXED** (filtered to accepted follows; tightened network event matching) |
| **SEC-05** | Medium | `server/imageService.ts`, `server/safetyService.ts` | Animated GIFs bypassed pixel limits, Sharp re-encoding, and multi-frame NSFW checks | **FIXED** (4096x4096 & pixel limit check, Sharp animated `.gif()` sanitization, multi-frame sampling + `try/finally` tensor dispose) |
| **SEC-06** | Medium | `server/api.ts` (`/orders`, `/like`, `/comments`, `/react`, `/follow`) | Missing rate limiters on order & social mutation endpoints | **FIXED** (`orderRateLimiter` and `socialRateLimiter` mounted) |
| **SEC-07** | Medium | `server/api.ts` (`handleSseStream`) | Global SSE cap (500) without per-IP limit | **FIXED** (`MAX_SSE_PER_IP = 8` enforced) |
| **SEC-08** | Medium | `server/api.ts` (`/api/orders/create`, `/api/orders/verify`) | Unvalidated `spotDraft.content.layers`/`audio.url`; refunded order re-verification | **IN PROGRESS (Phase 2)** |
| **SEC-09** | Low | `server/database.ts`, `server/api.ts` | `likedUserIds` in `redactLockedSpot`; private `bio`/`avatarUrl` in search/creator profile; comment like visibility/dedup; admin order status enum; audio canonical MIME | **FIXED** |
