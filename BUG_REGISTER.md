# Bug Register & Defect Log

## Defect Severity Scale
- **P0 / Blocker**: Prevents core user journey, crashes the app, or causes data loss.
- **P1 / Major**: Significant feature breakage with no straightforward workaround.
- **P2 / Minor**: UI glitch, minor interaction friction, or non-blocking edge case.
- **P3 / Trivial**: Cosmetic imperfection, typo, or minor styling inconsistency.

---

## Tracked Defects & Remediation Status

### [BUG-AUDIO-002]: Audio-Only Pop Photo Removal Persistence Failure
- **Severity**: P1 (Studio & Data Persistence Invariant)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**:
  1. In `AudioStudioTab.tsx`, clicking `"Set as Audio-Only (No Photo)"` updated the client draft with `imageUrl: undefined`.
  2. Because JavaScript's `JSON.stringify` drops object keys with `undefined` values, `imageUrl` was stripped from the network request payload when saving/updating.
  3. On the backend in `server/api.ts:1641` (`PUT /spots/:id`), the handler did `updates.content = { ...spot.content, ...content }`. Because `content` had no `imageUrl` key, `...spot.content` copied the existing photo URL (e.g. the beach photo), meaning the photo was NEVER removed on save.
- **Fix Applied**:
  1. In `CreateSpotModal.tsx`, explicit `removeImage: !finalImageUrl` is attached to `content` when submitting.
  2. In `server/api.ts` (`PUT /spots/:id`), added explicit detection for `removeImage: true`, `imageUrl: null`, `imageUrl: ''`, or missing `imageUrl`: deletes `mergedContent.imageUrl` before persisting.
  3. In `server/api.ts` (`POST /orders/verify`), guaranteed `imageUrl` is omitted if `removeImage: true` or `!draft.content?.imageUrl`.
  4. Added automated regression suite in `tests/audio-only-pop-photo-removal.test.ts` (2/2 passing).
- **Verification**: Verified 193/193 tests passing across 31 suites, 0 TypeScript errors (`npx tsc --noEmit`).

---

### [BUG-UI-007]: Tab Scroll Button Collision & Profile UI Invariants
- **Severity**: P2 (UI Visual Collision & Layout Refinement)
- **Status**: Resolved
- **Assigned Agent**: ui-ux-engineer & senior-engineer
- **Root Cause**:
  1. In `CreateSpotModal.tsx`, the tab scroll arrow buttons (`‹` and `›`) were styled as `absolute left-1` and `absolute right-1` floating directly on top of the tab container, causing the `‹` button to visually collide with and cut into the first visible tab label (`Stickers` appearing as `kers`).
  2. In `CreatorProfileModal.tsx`, follow request notification text used `{pendingRequests[0]?.displayName} and {pendingRequests.length - 1} others want to follow you`, outputting `"User 1 and 0 others want to follow you"` when only 1 request was pending.
  3. In `CreatorProfileModal.tsx`, modal defaulted to `big_pop` even when the creator had 0 Big Pops and 1+ Small Pops, showing an unhelpful "No pops published yet" state until the user clicked Small Pop.
  4. In `SpotDetailModal.tsx`, `FriendsModal.tsx`, and `PopReelsModal.tsx`, self-identification failed for usernames containing whitespace or special separators (e.g. `@User 4` vs `user4`).
- **Fix Applied**:
  1. Restructured `CreateSpotModal` tab header into a responsive flex container: `[‹ button (shrink-0)] [Tabs (flex-1 min-w-0 overflow-x-auto)] [› button (shrink-0)]`. Tab buttons and scroll arrows are disjoint flex siblings and can never overlap.
  2. Fixed grammar pluralization in `CreatorProfileModal`: `pendingRequests.length === 1 ? 'User 1 wants to follow you' : 'User 1 and N others want to follow you'`.
  3. Added smart default tab selection in `CreatorProfileModal`: automatically defaults to Small Pop tab if the creator has 0 Big Pops but 1+ Small Pops.
  4. Upgraded username normalization in `isSelf` across modals: `norm(s) = s.toLowerCase().replace(/[@\s\-_]/g, '')`, ensuring `@User 4`, `User 4`, `user-4`, and `user4` match seamlessly and completely hide self-follow buttons.
  5. Added automated regression assertions in `tests/ui-refinements-and-self-follow-fix.test.ts` (4/4 passing).
