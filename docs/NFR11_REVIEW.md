# NFR11 review: navigation, controls, text, and error wording

Covers issue #32. This is a code review of the guest, student, and property-owner screens. It is not a device test, so the open checks at the bottom still need a person with a phone or a browser window at 360 px.

## Checked in the code

| Area | Result |
|---|---|
| Navigation labels | Native and web tabs use the same five labels (Browse, Saved, Listings, Inquiries, Account). Guests see Browse, Saved (login prompt), and Account; students see Browse, Saved, Inquiries, and Account; owners see Browse, Listings, Inquiries, and Account. |
| Wrong role or guest on a typed URL | Every protected screen uses the shared role gate, which gives the same three messages: log in, this page is not for your role, verify your email. |
| Screen headings | Each tab screen and the role gate set the heading role on its title. |
| Touch targets | Primary interactive controls and web top-bar tabs enforce `minHeight: 44` (`TouchTarget`); buttons are 48 px. |
| Icon-only and repeated controls | The photo gallery arrows, photo picker actions, and contact rows carry spoken labels. |
| Text size | Body, label, and button text styles start at 14 px (compact bottom-tab icon captions on web use 11 px). |
| Form fields | Every text field has a visible label wired via `useId()` and shows its error under the field. |

## Wording fixed in this change

| Before | After |
|---|---|
| "Retry checking bookmark" and "Retry campus distance" | "Try again", as on every other failed load |
| "Resend email in 30s" on the check-email screen | "Resend in 30s", as on log in and account |
| "Go to log in" on the check-email screen | "Log in", as on every other screen |

## Left as it is

The Saved tab and screen use the concise label "Saved" (matching the other single-word tabs while referring to the Saved Properties feature in the PRD, requirements, and TRD).

## Still to check by hand

- [ ] Walk through all three roles at 360 px wide (shared with NFR2, #23).
- [ ] Use a screen reader on Android and in a desktop browser. Confirm that the web tab buttons are announced as tabs.
- [ ] Check text contrast in light and dark mode.
- [ ] Read the auth screens (log in, register, resend) for wording, which this review did not cover.
