import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(resolve(root, "index.html"), "utf8");
const toolsJs = readFileSync(resolve(root, "index-tools.js"), "utf8");
const worker = readFileSync(resolve(root, "cloudflare-worker/trivexaai-worker-auth.js"), "utf8");

test("Creator Hub tool cards have unique guide destinations and generate the sitemap directory", () => {
  const cards = Array.from(html.matchAll(/<button class="tool" data-tool="([^"]+)" data-guide-href="([^"]+)"/g));
  const ids = cards.map(match => match[1]);
  assert.equal(cards.length, 18, "the current Creator Hub should expose 18 registered tool cards");
  assert.equal(new Set(ids).size, ids.length, "tool IDs must be unique");
  for (const match of cards) {
    assert.ok(existsSync(resolve(root, match[2])), "missing guide page: " + match[2]);
  }
  assert.match(html, /syncCreatorHubToolRegistry/);
  assert.match(html, /list\.replaceChildren\(fragment\)/);
  assert.match(html, /Explore .*AI Tools/);
});

test("tool hash routing consumes the incoming hash before opening a workspace", () => {
  const replaceAt = html.indexOf("trivexaHubToolHashConsumed:true");
  const clickAt = html.indexOf("card.click();", replaceAt);
  assert.ok(replaceAt >= 0, "incoming tool hash should be consumed");
  assert.ok(clickAt > replaceAt, "hash should be cleared before workspace click");
});

test("Recent Results keeps media local and exposes authenticated cloud text history actions", () => {
  for (const action of ["recent_result_list", "recent_result_save", "recent_result_delete", "recent_result_clear"]) {
    assert.ok(toolsJs.includes(action), "frontend is missing " + action);
    assert.ok(worker.includes(action), "Worker is missing " + action);
  }
  assert.match(toolsJs, /record\.kind === "text" \? await saveCloudRecentResult\(record\) : null/);
  assert.match(toolsJs, /Media file saved on this device only/);
  assert.match(html, /Images, audio and video files stay on this device only/);
  assert.match(worker, /WHERE uid=\?/);
});