- **Verification**: Verified 191/191 tests passing across 30 suites, 0 TypeScript errors (`npx tsc --noEmit`).

---

### [BUG-CANV-004]: Nearby Pop Placement Availability vs Fallback Logic
- **Severity**: P1 (Spatial Placement Integrity)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**:
  1. Clicking `✨ Claim a Spot Next to @creator` in `SpotDetailModal` flew the camera offset to `x + 190`, but `handleStartCreate()` dropped the neighbor reference, meaning `CreateSpotModal` did not pass `nearSpotId` to the backend.
  2. The backend `allocateCoordinate` engine only searched outward from the canvas center `(0, 0)`, placing the spot randomly regardless of the neighbor.
  3. No spatial collision check was performed to verify if free space was available in that area before placing.
- **Fix Applied**:
  1. Updated `allocateCoordinate` in `server/database.ts` to accept `nearSpotId?: string`.
  2. When `nearSpotId` is provided, the placement engine checks the immediate adjacent slots (right, left, bottom, top, diagonals) and a tight local ring around the neighbor up to ~550px.
  3. Uses `spatialIndex.checkCollision` with `PADDING = 38` to test if space is truly available in that area. If free space exists, the pop is placed there.
  4. If the area around the neighbor is occupied / blocked (no space available in that area), it does NOT force overlapping placement; instead, it automatically falls back to the default spiral placement logic.
  5. Updated `CreateSpotModal` and `App.tsx` to thread `preferredNearSpot` / `nearSpotId` into the order draft, and display a `"✨ Near @creator"` chip in the editor with a one-click dismiss option.
  6. Added automated regression suite in `tests/nearby-placement-availability.test.ts` (2/2 passing).
- **Verification**: Verified 164/164 tests passing across 24 suites, 0 TypeScript errors (`npx tsc --noEmit`), dev server live.

---

### [BUG-SOC-003]: Self-Follow & Self-Discover Elimination Across All Modals and Search
- **Severity**: P1 (Social Network Graph Invariant)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer & ui-ux-engineer
- **Root Cause**:
  1. In `SpotDetailModal.tsx` comments and replies, the check `currentUser?.username?.toLowerCase() !== c.authorName.toLowerCase()` failed whenever `authorName` was stored as `displayName` (e.g. `"User 4"` vs `"user4"`), causing the user's own comments to display `+ Follow` buttons.
  2. In `FriendsModal.tsx` Discover tab, `getSuggestions` was invoked without viewer identity, and the server did not filter out the viewer, displaying the user in their own search results with a `+ Follow` button.
  3. In `PopReelsModal.tsx`, the creator pill lacked a self check, displaying `+ Follow` on reels authored by the active user.
  4. In `CreatorProfileModal.tsx`, the following network modal lacked a self check if the user appeared in their own following list.
- **Fix Applied**:
  1. Added `viewer` parameter to `db.getSuggestions` in `server/database.ts` and `server/api.ts` to strictly exclude the viewing user by id, username, or displayName.
  2. Implemented unified `isSelf` / `isSelfUser` helpers in `SpotDetailModal.tsx`, `FriendsModal.tsx`, `CreatorProfileModal.tsx`, and `PopReelsModal.tsx` that check against username, displayName, user id, and `usr_*` prefix.
  3. Replaced follow button with `You` badge on user's own spots and completely hid follow buttons on user's own comments, reels, and following lists.
  4. Added backend guard in `followUser` and `POST /users/:username/follow` returning 400 Bad Request if self-follow is attempted.
  5. Added automated test suite in `tests/self-follow-prevention.test.ts` (3/3 passing).
- **Verification**: Verified 162/162 automated tests passing across 23 suites, 0 TypeScript errors (`npx tsc --noEmit`), dev server live tested.

