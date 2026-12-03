# SPOTPOP V1 — Memory Optimization Report (`MEMORY_OPTIMIZATION_REPORT.md`)

**Date**: 2026-12-03  
**Branch**: `v1-complete-release`

---

## Optimizations Implemented
1. **Removed `@tensorflow/tfjs`, `nsfwjs`, and `long`** (`package.json`, `server/safetyService.ts`, `src/services/nsfwSafety.ts`):
   - Eliminated ~25 MB of client ML shards and ~70 MB server startup RSS / ~53.6 MB JS heap.
2. **Added Image Processing Concurrency Semaphore & Bounded Sharp Cache** (`server/imageService.ts`):
   - `MAX_CONCURRENT_IMAGE_JOBS = 4` queues excess concurrent uploads cleanly instead of spawning 100 parallel libvips allocations.
   - `sharp.cache({ memory: 20, files: 10, items: 50 })` and `sharp.concurrency(2)` cap native libvips memory.
3. **Bounded Rate-Limiter Maps** (`server/api.ts`):
   - Capped `createRateLimiter` maps at `10,000` entries with oldest-key eviction.
4. **Compact Database Serialization** (`server/database.ts`):
   - Switched `save()` from `JSON.stringify(..., null, 2)` to compact `JSON.stringify(...)`.
5. **Client Memory & Bundle Cleanup** (`src/services/imageOptimizer.ts`, `vite.config.ts`, `src/App.tsx`):
   - Closed `ImageBitmap` immediately after `ctx.drawImage()`.
   - Cut Vite build modules from `3,016` to `1,740` (634ms build) and PWA precache to `1,147.34 KiB`.
