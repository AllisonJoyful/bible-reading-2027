# A JOYful Bible Reading Plan · 2027

The static 2027 app uses the same Supabase Auth project as the 2026 edition. A returning reader can sign in with their existing email. The 2027 login session, theme and plan state are separate.

## Running locally

Use a static HTTP server from this directory, for example `python3 -m http.server 4173 --bind 127.0.0.1`. The app has no build step. Guests can browse the live plan. Signing in connects to the configured Supabase project, and a signed-in session saves real 2027 progress.

Before deployment, verify that the deployed directory URL, including the trailing slash, is allowed in Supabase Authentication → URL Configuration → Redirect URLs. For the default GitHub Pages project address this is `https://allisonjoyful.github.io/bible-reading-2027/`. Keep the existing 2026 redirect. Open each email link in the browser that requested it so the PKCE verifier is available.

## Data and behavior

- `days_2027` provides the shared 365-day plan. The app builds NASB 1995 links using YouVersion version 100. Chapter ranges have individual checkboxes. Verse ranges longer than 50 verses have multiple links under one checkbox. A video is optional.
- `reading_plan_settings` holds a date-only start and last viewed day for the signed-in account and plan year 2027. The date calculation uses whole calendar days. The device’s local date identifies today. Day 87 and the eight labeled Advent readings are marked on shifted calendars.
- `progress_2027` stores an explicit boolean per user, day and passage key. Keys such as `GEN.1` identify passages independently of translation. Only days with all required passages saved as true count toward the percentage, calendar and image. The app checks for progress updates on return, reconnection and once a minute while active. The reader’s place is restored on opening the app without moving an active reader when another device navigates.
- The 2026 app used row presence as the signal for completion and omitted the boolean on insert. Its NULL values cannot be taken as proof of incompletion. This app never reads or writes the old reading, profile or progress tables.

## Verification

Run `node --test tests/*.test.mjs` with Node 20 or later. Tests cover date arithmetic, shifted seasons, Scripture references, counting, pagination, writes and reveal coverage. The coverage test uses coordinates only. Keep the completion file out of review builds and use substitute content for visual tests. Run integration checks of the actual reveal headlessly with screenshots, video and tracing disabled.

## Email sign-in update

Readers can paste the emailed code into the Home Screen app or follow the link in the requesting browser. The code field supports one-time-code AutoFill. A tab remembers only the pending address and request time for recovery after a reload. The sign-in code is never saved in browser storage by the app. The existing Supabase session key and PKCE callback stay in place.

Before release, follow the [email preparation and iPhone checks](auth-email/README.md). To run the offline browser tests, use Node with Playwright and the locally downloaded Supabase JS bundle referenced in `index.html`. The test checks the bundle integrity, loads the production modules and intercepts every HTTP request. Set `CHROMIUM` to the browser executable if needed.

```sh
node tests/sign-in.browser.cjs ../pin.js chromium
node tests/sign-in.browser.cjs ../pin.js webkit
go run auth-email/verify.go
```