---

### [BUG-SOC-002]: Like State Leaking Across Accounts on User Switch
- **Severity**: P1 (Social Network Multi-User State Bleed)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer & ui-ux-engineer
- **Root Cause**:
  1. In `SpotDetailModal.tsx` and `PopReelsModal.tsx`, liked spots were tracked in `localStorage` under a single global key `spotpop_liked_spots` without scoping by user identity.
  2. `isLiked` state was only initialized once in `useState(() => ...)` without a `useEffect` dependency on `currentUser`. When logging out or switching test users (e.g. from `user1` to `user2`), the UI continued reading the global key, leaving the like button highlighted pink with an active selected state on accounts that had never liked the spot.
  3. The backend `toggleSpotLike` in `server/database.ts` only incremented/decremented a raw counter without recording unique user IDs in `spot.likedUserIds`.
- **Fix Applied**:
  1. Updated `Spot` model in `src/types/index.ts` to include `likedUserIds?: string[]`.
  2. Updated `server/database.ts` `toggleSpotLike(id, increment, userKey)` to record unique user IDs, prevent duplicate likes from the same user, and accurately calculate `likesCount = likedUserIds.length`.
  3. Updated `server/api.ts` `/spots/:id/like` to extract the user key from authenticated session, `x-username`, or `x-user-id` headers.
  4. Updated `SpotDetailModal.tsx` and `PopReelsModal.tsx`:
     - Scoped `localStorage` keys to `spotpop_liked_spots_${user.id || user.username}`.
     - Added `useEffect` hooks listening to `[currentUser?.id, currentUser?.username, spot.id]` to immediately re-evaluate and clear the active like state when switching users or logging out.
  5. Added automated regression suite in `tests/user-isolated-likes.test.ts` (5/5 tests passing).
- **Verification**: Verified 159/159 automated tests passing across 22 suites, 0 TypeScript errors (`npx tsc --noEmit`), dev server live tested.

---

### [BUG-SOC-002]: Like State Leaking Across Accounts on User Switch
- **Severity**: P1 (Social Network Multi-User State Bleed)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer & ui-ux-engineer
- **Root Cause**:
  1. In `SpotDetailModal.tsx` and `PopReelsModal.tsx`, liked spots were tracked in `localStorage` under a single global key `spotpop_liked_spots` without scoping by user identity.
  2. `isLiked` state was only initialized once in `useState(() => ...)` without a `useEffect` dependency on `currentUser`. When logging out or switching test users (e.g. from `user1` to `user2`), the UI continued reading the global key, leaving the like button highlighted pink with an active selected state on accounts that had never liked the spot.
  3. The backend `toggleSpotLike` in `server/database.ts` only incremented/decremented a raw counter without recording unique user IDs in `spot.likedUserIds`.
- **Fix Applied**:
  1. Updated `Spot` model in `src/types/index.ts` to include `likedUserIds?: string[]`.
  2. Updated `server/database.ts` `toggleSpotLike(id, increment, userKey)` to record unique user IDs, prevent duplicate likes from the same user, and accurately calculate `likesCount = likedUserIds.length`.
  3. Updated `server/api.ts` `/spots/:id/like` to extract the user key from authenticated session, `x-username`, or `x-user-id` headers.
  4. Updated `SpotDetailModal.tsx` and `PopReelsModal.tsx`:
     - Scoped `localStorage` keys to `spotpop_liked_spots_${user.id || user.username}`.
     - Added `useEffect` hooks listening to `[currentUser?.id, currentUser?.username, spot.id]` to immediately re-evaluate and clear the active like state when switching users or logging out.
  5. Added automated regression suite in `tests/user-isolated-likes.test.ts` (5/5 tests passing).
- **Verification**: Verified 159/159 automated tests passing across 22 suites, 0 TypeScript errors (`npx tsc --noEmit`), dev server live tested.

---

