# SPOTPOP V1 — Feature Inventory

Classification: **Working and verified** | **Partially working** | **Broken** | **Missing** | **Not applicable**

| Area | Feature | Status | Notes / Evidence |
|---|---|---|---|
| **Account & Profile** | Registration, Login, Logout | Working and verified | `UserAccountModal.tsx`, `server/api.ts` (`/api/auth/*`) |
| **Account & Profile** | Profile edit, Avatar, Privacy, Self-deletion | Working and verified | `CreatorProfileModal.tsx`, `UserAccountModal.tsx` |
| **Account & Profile** | Self-service Password Reset | Missing | Only admin-initiated reset exists in `AdminPanelModal.tsx` |
| **Infinite Canvas** | Pan, Zoom, Pinch, Culling, Large counts | Working and verified | `SpotCanvas.tsx` (spatial grid, 2D overview LOD, chunk loader) |
| **Infinite Canvas** | Placement, collision, spiral | Working and verified | Server-side `SpatialIndex` (`server/spatialIndex.ts`) |
| **Infinite Canvas** | Canvas-level error recovery | Missing | No ErrorBoundary around `SpotCanvas.tsx` |
| **Mini Pop (₹29)** | Create, text, font, stickers, bg, tape/pin, save/edit/delete, payment | Working and verified | `CreateSpotModal.tsx`, `server/razorpay.ts` |
| **Big Pop (₹99)** | Photo/art, polaroid, cutouts, GIF/WebP, audio (15s/500KB), payment | Working and verified | `CreateSpotModal.tsx`, `PhotoCropTab.tsx`, `AudioStudioTab.tsx` |
| **Studio** | Undo/Redo, Crop, Adjust, Draw, Text, Frames, Stickers, Themes, Audio, Audience | Working and verified | `src/components/modals/editor/*` |
| **Studio** | Retouch (`hairTint`) | Partially working | `RetouchTab.tsx` tint IDs mismatch `photoFilters.ts`; `Auto Glow` stacks uncapped |
| **Studio** | Export inside Studio | Missing | Export/download lives in `ViralShareKitModal.tsx` post-publish |
| **Social** | Follow, friends, requests, likes, comments, reactions, share, search, activity | Working and verified | `FriendsModal.tsx`, `SpotDetailModal.tsx`, `SearchDrawer.tsx`, `ActivityDrawer.tsx` |
| **Social** | Live SSE updates | Partially working | `user_follow_updated` sets `liveNotificationToast`, but toast is never rendered in `App.tsx` |
| **Stories / Reels** | Viewing, navigation, discovery, creator profiles, visibility locks | Working and verified | `PopReelsModal.tsx`, `FriendsOnlyLockedCard.tsx`, `ExploreBar.tsx` |
| **Stories / Reels** | Empty state when 0 spots | Broken | `PopReelsModal.tsx` returns `null` when empty while `App.tsx` marks Stories open |
| **Admin & Moderation** | Admin auth (TOTP), user/spot/comment/order CRUD, reports, backups, audit logs | Working and verified | `AdminPanelModal.tsx`, `server/api.ts` (`/api/admin/*`) |
| **Legal & Support** | Privacy, Terms, Refund, Content Policy, Help/Report | Working and verified | `PolicyModal.tsx`, `HelpReportModal.tsx` (hidden on mobile `<768px` in `App.tsx` footer) |
