# Tinir privacy review

Scope: NFR7 ([#28](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/28)). This review compares repository behavior with the [Data Privacy Act of 2012](https://privacy.gov.ph/data-privacy-act/) and the National Privacy Commission's [right-to-be-informed guidance](https://privacy.gov.ph/the-right-to-be-informed/). Hosting, retention, and the request contact require team confirmation.

| Data | Purpose and current access | Storage and review notes |
| --- | --- | --- |
| Email, password credentials, verification and session records | Authenticate the account and confirm the email. An owner's email is returned on published listing details for signed-in users. | Supabase Auth owns credentials and stores password hashes. Native session storage uses SecureStore. Web session storage is per tab and shares only the temporary PKCE verifier during verification. |
| Name, role, owner contact number, optional student contact number and college/program | Identify the account, choose role-specific access, and allow signed-in users to contact listing owners. Optional student fields are currently collected in registration and appear on the student's profile response. | Role and profile records are in `app_private.profiles`. The team should confirm a purpose for the optional student fields before continuing to collect them. |
| Listing details, address, coordinates, and photos | Help people find accommodation. Published properties are discoverable by guests. Hidden prices are retained for the owner. | Listing records and photo references are in PostgreSQL. Processed photo bytes are in Supabase Storage. The media service re-encodes uploads and strips metadata. Owners should avoid including personal details in public listing text or images. |
| Optional foreground device location (owner listing pinning) | Populate a listing's map coordinates only when a property owner taps "Use my current location" in the listing form. Not used for background tracking or student browsing. | Requested only while the app is in the foreground (`expo-location` / browser geolocation). Device coordinates are stored only as the listing's coordinates if the owner confirms and saves the listing. |
| Sent inquiries, decisions, and saved listings | Let students see their inquiries and bookmarks, and owners manage inquiries for their listings. | The inquiry participants can see inquiry details. `owner_inquiries` includes the student's `student_id` UUID without the student's name or email. Bookmarks are private to the student. Database backups can include inquiries and bookmarks. |
| Operational records | Enforce request limits, process photos, and generate dashboard reminders. | Inspect configured gateway, Auth, SMTP, hosting, and Edge logs before release. Confirm provider access, retention, and redaction. The repository does not configure an analytics SDK. |

## Registration and requests

Before submission, the signup screen states that creating an account means agreeing to the linked privacy notice and terms. The notice describes processing. The app does not collect a separate privacy consent record. Confirm the legal basis for each purpose, which terms apply, and any consent that needs to be recorded before release.

## Evidence still needed before release

- Release blocker: Confirm the responsible data controller, publish a working privacy contact, and document the procedure for access, correction, objections, deletion, and complaints. Add the data rights section to the notice with those request instructions before release.
- Confirm hosting and mail providers, applicable sharing and processing arrangements, and retention and deletion rules for accounts, operational logs, backups, and media. Update the registration notice with the agreed details. Archive and backup behavior should be covered by the deletion procedure.
- Review authenticated and guest responses, logs, cached pages after logout, and redacted exports/screenshots using synthetic accounts. Check for email and phone numbers on guest views and for credentials or verification tokens in any artifacts. Track contact visibility verification in [#29](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/29).

Related evidence: [backend and recovery guide](BACKEND.md), [technical design](TRD.md), and [guest contact visibility](https://github.com/cmsc128-GitUpAndGo/Tinir/issues/29).