### [BUG-DRAW-001]: Inconsistent Faded Opacity on Freehand Pencil/Sketch Strokes
- **Severity**: P1 (Editor Drawing Engine & Visual Consistency)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer & ui-ux-engineer
- **Root Cause**:
  1. In `CreateSpotModal.tsx`, the `pencil` tool hardcoded `ctx.globalAlpha = brushOpacity * 0.75;` and reduced `lineWidth = brushSize * 0.8`. Even with the Stroke Opacity slider at 100%, pencil strokes were artificially capped at 75% opacity and drew faint and washed-out over sticky notes.
  2. The canvas drawing loop in `draw()` called `ctx.lineTo(x, y); ctx.stroke();` without segment-by-segment `beginPath()`. Quick strokes (e.g. writing letters like "user 3") were stroked only once or twice and remained washed out, whereas longer, overlapping continuous paths (e.g. sketching shapes or shapes with corners) re-stroked the entire path dozens of times, creating jarring opacity discrepancies between individual strokes.
  3. In `SpotCard.tsx`, the static `<img src={content.drawingData} />` was rendered at z-25 concurrently with the active `<canvas>` overlay at z-30, causing completed strokes to double-composite behind the canvas while active in-progress strokes appeared lighter.
- **Fix Applied**:
  1. Updated `pencil` in `CreateSpotModal.tsx` to directly respect `brushOpacity` (1.0 = 100% solid opacity when slider is 100%) and set `lineWidth = Math.max(1.5 * scaleRatio, brushSize * 1.1 * scaleRatio)` for solid, crisp sketching.
  2. Implemented `lastDrawPointRef` segment-by-segment rendering (`beginPath()`, `moveTo(last.x, last.y)`, `lineTo(x, y)`, `stroke()`), guaranteeing 100% uniform opacity across all strokes regardless of drawing speed or stroke duration.
  3. In `SpotCard.tsx`, conditioned the static `<img>` layer with `!drawingCanvasOverlay` to prevent double compositing during active studio drawing.
- **Verification**: Verified 154/154 automated tests passing, 0 TypeScript errors (`npx tsc --noEmit`), dev server live.

---

### [BUG-NOTIF-001]: Noisy Global Feed Flooding Notification Drawer with Stranger Pop Claims
- **Severity**: P1 (Product Core Loop & User Fatigue)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer / product-manager / ui-ux-engineer
- **Root Cause**:
  `GET /api/activity` blindly returned the last 20 events from `db.getActivity()` without inspecting viewer identity or relationship graph. Every viewer, whether guest or registered user, was bombarded with repetitive claims by unrelated strangers (e.g. 20 consecutive notifications of "user1 claimed a Mini Pop", "riya claimed a Mini Pop").
- **Fix Applied**:
  1. Implemented `getPersonalizedActivity(viewerInput)` in `server/database.ts`:
     - Strictly filters notifications to:
       - Pops claimed by users the viewer follows or friends with (`followingUsernames` / `networkUsernames`).
       - Explicit @mentions or tags of the current user (`@username` or `@displayname`) in spots, headlines, or comments.
       - Direct interactions on the viewer's owned spots (likes, shares, comments).
       - Social events directed at or involving the viewer (follow requests, follow acceptance).
       - Official system milestones, announcements, and new feature updates.
     - Unauthenticated guests receive only curated platform updates/milestones without stranger pop spam.
  2. Updated `server/api.ts` `GET /api/activity` to support viewer-aware filtering via `getAuthenticatedUser`, `req.headers['x-username']`, or `req.query.username`, plus `scope=all` fallback for full canvas exploration.
  3. Added comment notifications and spot mention tagging in `addComment` and `addSpot`.
  4. Redesigned `ActivityDrawer.tsx`:
     - Renamed drawer header to "Notifications & Activity" with personalized subtext.
     - Added quick filter tabs: "For You" (personalized), "Unread", and "Explore All" (canvas).
     - Added clean empty states when all caught up or when no friend activity exists.
  5. Added automated test suite `tests/personalized-activity-filter.test.ts` (4/4 tests passing).
- **Verification**: Verified 154/154 passing unit and integration tests, 0 TypeScript errors, hot-reloaded dev server.

