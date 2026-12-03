# SPOTPOP V1 — Image Moderation Design (`IMAGE_MODERATION_DESIGN.md`)

**Date**: 2026-12-03  
**Branch**: `v1-complete-release`

---

## 1. Honest Security Scope
- **What file/format validation DOES**: Prevents malicious executables, HTML/JS polyglots, SVGs, disguised file extensions, decompression bombs, and oversized uploads.
- **What file/format validation DOES NOT do**: Magic-byte and dimension checks **do not detect nudity or adult imagery**.

## 2. Multi-Layer Lightweight Moderation Architecture
1. **Client Pre-Check (`src/services/nsfwSafety.ts`)**:
   - Validates non-empty file, `<= 16 MB` size, non-SVG/non-HTML MIME type, and `<= 4096×4096` decoded dimensions before upload.
2. **Server Fail-Closed Validation (`server/safetyService.ts` + `server/imageService.ts`)**:
   - Verifies leading magic bytes (`JPEG`, `PNG`, `WebP`, `GIF87a`/`GIF89a`, `HEIC/HEIF` `ftyp`).
   - Enforces `<= 16 MB`, `<= 4096×4096` dimensions, `<= 25,000,000` pixels, and `<= 300` animation frames via `sharp` / `heic-decode`.
   - Re-encodes images to WebP / sanitized animated GIF, stripping EXIF/metadata and trailing payloads.
3. **Optional External Moderation API (`SPOTPOP_MODERATION_API_URL`)**:
   - When `SPOTPOP_MODERATION_API_URL` is configured, `checkServerImageSafety` forwards the binary buffer with a 5s timeout and fails closed if rejected or unreachable.
4. **Reporting & Admin Review Workflow (`server/api.ts`, `HelpReportModal.tsx`, `AdminPanelModal.tsx`)**:
   - Users can report any Pop via `POST /api/reports`.
   - Admins review reports, approve/flag/remove spots via `POST /api/admin/spots/:id/moderate`, and delete abusive content with full audit logging.
