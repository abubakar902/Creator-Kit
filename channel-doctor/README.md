# AI Channel Doctor — Safe Integration

Status: frontend foundation copied into a fresh branch based on the current `main`.
This branch is not deployed and is not merged.

## Integration strategy
- This branch starts from current `main`; it does not merge the stale `feature/ai-channel-doctor` history.
- Existing AI Channel Doctor frontend files are brought forward as isolated files.
- Existing authentication is reused through `auth/auth-client.js`; no auth implementation is replaced here.
- Cloudflare Worker integration is intentionally pending. The old branch Worker must not be copied wholesale because it predates current main.
- Creator Hub navigation and activity tracking are pending separate, narrowly scoped changes.
- No Firebase, D1 schema, Cloudflare deployment, paid API, paid storage, or production configuration changes are included.

## Product and evidence limits
- Public YouTube RSS is the only intended public channel evidence source.
- Subscriber/view metrics are self-reported and must remain labelled as such.
- Thumbnail files stay in the browser. Current checks are local technical measurements only; no AI visual review is claimed.
- Scores are weighted editorial rubrics, not YouTube algorithm scores.
- Never promise views, CTR, subscribers, rankings, revenue, or growth.
- Competitor facts may only come from user-submitted valid channel IDs and their public RSS feeds.

## Access and safety requirements for the pending Worker integration
- Enforce active account and Advanced Access server-side; admins may be allowed.
- Validate tool identifiers and all input lengths/types server-side.
- Fetch only fixed YouTube RSS URLs constructed from validated channel IDs; never fetch arbitrary client URLs.
- Preserve rate limits: 2 audits/account/24h and 10/IP/24h, plus existing general request protections.
- Do not trust client-provided evidence labels or scores.
- Keep the free-only provider path; no paid fallback.
- Do not add D1 tables or store media bytes.

## Required verification before merge
1. Static syntax and focused unit checks.
2. Authenticated Worker tests for access denial/approval, validation, rate limits, feed handling, and AI-provider failure.
3. Browser E2E for audit, local save/reload, copy, export, delete, and error states.
4. Desktop/mobile layout and accessibility checks.
5. Regression checks for existing auth, Creator Hub, notifications, calendar, and other tools.
6. Separate owner approval before merge; deployment requires separate approval.


## Owner-only AI provider diagnostics
The AI Channel Doctor workspace access response exposes the diagnostic control only to the configured owner account. The Worker independently checks the active database role and exact `ADMIN_EMAIL` match before running `channel_doctor_provider_diagnostic`. The current diagnostic sends one representative synthetic full-audit request to Gemini 3.1 Flash-Lite (`gemini-3.1-flash-lite`), validates the required audit JSON structure, returns sanitized status only, and does not fetch channel feeds or reserve/consume the normal 2-account/24h or 10-IP/24h audit slots. It remains subject to the general short-window request limiter. No API keys or generated provider text are returned.


## Owner-only AI provider diagnostics
The AI Channel Doctor workspace access response exposes the diagnostic control only to the configured owner account. The Worker independently checks the active database role and exact `ADMIN_EMAIL` match before running `channel_doctor_provider_diagnostic`. This action probes Gemini and the free `openrouter/free` route with a tiny fixed prompt, returns sanitized provider status, and does not fetch channel feeds or reserve/consume the normal 2-account/24h or 10-IP/24h audit slots. It remains subject to the general short-window request limiter. No API keys or generated provider text are returned.


## Gemini 3.5 Flash-Lite controlled diagnostic
The owner-only diagnostic sends one synthetic, representative full-audit request to `gemini-3.5-flash-lite` using the same prompt structure, JSON response mode, output-token budget, and safety settings as the real AI Channel Doctor audit. It verifies parseable JSON plus required `scores` and `sections` objects. It does not fetch channel feeds, send user channel data, or consume the normal Channel Doctor audit reservation. It does consume one Gemini API request from the project's provider quota. OpenRouter remains unchanged in the real audit path until Gemini primary and backup models are separately verified.

## Medical records foundation (Step 1)
The current main-branch Worker now lazily initializes the D1 medical-record schema after the authenticated account has passed the active-account and Advanced Access check. It creates owner-linked channel profiles, cases, checkups, treatments, AI conversation messages, and follow-up records, with indexes for owner/channel/case timelines and constrained workflow statuses. D1 stores text and structured report metadata only; thumbnail and video bytes are not stored. Initialization failure fails closed with a temporary storage-unavailable response. The schema foundation is covered by `tests/ai-channel-doctor-medical-schema.test.mjs`.

The schema is additive: it does not alter existing account, access, quota, Gemini failover, or unrelated tool tables. The existing 2/account/24h and 10/IP/24h audit limits remain reserved for actual AI checkups; profile/history reads and treatment changes will be separate actions in later steps.


