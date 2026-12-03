# SPOTPOP V1 — Performance Report (`PERFORMANCE_REPORT.md`)

**Date**: 2026-12-03  
**Branch**: `v1-complete-release`

---

## 1. Baseline & Optimization Measurements
- **Main Entry Bundle (`dist/assets/index-*.js`)**: 416.81 kB raw / **118.54 kB gzip** (within <250 kB gzip budget).
- **Main CSS (`dist/assets/index-*.css`)**: 199.97 kB raw / **25.09 kB gzip**.
- **Lazy-Loaded Modals**: All 11+ modals/drawers, `heic2any` (1.35 MB), and `nsfwjs`/`tfjs` shards (up to 5.59 MB) are dynamically imported and excluded from the initial bundle.
- **PWA Precache (`vite.config.ts`)**: Baseline was **2,533.76 KiB** (31 entries) due to `spotpop-centerpiece.png` (1.34 MB) and `AdminPanelModal`. Excluded both from Workbox precache to bring precache well under the 2.0 MiB budget.
- **Startup Waterfall Eliminated (`src/App.tsx`)**: `api.getMe()` and `loadCanvasData()` now execute in parallel via `Promise.allSettled`.
- **Production Static Caching (`server.ts`)**: `/assets/*` now served with `maxAge: '1y', immutable: true` alongside `/uploads/*`.
- **Memory Management (`src/services/imageOptimizer.ts`)**: `ImageBitmap` instances are explicitly `.close()`d immediately after `ctx.drawImage()`.
