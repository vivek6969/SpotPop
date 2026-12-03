# SPOTPOP V1 — Project Structure

```
SpotPop/
├── index.html                  # SPA HTML shell & Razorpay/font meta
├── package.json                # Dependencies & npm scripts
├── tsconfig.json               # TypeScript config (noEmit, bundler)
├── vite.config.ts              # Vite + Tailwind + VitePWA config
├── .env.example                # Required environment variables template
├── server.ts                   # Express server, CSP/headers, /uploads, OpenGraph SSR, Vite/dist serving
├── server-db.json              # Persistent JSON database (runtime)
├── backups/                    # Rolling 7-snapshot DB backups
├── uploads/                    # Content-addressed images/ & audio/ storage
├── server/
│   ├── api.ts                  # Main REST + SSE API router
│   ├── audioService.ts         # Audio magic-byte validation, 500KB/15s cap, orphan cleanup
│   ├── database.ts             # In-memory DB, atomic save, backups, privacy & social queries
│   ├── imageService.ts         # Sharp WebP/GIF processing, SHA-256 deduplication
│   ├── migrateImages.ts        # Legacy Base64 -> content-addressed disk migration
│   ├── razorpay.ts             # Razorpay order API & HMAC-SHA256 verification
│   ├── safetyService.ts        # Server-side NSFWJS moderation (fail-closed)
│   ├── security.ts             # scrypt hashing, 256-bit tokens, TOTP MFA
│   ├── spatialIndex.ts         # Spatial hash grid (CELL_SIZE=500) & spiral placement
│   ├── storage.ts              # Storage utilities
│   └── vulgarityFilter.ts      # Server-side soft vulgarity masking
├── src/
│   ├── App.tsx                 # Root app state, SSE sync, deep-linking, lazy modals
│   ├── main.tsx                # React 19 mount + RootErrorBoundary
│   ├── index.css               # Tailwind & theme styles
│   ├── styles/icons.css        # Unified icon sizing tokens
│   ├── types/index.ts          # Shared TypeScript interfaces & PRODUCTS pricing
│   ├── services/
│   │   ├── api.ts              # CSRF-aware frontend API client
│   │   ├── imageOptimizer.ts   # Client-side HEIC/image resize & WebP compression
│   │   └── nsfwSafety.ts       # Client-side NSFWJS pre-check
│   ├── hooks/                  # useGlobalHorizontalScroll, usePWAInstall
│   ├── utils/                  # photoFilters, shapeSvg, socialLinks, stickerKeywords, vulgarityFilter, instagramUsername
│   └── components/
│       ├── audio/              # SpotAudioPlayer
│       ├── brand/              # SpotPopLogo
│       ├── canvas/             # SpotCanvas, SpotCard
│       ├── common/             # AppIcon, ConfirmModal, HorizontalScroll, MentionHashtagPopover, RootErrorBoundary
│       ├── dock/               # BottomDock
│       ├── explore/            # ExploreBar
│       ├── header/             # Header
│       ├── pwa/                # OfflineIndicator, PWAInstallButton
│       ├── reels/              # PopReelsModal, FriendsOnlyLockedCard
│       └── modals/             # CreateSpotModal, SpotDetailModal, ViralShareKitModal, AdminPanelModal,
│                               # CreatorProfileModal, UserAccountModal, FriendsModal, SearchDrawer,
│                               # ActivityDrawer, HelpReportModal, PolicyModal, and editor/* (10 tabs)
├── tests/                      # 35 automated test suites (205 tests)
└── scripts/                    # Demo seeding & verification scripts
```
