# SPOTPOP V1 — Production Readiness (`PRODUCTION_READINESS.md`)

**Date**: 2026-12-03  
**Branch**: `v1-complete-release`  
**Status**: **READY FOR STAGING / FOUNDER UAT** (Production deployment & live Razorpay keys held pending explicit founder approval)

---

## 1. Required Production Environment Variables
From `.env.example`:
- `NODE_ENV=production`
- `PORT=3000` (or platform-injected `PORT`)
- `APP_URL=https://<production-domain>`
- `ALLOWED_ORIGINS=https://<production-domain>,https://www.<production-domain>`
- `SPOTPOP_ADMIN_USERNAME`, `SPOTPOP_ADMIN_EMAIL`, `SPOTPOP_ADMIN_PASSWORD` (≥ 14 chars with upper, lower, digit, special char), `SPOTPOP_ADMIN_TOTP_SECRET` (recommended)
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (Live keys only after founder sign-off)
- `GEMINI_API_KEY` (if AI features are enabled)

## 2. Production & Compliance Checklist
- **HTTPS & Security Headers**: HSTS (`Strict-Transport-Security`), CSP, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `HttpOnly`/`Secure` cookies (`__Host-spotpop_sid`, `__Host-spotpop_admin_sid`) active when `NODE_ENV=production`.
- **Database & Backups**: `server-db.json` with rolling 7-snapshot backups in `backups/`; `uploads/` must be mounted on persistent storage in production.
- **Policies & Support**: `PolicyModal.tsx` includes Terms, Privacy, Refund, and Content Policy tabs; `HelpReportModal.tsx` and `support@spotpop.in` are available for user support. Legal counsel review of Indian DPDP Act / Consumer Protection (E-Commerce) Rules compliance is recommended before public launch.
- **Start Command**: Run `npm run build` then `NODE_ENV=production npx tsx server.ts` (note: `npm start` uses `node server.ts`, which requires a Node runtime with native TS execution or `tsx`).
