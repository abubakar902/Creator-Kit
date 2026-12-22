# TrivexaAI Sign-in & Access Control — Setup

This guide describes the current repository implementation for Firebase sign-in, Cloudflare Worker authorization, account access and the 7-day first-signup trial. The website is hosted on GitHub Pages; protected actions are authorized by the Cloudflare Worker.

## Current sign-in and access rules

- Supported sign-in methods: Google and email/password.
- Email/password accounts must verify their email address before Worker-backed access is granted.
- New non-owner accounts are limited to these email domains: `gmail.com`, `googlemail.com`, `yahoo.com`, `hotmail.com`, `outlook.com`, and `live.com`.
- The domain allowlist applies to new accounts. Existing D1 users retain their existing account record and access status.
- First-time eligible signups receive a 7-day system trial. The signup/trial checks apply to both Google and email/password flows and include device/account history checks; logging out and creating another account is not intended to reset eligibility.
- Admin-granted trials are separate from system trials and can be granted, cancelled, and re-granted by an authorized admin. The owner admin is determined by the verified email matching the Worker secret `ADMIN_EMAIL`.
- Worker-backed tools require a valid Firebase identity token and server-side account/access checks. Do not rely on hiding a page or button as the security boundary.
- Tool access levels and individual feature gates are enforced by the Worker and current account status. Check the live website/account screen for the access currently assigned to a user.

## 1. Firebase Authentication

1. Open the TrivexaAI Firebase project in the Firebase Console.
2. Authentication → Sign-in method: keep Google and Email/Password enabled.
3. Authentication → Templates → Email address verification:
   - Set the sender name to `TrivexaAI`.
   - Set a support/reply-to address that you control.
   - Use a clear subject such as `Verify your TrivexaAI email address`.
   - Firebase's built-in email sender does not allow editing the verification message body. Do not add an SMTP provider unless separately approved.
4. Authentication → Settings → Authorized domains: include `abubakar902.github.io` (do not include the `/Creator-Kit` path).
5. Project settings → General → Web app: keep the web app configuration in `auth/firebase-config.js`.
6. Restrict the Firebase browser API key to the website's HTTP referrer, `https://abubakar902.github.io/*`, and only the Firebase APIs required by this app.
7. Never place service-account JSON, private keys, Worker secrets, or AI provider keys in browser files or public repository content.

## 2. Cloudflare D1

1. In Cloudflare, open Workers & Pages → D1 and use the existing TrivexaAI user database.
2. Apply the current SQL migrations/schema in `auth/schema.sql` and any later migration files in the repository in their documented order. Do not recreate or reset a live database to apply an update.
3. The Worker expects the D1 binding name `TRIVEXA_DB` to point to the TrivexaAI users database.
4. Do not manually remove trial, user, invite, audit, or activity tables. They contain account and access history.

## 3. Cloudflare Worker configuration

The Worker source is:

- `cloudflare-worker/trivexaai-worker-auth.js`

Required configuration includes:

- `FIREBASE_PROJECT_ID`: exact Firebase project ID.
- `ALLOWED_ORIGINS`: `https://abubakar902.github.io`.
- D1 binding `TRIVEXA_DB`: existing TrivexaAI user database.
- Secret `ADMIN_EMAIL`: verified owner Google email. Keep it private; never paste it into chat or commit it to Git.

Keep the bindings and secrets required by the current Worker configuration. Do not delete or rename a binding based only on an old setup note; first inspect the current Worker source and Cloudflare dashboard.

### Deployment note

Updating the Worker source in GitHub does not automatically prove that the Cloudflare Worker has been updated. After a Worker-source change is merged, the owner must deploy the updated Worker through the approved Cloudflare workflow and verify the deployed version. Repository code and live Worker configuration/secrets are separate; this guide does not claim to have inspected live Cloudflare secrets or the production D1 database.

## 4. Trial behavior

- The system trial is intended for a user's first eligible signup and lasts 7 days from activation.
- Google and email/password signups both use the trial eligibility flow.
- Account/device history is checked to reduce repeat trials from logging out and signing up again.
- Admin trials are distinct from automatic system trials. Authorized admins can grant or cancel an admin trial, and the admin action is recorded.
- The owner admin retains owner access; the owner account is not meant to be downgraded by ordinary trial expiry.
- Trial state and expiry are enforced server-side. The browser countdown is informational and is not the authority for access.

## 5. Main authentication files

- `auth/login.html`: email/password login and signup, Google sign-in, email verification guidance, and password reset.
- `auth/auth-client.js`: Firebase session handling, sign-in helpers, verification flow, and Worker Authorization header bridge.
- `auth/firebase-config.js`: Firebase Web App configuration (public client configuration only).
- `auth/account.html`: account status and invite redemption.
- `auth/admin.html`: admin user and invite management.
- `auth/schema.sql`: D1 base schema; check the repository for later migrations before applying database changes.
- `cloudflare-worker/trivexaai-worker-auth.js`: protected Worker routes, token verification, role/access enforcement, and trial logic.

## Important limits

GitHub Pages is static hosting. Authentication and Worker authorization protect server-backed operations; they do not make public HTML, CSS, or JavaScript files private. Never store private credentials in the website source.

The current Firebase built-in email action handler is used; no SMTP provider is used. Turnstile or another anti-abuse service is not part of the current approved setup. Do not add paid services, new providers, or billing without explicit approval.
