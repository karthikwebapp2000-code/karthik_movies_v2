# KARTHIK.MOVIES V2 — Stage 1

Premium cinematic React + TypeScript + Vite foundation, configured for Cloudflare Workers.

## Stage 1 scope
- Responsive cinematic design system and customer-facing discovery shell.
- Search and language filtering against explicitly labelled sample design content.
- Cloudflare Vite plugin and Workers API foundation.
- `/api/health` endpoint.
- Firebase SDK dependency and environment placeholders for later configuration.
- TypeScript build scripts and initial test setup.

**Important:** The movie titles on this foundation screen are sample design content. There is no live movie inventory, theatre database, seat availability, booking, or payment integration in Stage 1.

## Requirements
- Node.js 20.19+ or 22.12+
- npm
- Cloudflare account for deployment

## Run locally
```bash
npm install
npm run dev
```

## Verify
```bash
npm run typecheck
npm run build
npm test
```

## Cloudflare
Authenticate:
```bash
npx wrangler login
```
Deploy:
```bash
npm run deploy
```
The Cloudflare Vite plugin provides the local Worker development integration. Review `wrangler.jsonc` and Cloudflare's current dashboard settings before production deployment.

## Firebase setup (later stage)
1. Create a Firebase project.
2. Register a Web app.
3. Copy its public web configuration into `.env` using `.env.example`.
4. Enable only the authentication providers you intend to support.
5. Stage 3 will add Firestore schema, indexes, and restrictive security rules.

Firebase web config is not a service-account credential. Never commit service-account JSON, Razorpay secrets, provider tokens, or private keys.

## GitHub upload from Android
1. Download and extract this ZIP on your phone.
2. Open `github.com` and enter your private `karthik-movies-v2` repository.
3. Choose **Add file → Upload files**.
4. Upload the extracted project contents (including hidden files if your mobile file picker exposes them).
5. Commit to the `main` branch.
6. Connect the repository to Cloudflare Workers & Pages using the Workers Builds / Git integration and configure the build command `npm run build`.

If GitHub's mobile upload cannot select folders or hidden files, use GitHub's web interface in desktop mode or GitHub's supported mobile workflow. Do not upload the ZIP itself as the repository source.

## Next stage
Stage 2: movie discovery pages, reusable cards, search route, city-selection UX, routing, and accessible page states. Live data will remain explicitly unavailable until licensed provider credentials are configured.


## Stage 2\nSee [STAGE-2-FIREBASE-SETUP.md](./STAGE-2-FIREBASE-SETUP.md) for Firebase Authentication, Firestore rules, indexes, and deployment configuration.\n