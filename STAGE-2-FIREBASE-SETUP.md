# KARTHIK.MOVIES V2 — Stage 2: Firebase setup

## What this stage adds
- Firebase Web SDK initialization from Vite environment variables.
- Email/password registration and sign-in.
- Google sign-in using redirect (more reliable on mobile browsers than popups).
- Firestore data types and read services for published movies, cinemas and showtimes.
- Firestore security rules and composite indexes.
- A sign-in panel in the website header.

The movie cards on the homepage are still clearly labelled sample design content. No real movie, theatre, showtime, seat inventory or booking feed is connected yet.

## 1. Create a Firebase Web App
1. Open https://console.firebase.google.com/ and select your existing Firebase project.
2. Open Project settings (gear icon) → General.
3. Under Your apps, add a Web app if one does not already exist.
4. Copy the Firebase web configuration values. Do not paste a service-account JSON file into this repository.

## 2. Enable authentication
1. Firebase Console → Authentication → Get started.
2. Sign-in method → enable Email/Password.
3. Enable Google if you want Google sign-in.
4. In Authentication → Settings → Authorized domains, add your deployed Cloudflare Pages/Workers hostname.

## 3. Add environment variables locally
1. Copy `.env.example` to `.env.local`.
2. Replace the placeholder values with the Firebase Web App config values.
3. Never commit `.env.local`. It is ignored by `.gitignore`.

Firebase web config values are intended to be used by browser applications. Security must come from Authentication and Firestore Rules, not from hiding the web API key.

## 4. Publish Firestore rules and indexes
In Firebase Console → Firestore Database → Rules, paste the contents of `firestore.rules` and click Publish.

For indexes, use Firebase CLI from a trusted development environment:
```bash
npm install -g firebase-tools
firebase login
firebase use YOUR_FIREBASE_PROJECT_ID
firebase deploy --only firestore:rules,firestore:indexes
```
Or create the two composite indexes from `firestore.indexes.json` in the Firebase Console when Firestore provides the index link.

## 5. Configure Cloudflare production variables
In Cloudflare dashboard → your Worker/Pages project → Settings → Variables and Secrets, add each `VITE_FIREBASE_*` value used by the build. Trigger a new deployment after adding them. Do not put private server credentials in `VITE_` variables.

## 6. Verify
```bash
npm install
npm run typecheck
npm test
npm run build
```
The header should show a Sign in control once the deployment is rebuilt. If Firebase values are absent, the site remains viewable and the sign-in controls explain that Firebase is not configured.

## Data collections planned
- `cities/{cityId}`
- `movies/{movieId}`
- `cinemas/{cinemaId}`
- `screens/{screenId}`
- `showtimes/{showtimeId}`
- `users/{uid}`
- `bookings/{bookingId}`

Only admins with a Firebase custom claim `admin: true` can publish catalogue data. Do not manually add an `admin` field to a user document; custom claims must be assigned by a trusted Admin SDK environment in a later stage.

## Important limitations
- This is the Firebase/auth foundation, not a complete booking system.
- Booking creation is intentionally denied to browser clients. A trusted server endpoint will create bookings after seat-lock and payment validation are implemented.
- Do not import BookMyShow or TicketNew data without an authorised feed, API agreement or other lawful permission.
