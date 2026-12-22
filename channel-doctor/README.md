# AI Channel Doctor

AI Channel Doctor is an integrated TrivexaAI workspace for evidence-based YouTube channel checkups and follow-up tracking.

## Product workflow

- Register and manage up to 20 YouTube channel profiles per account.
- Use fixed public YouTube RSS feeds as the public channel-evidence source.
- Keep subscriber and view metrics clearly labelled as user-reported.
- Run a checkup only when its scheduled date is due.
- Review the editorial health score, evidence coverage, diagnosis, prescribed treatments, follow-ups, and progress timeline.
- Export a checkup report or the available medical-history view using the browser's print-to-PDF flow.

Scores are editorial assessments based on the supplied and publicly verifiable evidence. They are not YouTube algorithm scores and do not guarantee views, CTR, subscribers, rankings, revenue, or growth. Thumbnail files stay in the browser; current thumbnail checks are local technical measurements, not an AI visual review.

## Access and data protection

- The Worker verifies Firebase ID tokens and enforces active-account and Advanced Access rules server-side; authorized admins may bypass the Advanced Access requirement.
- Channel profiles, cases, checkups, treatments, conversations, and follow-ups are scoped to the Firebase-verified UID.
- Channel URLs and IDs are validated. Public-feed requests use fixed YouTube RSS URLs constructed from validated channel IDs; arbitrary client URLs are not fetched.
- Audit limits remain 2 checkups per account per rolling 24 hours and 10 per IP per rolling 24 hours, in addition to the general request limits.
- D1 stores account-linked text and structured report metadata. It does not store thumbnail or video bytes.

## AI provider policy

AI Channel Doctor uses the configured Google Gemini 3.5 Flash-Lite model only. It does not use OpenRouter or switch to a secondary Gemini model when a request fails. Where transient retries are enabled, they repeat the same configured model. If that model remains unavailable or returns an unusable result, the request fails and the audit reservation is released rather than switching providers or models.

The owner-only provider diagnostic uses the same configured Gemini model with a synthetic full-audit prompt. It validates the response structure, does not fetch channel feeds or use a user's channel data, and does not reserve a normal checkup slot. It does consume one Gemini API request from the project's configured quota. No API keys or generated provider text are returned by the diagnostic.

## Medical-history workflow

The workspace keeps owner-scoped channel profiles, cases, checkups, treatments, doctor conversation messages, and follow-ups. The Worker validates ownership before reading or changing records. Checkups save server-computed scores and evidence coverage. Treatments can be tracked through Pending, In Progress, Completed, Needs More Improvement, or No Longer Required. Follow-ups are scheduled from the saved checkup and treatment recommendations. Reopening a closed case creates a new linked case rather than overwriting the previous history.

## Verification

Focused regression coverage is maintained in the `tests/ai-channel-doctor-*.test.mjs` files, including access control, input validation, rate limits, RSS handling, scoring, D1 ownership, conversations, treatment tracking, follow-ups, PDF exports, and provider behavior.

Run the focused suite with:

```sh
node --test tests/ai-channel-doctor-*.test.mjs
```

The Worker must be deployed separately after an approved source change. Updating this repository does not deploy Cloudflare Worker code automatically.
