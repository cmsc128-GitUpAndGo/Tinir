# Tinir Browser Compatibility and Acceptance Matrix

This document tracks **NFR10** ([#31](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/31), [REQUIREMENTS.md](./REQUIREMENTS.md)): validating that the Tinir web application works on the latest versions of **Chrome**, **Safari**, **Firefox**, and **Edge**.

## 1. Platform Scope and Version Target

- **Supported platforms ([PRD §10](./PRD.md), decided 2026-11-07):** Tinir delivers an **Android app** (EAS-built APK) and a **web app**. **iOS is not supported** — the team cannot build or test on iOS, so there is no App Store release and no iOS-specific testing.
- **Supported web browsers (NFR10):**
  - Desktop: **Chrome**, **Safari (macOS)**, **Firefox**, and **Edge**.
  - Mobile web: **Chrome for Android** and **Firefox for Android** at 360 CSS pixels wide and up.
  - **iOS Safari note:** Desktop macOS Safari is required by NFR10 for web compatibility. iOS Safari is excluded from baseline acceptance per PRD §10; if ever tested informally, record it separately outside baseline sign-off.
- **Version window target:** Current stable release and the previous stable major release (**latest two versions**) of each supported browser. Per [REQUIREMENTS.md](./REQUIREMENTS.md), the latest-two-versions window is the recorded engineering target for NFR10; record the exact browser version, OS, and viewport for every run.

## 2. Web Browser Verification vs. Native Android Runtime Verification

Web browser acceptance and native Android app verification exercise different runtimes and must be recorded separately. A passing native Android run does not replace Android mobile web checks, and a passing web run does not replace native APK checks.

| Dimension | Web Browser Verification (this matrix) | Native Android Verification (separate native run) |
| --- | --- | --- |
| Build artifact | `npx expo export --platform web` (`web.output: "server"`), served over HTTPS (`npx expo serve` or hosted web URL) | EAS-built Android APK (`eas build`) installed on a physical Android device |
| Session storage | Per-tab `sessionStorage` with no server-rendered token state; `localStorage` used only for the temporary PKCE code verifier across tabs | Chunked `expo-secure-store` records with serialized writes and manifest cleanup on logout |
| Auth callback | HTTPS `/auth/callback` route (supports confirmation in a new tab of the initiating browser) | Custom scheme deep link `tinir://auth/callback` |
| Role navigation | All routes remain registered on web; typed URLs and deep links hit client role gates plus server RPC authorization | Native tabs for other roles are hidden and unreachable, backed by server RPC authorization |
| Photo picker | Browser `<input type="file">` / Web File API via `expo-image-picker` | Android system photo picker and `photosPermission` |
| Layout & input | Desktop wide viewport (mouse + keyboard) and mobile web ≥ 360 CSS px (touch) | Physical Android screens ≥ 360 dp (touch, system back button, system font scaling) |

## 3. Test Setup Prerequisites

1. **Build and serve over HTTPS:** Build the release-candidate web bundle with `npx expo export --platform web` using the target HTTPS Supabase URL and publishable key. Preview locally behind an HTTPS proxy (`npx expo serve`) or open the deployed HTTPS release candidate. Use a dedicated test Supabase project with disposable accounts and listings.
2. **Prepare accounts and fixtures:**
   - Fresh **Guest** browser profile or private/incognito window.
   - Verified **Student** account.
   - Verified **Owner A** account with published listings covering: at least one visible rent, at least one hidden rent (`"Contact owner for price"`), an uploaded photo, and configured UPV campus reference coordinates.
   - Verified **Owner B** account to verify cross-owner isolation.
   - At least enough published listings to test pagination (two or more pages).
3. **Viewport and navigation coverage:**
   - Desktop browsers: wide viewport (e.g., 1280×800 or wider) with both pointer and keyboard navigation.
   - Mobile web browsers: 360 CSS px minimum width (physical Android device for release-candidate sign-off; DevTools emulation is preview-only).
   - Direct load and client navigation: test both client-side navigation from `/` and direct URL loads of `/listing/<id>` to exercise Expo web server rendering and hydration.

## 4. Browser, Device, and Version Matrix

Record every release-candidate run below. Mark a browser target **Passed** only after all applicable sections of the Flow Checklist (§5) pass on that browser/OS combination.

| Browser / Engine | Platform / OS | Version Target | Tested Version(s) | Viewport | Status | Notes / Blockers |
| --- | --- | --- | --- | --- | --- | --- |
| Chrome (Blink) | Desktop (Windows / macOS / Linux) | Latest & latest-1 | `158.0.8127.89` detected on Windows 11 (local run pending); `159.0.8154.6` Chrome for Testing on Linux (emulated mobile preview) | Wide desktop (≥ 1280 px) | Partial (preview only) | Linux preview verified guest feed only; full role flows pending on desktop Chrome |
| Edge (Blink) | Desktop (Windows / macOS) | Latest & latest-1 | `158.0.4370.45` detected on Windows 11 (local run pending) | Wide desktop (≥ 1280 px) | Pending | Installed locally on Windows 11; interactive full-stack run pending |
| Firefox (Gecko) | Desktop (Windows / macOS / Linux) | Latest & latest-1 | `159.0` on desktop Linux (preview) | Wide desktop (≥ 1280 px) | Partial (preview only) | Linux preview verified guest feed, detail, hidden rent, and login prompts; not installed on current Windows host; full role flows pending |
| Safari (WebKit) | Desktop (macOS) | Latest & latest-1 | — | Wide desktop (≥ 1280 px) | Environment-blocked | Requires macOS hardware; unavailable on Windows and Linux WebKit build failed due to missing compatibility libraries. iOS Safari is excluded per PRD §10 |
| Chrome for Android | Mobile web (physical Android) | Latest & latest-1 | — | ≥ 360 CSS px | Environment-blocked | Requires physical Android device and HTTPS release-candidate endpoint |
| Firefox for Android | Mobile web (physical Android) | Latest & latest-1 | — | ≥ 360 CSS px | Environment-blocked | Requires physical Android device and HTTPS release-candidate endpoint |

## 5. Core Flow Checklist

Execute every checklist item per supported browser during release-candidate acceptance.

### 5.1 Guest Browse and Auth Prompts (`FR1`, `FR2`, `FR6`, `FR12`, `NFR8`)

- [ ] Open `/` logged out: published listings load with title, type, area/address, cover photo, and availability; draft and archived listings are absent.
- [ ] Paginate across at least two pages without duplicate or broken cards.
- [ ] Search by keyword and filter by property type, price range, and amenities; verify hidden-price listings are excluded when a price range is active.
- [ ] Open a listing detail via client navigation and via direct URL load (`/listing/<id>`) to verify SSR and hydration.
- [ ] Confirm visible-price listings show formatted rent and hidden-price listings show `"Contact owner for price"` with no numeric rent in the DOM, metadata, or network payload.
- [ ] Confirm owner contact details are gated/omitted for guests (`NFR8`).
- [ ] Select **Ask a question**, **Express interest**, or **Save** as a guest; verify login/sign-up prompt opens and returning after sign-in navigates back to the listing.

### 5.2 Registration, Verification, Login, and Role Access (`FR3`, `FR4`, `FR5`, `NFR5`, `NFR6`, `NFR12`)

- [ ] Open `/auth/register`: verify role selection (**Student** vs **Property Owner**), Student optional fields (contact number, college/program), Owner required contact number, and `/auth/privacy` notice link.
- [ ] Submit invalid registration inputs (missing required fields, malformed email, password under 8 characters or missing letter/number, duplicate email) and verify field-level validation and generic duplicate-email feedback.
- [ ] Complete signup and verify email confirmation feedback plus resend option (`/auth/resend`).
- [ ] Open the verification link in a new tab of the same initiating browser (`/auth/callback`); confirm PKCE verification succeeds using the shared `localStorage` verifier while sessions stay per-tab in `sessionStorage`.
- [ ] Confirm an unverified account can browse and log out but is blocked from protected student/owner actions.
- [ ] Test `/auth/login` with invalid credentials (generic error, no stack trace) and valid credentials (starts session).
- [ ] Verify role navigation and direct URL role gating: student visiting `/my-listings` and owner visiting `/saved` see clear role-gate messaging and server RPCs deny unauthorized actions.
- [ ] Log out from `/account`: confirm `sessionStorage` is cleared, protected views reset, and the revoked token cannot access protected RPCs.

### 5.3 Student Flows: Search, Detail, Distance, Saves, and Inquiries (`FR6`, `FR7`, `FR8`, `FR12`, `FR13`, `FR14`)

- [ ] Search and apply combined filters (keyword + room type + price range + amenities); verify empty-result feedback when no listings match.
- [ ] Open a listing detail as a verified student: verify photos, description, house rules, amenities, availability, last-updated date, and owner contact details are visible while hidden prices remain withheld.
- [ ] Verify approximate straight-line campus distance is displayed and explicitly labeled in `km` for listings with coordinates (and shows an explicit unavailable notice when coordinates are absent).
- [ ] Save and unsave a listing; reload `/saved` to confirm persistence across reloads without duplicates and confirm archived listings do not expose private details.
- [ ] Submit a text inquiry and a one-action expression of interest; verify duplicate pending expressions of interest are prevented.
- [ ] Open `/inquiries` (My Inquiries), confirm `Pending` status appears, and refresh after Owner A updates the decision to verify `Accepted` / `Rejected` badges update accurately.

### 5.4 Owner Flows: Listing Management, Photos, and Inquiry Inbox (`FR9`, `FR10`, `FR11`, `NFR5`, `NFR12`)

- [ ] Open `/my-listings/new` as verified Owner A: create and publish a listing with title, type, address, description, amenities, house rules, coordinates, availability, price-visibility toggle, and at least one photo (JPEG/PNG/WebP ≤ 5 MiB).
- [ ] Test photo upload validation: attempt an unsupported file type or oversized file (> 5 MiB) and confirm actionable client/server error feedback without stack traces.
- [ ] Confirm the published listing and processed WebP photo render properly in a separate guest tab, respecting the chosen price visibility.
- [ ] Edit listing fields, toggle availability (`Available` / `Full`), and toggle price visibility; confirm updates appear in guest/student views.
- [ ] Open `/inquiries` as Owner A: filter/group inquiries by listing, change status (`Pending` → `Accepted` / `Rejected`, and back to `Pending` to correct a decision), and confirm Student view reflects the update.
- [ ] Confirm Owner B cannot view, edit, archive, or decide inquiries for Owner A's listings.
- [ ] Archive/remove a listing with confirmation and verify it disappears from public and student discovery.

### 5.5 Cross-Cutting UI, Navigation, Styling, and Error Feedback (`NFR2`, `NFR11`, `NFR12`)

- [ ] Verify layout at **360 CSS px** and wide desktop viewports: no horizontal page overflow, clipped buttons, or overlapping text.
- [ ] Verify keyboard navigation (`Tab`, `Enter`, `Escape`) on desktop forms, modals/prompts, and navigation links, and touch usability on Android browsers.
- [ ] Verify consistent navigation labels, readable contrast, accessible form labels, and image rendering (including WebP) across Blink, Gecko, and WebKit engines.
- [ ] Simulate temporary backend/network unavailability and confirm clear, actionable error feedback is displayed without raw stack traces.

## 6. Verification Evidence and Current Status

### 6.1 Verified Locally

- **Linux Expo web export preview (against local HTTPS-proxied test backend with synthetic fixtures and real listing RPCs):**
  - **Chrome for Testing `159.0.8154.6` (emulated Pixel 7 on Linux):** Guest feed loaded with visible and hidden prices, search/filter controls, and pagination. Mobile viewport was emulated, not a physical Android device.
  - **Firefox `159.0` (desktop Linux):** Guest feed loaded and listing link opened `/listing/[id]`. Hidden rent displayed `"Contact owner for price"`. Selecting `"Ask a question"` opened the student login prompt; Save and owner contacts also required login.
- **Windows 11 host automated checks (`Windows 11 Home Single Language 10.0.26200`):**
  - `npm test`: passed (26 test files, 189 tests), including `tests/web-storage.test.ts` (per-tab `sessionStorage` isolation, cross-tab `localStorage` PKCE verifier handoff, and SSR no-browser-storage guard).
  - `npm run typecheck` (`tsc --noEmit`): passed.
  - `npm run lint` (`expo lint`): passed.
- **Locally detected Windows 11 browsers available for interactive desktop runs:**
  - **Google Chrome `158.0.8127.89`** (`C:\Program Files\Google\Chrome\Application\chrome.exe`)
  - **Microsoft Edge `158.0.4370.45`** (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`)

### 6.2 Environment-Blocked (Not Runnable Here)

- **Desktop Safari (macOS):** No macOS host is available in the current Windows/Linux development environments (and Linux WebKit could not launch due to missing compatibility libraries).
- **Desktop Firefox (Windows):** Not installed on the current Windows 11 host (desktop Linux `159.0` preview recorded above; full role flows still pending).
- **Physical Android mobile browsers (Chrome for Android, Firefox for Android):** No physical Android device attached in this environment.
- **Interactive full-stack Windows Chrome/Edge walkthrough:** Not executed in this pass because local Supabase backend services were not started or reset during this verification step.

### 6.3 Pending Hosted / Release-Candidate Acceptance

- Full end-to-end execution of §5 (guest, registration/email verification, student, and owner flows including multipart photo upload/download round trip and offline/error simulation) against the deployed HTTPS release candidate on latest and latest-1 versions of desktop Chrome, macOS Safari, Firefox, Edge, and physical Android Chrome/Firefox.
- Keep [#31](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/31) open until the release-candidate browser matrix in §4 has recorded results for all required targets.
