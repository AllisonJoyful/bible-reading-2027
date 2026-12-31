# Sign-in email review and release

This directory contains local preparation and verification tools. Nothing in the web app reads or applies these templates. Keep copies of existing email bodies, settings, test addresses and generated files outside the repository.

## Before rollout

1. Check that the Supabase project permits template editing. Confirm the allowed redirects include the exact 2027 directory URL with its trailing slash. Keep the 2026 redirect and existing site URL. Check that Auth allows concurrent sessions and compare the configured email resend interval to the 60-second UI timer.
2. Save the current HTML from **Magic link or OTP** and **Confirm sign up** separately. Save their subjects for rollback. The existing account and first sign-up paths may use different templates.
3. From the repository root, run the following commands with the two current bodies. Each generated file contains the 2027 code and link only for the exact 2027 redirect. Its fallback is the corresponding unmodified input. The wrapper deliberately stops on unrecognized or already-wrapped bodies.

```sh
go run auth-email/verify.go ../original-magic.html ../original-signup.html
node auth-email/prepare.mjs < ../original-magic.html > ../review-magic.html
node auth-email/prepare.mjs < ../original-signup.html > ../review-signup.html
```

With no arguments, the Go check runs against representative templates. It compares the 2026 result to the original HTML rendered with the same data, checks unrelated redirects, and verifies the 2027 code and link. Review any custom template variables with their actual values before release. Neither tool sends mail or connects to Supabase.

## Deployment after approval

Keep both existing subjects. Apply the reviewed bodies to their respective Supabase templates and deploy the reviewed site files together. Preserve the Supabase project, client storage key, PKCE flow, and account IDs. No table, RLS, progress or session migration is needed. To roll back, restore the saved bodies and previous website revision. Keep all existing sessions intact.

## Live acceptance checks

Use a dedicated test account with permission to receive sign-in emails. Never paste the actual code or URL into logs or screenshots.

- Open the installed iPhone Home Screen app. Request an email and use its code in that same app. Confirm Mail AutoFill where offered and test manual paste on another request. Confirm the same reading day, checks and progress after closing and reopening the app.
- In Safari, use a fresh request and its magic link in the browser that requested it. Reopen both Safari and the Home Screen app and check both sessions after a refresh.
- Confirm a 2026 request receives the existing email and link. Also check the first sign-up template with an approved new test address. A code and link from one message are alternatives for one sign-in. Use a fresh message for each successful test.
- Verify the countdown after switching to Mail, a resend after it expires, the newest code, and a reused or invalid code. The service may impose a longer wait. Keep the completion panel closed.