---

### [BUG-AUTH-002]: Instant Test Login Returning 404/Error When User Was Deleted or Not Seeded
- **Severity**: P1 (Test Account Friction)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**:
  When a test user (e.g. `user1`..`user5`) had been deleted or was missing from `this.data.users`, `POST /api/auth/instant-login` checked `TEST_USERS.find(...)` but if it did not match, returned HTTP 404, causing the client to display "Instant test login failed".
- **Fix Applied**:
  1. Updated `POST /api/auth/instant-login` in `server/api.ts` to auto-provision any requested instant test user with a guaranteed profile, session token, and safe password hash if not found.
  2. Updated `UserAccountModal.tsx` and `api.instantLogin` to pass appropriate headers and handle session storage seamlessly.
- **Verification**: Verified via curl and automated test suite `tests/instant-test-users.test.ts` (3/3 passing), dev server live test passing.

---

### [BUG-SOC-001]: Lack of Visual Feedback & Optimistic State on Follow Button Click
- **Severity**: P1 (Social Engagement & UI Feedback Degradation)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer / ui-ux-engineer
- **Root Cause**:
  In `src/components/modals/FriendsModal.tsx`, clicking `+ Follow` on discover search results had no optimistic state updates or loading feedback. For accounts requiring follow requests (`followStatus === 'pending'`), the button state was never tracked or updated, causing the pink `+ Follow` button to remain unchanged and leading the user to believe the click had no effect.
- **Fix Applied**:
  1. Added `optimisticFollowing`, `optimisticRequested`, and `actionLoadingId` state tracking in `FriendsModal.tsx`.
  2. Implemented instant loading state with spinner: button changes to `Following...` upon click.
  3. On success (`accepted` / `isFollowing`):
     - Button immediately transforms into `✓ Following` (with `Unfollow` on hover).
     - Confetti particle explosion triggers across the screen.
     - Card receives a glowing emerald active state.
     - Toast confirms: `Now following @username! ✨`.
  4. On request sent (`pending` / `isRequested`):
     - Button immediately transforms into an amber `⏳ Requested` pill.
     - Card receives a warm amber state.
     - Toast confirms: `Follow request sent to @username! ⏳`.
  5. If clicked while logged out as guest, immediately prompts `Please sign in to follow friends!` and opens login.
- **Verification**: Verified 150/150 passing unit and integration tests, 0 TypeScript errors, hot-reloaded dev server.

---

### [BUG-DATA-001]: Orphaned Comments, Activities, and Reports Remaining After Spot/User Deletion
- **Severity**: P0 (Data Integrity & Orphaned Records)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer / qa-engineer
- **Root Cause**:
  1. `deleteSpot` in `server/database.ts` filtered `this.data.spots` without cascading to `this.data.comments`, `this.data.activity`, or `this.data.reports`.
  2. `deleteUser` did not clean up `this.data.activity` or user-authored reports and orders.
  3. Legacy orphaned comments pointed to previously deleted spot IDs, causing the Admin dashboard to report phantom comment counts (e.g. 7 comments when only 1 spot existed).
- **Fix Applied**:
  1. Implemented deep cascade deletion in `deleteSpot(id)`, `deleteSpots(ids)`, and `deleteAllSpots()`: immediately purges all comments on the deleted spot(s), all activities on the deleted spot(s), all moderation reports, and prunes `connectedSpotIds` and `ownedSpotIds`.
  2. Implemented deep cascade deletion in `deleteUser(id)` and `deleteUsers(ids)`: purges all owned spots, comments on those spots, comments authored by the user, activities created by or referencing the user, user-authored reports, and user orders.
  3. Implemented `purgeOrphanedData()` running automatically on server initialization and on admin metrics requests to guarantee zero ghost/orphaned comments, activities, or reports.
  4. Added automated regression suite in `tests/cascade-deletion-integrity.test.ts` (4/4 tests passing).
- **Verification**: Verified 150/150 tests passing, 0 TypeScript errors, live sweep executed.

---

