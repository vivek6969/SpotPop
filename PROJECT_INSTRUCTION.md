# SpotPop: The Definitive Product, Architecture & Developer Manual (PROJECT_INSTRUCTION)

> **SpotPop** is a permanent, living, collaborative spatial canvas where creators, friends, and communities claim perpetual digital billboard real estate. Designed with retro-modern glassmorphic ergonomics, real-time spatial virtualizers, an interactive multimedia studio, and production-grade social graphs, SpotPop fuses the nostalgia of physical corkboards and Polaroid walls with modern web speed.

---

## Table of Contents
1. [Core Product Vision & Tier Model](#1-core-product-vision--tier-model)
2. [Visual Module Walkthrough](#2-visual-module-walkthrough)
   - [2.1 The Spatial Canvas Engine](#21-the-spatial-canvas-engine)
   - [2.2 Bottom Navigation Dock & Responsive Header](#22-bottom-navigation-dock--responsive-header)
   - [2.3 Pop Studio Creator & WYSIWYG Editor (All 10 Studios)](#23-pop-studio-creator--wysiwyg-editor-all-10-studios)
   - [2.4 Pop Stories: Fullscreen Vertical Reel Feed](#24-pop-stories-fullscreen-vertical-reel-feed)
   - [2.5 Universal Search & Real-Time Auto-Suggestions](#25-universal-search--real-time-auto-suggestions)
   - [2.6 Friends, Mutual Requests, Privacy & Social Graph](#26-friends-mutual-requests-privacy--social-graph)
   - [2.7 Personalized Live Activity & Notification Engine](#27-personalized-live-activity--notification-engine)
   - [2.8 Connected Pops: Chained Memory Threads](#28-connected-pops-chained-memory-threads)
   - [2.9 Help, Support & Moderation Reporting Hub](#29-help-support--moderation-reporting-hub)
   - [2.10 Advanced God-Mode Admin Control Center](#210-advanced-god-mode-admin-control-center)
   - [2.11 Custom Glassmorphic UI & Dialog System](#211-custom-glassmorphic-ui--dialog-system)
3. [System Architecture & Data Flows](#3-system-architecture--data-flows)
   - [3.1 High-Level Architecture Diagram](#31-high-level-architecture-diagram)
   - [3.2 Spatial Indexing & Viewport Virtualizer](#32-spatial-indexing--viewport-virtualizer)
   - [3.3 Space-Available Nearby Placement Engine](#33-space-available-nearby-placement-engine)
   - [3.4 High-Performance Media Pipeline & Audio Guard](#34-high-performance-media-pipeline--audio-guard)
   - [3.5 Real-Time Synchronization Engine (SSE)](#35-real-time-synchronization-engine-sse)
   - [3.6 Database Engine, Atomic Persistence & Windows Lock Resiliency](#36-database-engine-atomic-persistence--windows-lock-resiliency)
   - [3.7 Cascade Deletion Integrity & Orphan Garbage Sweep](#37-cascade-deletion-integrity--orphan-garbage-sweep)
4. [Data Models & Schema Specifications](#4-data-models--schema-specifications)
5. [Complete REST API Reference](#5-complete-rest-api-reference)
6. [Security, Permissions & Guest Walls](#6-security-permissions--guest-walls)
7. [Developer Runbook, Instant QA & Test Suite](#7-developer-runbook-instant-qa--test-suite)

---

## 1. Core Product Vision & Tier Model

SpotPop divides canvas participation into two distinct, carefully calibrated product tiers with strict security invariants:

| Feature / Dimension | 🟡 Mini Pop (₹29 / $0.35) | 🟣 Big Pop (₹99 / $1.19) |
| :--- | :--- | :--- |
| **Geometry** | 170 × 170 px (1:1 Square) | 170 × 210 px (Polaroid / Portrait) |
| **Visual Archetypes** | Sticky Note, Neon Card, Stamp, Cutout | Classic Polaroid, Frameless Art, Poster, Minimal |
| **Photo Uploads** | ❌ Strictly Prohibited (Server Stripped) | ✅ Full Camera, HEIC, Animated GIF, WebP |
| **Drawing Engine** | ✅ Neon pen, Graffiti spray, Calligraphy, Watercolor, Pencil (100% solid) | ✅ Full drawing canvas overlay with segment rendering |
| **Voice / Audio Notes**| ❌ Strictly Prohibited (Server Stripped) | ✅ Up to 15s / 500 KB voice recording / sound clip |
| **Sticker Quota** | Max 12 stickers | Max 24 stickers |
| **Typography & Styling**| 20+ Curated Fonts, Alignment, Opacity, Stroke | 20+ Fonts, 3D Extrusion, Neon Glow, Curved Arcs |
| **Photo Adjustments** | Card color & paper tint | Full HSL channels, Exposure, Blur, Vignette, Retouch |
| **Multi-Layer Stacks** | Text, shapes, stickers | Photos, shapes, text, drawing, composite merge |
| **Target Use Case** | Quick shoutouts, doodles, quotes, notes | High-impact photography, memories, artwork, voice notes |

---

## 2. Visual Module Walkthrough

### 2.1 The Spatial Canvas Engine
The core of SpotPop is an infinite, pannable, zoomable 2D plane rendering user-created spots with physical realism:
- **Drop Shadows & Tilt**: Natural soft drop shadows with micro-rotations ($-4^\circ$ to $+4^\circ$) replicating physical sticky notes and Polaroid photos pinned to a corkboard.
- **Gesture Physics**: Smooth inertial panning, touch pinch-to-zoom (0.25× to 2.5×), mouse wheel scaling, and programmatic camera centering (`flyToSpot`).
- **Card Resiliency**: Dual-layer SVG fallback handles missing assets seamlessly with zero broken image icons.
- **Full-Bleed Detection & Dark Scrim**: Full-bleed artwork automatically renders a dark gradient scrim behind text to guarantee readability.

---

### 2.2 Bottom Navigation Dock & Responsive Header
- **Floating Dock**: 6-item symmetrical glassmorphic pill:
  1. **🏠 Home**: Resets canvas viewport, clears open modals, and focuses smoothly on default coordinates $(0, 0)$.
  2. **🎬 Stories**: Launches the fullscreen vertical TikTok/Reels-style media feed.
  3. **➕ Add Spot**: Vibrant center button launching the Pop Studio Creation Wizard.
  4. **👥 Friends**: Opens Friends & Connections hub displaying mutual followers and follow requests.
  5. **🔍 Search**: Opens the universal search drawer for spot titles, creators, tags, and world locations.
  6. **👤 My Account**: Opens user profile, owned spots, account settings, or authentication drawer.
- **Responsive Header**:
  - Displays SpotPop Logo, current user status, and Quick Access tools.
  - **Guest Protection Rule**: When a visitor is unauthenticated, the header automatically hides the Friends, Activity/Notifications, and My Account icons to eliminate visual confusion.

---

### 2.3 Pop Studio Creator & WYSIWYG Editor (All 10 Studios)
A desktop and mobile-responsive creation suite providing 100% pixel-parity between drafting and final canvas cards:

1. **Text Studio**:
   - Headline, Subtext, and Creator Signature.
   - Sizing, alignment, letter spacing, line height, text opacity.
   - Effects: Stroke outline, Neon Glow, 3D Extrusion, Gradient text, and Curved Arcs (`curveRadius`).
   - Drag-and-drop repositioning directly on the preview card.
2. **Photo & Crop Studio (Big Pop)**:
   - Accept camera captures, gallery uploads, Animated GIFs, and Apple HEIC photos.
   - Aspect ratio presets: 1:1 Square, 4:5 Portrait, 16:9 Landscape, and Freeform.
   - Smooth zoom slider ($1.0\times$ to $3.0\times$), photo offset X/Y panning, and image fit mode (`cover` vs `contain`).
3. **Adjust Studio (Big Pop)**:
   - Granular sliders: Brightness, Contrast, Saturation, Exposure, Blur, Warmth, Sepia, and Hue Rotation.
   - One-tap filter presets: Vivid, Retro, Cyber, Mono, Dramatic, Warm, Cool, Golden.
4. **Retouch Studio (Big Pop)**:
   - Radial vignette masking with intensity slider.
   - Duotone color mapping and curve grading.
5. **Sticker Studio**:
   - 500+ categorized vector stickers (Love, Aesthetic, Vintage, Fun, Emojis, Food, Nature, Badges, etc.).
   - Semantic sticker search with plural stemming.
   - Multi-touch scaling, continuous rotation ($-180^\circ$ to $+180^\circ$), dragging, and layer deletion.
   - Custom sticker upload via client-side file picker.
   - Strict tier limits: 12 stickers for Mini Pop, 24 for Big Pop.
6. **Draw Studio**:
   - High-DPI canvas overlay with segment-by-segment stroke rendering for uniform opacity.
   - 9 digital inks:
     - **Neon Glow**: Electric luminous outer bloom.
     - **Calligraphy**: 45-degree angled fountain pen.
     - **Graffiti Spray**: Multi-particle airbrush splatter.
     - **Watercolor**: Soft translucent wash.
     - **Gel Pen**: Crisp precision ink.
     - **Pencil**: 100% solid textured graphite without accidental faintness.
     - **Rainbow Sparkle**: Dynamic color-shifting hue with embedded star particles.
     - **Highlighter**: Wide translucent chisel marker.
     - **Eraser**: Alpha-channel erase.
   - Stroke size slider ($1\text{px}$ to $40\text{px}$), stroke opacity slider ($10\%$ to $100\%$), Undo stack, and Clear canvas.
7. **Frames & Borders Studio**:
   - Physical frame styles: Tape (top scotch tape), Pushpin (metallic pin), Polaroid (classic white footer), Neon (luminous border), Minimal, Brutalist, Vintage, Stamp, Ticket, Cutout.
   - Border color palette & custom hex picker.
8. **Themes & Backgrounds Studio**:
   - 30+ curated backgrounds: Pastel stickies, dark grids, crumpled paper, cork texture, marble, holographic foil, gradients.
   - Transparent Cutout mode: Removes background entirely, leaving text and stickers floating on canvas.
9. **Voice Audio Note Studio (Big Pop)**:
   - High-fidelity in-browser microphone recorder with live waveform visualizer.
   - 15-second duration limit and 500 KB payload ceiling enforced on client and server.
   - Audio playback preview, waveform scrubber, and one-tap re-record or removal.
10. **Audience & Details Studio**:
    - **Visibility**: `public` (worldwide), `friends_only` (locked with padlock for non-mutuals), `private` (author only).
    - **Comments Toggle**: Enable or disable comments on this spot.
    - **Metadata**: Title, detailed story/description, geographic location tag.
    - **Hashtags (`#`)**: Add searchable tags with auto-suggest.
    - **User Mentions (`@`)**: Tag friends and creators with auto-suggest.
    - **Chained Pops (`connectedSpotIds`)**: Connect with previous memory threads.
    - **Claim Next to Creator (`nearSpotId`)**: Space-available adjacent canvas placement.

---

### 2.4 Pop Stories: Fullscreen Vertical Reel Feed
An engaging discovery feed designed for rapid browsing of published canvas pops in full-screen vertical swipe format:
- **Audio Auto-Play**: Embedded voice notes and sound clips play automatically when scrolled into view.
- **Double-Tap Hearts**: Double-tapping the card generates floating confetti heart bursts and triggers like events.
- **Quick Reaction Bar**: Tap emojis (🔥, ❤️, 👏, 😂, 😮, 🚀, 💯) for instant feedback.
- **Threaded Comment Drawer**: Read and post replies in real-time.
- **Self-Follow Elimination**: Creator header shows "You" badge instead of follow button when viewing your own pop.

---

### 2.5 Universal Search & Real-Time Auto-Suggestions
Context-aware token suggester active across search bars, caption inputs, and comment boxes:
- **`@` Mentions**: Autocompletes registered creator usernames with avatars and spot counts. Filters out the viewer's own username.
- **`#` Hashtags**: Dynamically suggests canvas-trending hashtags with real-time frequency counters.
- **📍 Locations**: Suggests world cities (Mumbai, New York, Tokyo, London, Paris) and canvas clusters.
- **Full Corpus Match**: Matches spot title, description, location, headline, text, tags, tagged users, and badges.

---

### 2.6 Friends, Mutual Requests, Privacy & Social Graph
SpotPop features a granular privacy and visibility model matching modern social network standards:
- **Private Profiles**: When a creator enables `isPrivate: true`, their spots appear locked with a padlock to non-followers.
- **Follow Requests**: Following a private user places the request in `pending` status. The creator receives an in-app notification to Accept or Decline.
- **Follower Management**: Creators can remove followers directly via `DELETE /api/users/:username/followers/:followerId`.
- **Absolute Self-Follow Prevention**: All surfaces (`SpotDetailModal`, `FriendsModal`, `CreatorProfileModal`, `PopReelsModal`, and backend `/api/users/:username/follow`) reject self-follows with HTTP 400 (`You cannot follow yourself`) and display a distinct "You" badge.
- **User-Isolated Likes**: Likes are tracked in `likedUserIds` per spot and comment. Switching user accounts instantly reflects whether the current logged-in user has liked each item.

---

### 2.7 Personalized Live Activity & Notification Engine
A personalized activity panel powered by Server-Sent Events (SSE):
- **Noise Elimination**: Users are never spammed with random global spot claims. Notifications are filtered to:
  1. Follower or following friends claiming a new Pop.
  2. Direct `@mentions` or tags of the current user.
  3. Interactions on the current user's own spots (likes, comments, reactions, shares).
  4. Network updates (follow requests, accepted requests).
  5. Official system announcements and platform updates.
- **Fly $\rightarrow$ Action**: Clicking "Fly $\rightarrow$" animates the camera directly to the relevant spot coordinates on the canvas.

---

### 2.8 Connected Pops: Chained Memory Threads
Creators can chain related Pops into sequential memory threads:
- Selecting "Connect to an existing spot" stores the reference in `connectedSpotIds`.
- The backend automatically establishes bidirectional mutual links on both Pops.
- Viewers can click the linked thread banner on any spot card to open the connected Pop.

---

### 2.9 Help, Support & Moderation Reporting Hub
Dedicated modal (`HelpReportModal.tsx`) accessible from the user account drawer and spot options:
- **Submission Types**: Bug Report, Payment/Order Query, Feedback, Inappropriate Content Flag.
- **Field Capture**: Spot reference, issue description, reporter email, and reporter username.
- **Admin Review Queue**: All tickets flow into `/api/admin/reports` with one-click Resolve, Dismiss, or Hide Spot actions.

---

### 2.10 Advanced God-Mode Admin Control Center
A comprehensive administrative operations center for platform oversight (`/api/admin/*`):
- **Live Telemetry**: Real-time stats for Total Spots, Total Users, Platform Revenue, Total Orders, Comments, and Pending Reports.
- **User Directory**: Search, inspect profiles, change roles (promote to admin), edit account details, or execute individual/batch user deletions.
- **Canvas Moderation**: Inspect all spots, edit coordinates/rotation, change tier, moderate flagged posts, or delete spots.
- **Comment Moderation**: Review all canvas comments and delete abusive messages.
- **Database Backups**: Trigger manual snapshots, inspect rolling hourly backups, and restore database state on-demand.

---

### 2.11 Custom Glassmorphic UI & Dialog System
SpotPop strictly avoids default browser popups (`alert`, `confirm`):
- All confirmation prompts use custom glassmorphic modal components (`ConfirmModal.tsx`) with backdrop blur, customizable warning icons, destructive red action styling, and cancel buttons.

---

## 3. System Architecture & Data Flows

### 3.1 High-Level Architecture Diagram

```mermaid
flowchart TD
    Client["Client Browser (React 19 + Vite + Tailwind 4)"]
    ExpressRouter["Express 4 REST API Router (/api)"]
    AuthGuard["Authentication & RBAC Middleware"]
    
    subgraph Services["Core Backend Services"]
        DB["Database Engine (server-db.json)"]
        SpatialIndex["Spatial Virtualizer (Collision & Nearby Engine)"]
        ImageService["Cost-Optimized Image Pipeline (WebP + Deduplication)"]
        AudioService["Audio Storage & 15s Duration Guard"]
        SSEService["Real-Time SSE Event Broadcaster"]
        SafetyService["NSFW & Content Moderation Classifier"]
    end
    
    subgraph Storage["Persistent Storage Layer"]
        DBFile[("server-db.json (Atomic File with Spin Backoff)")]
        Backups[("Hourly Rolling Snapshots (/backups)")]
        DiskUploads[("Content-Addressed Media (/uploads/images & /uploads/audio)")]
    end

    Client -->|"HTTP API Requests & WebSockets/SSE"| ExpressRouter
    ExpressRouter --> AuthGuard
    AuthGuard --> DB
    AuthGuard --> ImageService
    AuthGuard --> AudioService
    
    DB --> SpatialIndex
    DB --> DBFile
    DB --> Backups
    
    ImageService --> SafetyService
    ImageService --> DiskUploads
    AudioService --> DiskUploads
    
    DB -->|"State Change Broadcasts"| SSEService
    SSEService -->|"Server-Sent Events (/api/spots/live)"| Client
```

---

### 3.2 Spatial Indexing & Viewport Virtualizer
- Rather than rendering thousands of spots in the DOM at once, the server spatial index indexes spots by coordinates $(x, y, w, h)$.
- Clients transmit their active viewport bounding box: `GET /api/spots/viewport?minX=...&minY=...&maxX=...&maxY=...`.
- Spots outside the viewport are culled before transmission, guaranteeing 60fps frame rates even with tens of thousands of claimed spots.

---

### 3.3 Space-Available Nearby Placement Engine
When a creator chooses "Claim a Spot Next to @creator":
1. The engine checks the immediate adjacent slots (Right, Left, Bottom, Top, Diagonals) around the anchor spot.
2. If immediate slots are occupied, it expands outward in a local search ring ($\le 550\text{px}$).
3. **Safety Fallback**: If the local area has no free slots (fully blocked by existing spots), it gracefully falls back to the default spiral placement. It never forces an overlapping placement or throws an error.
4. Concurrency reservation locks (`reservationId`) guarantee that simultaneous creators claiming near the same spot never collide.

---

### 3.4 High-Performance Media Pipeline & Audio Guard
1. **Client-Side Pre-processing**:
   - High-megapixel camera photos (48MP+) are downscaled in-memory to 1200px max dimensions.
   - Apple HEIC/HEIF files are converted to standard JPEG via `heic2any` before network transmission.
   - In-browser TensorFlow `nsfwjs` classifier scans images for inappropriate content before uploading.
2. **Server-Side Deduplication & WebP Compression**:
   - Media bytes are hashed via SHA-256 (`substring(0, 16)`).
   - If an identical photo was previously uploaded, the system increments `refCount` and reuses existing assets, avoiding duplicate disk storage.
   - Non-GIF images are compressed to multi-resolution WebP (Thumb ~10KB, Preview ~40KB).
   - Animated GIFs preserve 100% of frames, timing, and transparency.
3. **Audio Guard**:
   - Audio is restricted to Big Pop only. Any audio passed on Mini Pop is stripped by backend invariants.
   - Enforces a maximum duration of 15 seconds and a maximum file size of 500 KB on `/api/upload-audio`.

---

### 3.5 Real-Time Synchronization Engine (SSE)
- Connection endpoint: `GET /api/spots/live`.
- Real-time broadcasts:
  - `spot_created`: Prepends new spots to active canvases without page reload.
  - `spot_updated`: Updates likes, comments, and coordinates dynamically.
  - `spot_deleted`: Removes spots from all live viewports instantly.
  - `user_follow_updated`: Delivers instant notification pills for follow requests and accepts.

---

### 3.6 Database Engine, Atomic Persistence & Windows Lock Resiliency
- SpotPop operates an in-memory JSON database engine with atomic disk persistence to `server-db.json`.
- **Windows File Lock Protection**: To avoid `EBUSY` / `EPERM` file-locking contention during high-concurrency writes, `Database.save()` employs an atomic temp file write with a **5-attempt retry loop and spin-wait backoff**.
- **Automated Rolling Backups**: The system maintains automated rolling database snapshots in `/backups` every hour and creates fresh snapshots upon major migrations or server startups.

---

### 3.7 Cascade Deletion Integrity & Orphan Garbage Sweep
SpotPop strictly maintains database referential integrity:
1. **Spot Deletion**:
   - Cascades to delete all comments associated with the spot.
   - Deletes all activity feed entries referencing the spot.
   - Removes the spot ID from all connected spots' `connectedSpotIds` arrays.
   - Deletes pending moderation reports for the spot.
   - Cleans up unreferenced image and audio files from `/uploads`.
2. **User Deletion (`DELETE /users/me` or Admin)**:
   - Cascades to permanently delete all spots owned by the user.
   - Deletes all comments authored by the user.
   - Deletes all activity entries created by or mentioning the user.
   - Deletes all follow relationships and pending follow requests.
   - Cleans up associated storage media.
3. **Integrity Sweep**: `db.purgeOrphanedData()` runs periodically and on admin dashboard load to sweep away any orphaned comments, activities, or broken links.

---

## 4. Data Models & Schema Specifications

### Spot Schema
```typescript
interface Spot {
  id: string;                      // e.g. "sp_1795693477264_9zzq"
  ownerId?: string;                // User account ID (e.g. "usr_user1")
  creatorName: string;             // Display name or @username
  slug: string;                    // URL friendly slug
  tier: 'mini_pop' | 'big_pop';    // Product tier
  title?: string;                  // Optional spot title
  description?: string;            // Detailed narrative/story
  location?: string;               // Geographic location tag
  tags?: string[];                 // Searchable hashtags (without #)
  taggedUsers?: string[];          // Tagged usernames (without @)
  connectedSpotIds?: string[];     // Linked memory thread spot IDs
  nearSpotId?: string;             // Claimed adjacent anchor spot ID
  x: number;                       // Canvas coordinate X
  y: number;                       // Canvas coordinate Y
  width: number;                   // Card width (170)
  height: number;                  // Card height (170 for mini, 210 for big)
  rotation: number;                // Micro-rotation (-4 to +4 deg)
  shape: SpotShape;                // "sticky" | "polaroid" | "frameless" | "poster" | "transparent"
  background: string;              // Hex, gradient, or "transparent"
  borderColor?: string;            // Optional border highlight
  content: SpotContent;            // Nested artwork, text, stickers, drawing, audio
  createdAt: string;               // ISO 8601 string
  status: 'published' | 'hidden';  // Moderation status
  visibility: 'public' | 'friends_only' | 'private';
  allowComments: boolean;          // Comments enabled toggle
  likesCount?: number;             // Total like engagements
  likedUserIds?: string[];         // User IDs of users who liked this spot
  viewsCount: number;              // Impression counter
  sharesCount: number;             // Share counter
  orderId?: string;                // Payment tracking reference
}
```

### SpotContent Schema
```typescript
interface SpotContent {
  headline?: string;
  headlineX?: number;
  headlineY?: number;
  text?: string;
  subtextX?: number;
  subtextY?: number;
  subtextSize?: number;
  subtextFontFamily?: string;
  subtextColor?: string;
  subtextOpacity?: number;
  subtextStroke?: string;
  subtextGlow?: string;
  subtext3D?: boolean;
  author?: string;
  textColor?: string;
  fontFamily?: string;
  fontSize?: number;
  textOpacity?: number;
  alignment?: 'left' | 'center' | 'right';
  imageUrl?: string;               // Big Pop only (WebP or GIF)
  imageFit?: 'cover' | 'contain';
  photoOpacity?: number;
  photoZoom?: number;
  photoOffsetX?: number;
  photoOffsetY?: number;
  photoAdjustments?: PhotoAdjustments;
  drawingData?: string;            // Base64 PNG data URL
  drawingOpacity?: number;
  stickers?: StickerItem[];        // Placed stickers (max 12 mini, 24 big)
  frameStyle?: string;             // "tape" | "pushpin" | "polaroid" | "neon"
  badge?: string;                  // "NEW" | "VIP" | custom
  badgeColor?: string;
  audio?: SpotAudio;               // Big Pop only (voice recording object)
  layers?: SpotLayer[];            // Multi-layer stack
}
```

### User Schema
```typescript
interface User {
  id: string;                      // e.g. "usr_user1"
  username: string;                // Instagram format (3-30 chars, lowercase)
  displayName: string;             // Friendly display name
  email: string;                   // User email
  avatarUrl?: string;              // Profile avatar URL
  bio?: string;                    // Creator biography (max 280 chars)
  websiteUrl?: string;             // Personal link / website
  category?: string;               // "Creator" | "Artist" | "Developer" etc.
  role: 'user' | 'admin';          // Authorization role
  isPrivate?: boolean;             // Private account approval required
  passwordHash?: string;           // Salted password hash
  createdAt: string;               // ISO 8601
  ownedSpotIds: string[];          // List of claimed spot IDs
  followersCount?: number;         // Total followers count
  followingCount?: number;         // Total following count
  pendingRequestsCount?: number;   // Pending follow requests count
}
```

---

## 5. Complete REST API Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/spots` | Public | Fetch published spots (supports `?limit=`, viewer privacy filtering) |
| **GET** | `/api/spots/viewport` | Public | Spatial query within viewport bounds (`minX`, `minY`, `maxX`, `maxY`) |
| **GET** | `/api/spots/:idOrSlug` | Public | Fetch single spot details with owner/locked flags |
| **GET** | `/api/spots/live` | Public | Server-Sent Events stream for real-time canvas updates |
| **POST** | `/api/spots/claim-preview` | Public | Allocate preview coordinates before payment |
| **POST** | `/api/spots/:id/view` | Public | Increment spot view impression counter |
| **POST** | `/api/spots/:id/share` | Public | Increment spot viral share counter |
| **POST** | `/api/spots/:id/like` | Public / Auth | Toggle user-isolated like on spot |
| **POST** | `/api/spots/:id/react` | Public / Auth | Record emoji reaction on spot |
| **GET** | `/api/spots/:id/comments` | Public | Fetch threaded comments on a spot |
| **POST** | `/api/spots/:id/comments` | Auth Required | Post comment or reply on spot |
| **POST** | `/api/comments/:id/like` | Public / Auth | Toggle user-isolated like on comment |
| **PUT** | `/api/spots/:id` | Owner / Admin | Update spot content, background, stickers without moving |
| **DELETE** | `/api/spots/:id` | Owner / Admin | Delete spot (triggers full cascade cleanup) |
| **GET** | `/api/search` | Public | Universal search (spots by query, tag, location, desc + creators) |
| **GET** | `/api/suggestions` | Public | Smart auto-suggestions for `@mentions`, `#hashtags`, locations |
| **GET** | `/api/creators/:username`| Public | Fetch creator public profile, total spots, and views |
| **PUT** | `/api/creators/me` | Auth Required | Update profile details (bio, name, website, username) |
| **GET** | `/api/users/check-username`| Public | Check Instagram username availability |
| **POST** | `/api/users/:username/follow`| Auth Required | Follow creator or submit follow request (rejects self-follow) |
| **POST** | `/api/users/:username/unfollow`| Auth Required | Unfollow creator or cancel pending request |
| **GET** | `/api/users/:username/follow-requests`| Target User | View pending follow requests |
| **POST** | `/api/users/follow-requests/:id/accept`| Target User | Accept follow request |
| **POST** | `/api/users/follow-requests/:id/decline`| Target User | Decline follow request |
| **DELETE**| `/api/users/:username/followers/:followerId`| User | Remove follower from audience |
| **PUT** | `/api/users/:username/privacy`| User | Toggle private/public account setting |
| **DELETE**| `/api/users/me` | Auth Required | Self-delete account with permanent cascade cleanup |
| **POST** | `/api/auth/register` | Public | Register new account with Instagram username |
| **POST** | `/api/auth/login` | Public | Authenticate via email/username and password |
| **POST** | `/api/auth/instant-login` | Public | Instant 1-click test login (`user1` through `user5`) |
| **GET** | `/api/auth/me` | Auth Required | Retrieve current authenticated user profile |
| **POST** | `/api/orders/create` | Public / Auth | Create Razorpay order and reserve canvas coordinate |
| **POST** | `/api/orders/verify` | Public / Auth | Verify payment signature and publish spot |
| **POST** | `/api/upload` | Public / Auth | Upload and convert image to WebP preview |
| **POST** | `/api/upload-audio` | Public / Auth | Upload Big Pop audio note (max 15s / 500 KB) |
| **POST** | `/api/reports` | Public / Auth | Submit moderation or bug report |
| **GET** | `/api/admin/metrics` | Admin Only | System telemetry and revenue counters |
| **GET** | `/api/admin/spots` | Admin Only | List all spots including hidden |
| **POST** | `/api/admin/spots/:id/moderate`| Admin Only | Approve or hide spot |
| **DELETE**| `/api/admin/spots/:id` | Admin Only | Delete spot with cascade cleanup |
| **GET** | `/api/admin/users` | Admin Only | List all registered users |
| **POST** | `/api/admin/users` | Admin Only | Create user with explicit role |
| **PUT** | `/api/admin/users/:id` | Admin Only | Edit any user property or promote role |
| **DELETE**| `/api/admin/users/:id` | Admin Only | Delete user with cascade cleanup |
| **GET** | `/api/admin/reports` | Admin Only | List all user help and moderation reports |
| **POST** | `/api/admin/reports/:id/resolve`| Admin Only | Resolve or dismiss report |
| **GET** | `/api/admin/backups` | Admin Only | List rolling database snapshots |
| **POST** | `/api/admin/backups/create` | Admin Only | Trigger immediate manual snapshot |
| **POST** | `/api/admin/backups/restore` | Admin Only | Restore database state from snapshot |

---

## 6. Security, Permissions & Guest Walls

1. **Guest Walls**:
   - Guests can freely browse the canvas, explore spots, view reels, listen to audio notes, and inspect public profiles.
   - Any state-mutating operation (**Follow**, **Unfollow**, **Post Comment**, **Claim Spot**, **Like**, **Delete**) requires authentication.
   - If an unauthenticated visitor attempts an authenticated action, the app immediately intercepts the event and displays the Login/Sign-up modal.
2. **Strict Identity Validation**:
   - All comment and follow actions resolve identity via verified session tokens, preventing surrogate or phantom guest follow records.
   - Self-follows are strictly blocked across frontend buttons and the backend follow API.
3. **IDOR Elimination**:
   - Spot ownership verification strictly matches `spot.ownerId === authUser.id`. Matching by mutable `creatorName` is forbidden to prevent IDOR attacks.
4. **Admin Role-Based Access Control (RBAC)**:
   - Administrative endpoints (`/api/admin/*`) require an active session token tied to an account with `role: "admin"`. Non-admin sessions are rejected with `403 Forbidden`.

---

## 7. Developer Runbook, Instant QA & Test Suite

### Instant Test Accounts
The platform includes 5 built-in instant test accounts pre-configured for instant QA across all environments:
- **`user1`**: Explorer (`user1@spotpop.in`)
- **`user2`**: Creator (`user2@spotpop.in`)
- **`user3`**: Curator (`user3@spotpop.in`)
- **`user4`**: Collector (`user4@spotpop.in`)
- **`user5`**: Designer (`user5@spotpop.in`)

Users can switch between these accounts with 1 click in `UserAccountModal.tsx` or via `/api/auth/instant-login`.

### Essential CLI Commands
```bash
# 1. Install all dependencies
npm install

# 2. Start full-stack development server (Express backend + Vite HMR)
npm run dev

# 3. Run complete automated test suite (183 tests across 28 suites)
npm test

# 4. Run individual test suites
npx tsx --test tests/all-pop-creation-features.test.ts
npx tsx --test tests/user-account-session-search.test.ts
npx tsx --test tests/self-follow-prevention.test.ts
npx tsx --test tests/nearby-placement-availability.test.ts
npx tsx --test tests/user-isolated-likes.test.ts
npx tsx --test tests/cascade-deletion-integrity.test.ts

# 5. TypeScript type-safety audit
npx tsc --noEmit

# 6. Production build
npm run build
```

### Safety & Storage Preservation Invariant
- During automated test execution (`process.env.NODE_ENV === 'test'`), `cleanupUnreferencedMedia()` disk deletions are completely bypassed. Test runs will never mutate or purge live uploaded assets in `/uploads/images`.
