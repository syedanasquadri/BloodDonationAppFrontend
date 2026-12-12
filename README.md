# DUA – Blood Donor Connect (Mobile App)

DUA (Digital Unity for All) is a free Android app that helps people who urgently need blood find nearby donors of a compatible blood group. It is a community service by **ILM Foundation**.

This repository is the **React Native / Expo frontend**. The backend (Node.js, Express, Prisma, PostgreSQL, Socket.IO) lives in a separate repository.

## Download

DUA is not on the Play Store yet. Install the latest APK directly:

**[Download DUA.apk](https://github.com/syedanasquadri/BloodDonationAppFrontend/releases/latest/download/DUA.apk)**

Android will warn that the file comes from outside the Play Store. Allow installs from this source and continue. The app shows an "Update available" message when a newer version is published.

## Screenshots

| Sign in | Profile setup | Home | Find Blood |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/01-login.jpg" width="200"> | <img src="docs/screenshots/02-complete-profile.jpg" width="200"> | <img src="docs/screenshots/03-home.jpg" width="200"> | <img src="docs/screenshots/04-find-blood.jpg" width="200"> |

| Nearby donors | Emergency request | Finding a donor | Donor accepted |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/05-donors.jpg" width="200"> | <img src="docs/screenshots/06-emergency-request.jpg" width="200"> | <img src="docs/screenshots/07-finding-donor.jpg" width="200"> | <img src="docs/screenshots/08-my-requests.jpg" width="200"> |

| Received request | Request accepted | My Profile | Notifications |
|:---:|:---:|:---:|:---:|
| <img src="docs/screenshots/09-received-request.jpg" width="200"> | <img src="docs/screenshots/10-request-accepted.jpg" width="200"> | <img src="docs/screenshots/11-profile.jpg" width="200"> | <img src="docs/screenshots/12-notifications.jpg" width="200"> |

## How it works

**When you need blood**

1. Pick the patient's blood group and confirm the location (your profile location, or your current GPS location).
2. See nearby donors, nearest first. "Exact Match" donors have the same group; the list also includes other groups that can safely give to this one (for example, an A+ patient also sees A−, O+ and O− donors).
3. Ask one donor directly, or send an **emergency request**: choose the urgency (Critical, Within 24h, Scheduled), pick the hospital from a nearby-hospital autocomplete, and alert the 10 nearest matching donors at once.
4. If nobody accepts, DUA alerts 10 more donors every 5 minutes, a little further out each time. A live radar screen shows donors alerted and the search radius.
5. When a donor accepts, their phone number appears with one-tap **Call** and **WhatsApp** buttons. Later the app asks "Did you get the blood you needed?" so it can stop alerting others.

**When someone needs your blood**

- Donors only get alerts for their own blood group, from people nearby, and choose to accept or reject.
- After accepting, the donor sees the requester's number. After donating, they tap "I gave blood" and get a 3-month rest with no new requests.

**Safety**

- Phone numbers are shared only after a request is accepted, and only with that person.
- Anyone can report a fake request or a request for money; accounts are paused after reports from several people.
- Requests close on their own after 2 days, and each user can have one active emergency request at a time.

## Features

- Google sign-in with a one-minute profile setup (name, mobile number, blood group, availability)
- Blood-group compatibility matching and distance-based donor search
- Emergency broadcast in expanding waves, with live status over Socket.IO
- Push notifications (Expo Notifications), an in-app notification centre, and notification preferences
- Sent and received request tracking, outcome check-ins and reporting
- Profile: availability switch, edit details, last donation date, location, account deletion
- In-app update prompt for new APK releases

## Tech stack

| Area | Tools |
|---|---|
| App | React Native, Expo (SDK 57), Expo Router (file-based routing), TypeScript |
| UI | NativeWind (Tailwind CSS), Reanimated |
| Data | TanStack Query, Axios |
| Real-time | Socket.IO client |
| Auth | Google Sign-In, access/refresh tokens stored in Expo SecureStore |
| Device | Expo Location, Expo Notifications |
| Monitoring | Sentry |
| Builds | EAS Build (Android APK) |

## Engineering notes

- **Token refresh with session safety**: the Axios client refreshes expired access tokens automatically. A small session coordinator tracks a "session generation", so requests that started before a logout or a failed refresh can't write stale tokens back after the user has signed out.
- **Location handling**: uses a recent cached GPS position when available, falls back to a fresh reading with a timeout, and works without location if permission is denied.
- **Single socket per session**: the socket connects after login, is replaced (not duplicated) on reconnect, and disconnects on logout.

## Project structure

```
src/
  app/          Screens (Expo Router), including (auth) login and profile setup
  api/          API client and endpoint functions (auth, donors, requests, notifications, users)
  components/   UI components (donor cards, request sheets, broadcast radar, etc.)
  context/      Auth, notifications/socket, and session coordination
  hooks/        Custom hooks (broadcasts, location search, update prompt, theme)
  lib/          Location, push notifications, hospitals lookup, token storage, Sentry
  constants/    Blood groups and donor compatibility table
  styles/       Shared colours, spacing and typography
test/           Unit tests for the session coordinator
```

## Getting started

### Prerequisites

- Node.js 20+
- An Android emulator or device
- The DUA backend running locally or deployed

### Setup

```bash
git clone https://github.com/syedanasquadri/BloodDonationAppFrontend.git
cd BloodDonationAppFrontend
npm install
cp .env.example .env
```

Fill in `.env`:

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_API_URL` | Backend URL (`http://10.0.2.2:3000` reaches localhost from the Android emulator) |
| `EXPO_PUBLIC_PROJECT_ID` | EAS project ID, used for push notifications |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Google OAuth web client ID for sign-in |
| `EXPO_PUBLIC_SENTRY_DSN` | Sentry DSN (optional) |

### Run

Google Sign-In and push notifications need native code, so the app runs as a **development build**, not in Expo Go:

```bash
npx expo run:android
# or build a dev APK with EAS
eas build --profile development --platform android
```

Then start the dev server:

```bash
npx expo start
```

### Lint

```bash
npm run lint
```

## Builds

Android builds are made with EAS. The `development` profile produces an installable APK; `production` auto-increments the version code.

```bash
eas build --profile production --platform android
```
