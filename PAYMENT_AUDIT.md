# SPOTPOP V1 — Payment System Audit (`PAYMENT_AUDIT.md`)

**Date**: 2026-12-03  
**Gateway**: Razorpay REST API (`/v1/orders`) + Checkout + Webhooks  
**Branch**: `v1-complete-release`

---

## 1. Payment Lifecycle Verified
1. **Server-Side Pricing (`server/razorpay.ts`, `src/types/index.ts`)**: `PRODUCTS['mini_pop']` (₹29 / 2900 paise) and `PRODUCTS['big_pop']` (₹99 / 9900 paise) are enforced server-side. Client cannot override price or currency (`INR`).
2. **Order Creation (`POST /api/orders/create`)**: Requires authenticated user (`401`), validates `spotDraft.content` media/layer/audio URLs via `isSafeMediaUrl`, creates Razorpay order, persists `pending` order bound to `userId` and `razorpayOrderId`.
3. **Payment Verification (`POST /api/orders/verify`)**: Requires authenticated user (`401`), enforces `order.userId === authUser.id` (`403`) and `order.razorpayOrderId === razorpayOrderId` (`400`), verifies HMAC-SHA256 signature via `crypto.timingSafeEqual`, rejects `refunded` orders (`409`), prevents cross-order `razorpayPaymentId` replay (`409`), and is idempotent on `paid` orders.
4. **Webhook Reconciliation (`POST /api/webhooks/razorpay`)**:
   - Strictly requires `Buffer.isBuffer(req.rawBody)` and verifies `x-razorpay-signature` via `crypto.timingSafeEqual`.
   - Deduplicates `x-razorpay-event-id`.
   - On `payment.captured` / `order.paid`: validates `amount === expectedPaise`, `currency === 'INR'`, `status === 'captured'`, and payment ID uniqueness before finalizing.
   - On `payment.failed`: transitions `pending` order to `failed`.
   - On `refund.created` / `refund.processed`: marks order `refunded`, hides allocated spot, and broadcasts `spot_deleted`.

## 2. Test Mode & Live Mode Safety
- `testPaymentMode` is forced `false` in production (`NODE_ENV === 'production'`) in `server/database.ts`.
- All automated tests use Razorpay test mode / HMAC simulation without executing real payments.
