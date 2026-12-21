# TrivexaAI Sign-in & Access Control — Setup

Email/password sign-in with Firebase verification links is live on GitHub Pages and the Cloudflare Worker. Google sign-in remains available. End-to-end signup and login with a real account have not been exercised.

## Policy
- Public homepage, SEO and information pages remain open.
- Verified Google or email/password sign-in is required for all Worker-backed tools.
- New email/password accounts can use any valid email address and must verify it from Firebase's verification link before they can access the Worker.
- Google sign-in remains available. Existing D1 users keep their current account access and status.
- Active users get basic tools automatically.
- AI image generation, AI voice generation, advanced features and Video Studio actions require invite or admin approval.
- Only the Google email stored as the Worker secret ADMIN_EMAIL becomes the initial owner admin.

## 1. Firebase
1. Open https://console.firebase.google.com/ and create/use a TrivexaAI project.
2. Authentication → Sign-in method → enable Google and Email/Password; choose a support email.
3. Authentication → Templates → keep the email verification template enabled. Set the sender name to `TrivexaAI`, choose an appropriate support/reply-to address you control, and use a clear subject such as `Verify your TrivexaAI email address`. Firebase's built-in email service does not allow editing the verification message body; no SMTP provider is used.
4. In the Email address verification template, choose **Customize action URL** and set it to `https://abubakar902.github.io/Creator-Kit/auth/login.html`. Save. This enables the branded verification confirmation page; Firebase appends the one-time action parameters automatically.
5. After signup, users open the verification link, confirm on the TrivexaAI page, then sign in with their email and password.
6. Authentication → Settings → Authorized domains: add `abubakar902.github.io` (no /Creator-Kit path).
7. Project settings → General → Web app: copy the Web App config into `auth/firebase-config.js`.
8. Restrict the Firebase browser API key to HTTP referrer `https://abubakar902.github.io/*` and required Firebase Authentication APIs. Never put service-account JSON, private keys or Gemini keys in browser files.

## 2. Cloudflare D1
1. Workers & Pages → D1 → create database `trivexaai-users`.
2. Run all SQL from `auth/schema.sql` in the D1 console.
3. On the Worker add D1 binding name `TRIVEXA_DB` mapped to `trivexaai-users`.

## 3. Worker variables / secret
Variables:
- `FIREBASE_PROJECT_ID`: exact Firebase Project ID.
- `ALLOWED_ORIGINS`: `https://abubakar902.github.io`.

Secret:
- `ADMIN_EMAIL`: your verified Google email for the owner-only admin account. Do not share it in chat.

Keep all existing bindings and secrets for current tools (AI, CREATOR_LIMITER, GEMINI_API_KEY, VIDEO_DOWNLOADER_API_KEY, SAVEAPI_API_KEY, SAVERAPI_KEY, and anything else currently used). Do not delete them.

## 4. Deployment status
- Firebase Email/Password provider is enabled; the existing Google provider remains enabled.
- Cloudflare Worker `creatorkit-ai` has the verified-email requirement and accepts Firebase Google and password providers.
- GitHub PR #131 was merged to `main`; GitHub Pages is serving the email/password login and signup screen.
- Cloudflare D1 binding `TRIVEXA_DB` and the existing Worker variables/secrets are in place.
- New signups and first-time Worker accounts are limited to Gmail (gmail.com and googlemail.com), Yahoo (yahoo.com), Hotmail (hotmail.com), Outlook (outlook.com), and Live (live.com) addresses. Firebase verification must be completed before the Worker grants access.
- Existing D1 users keep their current account access and status.
- No end-to-end account signup or login has been performed.

## 5. Files
- `auth/login.html`: email/password login and signup, email verification, password reset, and Google sign-in screen.
- `auth/account.html`: account status and invite redemption.
- `auth/admin.html`: admin user/invite management.
- `auth/auth-client.js`: Firebase session, Google/email sign-in, verification email, and Worker Authorization header bridge.
- `auth/firebase-config.js`: fill with your Firebase Web App config.
- `auth/schema.sql`: D1 schema.
- `cloudflare-worker/trivexaai-worker-auth.js`: protected Worker replacement.

## Important limits
GitHub Pages is static hosting. Authentication protects tools and Worker/API operations, but it does not make public HTML/JS source files private. No API keys or private project credentials should be stored in the website. Add Turnstile with server-side Siteverify later if signup abuse appears.