import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js", import.meta.url), "utf8");

test("Channel Doctor initializes isolated cloud medical-record tables", () => {
  for (const table of [
    "channel_doctor_channels",
    "channel_doctor_cases",
    "channel_doctor_checkups",
    "channel_doctor_treatments",
    "channel_doctor_conversations",
    "channel_doctor_followups"
  ]) {
    assert.match(worker, new RegExp("CREATE TABLE IF NOT EXISTS " + table));
  }
  assert.match(worker, /REFERENCES users\(uid\) ON DELETE CASCADE/);
  assert.match(worker, /REFERENCES channel_doctor_channels\(id\) ON DELETE CASCADE/);
});

test("medical record tables enforce owner-scoped lookup indexes and controlled statuses", () => {
  assert.match(worker, /idx_cd_channels_uid_updated/);
  assert.match(worker, /idx_cd_cases_uid_channel/);
  assert.match(worker, /idx_cd_checkups_uid_channel_created/);
  assert.match(worker, /idx_cd_treatments_uid_case/);
  assert.match(worker, /idx_cd_conversations_uid_case/);
  assert.match(worker, /idx_cd_followups_uid_due/);
  assert.match(worker, /'pending','in_progress','completed','needs_improvement','not_required'/);
  assert.match(worker, /'upcoming','due_today','overdue','completed'/);
});

test("schema initialization occurs only after active Advanced Access is verified", () => {
  const access = worker.indexOf('if (a === "channel_doctor_workspace_access")');
  const schema = worker.indexOf("await ensureChannelDoctorMedicalSchema(env)", access);
  const allowed = worker.indexOf("if (!allowed)", access);
  assert.ok(access >= 0 && allowed > access && schema > allowed);
  assert.match(worker.slice(access, schema), /user\.status === "active"/);
});