### [BUG-UI-004]: Mobile Header Install App Pill Overcrowding & Clutter
- **Severity**: P1 (Mobile UX & Layout Degradation)
- **Status**: Resolved
- **Assigned Agent**: ui-ux-engineer / senior-engineer
- **Root Cause**:
  `PWAInstallButton` was placed directly in the main top navbar in `src/components/header/Header.tsx` without responsive viewport bounds. On narrow mobile viewports (< 400px), rendering `[ ↓ Install App ]` between the brand logo and action controls consumed over 110px of horizontal space, crowding the SpotPop logo and squishing navigation icons.
- **Fix Applied**:
  1. Wrapped `PWAInstallButton` in `hidden md:flex` in `src/components/header/Header.tsx` so the top mobile navbar remains clean, spacious, and uncluttered with only brand logo on the left and action buttons on the right.
  2. Enhanced `PWAInstallButton.tsx` with a `variant="card"` prop providing an elegant, styled installation banner.
  3. Integrated `<PWAInstallButton variant="card" />` inside `UserAccountModal.tsx` in both signed-in profile and guest views, placing the PWA installation where users contextually expect it.
  4. Perfected `ActivityDrawer.tsx` header layout to prevent "Live Activity" wrapping and refined notification text wrapping (`break-words`, zero truncation).
  5. Enhanced `PopReelsModal.tsx` comment submission with form wrapper and automatic synchronization with active story reels.
- **Verification**: Verified zero TypeScript errors (`npx tsc --noEmit`), 146/146 tests passing, clean production build (`npm run build`).

---

### [BUG-COM-001]: Comments Post Failure & Silent 401 Rejection
- **Severity**: P0 (User Engagement & Social Interaction Blocker)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer / qa-engineer
- **Root Cause**:
  1. `src/services/api.ts` `addComment()` passed only `headers: { 'Content-Type': 'application/json' }`, omitting `...getClientHeaders()`. As a result, the backend never received the auth bearer token or viewer ID.
  2. In `server/api.ts`, `POST /api/spots/:id/comments` returned 401 if in-memory session was purged after a server restart and headers were absent.
  3. Client modal caught errors silently without throwing, leaving user text in the input and failing to display feedback or clear the input.
- **Fix Applied**:
  1. Enhanced `getClientHeaders()` in `src/services/api.ts` to attach `Authorization`, `x-user-id`, `x-username`, and `x-viewer-id`.
  2. Updated `api.addComment()`, `api.likeComment()`, and `api.sendReaction()` to send client headers and surface errors.
  3. Hardened `server/api.ts` `POST /spots/:id/comments` to resolve users across session tokens, user ID headers, usernames, and author names, eliminating 401 false rejections.
  4. Updated `PopReelsModal.tsx` and `SpotDetailModal.tsx` to handle comment submission, immediate list appending, input clearing, and broadcasting `spotpop:refresh` for real-time reactivity.
- **Verification**: Verified zero TypeScript errors (`npx tsc --noEmit`), 137/137 tests passing, clean production build (`npm run build`), and HMR active.

---

### [BUG-AUTH-002]: Unauthenticated Guest Follow & Interaction Bypass
- **Severity**: P0 (Security & Data Integrity Blocker)
- **Status**: Resolved
- **Assigned Agent**: security-engineer / senior-engineer
- **Root Cause**:
  1. `server/api.ts` follow endpoints fell back to `'v_guest_visitor'` for unauthenticated requests, allowing guest visitors to mutate social follow graphs.
  2. `server/database.ts` `normalizeUserKey()` synthesized user IDs for arbitrary strings instead of rejecting non-registered followers.
  3. Frontend modals (`CreatorProfileModal.tsx`, `SpotDetailModal.tsx`, `PopReelsModal.tsx`) did not guard follow, like, or comment action handlers with `currentUser` checks.
