# AI Channel Doctor — TrivexaAI

Status: in development on `feature/ai-channel-doctor`. Not deployed.

## MVP architecture
- Separate workspace, independent of Creator Intelligence Studio.
- Firebase authentication through the existing `auth/auth-client.js` `workerRequest` helper.
- Worker-side Advanced Access enforcement is mandatory.
- Public YouTube RSS is best-effort only; manual input is always supported.
- Reports are browser-local. No new D1 tables, R2, paid storage, or paid API dependencies.
- AI is free-only with an explicit no-paid-fallback rule.

## Files
- `index.html`: workspace shell and form.
- `styles.css`: responsive TrivexaAI dark visual system.
- `app.js`: workflow, local report storage and report renderer.
- `scoring.js`: transparent rubric utilities.

## Worker contract (to be implemented)
- `channel_doctor_workspace_access`
- `channel_doctor_feed_fetch`
- `channel_doctor_audit`
- `channel_doctor_thumbnail_review` (optional; may be disabled when no verified free image-capable provider is configured)

All actions must derive UID from the verified Firebase token, enforce active status and Advanced Access, validate bounded input, use per-user rate limits, and never store prompts or images in D1.

## Safety rules
- Only fetch a fixed YouTube feed URL constructed from a validated channel ID. Never fetch arbitrary client URLs.
- Clearly label public-feed facts, user-provided facts, estimates and AI interpretation.
- Do not infer private analytics or guarantee views, CTR, rankings, subscribers or growth.
- If free AI providers are unavailable, do not switch to paid models.
