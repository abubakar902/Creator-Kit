import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url);
const read = p => readFile(new URL(p, root), "utf8");

test("Brand Kit assigns each new kit to the signed-in Firebase UID", async () => {
  const h = await read("brand-kit/index.html");
  assert.match(h, /ownerUid=auth\.currentUser\.uid/);
  assert.match(h, /ownerUid,name/);
  assert.match(h, /assertOwner\(\)/);
});

test("Brand Kit lists, selects, edits and deletes only kits owned by the current UID", async () => {
  const h = await read("brand-kit/index.html");
  assert.match(h, /filter\(item=>item\.ownerUid===ownerUid\)/);
  assert.match(h, /current\.ownerUid!==ownerUid/);
  assert.match(h, /prior\.ownerUid!==ownerUid/);
  assert.ok(h.includes('trivexaai_brand_kit_selected:"+ownerUid'));
});

test("Brand Kit preserves unowned legacy records without exposing or auto-assigning them", async () => {
  const h = await read("brand-kit/index.html");
  assert.match(h, /Older kits without an account owner are preserved locally but hidden for privacy/);
  assert.match(h, /filter\(item=>item\.ownerUid===ownerUid\)/);
  assert.doesNotMatch(h, /put\(\{[^}]*ownerUid:[^}]*\}\)/);
});

test("Brand Kit reloads when the authenticated account changes", async () => {
  const h = await read("brand-kit/index.html");
  assert.match(h, /trivexaai-auth-state/);
  assert.match(h, /auth\?\.currentUser\?\.uid!==ownerUid/);
});