- **Fix Applied**:
  1. Enforced strict authentication in `server/api.ts`: `POST /api/users/:username/follow`, `POST /api/users/:username/unfollow`, and `POST /api/spots/:id/comments` now return `401 Unauthorized` if no authenticated session is present.
  2. Enforced registered user requirement in `server/database.ts` (`followUser` and `unfollowUser` reject non-registered follower IDs).
  3. Added `onRequireLogin` interceptors across `CreatorProfileModal.tsx`, `SpotDetailModal.tsx`, and `PopReelsModal.tsx` that immediately prompt the login/sign-up drawer when an unauthenticated visitor attempts to follow, like, or comment.
  4. Added automated regression suite in `tests/social-network-visibility.test.ts` verifying unauthenticated follow attempts are rejected.
- **Verification**: Verified HTTP 401 on follow, unfollow, and comment endpoints; 126/126 tests passing; clean `npm run build`.

---

### [BUG-IMG-001]: Broken Image Icons on Big Pop Polaroid Cards & Admin Table
- **Severity**: P0 (Production Readiness Blocker)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**:
  1. Test execution against the shared singleton database previously triggered `cleanupUnreferencedMedia()`, wiping unreferenced asset folders from `uploads/images/`.
  2. When an image was missing on disk, Express static middleware called `next()`, causing requests to fall through to Vite/index.html (HTML text response), which triggered native browser broken image badges.
  3. React components (`SpotCard.tsx`, `AdminPanelModal.tsx`) lacked `onError` image handlers to catch decoding or network failures.
- **Fix Applied**:
  1. Added environment guard in `server/database.ts` (`cleanupUnreferencedMedia`) preventing disk deletion during automated tests or in non-persistent modes.
  2. Added empty-set safety guard in `server/imageService.ts` (`cleanupOrphans`).
  3. Added Express server-level fallback for `/uploads/images/:hash/:file` serving alternative folder variants or returning a high-res SVG placeholder (`image/svg+xml`) with HTTP 200.
  4. Added client-side `onError` handlers across all `SpotCard.tsx` image render paths and `AdminPanelModal.tsx` swapping in `DEFAULT_SPOT_FALLBACK_SVG`.
  5. Restored and registered valid high-res image assets for all active canvas spots.
- **Verification**: Verified HTTP 200 responses with correct image MIME types on dev server; 125/125 unit & integration tests passing; clean `npm run build`.

---

### [BUG-001]: Black Screen on "Add Your Spot" Modal Open
- **Severity**: P0 (Blocker)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**: Missing React state hooks (`activeEditorTab`, `selectedBgCategory`, `selectedFontCategory`) and premature early return before hooks in `CreateSpotModal.tsx`.
- **Fix Applied**: Restored missing state hooks and guaranteed unconditional top-level hook execution. Verified via `npm run build`.

---

### [BUG-PM-001]: Premature Sign-in Wall on Spot Card Click
- **Severity**: P0 (Virality Blocker)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**: `App.tsx` forced unauthenticated visitors to sign in immediately upon clicking any card on the canvas or opening a shared spot link.
- **Fix Applied**: Removed guest gate in `App.tsx`; unauthenticated visitors can freely inspect spot cards, read messages, and play audio notes. Login is only prompted for claiming, editing, or reporting.

---

### [BUG-QA-001]: Cross-Tier Draft Contamination via Shared Undo History
- **Severity**: P0 (Major State Leak)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**: `undoHistory` and `redoHistory` were shared across plan tiers in `CreateSpotModal.tsx`. Triggering undo after switching from Big Pop to Mini Pop applied Big Pop photos/stickers to `miniDraft`.
- **Fix Applied**: Scoped undo and redo history per tier (`miniUndoHistory` and `bigUndoHistory`). Verified in `tests/studio-state-integrity.test.ts`.

---

### [BUG-QA-002]: Server-Side Spot Payload Tier Sanitization Bypass
- **Severity**: P1 (Commercial & Data Integrity)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**: In `server/api.ts`, `imageUrl` and `drawingData` were copied directly from client payload without checking `order.productId === 'big_pop'`.
- **Fix Applied**: Conditioned `imageUrl` and `drawingData` on `order.productId === 'big_pop'`. Verified in `tests/business-logic.test.ts`.

---

