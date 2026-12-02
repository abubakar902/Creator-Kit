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

## Future Content Calendar event contract (not implemented yet)

The Content Calendar is a future feature. It must create only minimal reminder metadata, never upload draft content or media to the notification system.

Suggested authenticated Worker request shape:

```json
{
  "action": "calendar_reminder_upsert",
  "itemId": "calendar-item-id",
  "title": "Video title",
  "platform": "youtube",
  "plannedAt": 1796209200,
  "remindAt": 1796205600,
  "status": "scheduled"
}
```

The Worker must derive UID from the Firebase token and validate:
- `itemId` is a bounded stable identifier.
- `title` is plain text, trimmed and limited to 100 characters.
- `platform` is from an explicit allowlist.
- `plannedAt` and `remindAt` are valid Unix timestamps, with `remindAt` no later than `plannedAt`.
- Only scheduled/draft items with an active reminder can be queued.

Use a D1 reminder row containing only UID, item ID, title, platform, planned timestamp, reminder timestamp, status and sent/cancelled state. Upsert on reschedule, cancel on delete, and suppress/cancel immediately when status becomes Published. Deduplicate each delivery by UID + item ID + reminder timestamp. Never claim that content was published; a reminder is only a reminder.

### Background scheduling dependency

No Wrangler configuration file or existing `scheduled()` handler is present in this repository, and the Content Calendar data model does not exist yet. Therefore background reminder scheduling is deliberately not enabled in this change. A browser timer would not run reliably while the site is closed.

When the Content Calendar is built, add a Cloudflare Cron Trigger to the existing Worker deployment, for example `*/15 * * * *`, and implement the Worker `scheduled(controller, env, ctx)` handler to select due D1 reminders, insert one in-app notification per dedupe key, and mark each reminder sent in the same safe processing flow. Configure the Cron Trigger in the Cloudflare dashboard (Worker > Settings/Triggers > Cron Triggers) or add `[triggers]\ncrons = ["*/15 * * * *"]` to the Wrangler config used for deployment. The owner must deploy that Worker configuration before reminders can run with the browser closed.

No auto-publishing, external notification vendors, paid storage, or paid APIs are part of this contract.


## Cloud project restore coverage

The current main-branch restore path uses an authenticated, owner-scoped `cloud_project_get` Worker read and a versioned `trivexaai.cloud-project` manifest. The browser validates schema/version/tool, bounded JSON structure and size before asking for confirmation. Photo Editor and Video Studio create a new local project with insert-only IndexedDB writes; they do not overwrite an existing project. Original media blobs are never transferred. Photo Editor stores visible missing-image placeholders, and Video Studio stores missing-asset records and warns when the restored editor opens. Users must reselect/reimport source media on this device.

AI Shorts Maker restore is also wired on the current main branch. It restores the project settings, transcript, highlights, captions and metadata into a new local IndexedDB record, then opens the normal Resume flow with an explicit source-video-missing state. The original source video is not uploaded or restored; the user must select it again on this device. All three editor restore paths use insert-only writes so an ID collision cannot silently overwrite an existing local project.

The notification bell is mounted on the public Creator Hub and authenticated Account page. It supports opening a notice, marking one notice read without navigation, and marking all notices read. Worker reads and mutations are scoped to the Firebase-authenticated UID.
