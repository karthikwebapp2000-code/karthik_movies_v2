# KARTHIK.MOVIES V2 — Backup, Security & Android APK Runbook

## 1. Building & Downloading Your Android APK (Using Only Your Phone)
1. In GitHub, open **`karthik-movies-v2`** → **Settings** → **Secrets and variables** → **Actions**.
2. Add your 6 `VITE_FIREBASE_*` secrets (plus `VITE_API_BASE_URL` if using a custom Worker domain).
3. Tap the **Actions** tab → select **Build Android APK** → tap **Run workflow**.
4. Once green (~3–5 minutes), scroll down to **Artifacts** and tap **karthik-movies-debug-apk** to download `app-debug.apk` directly to your Android phone.

## 2. Database Backup & Recovery Plan
- **Cloudflare D1 (Time Travel):** D1 supports point-in-time recovery (`wrangler d1 time-travel restore karthik_movies_db --timestamp=...`). Also export monthly SQL snapshots via Cloudflare Dashboard → D1 → **Export**.
- **Firebase Firestore:** Enable scheduled automated exports in Google Cloud Console → Firestore → **Import/Export** to a Cloud Storage bucket.

## 3. Production Security Checklist
- [ ] `ALLOWED_ORIGINS` in `wrangler.jsonc` / Cloudflare Variables lists only your real Pages domain (remove `localhost` for strict production).
- [ ] `FIREBASE_PROJECT_ID` is set on the Cloudflare Worker so `verifyFirebaseIdToken` rejects forged tokens.
- [ ] `firestore.rules` is published in Firebase Console and blocks normal users from writing `role` or `admin`.
- [ ] Cloudflare WAF / Rate Limiting rule enabled on `/api/v1/admin/*` and `/api/v1/bookings/*`.
- [ ] Authorized ticketing & payment provider credentials configured and tested before enabling live bookings.
