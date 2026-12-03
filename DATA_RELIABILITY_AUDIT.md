# SPOTPOP V1 — Data, Storage & Reliability Audit (`DATA_RELIABILITY_AUDIT.md`)

**Date**: 2026-12-03  
**Branch**: `v1-complete-release`

---

## 1. Persistence & Backup Architecture
- **Database Store (`server/database.ts`)**: In-memory JSON document store flushed to `server-db.json` (or `SPOTPOP_DB_FILE`) via temp-file write + `fs.renameSync` with 5 retries and Windows `EPERM`/`EBUSY` fallback.
- **Debounced Writes**: High-frequency mutations (`touchSession`, `pruneExpiredSessions`) use `saveDebounced(2000)` to avoid disk thrashing.
- **Backups**: `db.createBackup()` creates rolling 7-snapshot backups in `backups/server-db-*.json` on startup and via `/api/admin/backups/create`. `db.restoreBackup()` validates schema arrays/objects and rebuilds `SpatialIndex`.
- **Media Storage (`server/imageService.ts`, `server/audioService.ts`)**: Content-addressed SHA-256 deduplication in `uploads/images/` and `uploads/audio/` with `cleanupUnreferencedMedia()` on boot.

## 2. Reliability Fixes Implemented
- **Atomic Image Registry (`server/imageService.ts`)**: `saveRegistry()` now writes to a temp file and atomically renames to `image-registry.json`.
- **Path Traversal Guard (`server.ts`)**: `/uploads/audio/:file` and `/uploads/images/:hash/:file` enforce `path.sep` boundary checks on resolved disk paths.
- **API 404 Isolation (`server.ts`)**: Unmatched `/api/*` routes in production now return JSON `404` instead of falling through to `dist/index.html`.
- **Test Isolation**: Automated tests use `db.enableInMemoryTestMode()` so `server-db.json` is never mutated by test runs.
