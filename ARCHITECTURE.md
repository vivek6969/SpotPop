# SPOTPOP — Architectural Specifications & System Design (ARCHITECTURE.md)

**Document Version**: 2.1.0  
**Last Updated**: 2026-11-27  
**Lead Architect**: CTO & Chief Architect  

---

## 1. System Overview

SpotPop is a permanent, living collaborative spatial canvas where users claim digital billboard real estate. It features retro-modern glassmorphic ergonomics, an infinite 2D canvas, Level-of-Detail (LOD) virtualization, WYSIWYG creator studio, vertical Pop Stories feed, and real-time Server-Sent Events (SSE) synchronization.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER (React 19)                         │
├────────────────────────────────────────────────────────────────────────┤
│  RootErrorBoundary (Glassmorphic Crash Resilience)                     │
│  SpotCanvas (Infinite 2D Planar Canvas, Multi-touch, LOD Virtualizer)   │
│  Floating BottomDock (Home, Stories, Add Pop, Friends, Search, User)   │
│  Dynamic Lazy Modals (React.lazy + Suspense):                          │
│    • CreateSpotModal (Pop Studio WYSIWYG, Neon Drawing, Stickers)      │
│    • PopReelsModal (Vertical Stories 9:16 Feed, Voice Notes, Confetti) │
│    • SpotDetailModal (Adjacent Social Claiming, Comments, Reactions)    │
│    • FriendsModal, SearchDrawer, AdminPanelModal, UserAccountModal     │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP / REST & SSE (/api/spots/live)
┌───────────────────────────────────▼────────────────────────────────────┐
│                    APPLICATION SERVER (Node.js / Express)              │
├────────────────────────────────────────────────────────────────────────┤
│  Middleware Layer:                                                     │
│    • Crawler Interception SSR (OpenGraph & Twitter Card Dynamic HTML)   │
│    • Cryptographic Auth Session Validation (256-bit crypto.randomBytes) │
│    • Upload Path Traversal Guards (Hex-Hash & Whitelist Basenames)     │
│  Service Engines:                                                      │
│    • ImageService (Sharp 800x1000 WebP @ 85%, SHA-256 Deduplication)   │
│    • AudioService (WebM/MP3/M4A 500KB cap, 15.0s max, orphan cleanup)  │
│    • SSEService (Real-time live board mutation streams)                │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Async Debounced Serialization
┌───────────────────────────────────▼────────────────────────────────────┐
│                    PERSISTENCE LAYER (Database)                        │
├────────────────────────────────────────────────────────────────────────┤
│  In-Memory Document Store (server-db.json with debounced disk flush)   │
│  Spatial Hash Grid Index (CELL_SIZE = 500, O(1) collision & culling)   │
│  Atomic Serialization with copyFileSync Fallback (Windows Resilient)   │
│  Rolling 7-Snapshot Backups (backups/server-db-*.json)                 │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Key Architectural Invariants

1. **Security & Identification**:
   - Session tokens generated via `crypto.randomBytes(32).toString('hex')` (68 chars total) with 30-day TTL.
   - Account password adoption on unhashed accounts strictly prohibited (returns HTTP 401).
   - Spot ownership is immutable and strictly bounded to `spot.ownerId === user.id`. Name-based or substring ownership assignment is strictly forbidden.
   - File serving strictly guards against directory traversal (`..`) using regex `/^[a-f0-9]{12,64}$/i` and path basenames.

2. **Persistence & Concurrency**:
   - High-frequency write events (`viewsCount`, `sharesCount`) use `db.saveDebounced(2500)` to prevent disk thrashing and event-loop starvation.
   - Windows `EPERM` / `EBUSY` file locking errors are mitigated via atomic temp-file replace with fallback `copyFileSync`.
   - Test mode (`db.enableInMemoryTestMode()`) isolates all test mutations in RAM, ensuring zero corruption of `server-db.json`.

3. **Frontend Bundle & PWA Performance**:
   - All 11 modal and drawer components are asynchronously loaded via `React.lazy()` and `<Suspense fallback={null}>`.
   - Main entry point is capped at $<390\text{ kB}$ ($<110\text{ kB}$ gzip).
   - PWA precache payload is maintained at $\sim 1.0\text{ MB}$ (budget $<2.0\text{ MB}$) by excluding heavy ML shards.
   - Top-level `RootErrorBoundary` prevents white-screen/black-screen crashes.

4. **Virality & Social OpenGraph SSR**:
   - Incoming requests from social crawler User-Agents (`WhatsApp`, `Twitterbot`, `facebookexternalhit`, `TelegramBot`, `Slackbot`, `Discordbot`) receive dynamic SSR HTML with absolute URLs and escaped OpenGraph tags.
