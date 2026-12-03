# SPOTPOP V1 — Release Notes (`RELEASE_NOTES.md`)

**Version**: V1.0.0-rc1 (`v1-complete-release`)  
**Date**: 2026-12-03

## Key Improvements in This Release
- **Security Hardening**: Stripped `totpSecret` from sanitized user responses; enforced strict `ownerId` ownership on private spots; prevented pending follow requests from leaking private activity; added rate limiters on orders and social mutations; added per-IP SSE connection caps; enforced `path.sep` upload path guards; sanitized animated GIFs via Sharp + multi-frame NSFW inspection.
- **Payment Integrity**: Added `isSafeMediaUrl` validation on `POST /api/orders/create` and `finalizePaidOrder`; enforced `amount`/`currency`/`status` validation, `x-razorpay-event-id` deduplication, `payment.failed`, and `refund.processed` spot revocation in `/api/webhooks/razorpay`; blocked refunded order re-verification (`409`).
- **Product & UI/UX Polish**: Fixed `RetouchTab` hair tint filter mapping and `Auto Glow` clamping; rendered live SSE follow notification toasts in `App.tsx`; added initial canvas loading/error retry states, Stories empty state, and Explore retry state; fixed `ViralShareKitModal` hooks order and 360px footer layout; fixed `PWAInstallButton` iOS guide in `card` variant.
- **Performance & Reliability**: Cut PWA precache from 2,533.76 KiB to 1,148.11 KiB; parallelized startup session/canvas fetch; added immutable caching on `/assets/*`; added JSON 404 for unknown `/api/*` routes; closed `ImageBitmap` after image resize.
