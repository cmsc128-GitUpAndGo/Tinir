# Tinir browser acceptance

This matrix tracks NFR10 ([#31](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/31)). Run it against the release-candidate web build and record each browser version, operating system, viewport and result. The latest-two-versions target remains a proposal. Use current stable desktop Chrome, Safari, Firefox and Edge, and current Android browsers for the mobile web checks. The canonical requirements exclude iOS from supported platforms. Track any optional iOS Safari run separately. Record Android app checks in a separate native run.

## Setup

1. Build the release web app with `npx expo export --platform web` using the release-candidate HTTPS Supabase URL and publishable key. Use `npx expo serve` to preview the export locally or open the deployed candidate. Use a test Supabase project and disposable accounts and listings.
2. Prepare a verified student, the owner of a published listing and a second verified owner. Include at least one listing with a visible rent, one with hidden rent, an uploaded photo and a configured campus reference. Prepare a guest tab with a fresh browser profile.
3. Run the desktop browsers at a wide viewport and the Android browsers at 360 CSS pixels or wider. Check that the controls are visible, keyboard-accessible on desktop, and usable with touch on Android. Repeat a direct load of a listing URL as well as client navigation to exercise server rendering and hydration.

## Flow matrix

| Role | Checks |
| --- | --- |
| Guest | Browse two pages, search and filter, open a listing, confirm cards show the intended rent disclosure, confirm owner contacts are gated, open the inquiry login prompt, and return to the listing after signing in. |
| New user | Open registration, check validation and email confirmation feedback, verify from the initiating browser, and sign in. Check invalid credentials and logout. |
| Student | Search and filter, save and remove a listing, reload Saved Properties, open a listing with a campus distance, submit an inquiry, and refresh the sent-inquiries view after an owner decision. |
| Owner | Create and publish a listing with a test photo, inspect it from a guest tab, edit availability, archive it, and decide an inquiry from the owner inbox. Confirm the other owner cannot see it. |
| All roles | Check the 360 px and wide layouts, navigation, labeled controls, image loading, and error feedback when the test backend is temporarily unavailable. |

## Local preview evidence

Tested the production-mode Expo web export on Linux against the local test backend through an HTTPS proxy. Isolated browser sessions accepted the self-signed preview certificate. The preview contained synthetic listing fixtures and served real listing RPC responses.

| Environment | Observed result |
| --- | --- |
| Chrome for Testing 159.0.8154.6, emulated Pixel 7 on Linux | Guest feed loaded with visible and hidden prices, search/filter controls and pagination. The mobile viewport was emulated. |
| Firefox 159.0, desktop Linux | Guest feed loaded and the listing link opened its detail page. Hidden rent showed “Contact owner for price.” Selecting “Ask a question” opened the student login prompt. Save and owner contacts also required login. |
| Safari, macOS | Pending. The Linux WebKit build could not launch because its compatibility libraries were missing. |
| Edge, desktop | Pending. Edge was unavailable in the local environment. |
| Android browsers, physical device | Pending. |

Full registration, student and owner flows, the upload/download round trip and the remaining supported browser runs still need acceptance evidence. Keep #31 open until those runs are recorded.
