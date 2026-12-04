# AI Channel Doctor — TrivexaAI

Status: implemented on `feature/ai-channel-doctor`; branch-only and not deployed.

## MVP architecture
- Separate workspace, independent of Creator Intelligence Studio.
- Firebase authentication through the existing `auth/auth-client.js` `workerRequest` helper.
- Worker-side active-account and Advanced Access enforcement is mandatory.
- Public YouTube RSS is best-effort and only fetched from a fixed URL constructed from a validated channel ID. Manual channel facts remain supported.
- Reports are browser-local and stored under a UID-scoped localStorage key.
- No new D1 tables, R2, paid storage or paid API dependency.
- AI audit uses the configured free-only provider path. If free providers are unavailable, do not switch to paid models.

## Files
- `index.html`: workspace shell and form.
- `styles.css`: responsive TrivexaAI dark visual system.
- `app.js`: workflow, local report storage and report renderer.
- `scoring.js`: transparent rubric utilities.
- `../cloudflare-worker/trivexaai-worker-auth.js`: authenticated Worker actions and server-side audit.

## Implemented Worker actions
- `channel_doctor_workspace_access`
- `channel_doctor_feed_fetch`
- `channel_doctor_audit`

There is no separate `channel_doctor_thumbnail_review` Worker action in the current MVP. Thumbnail checks are local technical checks in the browser; thumbnail bytes are not uploaded to the Worker.

## Access and rate limits
- Every request is authenticated through the existing Firebase/Worker gateway.
- Workspace access requires an active account and approved Advanced Access (admins are allowed).
- Audit has layered protection: outer account limit of 2 audits per account per 24 hours and 10 per IP per 24 hours; the legacy tool limiter additionally allows at most 3 audit requests per minute per account, alongside global/IP limits. The daily account limit is the stricter effective cap.
- Public feed requests are separately rate-limited by the account-action limiter.

## Evidence and safety
- Public-feed facts, user-provided facts, estimates and AI interpretation must remain clearly distinguished.
- Public RSS does not expose private YouTube Studio analytics.
- Competitor analysis depends on user-provided valid channel IDs; do not claim channel ownership verification or private competitor data.
- Do not infer private analytics or guarantee views, CTR, rankings, subscribers or growth.
- Only fetch the fixed YouTube feed URL constructed from a validated channel ID; never fetch arbitrary client URLs.
- Thumbnail checks are local technical checks (e.g. image dimensions and sampled brightness), not AI visual readability or CTR scoring.
- If free AI providers are unavailable, return a clear error; never use a paid fallback.

## Release status
Static/code-level checks have passed as recorded in the project testing handoff. Real authenticated Worker testing and browser-based end-to-end testing are still required. Do not merge or deploy until preview testing, regression checks and owner approval are complete.
