# Tinir backend development

Tinir uses the existing Expo client with Supabase Auth, PostgreSQL RPCs, Storage, and an image-processing Edge Function. This guide sets up an independent **local** stack; it does not provision a Supabase cloud project. Architecture and requirement mapping are in [TRD](TRD.md) and [REQUIREMENTS](REQUIREMENTS.md).

Related work: [schema #5](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/5), [architecture #6](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/6), [setup #7](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/7). Backend operations support the Expo Router screens across FR1–FR14.

## Start locally

Install Docker with a running daemon and Node/npm as specified in the main README. Run from the repository root:

```bash
npm ci
npm run backend:start
npm run backend:env
npm run backend:types
npm start
```

`backend:start` prepares WASM and bundles pinned Edge dependencies, then starts the minimal Supabase stack. On enforcing SELinux systems the helper labels `supabase/functions` for Docker reads and `supabase/.temp` so the CLI's new deploy bundle directories inherit a writable label. To restore the default labels after stopping, run `restorecon -R supabase/functions supabase/.temp`.

The first start downloads Docker images and applies migrations/seeds. Subsequent starts preserve the local data volume. `backend:env` creates ignored `.env.local` containing only the API URL and publishable/legacy anon key; it refuses to overwrite an existing file unless explicitly called with `--force`. Never put a secret/service-role key or database password in an `EXPO_PUBLIC_` variable.

| Local service | Address |
|---|---|
| API / Auth / Storage / Functions | `http://127.0.0.1:54621` |
| PostgreSQL | `127.0.0.1:54622` |
| Captured verification email | `http://127.0.0.1:54624` |
| Optional Studio | Port 54623 (disabled in the minimal configuration) |

Android emulator clients use `10.0.2.2` instead of `127.0.0.1`; physical phones use the development computer’s reachable LAN address. Update only the public URL in `.env.local` and restart Expo. Auth’s external URL and allowed redirects must also be reachable for verification on that device. Local Docker ports can be exposed to your LAN: use trusted development networks and never treat the local stack as production.

If a VPN blocks Docker’s subnet, the CLI may time out even though `docker exec supabase_db_tinir pg_isready` succeeds. Permit the specific local development network in your VPN configuration; this project does not persistently change firewall/VPN settings.

To stop Tinir while preserving its data:

```bash
npm run backend:stop
```

### Rebuild and tests

`backend:reset` **recreates Tinir’s local database**. Use it only when local data can be replaced. It never targets the other projects or a linked cloud database.

A reset also deletes every local Auth account. Sign out on each device or browser, then register and verify again; the old session is rejected. A reset does not prepare the media function’s generated files (see [Troubleshooting photo uploads](#troubleshooting-photo-uploads)).

```bash
npm run backend:reset
npm run backend:types
npm run test:db
npm test
npm run test:backend
npm run lint
npm run typecheck
```

Integration tests refuse a target outside the Tinir local API port and create/remove their own synthetic users, listings, and reference points. Do not run them against a shared/production project. They exercise real RPC/Auth/Storage/media endpoints, not frontend screens. No real campus coordinates or semester dates are seeded.

`npm run backend:functions` prepares the assets and serves the media function separately with hot reload. The usual `backend:start` already starts Edge Runtime. If changing import maps or the WASM dependency while it is running, restart Tinir’s Edge Runtime or restart the local stack.

### Troubleshooting photo uploads

Photo uploads go through the `media` Edge Function, which needs two generated files. Git ignores `supabase/functions/media/magick.wasm` and `supabase/functions/media/vendor/`. Only `scripts/backend/media-assets.mjs` creates them, and it runs as part of `npm run backend:start` and `npm run backend:functions`. Running `supabase start`, `supabase db reset`, or `npm run backend:reset` on its own does not create these files. After a fresh clone, or after `npm ci` updates `@supabase/supabase-js` or `@imagemagick/magick-wasm`, start the stack through the npm script:

```bash
npm run backend:stop
npm run backend:start
```

For every 500 and 503, the app shows the same message: “Something went wrong. Check your internet connection and try again.” That message also appears when the device cannot reach the API at all. To find where an upload failed, read the response body in the browser’s network panel (web), or the Edge Runtime log (which logs PII-free status/code lines for 5xx responses as well as container/boot errors):

| Status and `error.message` | Where it failed |
|---|---|
| 401 “Please log in.” | The app has no valid session, for example one from before a reset. Sign out, then register and verify again. |
| 403 | The account is not a verified owner. |
| 500 “The photo operation failed.” or “The photo could not be stored.” | A database RPC or the Storage write failed. |
| 503 “Authentication is temporarily unavailable.” | The function could not reach Auth inside the local stack. |
| 503 “The photo service is temporarily unavailable. Try again.” | An unexpected error inside the function. One possible cause during upload is a failed ImageMagick WASM load. The next upload retries initialization. Check that `magick.wasm` exists and is readable inside the runtime. The status and log entry alone do not identify the underlying exception. Photo reads do not load WASM. |
| 503 or 5xx without an `error.code` | Edge Runtime is not running or failed before the function answered. Run `docker ps -a --filter name=supabase_edge_runtime_tinir`. If the container shows `Exited`, for example `Exited (255)`, restart the whole stack with `npm run backend:stop` and then `npm run backend:start`. If it exits again, `docker logs supabase_edge_runtime_tinir` shows why. |
| No response | The device cannot reach `EXPO_PUBLIC_SUPABASE_URL`. Use `10.0.2.2` or the LAN address as described above, then restart Expo. |

Watch the log while retrying an upload:

```bash
docker logs -f supabase_edge_runtime_tinir
```

Restarting the stack with `npm run backend:stop` and then `npm run backend:start` regenerates the function files and starts a fresh Edge Runtime container.

### Coexisting with the other local projects

The optional helpers can pause explicitly selected Supabase projects and restore only containers they recorded:

```bash
npm run backend:pause-other -- <other-project-id> [another-project-id]
# Start Tinir and run checks.
npm run backend:stop
npm run backend:restore-other
```

Pass the project IDs from their Supabase config files. The helper rejects Tinir itself and records only running containers matching the selected IDs. It preserves volumes and restores only the recorded set. A pending pause record prevents accidental overwriting. Normal startup never stops unrelated services automatically.

## Seed demo listings

Guest browsing needs published listings for local testing and demos. With the local stack running, seed fictional data:

```bash
npm run backend:seed-demo            # skips if demo data exists
npm run backend:seed-demo -- --reset # replaces only the demo data
```

It creates four confirmed owners on the reserved `demo.tinir.test` domain, 26 published listings (more than one 20-item page) across all three property types with both price visibilities and some marked Full, plus one draft and one archived listing that must never appear in discovery. Each listing gets a generated cover photo through the real media function. Owner passwords are random and printed once. The script refuses any target outside the local Tinir API port.

## Use the backend from Expo

- `src/services/auth.ts`: register/login/logout/resend/PKCE code exchange. Login (`src/services/login.ts`) gives wrong passwords and unknown addresses one generic error; Auth only reports an unverified address after the password matches. Logout signs out this device only; `app_private.session_user()` makes protected RPCs reject the old token as soon as its session is gone. Registration returns a generic check-email message, including for an already-registered address or a repeat signup throttled by Auth's one-email-per-minute limit; confirmation is required for login and protected actions. Client validation (`src/services/registration.ts`) mirrors the server profile rules, which still reject signups that bypass the form.
- `src/services/backend.ts`: typed listings, inquiries, bookmarks, reminders, current profile, campus reference and distance operations.
- `src/services/media.ts`: processed upload, short-lived photo URL, and removal. Native upload accepts `{uri, name, type}`; web accepts a Blob.
- `useSession()` exposes loading/current session through the root provider. Client checks shape navigation only; the database enforces role and ownership authorization independently.

Amounts are integer **PHP centavos**. Discovery filters use the same units. Hidden amounts are absent from non-owner data; show “Contact owner for price” when `price_visible` is false. Backend errors expose `.error.code`, `.error.message`, and optional `.error.fields`; do not display raw provider/SQL errors.

Owner flow: save as draft (optional) → upload 1–10 photos (and reorder / pick cover via `reorder_photos`) → publish → edit/availability/archive. Uploads accept JPEG/PNG/WebP at most 5 MiB and 8 million pixels, re-encode to metadata-free WebP, and enforce ten slots. Archived listings reject photo uploads, reorders, and deletions. Deleted/expired photo metadata queues object keys durably. Uploads retry up to 50 queued removals for that listing, acknowledging them only after Storage succeeds. With no later upload, an operator must process `app_private.photo_cleanup` through the server-only `tinir_media` cleanup/cleanup_done operations; keys remain private and retryable. Signed photo URLs expire after 60 seconds and must be refreshed; cached URLs may work until that expiry after archiving.

Verification callback: native `tinir://auth/callback`, web `/auth/callback`. PKCE confirmation must finish in the browser/device that initiated signup. On web it can open a new tab: only the temporary PKCE verifier is shared through localStorage; session tokens remain in per-tab sessionStorage. Auth confirms the address as soon as the link is opened. If the code exchange then fails after Auth recognized the code (the flow state expired or the verifier did not match), the callback says the email is verified and asks the person to log in. If the verifier is gone from this device (for example, another tab with an expired session cleared it) or Auth does not know the code, the app cannot tell whether the address was verified: the callback asks the person to log in first and to request a new link only if login says the email is unverified. A failed exchange never reports an existing session as signed in, and reopening a used link reports signed in only while the account it signed in still is. Test emails are captured locally; successful local verification does not prove hosted SMTP or handset delivery.

### Credentials and transport (NFR3, NFR4)

[Supabase Auth stores salted bcrypt password hashes](https://supabase.com/docs/guides/auth/password-security) in its managed `auth.users` schema. Tinir keeps a profile reference and the fields described in the registration notice. It does not copy passwords or hashes into application tables. Local Auth requires an email confirmation and a password of at least eight characters containing letters and digits. Confirm the corresponding settings on the hosted project. The local login integration test checks the hash format inside PostgreSQL and confirms the hash and plaintext password are absent from session user and profile responses without printing credentials.

For a release, record the HTTPS origins used for the Expo web app, Supabase Auth and REST/RPC, Edge media functions, Storage signed image URLs, and the web verification callback. The native `tinir://auth/callback` opens the installed app and does not make an HTTP request. Open a fresh session and inspect redacted network evidence for listing reads, signup/verification, and image upload and display. Check that each network hop uses HTTPS, plain HTTP entry points redirect or reject before serving application content, and the browser reports no mixed content. Redact request headers, verification URLs with tokens or codes, signed image query strings, and personal data. Web session tokens use per-tab session storage and native session tokens use SecureStore. The development server and local Supabase HTTP URLs apply only to development.

## Configure campus and semester reference data

These are operator-controlled reference tables, not client-writable APIs. After confirming the real reference point/dates with the team, insert them through a reviewed SQL migration. Do not copy synthetic integration-test coordinates into production.

- `app_private.campuses`: UUID, name, and validated WGS84 coordinates (`latitude` in `[-90, 90]`, `longitude` in `[-180, 180]`). Discovery services list configured campuses ordered by name. `listings.distance(listingId, campusId)` is restricted to verified students on published listings and computes straight-line Haversine distance in `app_private.distance_km` (mean Earth radius `6371` km, rounded to 2 decimal places, `STRICT` so missing coordinates return `null` instead of `0`). An unknown campus returns `{ distance_km: null, reason: 'CAMPUS_NOT_CONFIGURED', method: 'straight_line' }`. On the listing detail screen, verified students see the distance to every configured campus explicitly labeled `"Approximate straight-line distance."` (never road distance or travel time), or a clear unavailable notice when no campus is configured or a legacy listing lacks valid coordinates (FR14).
- `app_private.semesters`: ID, `starts_at`, `ends_at`, with end after start. The hourly `tinir-semester-reminders` job creates one dashboard reminder per published listing/active semester when the owner has not reconfirmed. No configured semester means no reminders.

Owners see pending reminders under **My listings → Availability reminders**. Confirmation updates `last_confirmed_at` and dismisses the listing’s reminders; ordinary price edits do not count as explicit reconfirmation. There is no automatic expiry or reservation guarantee.

## Backup and recovery

```bash
npm run backend:backup
npm run backend:restore-check
```

Dumps include application and Supabase Auth schemas and data, compressed under `~/.local/share/tinir/backups` with directory mode 0700/file mode 0600. They contain sensitive account data: protect the folder, never commit or upload dumps, and agree a retention policy. Image object bytes are **not included**; hosted media needs a separate recovery plan.

The restore check loads the latest complete backup into a separate temporary database, compares Auth account, profile, listing, inquiry, and bookmark row counts with the snapshot, then drops the temporary database. Use `npm run backend:restore-check -- <path-to-backup.sql.gz>` to verify a specific file. This verifies data in the included schemas. The local dump excludes the public RPC definitions, hosted configuration, and Storage object bytes.

Example daily user-service/timer units are in `scripts/backend/systemd/`. Set their absolute repository/Node paths, install them under `~/.config/systemd/user/`, then enable the timer with `systemctl --user enable --now tinir-backup.timer`. They are **not installed automatically**. The local stack must be running for a dump to succeed; inspect timer failures rather than claiming daily backups merely because a unit file exists.

For hosted release acceptance (NFR9), confirm the database plan and a maintenance owner. [Supabase's managed backups](https://supabase.com/docs/guides/platform/backups) run daily on Pro, Team, and Enterprise. If the selected plan lacks a daily backup, agree on a daily scheduled export and protected storage before release. Record the most recent successful backup time, the approved retention period, restore access, and how Storage objects will be recovered. Validate a restore to a [separate test project or database](https://supabase.com/docs/guides/platform/clone-project) with representative account, listing, inquiry, and bookmark data. Attach a redacted summary of the schedule and restore results to #30. The local check alone does not verify a hosted schedule or media recovery.

## Link a hosted project later

No remote push is part of local setup. Before deployment, choose the project/region/plan, inspect any existing remote schema, configure SMTP/redirect allowlists/HTTPS, and confirm backup/storage/scheduler capacity.

When authorized for that specific project:

```bash
npx supabase login
npx supabase link --project-ref <confirmed-project-reference>
npx supabase db push --dry-run
# Review the migration plan before applying to that project.
node scripts/backend/media-assets.mjs
# Deploy the reviewed migrations and media function only after the target is confirmed.
```

Keep privileged configuration in Supabase/server secrets, regenerate types from reviewed migrations, and test production disclosure/auth policies independently. Do not infer hosted uptime, daily backups, email delivery, browser support, native behavior, or the 3-second mobile target from passing local backend tests.
