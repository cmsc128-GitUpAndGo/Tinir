# NFR1 Performance Test Plan and Evidence — Accommodation Listings Load Time

| | |
|---|---|
| **Requirement** | NFR1: The listings page loads within 3 seconds on a mobile 4G connection |
| **Related Requirements** | FR1 (guest browse), FR6 (price visibility), FR12 (search/filter), NFR2 (mobile-first ≥ 360 px), NFR8 (guest contact protection) |
| **Issue** | [#22](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/22) |
| **Target Platforms** | Expo Web (Chrome/Firefox/Edge/Safari, desktop & Android browsers) and Android APK (EAS build). iOS is out of scope. |
| **Status** | Client/backend optimizations and unit tests verified locally; hosted 4G Web LCP and native Android device timings pending hosted deployment |

---

## 1. Implemented Performance Controls

The Browse listings screen (`src/app/(browse)/index.tsx`) combines five controls so the initial viewport renders quickly on constrained mobile networks without over-fetching data or media:

1. **Paginated Feed Reads (`FEED_PAGE_SIZE = 20`, API cap 50):**
   - `src/services/listing-feed.ts` and `src/hooks/use-listing-feed.ts` request one page of 20 published listings at a time via `tinir_read('listings', { page, page_size: 20 })`.
   - `src/components/paged-list.tsx` loads subsequent pages on scroll (`onEndReachedThreshold={0.5}`) or via the explicit **Load more** button, deduplicating by listing ID and stopping on a short page.
2. **Deferred Below-the-Fold Cover Photo Loading:**
   - `BrowseScreen` passes `deferOffscreenContent` to `PagedList`, which passes `loadCover` to `ListingCard` (`src/components/listing-card.tsx`).
   - `shouldLoadDeferredRow` (`src/services/listing-feed.ts`) loads the top visible row immediately (`index < Math.max(1, columns)` — 1 card on 1-column mobile, 2 cards on 2-column screens ≥ 720 px) so the above-the-fold LCP cover image does not wait for a `FlatList` layout/viewability waterfall.
   - Every row below the first row defers its `usePhotoUrl(cover?.id)` / `media` Edge Function request until `FlatList.onViewableItemsChanged` (`itemVisiblePercentThreshold: 1`) records its ID via `mergeVisibleIds` (with `extraData={seenRows}` so cells always re-render when promoted).
   - Offscreen cards reserve a fixed `16 / 10` aspect-ratio placeholder (`Loading photo…`) so layout shift (CLS) is avoided when images appear.
3. **Compressed, Resized WebP Media & Client Caching:**
   - `supabase/functions/media/image.ts` validates uploads (≤ 5 MiB, ≤ 8 million decoded pixels, JPEG/PNG/WebP), auto-orients, resizes proportionally to a maximum **1,600 px** longest side, strips EXIF metadata, and re-encodes to **WebP (quality 80)**.
   - `supabase/functions/media/index.ts` serves 60-second visibility-checked signed URLs.
   - `ListingCard` renders covers with `expo-image` using `cachePolicy="memory-disk"` and deterministic `cacheKey: listing-photo-${cover.id}` so warm loads reuse cached bytes even when a new signed URL is issued.
4. **Deferred Secondary Filter Metadata:**
   - `src/components/search-panel.tsx` starts with the filter drawer collapsed (`open = false`), so `useAmenities()` does not run an RPC on initial Browse load.
5. **Guest/Student Parity & Disclosure Safety:**
   - Both guest (anon/publishable key) and signed-in student sessions call the same paginated `tinir_read('listings')` and `media` `read` endpoints.
   - Hidden-price listings (`price_visible = false`) omit `price_amount` on the server and render `Contact owner for price` with zero additional requests. Owner contact fields are excluded from browse payloads (NFR8).

---

## 2. Test Conditions and Metric Definitions

> [!IMPORTANT]
> **Web LCP** and **Native Android Visible-Listings-Ready** measure different runtimes and rendering pipelines. Record and evaluate them separately; do not substitute a web LCP number for native Android acceptance or vice versa.

### 2.1 Environment & Network Profile

| Parameter | Web Profile | Native Android Profile |
|---|---|---|
| **Representative Device / Viewport** | Mobile viewport `360 × 800`, DPR 2–3, 4× CPU slowdown in Chrome DevTools (or real Android Chrome) | Mid-range Android device (e.g., Android 13+, 4–6 GB RAM) running EAS preview/production APK |
| **Primary Network Profile (Mobile 4G)** | **Slow 4G (strict NFR1 baseline):** `150 ms` RTT latency, `1.6 Mbps` downlink, `750 Kbps` uplink | Real cellular 4G/LTE (signal ≥ 2 bars) or network-throttled Wi-Fi proxy matching `150 ms` RTT, `1.6 Mbps` down, `750 Kbps` up |
| **Secondary Reference Profile** | **Fast 4G:** `40 ms` RTT, `9 Mbps` downlink, `1.5 Mbps` uplink (informational) | Unthrottled 4G/LTE in Miagao / Iloilo area (informational) |
| **Cache Conditions** | **Cold cache:** Incognito window with DevTools *Disable cache* enabled.<br>**Warm cache:** Second load in the same session with browser cache enabled. | **Cold cache:** Fresh app launch after clearing app cache/storage.<br>**Warm cache:** Return to Browse or relaunch with `expo-image` disk cache intact. |
| **Dataset Size** | **≥ 25 published listings** (recommended: 30–40) so Page 1 returns a full 20-item page and Page 2 tests pagination. Each listing has ≥ 1 processed WebP photo (≤ 1600 px). Mix visible prices (`price_visible = true`) and hidden prices (`price_visible = false`), plus `available` and `full` statuses. | Same hosted dataset (≥ 25 published listings). |

### 2.2 Start and End Points (Target: ≤ 3,000 ms)

| Metric | Platform | Start Point | End Point | Pass Criterion |
|---|---|---|---|---|
| **Largest Contentful Paint (LCP)** | Web | `navigationStart` (standard browser Navigation Timing origin for `/`) | Timestamp of the final `largest-contentful-paint` entry once the first above-the-fold listing card (title/cover media) has painted | Median of 5 cold-cache Slow 4G runs **≤ 3,000 ms** |
| **Visible-Listings-Ready** | Native Android | Browse screen mount / dispatch of initial `tinir_read('listings', { page: 1, page_size: 20 })` (also log full cold app launch time separately) | First above-the-fold listing card(s) rendered with title, area, price/hidden-price label, and painted cover photo (no `Loading listings…` or `Loading photo…` visible in the initial viewport) | Median of 5 cold-cache 4G runs **≤ 3,000 ms** |

---

## 3. Repeatable Measurement Procedure

### 3.1 Web (Expo Web Deployed Over HTTPS)

1. **Seed / verify dataset:** Confirm the target environment has ≥ 25 published listings with WebP cover photos, including both visible-price and hidden-price records.
2. **Configure Chrome DevTools:**
   - Open an Incognito window and resize to `360 × 800` (Device Toolbar).
   - In **Network**, enable **Disable cache** (for cold runs) and select **Slow 4G** (`150 ms` RTT, `1.6 Mbps` down, `750 Kbps` up).
   - In **Performance**, enable **4× CPU slowdown** (optional for strict mid-range emulation; record whether enabled).
3. **Verify request discipline (Guest path):**
   - Navigate to `/` while logged out.
   - Confirm the initial feed request is `tinir_read` with `operation: "listings"`, `page: 1`, `page_size: 20`.
   - Confirm **before scrolling** that `media` `read` requests are only issued for above-the-fold card(s) (1–2 requests on `360 × 800`), **not** all 20 items on Page 1.
   - Confirm response images have `Content-Type: image/webp` and decoded dimensions ≤ 1600 px on the longest side.
   - Confirm hidden-price listings render `Contact owner for price` and contain no numeric `price_amount` in the `tinir_read` JSON response; confirm no owner contact details appear (NFR8).
4. **Verify scroll deferral and pagination:**
   - Scroll down through Page 1 and confirm `media` `read` requests trigger progressively as below-the-fold cards enter the viewport.
   - Reach the bottom of Page 1 and confirm Page 2 (`page: 2, page_size: 20`) loads without duplicating Page 1 items.
5. **Record LCP (5 cold runs + 5 warm runs):**
   - Capture LCP from Chrome DevTools **Performance** panel (or Lighthouse Mobile) for 5 cold-cache loads, then disable *Disable cache* and capture 5 warm-cache loads.
   - Repeat a verification pass while logged in as a **Student** account to confirm authenticated browse matches guest timing and payload rules.

### 3.2 Native Android (EAS Preview / Release APK)

1. Install the EAS-built Android APK on the test device and point it at the hosted HTTPS Supabase backend.
2. Connect via real cellular 4G (or a throttled Wi-Fi proxy configured to `150 ms` RTT / `1.6 Mbps` down / `750 Kbps` up).
3. **Cold runs (5×):** Clear app cache, launch the app to Browse (Guest), and measure time from Browse mount / initial `listings` request to first visible card + cover photo rendered (using screen recording at 60 fps or Android Studio Profiler / Network Inspector). Record cold app startup time separately.
4. **Warm runs (5×):** Navigate away (e.g., to Account or a listing detail) and return / relaunch without clearing cache; verify `expo-image` disk cache serves previously viewed covers without re-downloading.
5. **Verify functional parity:** Confirm Guest and Student sessions, visible and hidden prices, progressive cover loading on scroll, and Page 2 loading on scroll/Load more.

---

## 4. Verification Status and Evidence Log

### 4.1 Verified Locally (Branch `eusef_listing-performance`)

| Check | Result | Notes |
|---|---|---|
| `npm test` | Passed | Includes unit tests for `FEED_PAGE_SIZE = 20`, pagination/deduplication/retry (`tests/listing-feed.test.ts`), deferred cover loading (`shouldLoadDeferredRow`, `mergeVisibleIds`), and media image handling (`tests/media-handler.test.ts`). |
| `npm run typecheck` | Passed | `tsc --noEmit` completed with 0 errors. |
| `npm run lint` | Passed | `expo lint` completed with 0 errors. |
| `git diff --check` | Passed | No whitespace or conflict-marker issues. |
| Code audit: WebP & sizing | Verified | `supabase/functions/media/image.ts` enforces ≤ 5 MiB, ≤ 8M pixels, auto-orient, max `1600 px` side, EXIF strip, WebP quality 80. |
| Code audit: Pagination & deferral | Verified | `PagedList` + `BrowseScreen` + `ListingCard` paginate at 20 items, load top visible row immediately, defer offscreen `media.url()` calls until viewable, pass `extraData={seenRows}`, and keep `16/10` placeholder aspect ratio. |
| Code audit: Web export bundle | Blocked in worktree | `npx expo export --platform web` failed in this Windows git worktree due to Metro resolving a junctioned `node_modules` path (`C:\c:\...`). Run `npx expo export --platform web` from a standard clone or CI build to record production web bundle sizes. |

### 4.2 Pending Hosted Deployment & Real-Device Acceptance

The following measurements require a deployed HTTPS web build, hosted Supabase backend with ≥ 25 seeded listings, and a real Android device with an EAS APK. Fill in the table during staging/production QA before closing Issue #22:

| Run Set | Platform | Role | Cache | Network Profile | Metric | Median (ms) | p95 / Max (ms) | Initial `media` Calls Before Scroll | Pass (≤ 3000 ms) |
|---|---|---|---|---|---|---|---|---|---|
| Web Cold (Guest) | Chrome Mobile (`360×800`) | Guest | Cold | Slow 4G (`150 ms`, `1.6 Mbps`) | LCP | _TBD_ | _TBD_ | _TBD_ | _Pending_ |
| Web Warm (Guest) | Chrome Mobile (`360×800`) | Guest | Warm | Slow 4G (`150 ms`, `1.6 Mbps`) | LCP | _TBD_ | _TBD_ | _TBD_ | _Pending_ |
| Web Cold (Student) | Chrome Mobile (`360×800`) | Student | Cold | Slow 4G (`150 ms`, `1.6 Mbps`) | LCP | _TBD_ | _TBD_ | _TBD_ | _Pending_ |
| Android Cold (Guest) | Android APK (device TBD) | Guest | Cold | Mobile 4G | Visible-Listings-Ready | _TBD_ | _TBD_ | _TBD_ | _Pending_ |
| Android Warm (Guest) | Android APK (device TBD) | Guest | Warm | Mobile 4G | Visible-Listings-Ready | _TBD_ | _TBD_ | _TBD_ | _Pending_ |
| Android Cold (Student) | Android APK (device TBD) | Student | Cold | Mobile 4G | Visible-Listings-Ready | _TBD_ | _TBD_ | _TBD_ | _Pending_ |
