# TrivexaAI Feedback & Bug Reporting

The feedback page now submits directly to the TrivexaAI Cloudflare Worker. Reports are stored in the private `TRIVEXA_DB` D1 database; visitors do not need to sign in and no public Google Sheet is used.

## Website form
- Public page: `feedback.html`
- Worker endpoint: `POST https://creatorkit-ai.abubakar647648.workers.dev/feedback`
- Required fields: rating, feedback category, and message.
- Bug reports also require the affected tool and problem type.
- Request size is limited to 12 KB and report volume is limited to 5 submissions per hashed IP per 15-minute window.
- The endpoint stores no visitor email or account identity.

## Admin triage
Open `feedback-admin.html` and sign in with the TrivexaAI owner account. The Worker enforces the admin role for both report listing and status updates. The page uses text-only DOM rendering for submitted report content.

Supported statuses: Open, In progress, Resolved, Closed.

## Deployment
1. Deploy the latest `cloudflare-worker/trivexaai-worker-auth.js` to the existing `creatorkit-ai` Worker.
2. Preserve the existing `TRIVEXA_DB` D1 binding, `AI` binding, and all existing secrets and variables.
3. GitHub Pages automatically publishes `feedback.html` and `feedback-admin.html` from the main branch.
4. Submit one test report and confirm it appears in `feedback-admin.html`.

The Worker creates `feedback_submissions` automatically on first use. The existing Google Apps Script files are retained only as a legacy reference and are no longer used by the website form.
