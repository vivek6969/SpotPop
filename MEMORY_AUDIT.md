# SPOTPOP V1 — Memory Audit (`MEMORY_AUDIT.md`)

**Date**: 2026-12-03  
**Branch**: `v1-complete-release`

---

## 1. Root Causes of High Memory Usage Found
1. **In-Process TensorFlow.js + MobileNetV2 (`server/safetyService.ts`, `src/services/nsfwSafety.ts`)**:
   - Loading `@tensorflow/tfjs` + `nsfwjs` added ~70 MB RSS and ~53.6 MB JS heap at server startup before a single upload.
   - Pure-JS tensor inference took ~820 ms/image on CPU, blocking the event loop and spiking RSS to `290–396 MB` under 10–100 uploads.
   - Client-side `nsfwjs` generated ~25 MB of model shards (`group1-shard*`, `esm-*`) in `dist/assets/`.
2. **Unbounded Concurrent Sharp Pipelines (`server/imageService.ts`)**:
   - `processAndStore` had no concurrency cap, allowing 25–100 simultaneous uploads to allocate native libvips buffers concurrently, and used default unbounded `sharp.cache()`.
3. **Unbounded Rate-Limiter Map (`server/api.ts`)**:
   - `createRateLimiter` `requests` Map had no max-entry cap against IP-spoofed floods.
4. **Pretty-Printed Database Serialization (`server/database.ts`)**:
   - `save()` used `JSON.stringify(..., null, 2)`, inflating `server-db.json` and string allocation memory on every flush.
5. **Client `ImageBitmap` & Startup Waterfall (`src/services/imageOptimizer.ts`, `src/App.tsx`)**:
   - `ImageBitmap` was not explicitly `.close()`d after `ctx.drawImage()`; `getMe()` and `getSpots()` ran sequentially.
   - `spotpop-centerpiece.png` (1.34 MB) and `AdminPanelModal` were precached in Workbox (`2,533.76 KiB` total).