## Channel registration (Step 2)
The workspace now includes a cloud-backed My YouTube Channels library. Approved, active users can register up to 20 channel profiles, list them across signed-in devices, update profile details, or archive a profile. Every query and mutation is scoped to the Firebase-verified UID in the Worker. Supported channel URLs are YouTube `/channel/UC…` and `/@handle` forms; a channel URL is optional when a description is supplied. Archiving preserves associated medical history because it only marks the profile archived. Registration and profile management do not invoke Gemini or consume Channel Doctor audit quota. Automated source-contract coverage is in `tests/ai-channel-doctor-channel-registration.test.mjs`.

## Cloud medical history (Step 3)
Each saved channel now has a Medical History view that reads its cases, checkups, treatments, follow-ups, and doctor conversation from D1. The Worker first verifies that the requested channel belongs to the authenticated Firebase UID, then reads each record group with both UID and channel ID filters. Archived channel profiles remain readable by direct history lookup, preserving records. This is read-only and does not consume an AI audit slot. Automated source-contract coverage is in `tests/ai-channel-doctor-medical-history.test.mjs`.

## Doctor clarification conversation (Step 4)
A saved channel's Medical History view now includes a Doctor conversation form. The Worker verifies channel ownership, includes the saved channel profile and recent conversation context, then requests one concise clarification at a time from Gemini 3.5 Flash-Lite with Gemini 3.1 Flash-Lite as the backup. It does not use OpenRouter or paid providers. Both the creator's message and Doctor reply are saved to D1 under the channel and active case when one exists. This conversation action does not reserve a checkup audit slot; it is still subject to the general authenticated account request protection. If both Gemini models fail, the message is not saved and the user is asked to retry. Automated source-contract coverage is in `tests/ai-channel-doctor-conversation.test.mjs`.

## Health diagnosis and saved checkups (Step 5)
A checkup can now be started against a registered channel profile. The Worker validates that the channel belongs to the signed-in UID, creates or reuses that channel's active case, computes an overall editorial health score from the server-validated readiness/title/description/strategy rubric results, and calculates weighted evidence coverage. Category weights are 25/25/20/30. An overall score is withheld when weighted evidence coverage is below 50%; missing evidence is not scored as zero. The report includes severity, summary, weakest assessed categories, coverage, and confidence. It explicitly identifies the result as an editorial assessment, not a YouTube algorithm score. The full report is saved in D1 with its case link, score, diagnosis, evidence version, and timestamp. A persistence failure releases the reserved audit slots and returns an error rather than claiming the medical record was saved. The frontend requires a saved channel selection and shows the overall score/diagnosis. Automated source-contract coverage is in `tests/ai-channel-doctor-diagnosis.test.mjs`.

## Doctor-prescribed treatment center (Step 6)
The audit prompt now requests up to eight evidence-based treatments rather than generic 7-day/30-day action plans. The Worker normalizes each treatment's problem, evidence, severity, instructions, priority, and recommended follow-up interval, then saves each prescription to D1 against its channel, case, and originating checkup. New prescriptions start as Pending. Users can update treatment status to Pending, In Progress, Completed, Needs More Improvement, or No Longer Required; updates are validated and owner-scoped. Treatment tracking does not invoke Gemini or consume an audit slot. Automated source-contract coverage is in `tests/ai-channel-doctor-treatments.test.mjs`.

## Follow-up scheduling and case lifecycle (Step 7)
Each non-healthy checkup now schedules a D1 follow-up using the earliest treatment-recommended interval (bounded by the AI-normalized 7–60 day interval; 21 days when no treatment exists). The follow-up is visible in the channel's medical history and an in-app TrivexaAI notification is created. Its status is recalculated as Upcoming, Due Today, or Overdue when history is opened; the next checkup completes the previous follow-up. A case is automatically closed only when the Worker-computed overall score is 90–100 and evidence coverage is at least 80%. A closed case remains preserved. The user can reopen it, which creates a new linked case rather than overwriting the old record. Any new checkup below the threshold keeps its case active and schedules another follow-up. Automated source-contract coverage is in `tests/ai-channel-doctor-followups.test.mjs`.

## Progress comparison and health timeline (Step 8)
The cloud medical-history endpoint now returns the latest 20 checkups with their server-computed category scores and evidence coverage. The frontend compares the latest two checkups across overall health and readiness/title/description/strategy categories, showing score changes and coverage changes. It also builds a unified timeline from checkups, cases, treatment status updates, and follow-up events. The comparison explicitly warns that evidence coverage and rubric versions can change; missing category scores are shown as unavailable rather than zero. Automated source-contract coverage is in `tests/ai-channel-doctor-comparison.test.mjs`.

## Premium dashboard and medical PDF export (Step 9)
The workspace now exposes print-ready PDF export for an individual checkup report and the full channel medical-history view. Export uses the browser's native print dialog (choose “Save as PDF”), so no paid PDF API or external service is required. The medical-history export includes saved cases, checkups, score comparisons, treatment statuses, follow-ups, conversation answers, and timeline entries available in the view. Print CSS hides controls and formats report cards for paper/PDF. Automated source-contract coverage is in `tests/ai-channel-doctor-pdf.test.mjs`.