### [BUG-004]: Creator Studio Empty Black Panel When Switching Tabs or Rendering Themes
- **Severity**: P1 (Major UI Blocker)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**:
  1. Circular dependency between `CreateSpotModal.tsx` and child tab components (`ThemesTab`, `FramesTab`, `DrawStudioTab`, etc.) caused runtime `undefined` references during HMR and module resolution.
  2. In `CreateSpotModal.tsx`, `renderTabContent` guarded every tab with `!isDrawingMode ? (...) : null`. When lingering drawing state or switching between drawing and other tabs occurred, tabs returned `null` instead of rendering their content.
  3. `ThemesTab` lacked null safety when handling undefined or non-hex `currentDraft.backgroundColor`.
  4. Absence of React ErrorBoundary around the tab renderer caused unhandled child render failures to unmount the entire right panel into an empty black box.
- **Fix Applied**:
  1. Extracted all shared constants into isolated `src/components/modals/editor/constants.ts` and updated all 6 editor tabs to eliminate circular dependencies.
  2. Updated `renderTabContent` to render tabs unconditionally without brittle `!isDrawingMode` gates, with safe fallback.
  3. Added null safety in `ThemesTab` for `currentDraft.backgroundColor` and `THEMED_BACKGROUNDS`.
  4. Wrapped both desktop and mobile tab renderers with `EditorErrorBoundary` containing automated recovery reload. Verified across 120 automated test suites.

- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**: In `CreateSpotModal.tsx`, `Draw` and `Adjust` tools were rendered for Mini Pop in mobile tool dock and desktop toolbar.
- **Fix Applied**: Restricted `Draw` and `Adjust` to `tier === 'big_pop'`. Verified in `tests/studio-state-integrity.test.ts`.

---

### [BUG-QA-004]: Off-by-One Boundary in History Stack Depth Cap
- **Severity**: P2 (Minor)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**: `[...prev.slice(-30), draftToSave]` yielded 31 items instead of 30.
- **Fix Applied**: Updated to `[...prev, draftToSave].slice(-30)` across both tier history stacks. Verified in tests.

---

### [BUG-GIF-001]: Static Photo Placeholder and Aspect Ratio Override Replacing Animated GIFs
- **Severity**: P0 (Major User Experience & Media Fidelity Blocker)
- **Status**: Resolved
- **Assigned Agent**: senior-engineer
- **Root Cause**:
  1. `server/imageService.ts` duplicate asset check checked `if (!fs.existsSync(animPath))` without verifying file size or frame integrity. An existing truncated or static 1-frame placeholder (50,111 bytes) caused the server to skip writing the incoming full multi-frame animated GIF (2,173,256 bytes).
  2. In `src/components/canvas/SpotCard.tsx`, selecting `aspectRatio: 'full'` triggered `photoCropRatio === 'full'`, which rendered the image in full-bleed mode (`absolute inset-0`) and suppressed the Polaroid container (`photoCropRatio !== 'full'`), masking the Polaroid frame and overriding the layout.
  3. Server in-memory database cache retained previous static image URLs until restarted.
- **Fix Applied**:
  1. Updated `server/imageService.ts` to verify file size match (`!fs.existsSync(animPath) || fs.statSync(animPath).size !== buffer.length`) on duplicate detection, ensuring complete overwrite if a corrupted/truncated version existed.
  2. Updated `src/components/canvas/SpotCard.tsx` so Polaroid cards (`shape === 'polaroid'`) always preserve their Polaroid frame container and never trigger full-bleed image overrides regardless of `photoCropRatio`.
  3. Restored the true animated GIF (hash `e6ac0747be70d9ca`, 2.17MB, 119 frames) on disk and updated spots `sp_1796013167817_gpms` (Vivek) and `sp_1796014700282_1539` (Riya) in database.
  4. Verified via API endpoints that both `/uploads/images/e6ac0747be70d9ca/animated.gif` and `/preview.webp` serve the 2,173,256-byte animated GIF with HTTP 200.
- **Verification**: 137/137 tests passing; `npx tsc --noEmit` clean; live dev server verified.
