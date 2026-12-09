# TrivexaAI notification and Content Calendar contract

## Current in-app notification API

The authenticated Cloudflare Worker derives the recipient UID from the verified Firebase session. Clients must never submit a UID for notification ownership.

- `notification_list`: returns at most 50 newest notifications and the per-user unread count.
- `notification_mark_read`: marks one notification read only when its ID belongs to the authenticated UID.
- `notification_mark_all_read`: marks all notifications read for the authenticated UID.
- Notifications are retained for 90 days and are in-app only. No browser push, email, SMS, or third-party delivery is used.
- D1 creates the `user_notifications` table and indexes lazily through the existing `TRIVEXA_DB` binding. No separate D1 migration is required.

Allowed categories: `account`, `support`, `cloud`, `tools`, and reserved `calendar`.

Implemented event sources:
- Account: advanced-access changes and account-status changes performed by the admin API.
- Helpdesk: an admin reply or an actual support-status change. Notification text does not include the private support message.
- Cloud: first-time creation of a cloud backup and a confirmed local restore. Updating an existing backup does not create another “backup created” notice.
- Tools: an enforced HTTP 429 usage limit, deduplicated per user/action/hour.

Deduplication uses a unique per-user `dedupe_key` in D1. The notification list and read APIs always scope queries and updates by the authenticated UID. Notification links are restricted to known same-site workspace/account destinations.

Tool completion notifications for arbitrary AI jobs/exports are not wired because the current tool paths do not expose one common, verified asynchronous job-completion event. Add a notification only at the server-side point where success/failure is definitive and the owning UID is known. Do not notify on ordinary edits or clicks.

## Content Calendar reminder contract

Calendar entries and their briefs remain local to the signed-in browser. When a reminder is enabled, the calendar sends only the item ID, title (up to 100 characters), platform, planned timestamp, reminder timestamp, workflow status and enabled state to the authenticated Worker. The Worker derives the UID from the verified Firebase session; the client never submits an owner UID.

- The reminder checkbox is on by default. The reminder time is a fixed 9:00 AM in the browser's local timezone for that planned date, or the planned time if that is earlier. If the reminder time has already passed, it remains at that original timestamp and is delivered on the next Worker schedule; syncing or reopening the calendar never moves it forward.
- `calendar_reminder_sync` upserts at most 100 reminder records per request and cancels deleted item IDs. Each user's rows are scoped by the verified UID.
- Marking an item Published, turning its reminder off, or deleting it cancels an unsent reminder. A reminder is deduplicated by user, item and reminder timestamp.
- The Worker stores only reminder metadata in D1. It does not receive the brief, notes, drafts, media, or content itself.
- The month grid clips long titles to fit each day cell; the selected-day panel shows the complete title and item details.

### Background schedule and delivery

The Worker now has a `scheduled()` handler that checks due D1 reminders and adds one `calendar` entry to the existing Notification Center. It skips disabled accounts and reminders more than 24 hours past their planned time. Delivery does not publish content.

The repository has no Wrangler configuration file, so the Cloudflare Cron Trigger must be enabled for the deployed Worker after deploying this Worker source:

1. Open Cloudflare Workers & Pages and select the existing `creatorkit-ai` Worker.
2. Deploy the Worker source that contains the `scheduled()` handler.
3. Open **Settings → Triggers → Cron Triggers** and add `*/15 * * * *`.

The trigger checks every 15 minutes. The notification appears in the TrivexaAI in-app bell (the bell refreshes while the page is open and checks again when reopened). It is not a Windows/browser push notification when the website is closed. No push vendor, email/SMS delivery, paid API, or auto-publishing integration is used.

## Cloud project restore coverage

The current main-branch restore path uses an authenticated, owner-scoped `cloud_project_get` Worker read and a versioned `trivexaai.cloud-project` manifest. The browser validates schema/version/tool, bounded JSON structure and size before asking for confirmation. Photo Editor and Video Studio create a new local project with insert-only IndexedDB writes; they do not overwrite an existing project. Original media blobs are never transferred. Photo Editor stores visible missing-image placeholders, and Video Studio stores missing-asset records and warns when the restored editor opens. Users must reselect/reimport source media on this device.

AI Shorts Maker restore is also wired on the current main branch. It restores the project settings, transcript, highlights, captions and metadata into a new local IndexedDB record, then opens the normal Resume flow with an explicit source-video-missing state. The original source video is not uploaded or restored; the user must select it again on this device. All three editor restore paths use insert-only writes so an ID collision cannot silently overwrite an existing local project.

The notification bell is mounted on the public Creator Hub and authenticated Account page. It supports opening a notice, marking one notice read without navigation, and marking all notices read. Worker reads and mutations are scoped to the Firebase-authenticated UID.
