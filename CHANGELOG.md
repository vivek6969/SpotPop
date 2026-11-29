# Changelog (CHANGELOG.md)

All notable changes to the SPOTPOP platform are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.2.0] - 2026-11-27 — Autonomous Sprints 2.1 & 2.2

### Added
- **Sliding-Window Rate Limiter**: Added `createRateLimiter` middleware in `server/api.ts` enforcing 20 req/15m on `/api/auth/*` and 30 req/10m on `/api/upload*` with standard `X-RateLimit-*` and `Retry-After` headers.
- **Audio Magic Byte Validation**: Added binary header inspection in `server/audioService.ts` for WebM (`1A 45 DF A3`), OGG (`4F 67 67 53`), MP3 (`ID3` / `FF FB`), M4A (`ftyp`), and WAV before disk writes.
- **Router-Level Admin RBAC Guard**: Mounted `apiRouter.use('/admin', requireAdmin)` in `server/api.ts` protecting all admin routes.
- **Reduced Motion Support**: Added `@media (prefers-reduced-motion: reduce)` in `src/index.css` disabling animations and clamping transitions for vestibular accessibility.
- **Executive Status Document**: Added `COMPANY_STATUS.md` tracking departmental ownership, active status, and KPI health.

### Changed
- **Touch Target Ergonomics (WCAG 2.1 AA)**: Enlarged close and navigation buttons across `SearchDrawer.tsx`, `FriendsModal.tsx`, `UserAccountModal.tsx`, and `Header.tsx` to meet minimum $44\times 44\text{ px}$ hit bounds.

---

## [2.1.0] - 2026-11-27 — Autonomous Sprints 1, 2, and 3

### Added
- **Dynamic OpenGraph SSR**: Social crawler detection in `server.ts` for WhatsApp, Twitter, Facebook, Telegram, Slack, Discord bots.
- **Top Nav PWA Button**: Added `<PWAInstallButton />` in `Header.tsx` for Chromium and Safari iOS.
- **Root Error Boundary**: Added `RootErrorBoundary.tsx` in `src/main.tsx`.
- **Contextual Viral CTA**: Added "Claim a Spot Next to @{creatorName}" in `SpotDetailModal.tsx`.
- **Web Share Level 2 & QR Stamp**: Added direct image file sharing and postal-stamp QR code in `ViralShareKitModal.tsx`.
- **Test Script**: Added `"test": "tsx --test tests/*.test.ts"` to `package.json`.

### Fixed
- **Cryptographic Tokens**: Replaced `Math.random()` session tokens with 256-bit `crypto.randomBytes(32)` tokens with 30-day TTL.
- **Spot IDOR Elimination**: Strictly enforced `spot.ownerId === user.id`.
- **Unhashed Account Takeover**: Closed password adoption and passwordless login on unhashed accounts.
- **Modal Code-Splitting**: Converted 11 modals to `React.lazy()` reducing main bundle by 53.3%.
- **PWA Precache Budget**: Reduced precache payload to 0.98 MB (budget $<2.0\text{ MB}$).
