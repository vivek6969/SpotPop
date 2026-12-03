# SPOTPOP V1 — Dependency Audit (`DEPENDENCY_AUDIT.md`)

**Date**: 2026-12-03  
**Branch**: `v1-complete-release`

---

## 1. Dependencies Removed
Running `npm uninstall @tensorflow/tfjs nsfwjs long` removed **40 packages** from `node_modules` and `package-lock.json`:

| Package | Previous Purpose | Why Removed | Replacement |
|---|---|---|---|
| `@tensorflow/tfjs` (`^4.22.0`) | Pure-JS ML runtime for `nsfwjs` in `server/safetyService.ts` | Consumed ~70–150 MB startup RAM, ~250–400 MB under load, and ~820 ms CPU per image | Removed; replaced by lightweight Sharp/magic-byte validation + optional external moderation API hook |
| `nsfwjs` (`^4.3.0`) | MobileNetV2 NSFW classifier in `server/safetyService.ts` & `src/services/nsfwSafety.ts` | Bundled ~25 MB of model shards (`group1-shard*`, `model.min*`) and caused 180s+ CPU starvation under 100 concurrent uploads | Replaced with fail-closed format/dimension/magic-byte checks + admin review & optional `SPOTPOP_MODERATION_API_URL` |
| `long` (`4.0.0`) | Unused dependency | Zero imports across `src/`, `server/`, `tests/`, and `scripts/` | None needed |

## 2. Retained Dependencies & Justification
- **`sharp` (`^0.35.5`)**: Required for server-side WebP/GIF processing, EXIF stripping, pixel-limit enforcement, and multi-resolution thumbnails. Bounded via `sharp.cache({ memory: 20, files: 10, items: 50 })` and `sharp.concurrency(2)`.
- **`heic-decode` (`^2.1.0`)**: Required server-side fallback for Apple HEIC/HEIF containers that exceed `libheif` box limits. Dynamically imported only when `sharp` fails to decode HEIC.
- **`heic2any` (`^0.0.4`)**: Lazy-loaded client-side only when a user selects a `.heic`/`.heif` file; excluded from main bundle and PWA precache.
- **No new dependencies added**: All replacements use existing `sharp`, `heic-decode`, and native Node.js/Browser APIs.
