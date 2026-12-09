# Tinir

Tinir is an accommodation finder for UPV students and property owners. The client uses Expo, React Native, TypeScript, and Expo Router, with a local Supabase backend.
Made by GitUpAndGo

## Requirements

- Git, Node.js 22.13 or later within the 22.x release line, and npm.
- Docker with the daemon running. `npm ci` installs the project's Supabase CLI.
- A browser for web, or an SDK 58-compatible Expo Go installation or native development build for Android. Install Android Studio and the Android SDK for a local emulator or native build.

## Local setup

### 1. Install dependencies

Clone Tinir if you don’t have it yet. In an existing checkout, run `npm ci` from the repository root.

```bash
git clone https://github.com/cmsc128-GitUpAndGo/Tinir.git
cd Tinir
npm ci
```

### 2. Start Supabase

Run these from the repository root. The first start downloads Docker images, applies migrations, and seeds the amenities catalog.

```bash
docker info
npm run backend:start
test -f .env.local || npm run backend:env
```

`backend:start` prepares the bundled dependencies and ImageMagick WASM for the photo service. `backend:env` creates the ignored `.env.local` file with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. If it already exists, check that its URL and key belong to your local Tinir stack. Use the device-specific URL in step 3 and keep service-role keys and database passwords out of `EXPO_PUBLIC_*` variables.

| Service | Address or status | Purpose |
|---|---|---|
| Supabase gateway | `http://127.0.0.1:54621` | Auth, REST/RPC, Storage, and Edge Functions |
| PostgreSQL | `127.0.0.1:54622` | Database and migrations |
| Mailpit | `http://127.0.0.1:54624` | Captured signup and verification emails |
| Edge Runtime | Through the Supabase gateway | Photo uploads, image processing, and signed photo URLs |
| Supabase Studio | Port `54623`, disabled by default | Optional database UI |

Check that Auth responds and the Edge Runtime is running:

```bash
curl --max-time 5 -fsS http://127.0.0.1:54621/auth/v1/health
docker ps --filter name=supabase_edge_runtime_tinir
```

### 3. Launch Expo

Start with web to test signup in a browser. Run `npm run web`, keep the terminal open, and open [Tinir on localhost](http://127.0.0.1:8081). Use port `8081` for web verification. Local Auth allows both `localhost:8081` and `127.0.0.1:8081` callback origins.

| Target | `EXPO_PUBLIC_SUPABASE_URL` in `.env.local` | Launch |
|---|---|---|
| Web on this computer | `http://127.0.0.1:54621` | `npm run web` |
| Android Studio emulator | `http://10.0.2.2:54621` | Start the emulator, then run `npm run android`. |
| Android phone on the same Wi-Fi | `http://<computer-LAN-IP>:54621` | Run `npm start` and scan the QR code with Expo Go. |
| Android phone over USB | `http://127.0.0.1:54621` | Enable USB debugging and follow the commands below. |

Restart Expo after changing `.env.local`. Restore the loopback URL when switching back to web. If you use Expo's tunnel, your device still needs a reachable Supabase URL.

For USB with Expo Go, install Android platform-tools and check that `adb devices` lists your phone as `device`. Press `a` once Expo starts.

```bash
adb devices
adb reverse tcp:8081 tcp:8081
adb reverse tcp:54621 tcp:54621
npm start -- --localhost --go
```

Reapply the USB forwarding after reconnecting. To test the native `tinir://auth/callback` link, use a native development build with Tinir’s scheme. With the Android toolchain configured, `npx expo run:android` builds and launches it locally. Open the verification link on the device that registered and make sure that device can reach the Supabase URL in the email. [Expo linking guide](https://docs.expo.dev/linking/into-your-app/) · [Local app development](https://docs.expo.dev/guides/local-app-development/)

### 4. Try the app

- **Browse demo listings.** Run `npm run backend:seed-demo` to add fictional listings with cover photos through the media function. The script skips existing demo data.
- **Verify a test account.** Register on the web app, open [Mailpit](http://127.0.0.1:54624), and follow the email link in the same browser that started signup.
- **Test campus distance and semester reminders.** Follow the [reference data setup](docs/BACKEND.md#configure-campus-and-semester-reference-data) to add a confirmed campus point and semester dates.

## Update and troubleshoot

After pulling changes, run `npm ci` if the lockfile changed. With local Supabase running, apply pending migrations and regenerate client types when the database interface changes.

```bash
npx supabase migration up --local
npm run backend:types
```

Stop Expo with `Ctrl+C` and stop Supabase with `npm run backend:stop`. Stopping preserves local data. `npm run backend:reset` recreates the local database and removes local accounts.

- **Auth or Mailpit is unreachable.** Check Docker and ports `54621` and `54624`. If the containers are healthy and both ports time out, check whether a VPN is blocking Docker’s local network.
- **Missing photos or a 503 on upload.** Run `docker ps -a --filter name=supabase_edge_runtime_tinir`. If the runtime has exited, run `npm run backend:stop` and `npm run backend:start` to regenerate the media assets and restart it. [Photo upload troubleshooting](docs/BACKEND.md#troubleshooting-photo-uploads)
- **Metro serves stale output.** Restart with `npx expo start --clear`.

## Development tools

| Task | Command or guide |
|---|---|
| Lint, typecheck, and run unit tests | `npm run lint`, `npm run typecheck`, `npm test` |
| Run pgTAP and backend integration tests with local Supabase running | `npm run test:db`, `npm run test:backend` |
| Diagnose Expo dependencies or install an SDK-compatible package | `npx expo-doctor`, `npx expo install <package-name>` |
| Serve the media function separately during Edge development | `npm run backend:functions` |
| Back up local data or check a restore | `npm run backend:backup`, `npm run backend:restore-check`. See [backup scope and scheduling](docs/BACKEND.md#backup-and-recovery). |
| Work alongside other local Supabase projects | [Container management](docs/BACKEND.md#coexisting-with-the-other-local-projects) |

Local setup uses Docker and Mailpit. For a release, see [hosted Supabase setup](docs/BACKEND.md#link-a-hosted-project-later) for HTTPS, SMTP, and Auth redirects.

## Release builds

- **Web** uses `vercel.json` to export and serve the Expo app. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the Vercel Production environment before building.
- **Android** uses the `production` profile in `eas.json` to build an installable APK with the hosted Supabase URL and publishable key. Link the checkout to the team's Expo project, then run `npx eas-cli@latest build --platform android --profile production`.

## Project layout

```text
src/app/          Screens and navigation layouts
src/components/   Shared UI components
src/hooks/        Shared hooks
src/constants/    Theme constants
assets/           Images and app icons
supabase/         Local config, migrations, database tests, and Edge Functions
scripts/backend/  Setup, demo data, and maintenance tools
docs/             Product and technical documents
app.json          Expo app configuration
```

Product documents: [PRD](docs/PRD.md), [TRD](docs/TRD.md), and [Requirements](docs/REQUIREMENTS.md).

For more setup details, see the [Expo development guide](https://docs.expo.dev/get-started/start-developing/) and [SDK 58 reference](https://docs.expo.dev/versions/v58.0.0/).
