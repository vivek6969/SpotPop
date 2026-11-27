# SpotPop: The Definitive Product, Architecture & Developer Manual (Project_Instruction)

> **SpotPop** is a permanent, living, collaborative spatial canvas where creators, friends, and communities claim perpetual digital billboard real estate. Designed with retro-modern glassmorphic ergonomics, real-time spatial virtualizers, an interactive multimedia studio, and production-grade social graphs, SpotPop fuses the nostalgia of physical corkboards and Polaroid walls with modern web speed.

---

## Table of Contents
1. [Core Product Vision & Tier Model](#1-core-product-vision--tier-model)
2. [Visual Module Walkthrough](#2-visual-module-walkthrough)
   - [2.1 The Spatial Canvas Engine](#21-the-spatial-canvas-engine)
   - [2.2 Bottom Navigation Dock](#22-bottom-navigation-dock)
   - [2.3 Pop Studio Creator & WYSIWYG Editor](#23-pop-studio-creator--wysiwyg-editor)
   - [2.4 Pop Stories: Fullscreen Vertical Feed](#24-pop-stories-fullscreen-vertical-feed)
   - [2.5 Universal Search & Real-Time Auto-Suggestions](#25-universal-search--real-time-auto-suggestions)
   - [2.6 Friends, Mutual Requests & Social Graph](#26-friends-mutual-requests--social-graph)
   - [2.7 Real-Time Canvas Live Activity Stream](#27-real-time-canvas-live-activity-stream)
   - [2.8 Advanced God-Mode Admin Dashboard](#28-advanced-god-mode-admin-dashboard)
   - [2.9 Custom Glassmorphism UI & Modal Design System](#29-custom-glassmorphism-ui--modal-design-system)
3. [System Architecture & Data Flows](#3-system-architecture--data-flows)
   - [3.1 High-Level Architecture Diagram](#31-high-level-architecture-diagram)
   - [3.2 Spatial Indexing & R-Tree Virtualizer](#32-spatial-indexing--r-tree-virtualizer)
   - [3.3 Extreme Cost-Optimized Media Pipeline](#33-extreme-cost-optimized-media-pipeline)
   - [3.4 Real-Time Live Synchronization (SSE Engine)](#34-real-time-live-synchronization-sse-engine)
4. [Data Models & Schema Specifications](#4-data-models--schema-specifications)
5. [Complete REST API Reference](#5-complete-rest-api-reference)
6. [Security, Permissions & Guest Walls](#6-security-permissions--guest-walls)
7. [Developer Runbook, Testing & Deployment](#7-developer-runbook-testing--deployment)

---

## 1. Core Product Vision & Tier Model

SpotPop divides canvas participation into two distinct, carefully calibrated product tiers:

| Feature / Dimension | 🟡 Mini Pop (₹29 / $0.35) | 🟣 Big Pop (₹99 / $1.19) |
| :--- | :--- | :--- |
| **Geometry** | 170 × 170 px (1:1 Square) | 170 × 210 px (Polaroid / Portrait) |
| **Visual Archetypes** | Sticky Note, Neon Card, Stamp | Classic Polaroid, Frameless Art, Poster, Minimal |
| **Photo Uploads** | ❌ Strictly Prohibited | ✅ Full Camera, HEIC, Animated GIF, WebP |
| **Drawing Engine** | ✅ Neon pen, Graffiti spray, Calligraphy, Watercolor | ✅ Full drawing canvas overlay |
| **Voice / Audio Notes**| ❌ None | ✅ Up to 15s / 500 KB voice recording / sound clip |
| **Sticker Quota** | Max 12 stickers | Max 24 stickers |
| **Typography & Styling**| 20+ Curated Fonts, Alignment, Opacity | 20+ Fonts, 3D Extrusion, Neon Glow, Curved Arcs |
| **Photo Adjustments** | Card color & paper tint | Full HSL channels, Exposure, Vignette, Retouch |
| **Target Use Case** | Quick shoutouts, doodles, quotes, notes | High-impact photography, memories, artwork |

---

## 2. Visual Module Walkthrough

### 2.1 The Spatial Canvas Engine
The core of SpotPop is an infinite, pannable, zoomable 2D plane rendering thousands of user-created spots. Cards feature realistic drop shadows, adhesive tape strips, push pins, and micro-rotations ($-4^\circ$ to $+4^\circ$) replicating physical sticky notes and Polaroid photos pinned to a global board.

![Spatial Canvas Polaroid and Sticky Cards](./docs/images/canvas_polaroid_cards.jpg)

- **Gesture Physics**: Smooth inertial panning, touch pinch-to-zoom (0.25× to 2.5×), mouse wheel scaling, and coordinate centering.
- **Card Resiliency**: Dual-layer SVG fallback handles missing assets seamlessly with zero broken image icons.

---

### 2.2 Bottom Navigation Dock
Positioned floating at the bottom with a 6-item symmetrical glassmorphic pill:

![Bottom Navigation Dock](./docs/images/bottom_dock.png)

1. **🏠 Home**: Resets canvas viewport, clears open modals, and focuses smoothly on default coordinates $(0, 0)$.
2. **🎬 Stories**: Launches the fullscreen vertical TikTok/Reels-style media feed.
3. **➕ Add Spot**: Vibrant pink center button launching the Pop Studio Creation Wizard.
4. **👥 Friends**: Opens the Friends & Connections hub displaying mutual followers and friend requests.
5. **🔍 Search**: Opens the universal search drawer for spot titles, creators, tags, and world locations.
6. **👤 My Account**: Opens user profile, owned spots, account settings, or authentication drawer.

---

### 2.3 Pop Studio Creator & WYSIWYG Editor
A desktop and mobile-responsive creation suite providing 100% pixel-parity between drafting and final canvas cards.

![Pop Studio Editor & Drawing Engine](./docs/images/studio_editor_drawing.png)

- **Tier Switcher**: Toggle between Mini Pop (₹29) and Big Pop (₹99) with real-time price calculation and tier-isolated undo/redo stacks.
- **Freehand Neon Drawing**: Smooth touch and stylus drawing with 9 distinct brush styles (Neon Glow, Calligraphy chisel, Graffiti spray, Watercolor, Gel pen, Highlighter, Eraser).
- **Sticker Catalog**: 500+ categorized vector stickers with semantic search and English plural stemming.
- **Adhesive Frame Accents**: Realistic washi tape, metallic push pins, scotch tape, masking tape, and photo corners.
- **Backgrounds**: Curated pastel notes, retro stationery, holographic textures, dark mode grids, and custom hex pickers.

---

### 2.4 Pop Stories: Fullscreen Vertical Feed
An engaging discovery feed designed for rapid browsing of all published canvas pops in full-screen vertical swipe format.

![Pop Stories Feed](./docs/images/pop_stories_feed.png)

- **Auto-Playing Audio**: Embedded voice clips and sound effects start playback automatically when scrolling into view.
- **Double-Tap Hearts**: Double-tapping the card generates floating confetti heart bursts and persists likes to the backend.
- **Quick Reactions**: Tap emojis (🔥, ❤️, 👏, 😂, 🚀, 💯) for instant interaction.
- **Interactive Comment Drawer**: Sliding drawer to read and post threaded replies in real-time.

---

### 2.5 Universal Search & Real-Time Auto-Suggestions
Context-aware token suggester active across search bars, caption inputs, and comment boxes.

![Universal Auto Suggestions](./docs/images/auto_suggestions_tagging.png)

- **`@` Mentions**: Autocompletes registered creator usernames with avatars and spot counts.
- **`#` Hashtags**: Dynamically suggests canvas-trending hashtags with real-time frequency counters.
- **📍 Locations**: Suggests global cities (Mumbai, New York, Tokyo, London, Paris) and canvas clusters.

---

### 2.6 Friends, Mutual Requests & Social Graph
SpotPop features a granular privacy and visibility model matching modern social network standards.

![Friends & Following Modal](./docs/images/social_following_modal.png)

- **Visibility Modes**:
  1. `public`: Visible to all visitors worldwide.
  2. `friends_only`: Content is locked with a padlock badge. Only mutual followers or approved friends can view.
  3. `private`: Visible exclusively to the spot author.
- **Follow Requests**: When private creators receive follows, requests remain pending until accepted or declined.

---

### 2.7 Real-Time Canvas Live Activity Stream
A floating activity panel powered by Server-Sent Events (SSE).

![Live Activity Stream](./docs/images/live_activity_stream.png)

- Notifies users in real-time of new spot claims, friend requests, likes, comments, and follower updates.
- Clicking "Fly $\rightarrow$" animates the camera directly to the relevant spot coordinates.

---

### 2.8 Advanced God-Mode Admin Dashboard
A comprehensive administrative operations center for platform oversight.

![Admin Dashboard - Users Management](./docs/images/admin_dashboard_users.png)

![Admin Dashboard - Spots & Canvas](./docs/images/admin_dashboard_spots.png)

- **Metrics Overview**: Live counters for Total Spots, Total Users, Platform Revenue, Orders, Comments, and Rolling Backups.
- **User Management**: Search, filter by role (Admin vs User) and privacy, edit profiles, promote roles, or delete users.
- **Cascade Deletion**: Deleting an account autonomously purges all owned spots, comments, likes, and disk media without leaving orphans.
- **Canvas Moderation**: Inspect any spot, approve or hide flagged posts, edit coordinates, or trigger a full canvas wipe.
- **Storage & Backups**: Inspect content-addressed object storage deduplication savings and restore database snapshots.

---

### 2.9 Custom Glassmorphism UI & Modal Design System
SpotPop strictly avoids default browser popups (`alert`, `confirm`). All prompts utilize custom glassmorphic modals with backdrop blur, warning icons, and cancel/confirm buttons.

![Custom Confirmation Modal](./docs/images/custom_confirmation_modal.png)

---

## 3. System Architecture & Data Flows

### 3.1 High-Level Architecture Diagram

```mermaid
flowchart TD
    Client["Client Browser (React 19 + Vite)"]
    ViteMiddleware["Vite Dev / Static Asset Server"]
    ExpressRouter["Express 4 REST API Router (/api)"]
    AuthGuard["Authentication & RBAC Middleware"]
    
    subgraph Services["Core Backend Services"]
        DB["Database Engine (server-db.json)"]
        SpatialIndex["Spatial Virtualizer (R-Tree / Bounding Box)"]
        ImageService["Cost-Optimized Image Pipeline"]
        AudioService["Audio Storage & Duration Guard"]
        SSEService["Real-Time SSE Event Broadcaster"]
        SafetyService["NSFW & Content Moderation Classifier"]
    end
    
    subgraph Storage["Persistent Storage Layer"]
        DBFile[("server-db.json (Atomic File)")]
        Backups[("Hourly Rolling Snapshots (/backups)")]
        DiskUploads[("Content-Addressed Media (/uploads)")]
    end

    Client -->|"HTTP Requests & Static Assets"| ExpressRouter
    ExpressRouter --> AuthGuard
    AuthGuard --> DB
    AuthGuard --> ImageService
    AuthGuard --> AudioService
    
    DB --> SpatialIndex
    DB --> DBFile
    DB --> Backups
    
    ImageService --> SafetyService
    ImageService --> DiskUploads
    
    DB -->|"State Change Events"| SSEService
    SSEService -->|"Server-Sent Events (SSE)"| Client
```

---

### 3.2 Spatial Indexing & R-Tree Virtualizer
- Rather than dispatching thousands of spots to the client DOM, the server spatial index indexes spots by coordinates $(x, y, w, h)$.
- Clients transmit their active viewport bounding box: `GET /api/spots/viewport?minX=...&minY=...&maxX=...&maxY=...`.
- Spots outside the viewport are culled before transmission, guaranteeing 60fps frame rates even with tens of thousands of claimed spots.

---

### 3.3 Extreme Cost-Optimized Media Pipeline
1. **Client-Side Pre-processing**:
   - High-megapixel camera photos (48MP+) are downscaled in-memory to 1200px max dimensions.
   - Apple HEIC/HEIF files are converted to standard JPEG via `heic2any` before network transmission.
   - In-browser TensorFlow `nsfwjs` classifier scans images for inappropriate content before uploading.
2. **Server-Side Deduplication & WebP Compression**:
   - Media bytes are hashed via SHA-256 (`substring(0, 16)`).
   - If an identical photo was previously uploaded, the system increments `refCount` and reuses existing assets, avoiding duplicate disk storage.
   - Non-GIF images are compressed to multi-resolution WebP (Thumb ~10KB, Preview ~40KB).
   - Animated GIFs preserve 100% of frames, timing, and transparency.

---

### 3.4 Real-Time Live Synchronization (SSE Engine)
- Connection endpoint: `GET /api/live/stream`.
- Real-time broadcasts for:
  - `spot_created`: Prepends new spots to active canvases without page reload.
  - `spot_updated`: Updates likes, comments, and coordinates dynamically.
  - `spot_deleted`: Removes spots from all live viewports instantly.
  - `user_follow_updated`: Delivers instant notification pills for follow requests.

---

## 4. Data Models & Schema Specifications

### Spot Schema
```typescript
interface Spot {
  id: string;                      // e.g. "sp_1795693477264_9zzq"
  ownerId?: string;                // User account ID
  creatorName: string;             // Display name or @username
  slug: string;                    // URL friendly slug
  tier: 'mini_pop' | 'big_pop';    // Product tier
  x: number;                       // Canvas coordinate X
  y: number;                       // Canvas coordinate Y
  width: number;                   // Card width (170)
  height: number;                  // Card height (170 or 210)
  rotation: number;                // Micro-rotation (-4 to +4 deg)
  shape: SpotShape;                // "sticky" | "polaroid" | "frameless" | "poster"
  background: string;              // Hex or gradient
  content: SpotContent;            // Nested artwork, text, stickers, photo
  createdAt: string;               // ISO 8601 string
  status: 'published' | 'hidden';  // Moderation visibility
  visibility: 'public' | 'friends_only' | 'private';
  likesCount?: number;             // Total like engagements
  viewsCount: number;              // Impression counter
  orderId?: string;                // Payment tracking reference
}
```

### User Schema
```typescript
interface User {
  id: string;                      // e.g. "usr_1795693308038_edq8"
  username: string;                // Instagram format (3-30 chars, lowercase)
  displayName: string;             // Friendly display name
  email: string;                   // Contact email
  role: 'admin' | 'user';          // Access control
  isPrivate?: boolean;             // Private account approval required
  avatarUrl?: string;              // Profile picture or DiceBear SVG
  bio?: string;                    // Creator biography
  ownedSpotIds: string[];          // List of claimed spot IDs
  createdAt: string;               // ISO 8601
}
```

---

## 5. Complete REST API Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| **GET** | `/api/health` | Public | Server uptime, memory, and spot counter |
| **GET** | `/api/spots` | Public | Retrieve all published spots (with privacy filter) |
| **GET** | `/api/spots/viewport`| Public | Viewport bounding-box spatial query |
| **GET** | `/api/spots/:id` | Public | Fetch individual spot details |
| **POST**| `/api/spots` | Auth Required | Claim and publish a new spot |
| **PATCH**| `/api/spots/:id`| Owner / Admin | Update spot content or coordinates |
| **DELETE**| `/api/spots/:id`| Owner / Admin| Delete spot (triggers media purge) |
| **POST**| `/api/upload` | Public / Auth | Content-addressed image compression |
| **POST**| `/api/upload-audio`| Public / Auth | Upload Big Pop audio clip (max 15s) |
| **POST**| `/api/users/:username/follow` | Auth Required | Follow, request, or unfollow creator |
| **POST**| `/api/spots/:id/comments` | Auth Required | Post a threaded comment on a spot |
| **POST**| `/api/spots/:id/like` | Public / Auth | Toggle like counter on spot |
| **GET** | `/api/admin/metrics` | Admin Only | Administrative system telemetry |
| **POST**| `/api/admin/users` | Admin Only | Create user with explicit role |
| **DELETE**| `/api/admin/users/:id` | Admin Only | Cascade delete user and all assets |

---

## 6. Security, Permissions & Guest Walls

SpotPop enforces strict boundaries preventing unauthenticated tampering:

1. **Guest Walls**:
   - Guests can freely browse the spatial canvas, explore public spots, listen to audio notes, and view profiles.
   - Any state-mutating operation (**Follow**, **Unfollow**, **Post Comment**, **Claim Spot**, **Like**) requires authentication. If clicked by an anonymous visitor, the app immediately intercepts the event and surfaces the Login/Sign-up drawer.
2. **Server-Side Auth Enforcement**:
   - `/api/users/:username/follow` and `/api/spots/:id/comments` reject unauthenticated requests with `401 Unauthorized`.
   - The database follow engine verifies that the follower exists in the user registry, preventing surrogate or phantom guest follow records.
3. **Admin Role-Based Access Control (RBAC)**:
   - Administrative endpoints (`/api/admin/*`) require an active session token tied to an account with `role: "admin"`. Non-admin sessions are rejected with `403 Forbidden`.

---

## 7. Developer Runbook, Testing & Deployment

### Quickstart Commands
```bash
# 1. Install dependencies
npm install

# 2. Launch Development Server (Express + Vite HMR)
npm run dev

# 3. Execute Automated Test Suite (126 Unit & Integration Tests)
npx tsx --test tests/*.test.ts

# 4. TypeScript Type Compliance Verification
npx tsc --noEmit

# 5. Production Build
npm run build
```

### Safety & Storage Preservation Invariant
- During automated test execution (`process.env.NODE_ENV === 'test'`), `cleanupUnreferencedMedia()` disk deletions are completely bypassed. Test runs will never mutate or purge live uploaded assets in `/uploads/images`.
