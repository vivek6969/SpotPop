# SPOTPOP V1 — UI & Experience QA Report (`UI_QA_REPORT.md`)

**Date**: 2026-12-03  
**Viewports Evaluated**: 360px, 390px, 768px, 1024px, 1440px  
**Branch**: `v1-complete-release`

---

## 1. Functional & Layout Fixes Implemented
1. **Live Social Toast (`src/App.tsx`)**: Rendered `liveNotificationToast` with `role="status"` and `aria-live="polite"` so incoming SSE follow/friend-request notifications display visually.
2. **Canvas Loading & Error States (`src/App.tsx`)**: Added `isInitialLoading` spinner and `canvasLoadError` retry UI when initial fetch fails.
3. **Stories Empty State (`src/components/reels/PopReelsModal.tsx`)**: Added empty-state dialog with "Back to Canvas" button when `displaySpots.length === 0`.
4. **Explore Error State (`src/components/explore/ExploreBar.tsx`)**: Added error message and Retry button on `api.getExploreSpots()` failure.
5. **Retouch Hair Tint & Auto Glow (`src/utils/photoFilters.ts`, `src/components/modals/editor/RetouchTab.tsx`)**: Mapped all `HAIR_TINTS` IDs (`blonde`, `pink`, `cyan`, `purple`, `emerald`, `auburn`, `midnight`) and capped `Auto Glow` brightness/contrast increments.
6. **Hooks Order (`src/components/modals/ViralShareKitModal.tsx`)**: Moved `if (!isOpen) return null` after all React hooks; updated footer grid to `grid-cols-1 sm:grid-cols-3` for 360px mobile.
7. **iOS Install Modal (`src/components/pwa/PWAInstallButton.tsx`)**: Shared `iosGuideModal` across both `card` and `compact` variants.
8. **Modal Overflow & Dialog Semantics (`HelpReportModal.tsx`, `PolicyModal.tsx`, `src/index.css`)**: Added `max-h-[90vh] overflow-y-auto`, `role="dialog"`, `aria-modal="true"`, and deduplicated `@media (prefers-reduced-motion: reduce)`.
