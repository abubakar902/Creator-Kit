import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import worker from "../cloudflare-worker/trivexaai-worker-auth.js";

const FIREBASE_PROJECT_ID = "trivexaai-test";
const FIREBASE_CERTS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const ALLOWED_ORIGIN = "https://abubakar902.github.io";

const keyPair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"]
);
const publicJwk = { ...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)), kid: "test-kid-1", alg: "RS256", use: "sig" };

function b64uEncode(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  return Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function signTestJwt({ sub = "user-1", email = "creator@gmail.com", name = "Creator", email_verified = true, sign_in_provider = "google.com" } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64uEncode(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test-kid-1" }));
  const payload = b64uEncode(JSON.stringify({
    iss: "https://securetoken.google.com/" + FIREBASE_PROJECT_ID,
    aud: FIREBASE_PROJECT_ID,
    sub,
    email,
    name,
    email_verified,
    auth_time: now - 10,
    iat: now - 10,
    exp: now + 3600,
    firebase: { sign_in_provider }
  }));
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    keyPair.privateKey,
    new TextEncoder().encode(`${header}.${payload}`)
  );
  return `${header}.${payload}.${b64uEncode(signature)}`;
}

function createTestD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE users (
      uid TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      advanced_access TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL
    );
    CREATE TABLE user_activity (
      id TEXT PRIMARY KEY,
      uid TEXT NOT NULL,
      action TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE admin_audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_uid TEXT NOT NULL,
      target_uid TEXT,
      action TEXT NOT NULL,
      details_json TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE invite_codes (
      id TEXT PRIMARY KEY,
      code_hash TEXT NOT NULL,
      access_level TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      max_uses INTEGER NOT NULL,
      uses INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active'
    );
    CREATE TABLE api_rate_limits_v2 (
      rate_key TEXT PRIMARY KEY NOT NULL,
      window_start INTEGER NOT NULL,
      request_count INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE channel_doctor_rate_reservations (
      rate_key TEXT PRIMARY KEY NOT NULL,
      window_start INTEGER NOT NULL,
      reservation_id TEXT NOT NULL
    );
    CREATE TABLE tool_usage_rejections (
      id TEXT PRIMARY KEY NOT NULL,
      uid TEXT NOT NULL,
      action TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE user_notifications (
      id TEXT PRIMARY KEY NOT NULL,
      uid TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      href TEXT NOT NULL DEFAULT '',
      dedupe_key TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      read_at INTEGER,
      UNIQUE(uid, dedupe_key)
    );
    CREATE TABLE calendar_reminders (
      uid TEXT NOT NULL,
      item_id TEXT NOT NULL,
      title TEXT NOT NULL,
      platform TEXT NOT NULL,
      planned_at INTEGER NOT NULL,
      remind_at INTEGER NOT NULL,
      status TEXT NOT NULL,
      cancelled_at INTEGER,
      sent_at INTEGER,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(uid, item_id)
    );
    CREATE TABLE cloud_projects (
      id TEXT PRIMARY KEY NOT NULL,
      uid TEXT NOT NULL,
      tool TEXT NOT NULL,
      name TEXT NOT NULL,
      manifest_key TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE cloud_project_assets (
      uid TEXT NOT NULL,
      project_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      total_chunks INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(uid, project_id, asset_id)
    );
    CREATE TABLE activity_sessions (
      session_id TEXT PRIMARY KEY NOT NULL,
      uid TEXT NOT NULL,
      tool_id TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      last_seen_at INTEGER NOT NULL
    );
    CREATE TABLE channel_doctor_channels (
      id TEXT PRIMARY KEY NOT NULL, uid TEXT NOT NULL, channel_name TEXT NOT NULL,
      channel_url TEXT NOT NULL DEFAULT '', channel_id TEXT NOT NULL DEFAULT '',
      niche TEXT NOT NULL, language TEXT NOT NULL DEFAULT '', content_format TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '', audience TEXT NOT NULL DEFAULT '', goal TEXT NOT NULL DEFAULT '',
      subscribers INTEGER, average_views INTEGER, recent_videos_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, archived_at INTEGER
    );
  `);

  const normalizeSql = sql => {
    const trimmed = sql.trim().replace(/;+\s*$/, "");
    // Node's SQLite supports RETURNING, DELETE, INSERT, UPDATE, SELECT directly.
    return trimmed;
  };

  const makeBound = (sql, params = []) => {
    const stmt = sqlite.prepare(normalizeSql(sql));
    return {
      async first() {
        const row = stmt.get(...params);
        return row === undefined ? null : row;
      },
      async all() {
        const results = stmt.all(...params);
        return { success: true, results };
      },
      async run() {
        const info = stmt.run(...params);
        return { success: true, meta: { changes: Number(info.changes || 0) } };
      }
    };
  };

  return {
    sqlite,
    prepare(sql) {
      return {
        bind(...params) {
          return makeBound(sql, params);
        },
        async first() {
          return makeBound(sql).first();
        },
        async all() {
          return makeBound(sql).all();
        },
        async run() {
          return makeBound(sql).run();
        }
      };
    },
    async batch(statements) {
      const out = [];
      for (const st of statements) out.push(await st.run());
      return out;
    }
  };
}

const TEST_CHANNEL_ID = "00000000-0000-4000-8000-000000000001";
const testChannelByUid = new Map();
let testChannelSequence = 0;
function seedChannel(db, uid, id) {
  const now = Math.floor(Date.now() / 1000);
  db.sqlite.prepare("INSERT INTO channel_doctor_channels(id,uid,channel_name,niche,created_at,updated_at) VALUES(?,?,?,?,?,?)")
    .run(id,uid,"Test Channel","Education",now,now);
}
function seedUser(db, { uid, email, role = "user", status = "active", advancedAccess = "pending" }) {
  const now = Math.floor(Date.now() / 1000);
  db.sqlite.prepare(
    "INSERT INTO users(uid,email,display_name,photo_url,role,status,advanced_access,created_at,updated_at,last_seen_at) VALUES(?,?,?,?,?,?,?,?,?,?)"
  ).run(uid, email, uid, "", role, status, advancedAccess, now, now, now);
  const suffix=(++testChannelSequence).toString(16).padStart(12,"0");
  const channelId="00000000-0000-4000-8000-"+suffix;
  testChannelByUid.set(uid,channelId);
  seedChannel(db,uid,channelId);
}

function validAiPayloadJson() {
  return JSON.stringify({
    scores: {
      // Attempt to spoof top-level score/coverage; Worker must ignore and recompute from criteria!
      readiness: {
        score: 99,
        coverage: 99,
        criteria: [
          { name: "Channel positioning clarity", rating: 4, reason: "Clear positioning." },
          { name: "Audience definition", rating: 4, reason: "Defined audience." },
          { name: "Description and metadata", rating: 3, reason: "Solid description." },
          { name: "Content pillar consistency", rating: 4, reason: "Consistent niche." },
          { name: "Publishing plan clarity", rating: 3, reason: "Goal provided." }
        ]
      },
      title: {
        criteria: [
          { name: "Topic relevance", rating: 5, reason: "On topic." },
          { name: "Clarity", rating: 4, reason: "Clear phrasing." },
          { name: "Specificity", rating: 4, reason: "Concrete deliverables." },
          { name: "Accuracy", rating: 4, reason: "Matches channel scope." },
          { name: "Readability", rating: 5, reason: "Easy to scan." }
        ]
      },
      description: {
        criteria: [
          { name: "Opening clarity", rating: 4, reason: "Good hook." },
          { name: "Topic relevance", rating: 4, reason: "Relevant." },
          { name: "Useful information", rating: 3, reason: "Includes schedule." },
          { name: "Natural keyword usage", rating: 4, reason: "Natural phrasing." },
          { name: "Readability and structure", rating: 4, reason: "Clean structure." }
        ]
      },
      strategy: {
        criteria: [
          { name: "Niche consistency", rating: 4, reason: "Focused niche." },
          { name: "Audience relevance", rating: 4, reason: "Fits beginners." },
          { name: "Content pillars", rating: 4, reason: "Clear pillars." },
          { name: "Originality and differentiation", rating: null, reason: "Limited sample." },
          { name: "Sustainable planning", rating: 4, reason: "Realistic scope." }
        ]
      }
    },
    sections: {
      overview: "Focused tutorial channel targeting beginner developers.",
      overviewSource: "verified_public", // spoof attempt — must be overwritten by Worker!
      seo: "Lead with the concrete viewer benefit in the first line of descriptions.",
      thumbnail: "Fake visual inspection claim — must be overwritten by Worker!",
      strategy: ["Build a 3-part starter series", "Keep tutorials under 12 minutes", "Standardize playlist grouping"],
      ideas: ["HTML & CSS in 20 Minutes", "First JavaScript Project", "Debugging Basics", "Responsive Grid Guide", "Common Beginner Bugs"],
      competitors: "Competitor comparison grounded in submitted channel RSS feeds.",
      treatments: [{ title: "Clarify the channel promise", problem: "The channel description does not clearly state the viewer benefit.", evidence: "The supplied description names the subject but not the outcome.", severity: "medium", instructions: "Rewrite the first two lines to explain who the channel helps and what viewers will learn.", priority: 2, followupDays: 14 }]
    }
  });
}

function makeRssXml(channelTitle, entries) {
  const items = entries.map(e => `
    <entry>
      <yt:videoId>${e.videoId}</yt:videoId>
      <title>${e.title}</title>
      <published>${e.published || "2026-12-01T12:00:00+00:00"}</published>
    </entry>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"><title>${channelTitle}</title>${items}</feed>`;
}

function makeEnv(db, overrides = {}) {
  return {
    TRIVEXA_DB: db,
    FIREBASE_PROJECT_ID: FIREBASE_PROJECT_ID,
    ADMIN_EMAIL: "admin@gmail.com",
    GEMINI_API_KEY: "test-gemini-key",
    OPENROUTER_API_KEY: "test-openrouter-key",
    ...overrides
  };
}

async function sendWorker(env, body, { token = null, ip = "203.0.113.10", origin = ALLOWED_ORIGIN } = {}) {
  if(token && body?.channelId===TEST_CHANNEL_ID){
    try{
      const uid=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString()).sub;
      const mapped=testChannelByUid.get(uid);
      if(mapped)body={...body,channelId:mapped};
    }catch{}
  }
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
  if (origin) headers.Origin = origin;
  if (token) headers.Authorization = `Bearer ${token}`;
  const req = new Request("https://creatorkit-ai.example.workers.dev/", {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  return worker.fetch(req, env);
}

function validAuditBody(overrides = {}) {
  return {
    action: "channel_doctor_audit",
    toolId: "channel-doctor",
    channelId: TEST_CHANNEL_ID,
    input: {
      channel: {
        kind: "channel_id",
        channelId: "UC1234567890123456789012",
        url: "https://www.youtube.com/channel/UC1234567890123456789012"
      },
      channelName: "Code Starter",
      niche: "Web development tutorials",
      language: "English",
      format: "Long-form videos",
      description: "Step-by-step web development lessons for beginners.",
      audience: "Students and new developers",
      goal: "Build a consistent content strategy",
      subscribers: 1200,
      averageViews: 350,
      recentVideos: ["Learn HTML Basics", "CSS Flexbox Tutorial"],
      competitors: ["https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa"],
      ...(overrides.input || {})
    },
    evidence: {
      thumbnailMetadata: [
        { name: "thumb1.png", width: 1280, height: 720, aspectRatio: 1.78, meanBrightness: 140, sampledLuminanceRange: 180, source: "verified_public" }
      ],
      userProvided: { channelName: "Spoofed" },
      ...(overrides.evidence || {})
    },
    ...overrides.topLevel
  };
}

function installFetchMock({ rssHandler, geminiHandler, openRouterHandler, fetchedUrls = [] } = {}) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    fetchedUrls.push(url);
    if (url === FIREBASE_CERTS_URL) {
      return Response.json({ keys: [publicJwk] });
    }
    if (url.startsWith("https://www.youtube.com/feeds/videos.xml?channel_id=")) {
      if (rssHandler) return rssHandler(url, init);
      const id = decodeURIComponent(url.split("channel_id=")[1] || "");
      return new Response(makeRssXml("Mock Channel " + id.slice(-4), [
        { videoId: "dQw4w9WgXcQ", title: "Verified Public Upload 1 &amp; Guide" }
      ]), { status: 200, headers: { "Content-Type": "application/atom+xml" } });
    }
    if (url.startsWith("https://generativelanguage.googleapis.com/")) {
      if (geminiHandler) return geminiHandler(url, init);
      return Response.json({
        candidates: [{ content: { parts: [{ text: validAiPayloadJson() }] } }]
      });
    }
    if (url === "https://openrouter.ai/api/v1/chat/completions") {
      if (openRouterHandler) return openRouterHandler(url, init);
      return Response.json({
        choices: [{ message: { content: validAiPayloadJson() } }]
      });
    }
    throw new Error("Blocked unexpected outbound fetch to: " + url);
  };
  return () => { globalThis.fetch = originalFetch; };
}

test("1. Unauthenticated requests are rejected with 401", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    const env = makeEnv(db);
    const resAccess = await sendWorker(env, { action: "channel_doctor_workspace_access" });
    assert.equal(resAccess.status, 401);
    assert.equal((await resAccess.json()).code, "AUTH_REQUIRED");

    const resAudit = await sendWorker(env, validAuditBody());
    assert.equal(resAudit.status, 401);
    assert.equal((await resAudit.json()).code, "AUTH_REQUIRED");

    const resBadJwt = await sendWorker(env, { action: "channel_doctor_workspace_access" }, { token: "bad.jwt.token" });
    assert.equal(resBadJwt.status, 401);
  } finally {
    restore();
  }
});

test("2. Suspended and banned accounts are rejected with 403", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    seedUser(db, { uid: "susp-1", email: "susp1@gmail.com", status: "suspended", advancedAccess: "approved" });
    seedUser(db, { uid: "ban-1", email: "ban1@gmail.com", status: "banned", advancedAccess: "approved" });
    const env = makeEnv(db);

    const tokenSusp = await signTestJwt({ sub: "susp-1", email: "susp1@gmail.com" });
    const res1 = await sendWorker(env, { action: "channel_doctor_workspace_access" }, { token: tokenSusp });
    assert.equal(res1.status, 403);
    assert.equal((await res1.json()).code, "ACCOUNT_SUSPENDED");

    const res2 = await sendWorker(env, validAuditBody(), { token: tokenSusp });
    assert.equal(res2.status, 403);
    assert.equal((await res2.json()).code, "ACCOUNT_SUSPENDED");

    const tokenBan = await signTestJwt({ sub: "ban-1", email: "ban1@gmail.com" });
    const res3 = await sendWorker(env, validAuditBody(), { token: tokenBan });
    assert.equal(res3.status, 403);
    assert.equal((await res3.json()).code, "ACCOUNT_BANNED");
  } finally {
    restore();
  }
});

test("3. Active account without Advanced Access is denied even if client spoofs role/uid", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    seedUser(db, { uid: "pending-1", email: "pending1@gmail.com", role: "user", status: "active", advancedAccess: "pending" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "pending-1", email: "pending1@gmail.com" });

    const res1 = await sendWorker(env, { action: "channel_doctor_workspace_access", uid: "admin-1", role: "admin" }, { token });
    assert.equal(res1.status, 403);
    assert.equal((await res1.json()).code, "ADVANCED_ACCESS_REQUIRED");

    const res2 = await sendWorker(env, validAuditBody({ topLevel: { uid: "admin-1", role: "admin" } }), { token });
    assert.equal(res2.status, 403);
    assert.equal((await res2.json()).code, "ADVANCED_ACCESS_REQUIRED");

    const records = await sendWorker(env, { action: "channel_doctor_channel_list" }, { token });
    assert.equal(records.status, 403);
    assert.equal((await records.json()).code, "ADVANCED_ACCESS_REQUIRED");
  } finally {
    restore();
  }
});

test("4 & 5. Approved Advanced Access account and Admin account are allowed", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    seedUser(db, { uid: "adv-1", email: "adv1@gmail.com", role: "user", status: "active", advancedAccess: "approved" });
    seedUser(db, { uid: "admin-1", email: "admin@gmail.com", role: "admin", status: "active", advancedAccess: "pending" });
    const env = makeEnv(db);

    const tokenAdv = await signTestJwt({ sub: "adv-1", email: "adv1@gmail.com" });
    const resAdv = await sendWorker(env, { action: "channel_doctor_workspace_access" }, { token: tokenAdv });
    assert.equal(resAdv.status, 200);
    assert.deepEqual(await resAdv.json(), { allowed: true, workspace: "channel-doctor", access: "approved", providerDiagnosticsAvailable: false });

    const tokenAdmin = await signTestJwt({ sub: "admin-1", email: "admin@gmail.com" });
    const resAdmin = await sendWorker(env, { action: "channel_doctor_workspace_access" }, { token: tokenAdmin });
    assert.equal(resAdmin.status, 200);
    const adminAccess = await resAdmin.json();
    assert.equal(adminAccess.allowed, true);
    assert.equal(adminAccess.providerDiagnosticsAvailable, true);

    const resAdminAudit = await sendWorker(env, validAuditBody(), { token: tokenAdmin });
    assert.equal(resAdminAudit.status, 200);
    assert.equal((await resAdminAudit.json()).provider, "gemini-primary");
  } finally {
    restore();
  }
});

test("6, 7, 8, 9. Server-side validation blocks invalid toolId, channelId, arbitrary URL injection, invalid competitors, metrics, and thumbnail bytes", async () => {
  const fetchedUrls = [];
  const restore = installFetchMock({ fetchedUrls });
  try {
    const db = createTestD1();
    const env = makeEnv(db);
    let userSeq = 0;
    const sendAsFreshUser = async body => {
      const uid = `val-${++userSeq}`;
      const email = `${uid}@gmail.com`;
      seedUser(db, { uid, email, advancedAccess: "approved" });
      const token = await signTestJwt({ sub: uid, email });
      return sendWorker(env, body, { token });
    };

    // 6. Invalid / missing toolId
    let res = await sendAsFreshUser(validAuditBody({ topLevel: { toolId: "other-tool" } }));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, "CHANNEL_DOCTOR_TOOL_MISMATCH");

    res = await sendAsFreshUser(validAuditBody({ topLevel: { toolId: "" } }));
    assert.equal(res.status, 400);

    // 7. Invalid channel ID
    res = await sendAsFreshUser(validAuditBody({
      input: { channel: { kind: "channel_id", channelId: "UCshort" } }
    }));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, "INVALID_CHANNEL_ID");

    // 8. Arbitrary URL injection attempts (channel.url, channelUrl, kind=none+url, watch URL)
    for (const badInput of [
      { channel: { kind: "channel_id", channelId: "UC1234567890123456789012", url: "https://evil.com/ssrf" } },
      { channelUrl: "http://169.254.169.254/latest/meta-data/" },
      { channel: { kind: "none", url: "https://evil.com/rss.xml" } },
      { channelUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }
    ]) {
      res = await sendAsFreshUser(validAuditBody({ input: badInput }));
      assert.equal(res.status, 400);
    }

    // 9. Invalid competitor inputs
    for (const badCompetitors of [
      "not-an-array",
      ["Comp 1", "Comp 2", "Comp 3", "Comp 4"],
      [12345],
      ["https://evil.com/feed.xml"],
      ["https://www.youtube.com/channel/bad-id"],
      ["UCnotlongenough"]
    ]) {
      res = await sendAsFreshUser(validAuditBody({ input: { competitors: badCompetitors } }));
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, "INVALID_COMPETITOR_INPUT");
    }

    // Numeric & array & length & media bytes checks
    res = await sendAsFreshUser(validAuditBody({ input: { subscribers: -1 } }));
    assert.equal(res.status, 400);
    res = await sendAsFreshUser(validAuditBody({ input: { averageViews: "500" } }));
    assert.equal(res.status, 400);
    res = await sendAsFreshUser(validAuditBody({ input: { averageViews: 12.5 } }));
    assert.equal(res.status, 400);
    res = await sendAsFreshUser(validAuditBody({ input: { recentVideos: Array(16).fill("Video") } }));
    assert.equal(res.status, 400);
    res = await sendAsFreshUser(validAuditBody({ input: { description: "a".repeat(5001) } }));
    assert.equal(res.status, 400);
    res = await sendAsFreshUser(validAuditBody({
      evidence: { thumbnailMetadata: [{ name: "t.png", dataUrl: "data:image/png;base64,AAAA" }] }
    }));
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, "MEDIA_NOT_ALLOWED");

    // Verify ZERO outbound calls were made to any injected or RSS URL during validation failures!
    assert.equal(fetchedUrls.some(u => u.includes("evil.com") || u.includes("169.254") || u.includes("youtube.com")), false);
  } finally {
    restore();
  }
});

test("9a. Owner-only Gemini 3.1 Flash-Lite full-audit diagnostic validates JSON without consuming audit quota", async () => {
  const fetched = [];
  const restore = installFetchMock({
    fetchedUrls: fetched,
    geminiHandler: async () => Response.json({ candidates: [{ content: { parts: [{ text: validAiPayloadJson() }] } }] })
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "diagnostic-owner", email: "admin@gmail.com", role: "admin", advancedAccess: "approved" });
    const token = await signTestJwt({ sub: "diagnostic-owner", email: "admin@gmail.com" });
    const res = await sendWorker(makeEnv(db), { action: "channel_doctor_provider_diagnostic" }, { token });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.auditQuotaUsed, false);
    assert.equal(data.providers.gemini.ok, true);
    assert.equal(data.providers.gemini.model, "gemini-3.1-flash-lite");
    assert.equal(data.providers.gemini.jsonValid, true);
    assert.equal(data.providers.gemini.auditStructureValid, true);
    assert.equal(data.providerQuotaRequests, 1);
    assert.ok(fetched.some(url => url.includes("generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent")));
    assert.equal(fetched.some(url => url.includes("openrouter.ai")), false);
    const reservations = db.sqlite.prepare("SELECT COUNT(*) AS total FROM channel_doctor_rate_reservations").get();
    assert.equal(reservations.total, 0, "Provider diagnostics must not consume audit quota");
  } finally { restore(); }
});

test("9b. Provider diagnostics reject non-owner admins and regular users", async () => {
  const fetched = [];
  const restore = installFetchMock({ fetchedUrls: fetched });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "diagnostic-other-admin", email: "otheradmin@gmail.com", role: "admin", advancedAccess: "approved" });
    seedUser(db, { uid: "diagnostic-regular", email: "regular@gmail.com", advancedAccess: "approved" });
    const env = makeEnv(db);
    for (const item of [
      { uid: "diagnostic-other-admin", email: "otheradmin@gmail.com" },
      { uid: "diagnostic-regular", email: "regular@gmail.com" }
    ]) {
      const token = await signTestJwt({ sub: item.uid, email: item.email });
      const res = await sendWorker(env, { action: "channel_doctor_provider_diagnostic" }, { token });
      assert.equal(res.status, 403);
      assert.equal((await res.json()).code, "OWNER_REQUIRED");
    }
    assert.equal(fetched.some(url => url.includes("generativelanguage.googleapis.com") || url.includes("openrouter.ai")), false);
  } finally { restore(); }
});

test("9c. Gemini 3.8 diagnostic reports failures without exposing API keys", async () => {
  const restore = installFetchMock({
    geminiHandler: async () => Response.json({ error: { message: "Gemini temporarily overloaded" } }, { status: 503 }),
    openRouterHandler: async () => Response.json({ error: { message: "OpenRouter temporarily overloaded" } }, { status: 503 })
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "diagnostic-fail-owner", email: "admin@gmail.com", role: "admin", advancedAccess: "approved" });
    const token = await signTestJwt({ sub: "diagnostic-fail-owner", email: "admin@gmail.com" });
    const res = await sendWorker(makeEnv(db), { action: "channel_doctor_provider_diagnostic" }, { token });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, false);
    assert.equal(data.providers.gemini.httpStatus, 503);
    assert.equal(data.auditQuotaUsed, false);
    const serialized = JSON.stringify(data);
    assert.equal(serialized.includes("test-gemini-key"), false);
    assert.equal(serialized.includes("test-openrouter-key"), false);
  } finally { restore(); }
});

test("10. Account rate limits enforce 2 audits per rolling 24 hours and 3 requests per minute", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    seedUser(db, { uid: "rate-u1", email: "rateu1@gmail.com", advancedAccess: "approved" });
    seedUser(db, { uid: "rate-u2", email: "rateu2@gmail.com", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token1 = await signTestJwt({ sub: "rate-u1", email: "rateu1@gmail.com" });

    // Two distinct saved channels may each run their first checkup.
    const channel2 = "00000000-0000-4000-8000-000000000002";
    const channel3 = "00000000-0000-4000-8000-000000000003";
    seedChannel(db,"rate-u1",channel2);seedChannel(db,"rate-u1",channel3);
    const r1 = await sendWorker(env, validAuditBody(), { token: token1, ip: "198.51.100.1" });
    assert.equal(r1.status, 200);
    const r2 = await sendWorker(env, validAuditBody({topLevel:{channelId:channel2}}), { token: token1, ip: "198.51.100.1" });
    assert.equal(r2.status, 200);

    // 3rd valid audit within rolling 24h is blocked by the account quota.
    const r3 = await sendWorker(env, validAuditBody({topLevel:{channelId:channel3}}), { token: token1, ip: "198.51.100.99" });
    assert.equal(r3.status, 429);
    assert.equal((await r3.json()).code, "CHANNEL_DOCTOR_ACCOUNT_RATE_LIMITED");

    // Simulate 24h + 1s passing for the oldest slot only (rolling window check)
    db.sqlite.prepare("UPDATE channel_doctor_rate_reservations SET window_start = window_start - 86401 WHERE rate_key = ?")
      .run("cd24:acct:rate-u1:0");
    // Reset per-minute counter for clean rolling-24h test
    db.sqlite.prepare("DELETE FROM api_rate_limits_v2 WHERE rate_key LIKE 'account:rate-u1:%'").run();

    const rAfter24h = await sendWorker(env, validAuditBody({topLevel:{channelId:channel3}}), { token: token1, ip: "198.51.100.99" });
    assert.equal(rAfter24h.status, 200);

    // 3 audit requests per minute per account check
    const token2 = await signTestJwt({ sub: "rate-u2", email: "rateu2@gmail.com" });
    for (let i = 0; i < 3; i++) {
      const invalidReq = await sendWorker(env, validAuditBody({ topLevel: { toolId: "wrong" } }), { token: token2, ip: "198.51.100.2" });
      assert.equal(invalidReq.status, 400);
    }
    const fourthInMinute = await sendWorker(env, validAuditBody(), { token: token2, ip: "198.51.100.2" });
    assert.equal(fourthInMinute.status, 429);
    assert.equal((await fourthInMinute.json()).code, "TOOL_RATE_LIMITED");
  } finally {
    restore();
  }
});

test("11. IP rate limit enforces 10 audits per rolling 24 hours and never stores raw IP", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    const env = makeEnv(db);
    const rawIp = "203.0.113.77";

    for (let i = 1; i <= 11; i++) {
      seedUser(db, { uid: `ip-u${i}`, email: `ipu${i}@gmail.com`, advancedAccess: "approved" });
    }

    // 10 accounts x 1 first checkup = 10 audits from the same IP.
    for (let i = 1; i <= 10; i++) {
      const token = await signTestJwt({ sub: `ip-u${i}`, email: `ipu${i}@gmail.com` });
      assert.equal((await sendWorker(env, validAuditBody(), { token, ip: rawIp })).status, 200);
    }

    // 11th account's first audit from same IP is blocked by the IP quota.
    const token6 = await signTestJwt({ sub: "ip-u11", email: "ipu11@gmail.com" });
    const blocked = await sendWorker(env, validAuditBody(), { token: token6, ip: rawIp });
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).code, "CHANNEL_DOCTOR_IP_RATE_LIMITED");

    // Account 6's slot must not be consumed by IP limit rejection
    const retryOtherIp = await sendWorker(env, validAuditBody(), { token: token6, ip: "203.0.113.88" });
    assert.equal(retryOtherIp.status, 200);

    // Verify raw IP is NEVER stored in D1 channel_doctor_rate_reservations
    const rows = db.sqlite.prepare("SELECT rate_key FROM channel_doctor_rate_reservations").all();
    assert.ok(rows.length > 0);
    for (const row of rows) {
      assert.equal(row.rate_key.includes(rawIp), false, "Raw IP must never be stored in D1");
    }
  } finally {
    restore();
  }
});

test("12. Unavailable or oversized YouTube RSS feeds are handled safely without inventing data", async () => {
  const restore = installFetchMock({
    rssHandler: async url => {
      if (url.includes("UC1234567890123456789012")) {
        return new Response("Not Found", { status: 404 });
      }
      // Oversized competitor feed (> 512 KB)
      return new Response("<feed>" + "x".repeat(600000) + "</feed>", { status: 200 });
    }
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "rss-1", email: "rss1@gmail.com", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "rss-1", email: "rss1@gmail.com" });

    const res = await sendWorker(env, validAuditBody(), { token });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.provider, "gemini-primary");
    assert.equal(data.report.sections.publicUploadsSource, "verified_public");
    assert.match(data.report.sections.publicUploads[0], /No public RSS entries could be independently verified/i);
    assert.match(data.report.sections.competitorPublicUploads[0], /No competitor public RSS data could be verified/i);
  } finally {
    restore();
  }
});

test("13. Gemini 3.5 retries temporary overload, then Gemini 3.1 completes the audit", async () => {
  const fetched = [];
  const modelCalls = [];
  const restore = installFetchMock({
    fetchedUrls: fetched,
    geminiHandler: async (url) => {
      const model = url.match(/models\/([^:]+):generateContent/)?.[1] || "unknown";
      modelCalls.push(model);
      if (model === "gemini-3.5-flash-lite") {
        return Response.json({ error: { message: "Gemini temporarily overloaded" } }, { status: 503 });
      }
      return Response.json({ candidates: [{ content: { parts: [{ text: validAiPayloadJson() }] } }] });
    },
    openRouterHandler: async () => { throw new Error("Channel Doctor must never call OpenRouter"); }
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "fallback-user", email: "fallback@gmail.com", advancedAccess: "approved" });
    const token = await signTestJwt({ sub: "fallback-user", email: "fallback@gmail.com" });
    const res = await sendWorker(makeEnv(db), validAuditBody(), { token });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.provider, "gemini-backup");
    assert.equal(modelCalls.filter(model => model === "gemini-3.5-flash-lite").length, 2, "Primary should receive one transient retry");
    assert.equal(modelCalls.filter(model => model === "gemini-3.1-flash-lite").length, 1, "Backup should run after primary retries");
    assert.equal(fetched.some(url => url.includes("openrouter.ai")), false);
  } finally { restore(); }
});

test("13a. Invalid JSON from Gemini 3.5 triggers Gemini 3.1 backup", async () => {
  const fetched = [];
  const restore = installFetchMock({
    fetchedUrls: fetched,
    geminiHandler: async (url) => {
      if (url.includes("gemini-3.5-flash-lite")) {
        return Response.json({ candidates: [{ content: { parts: [{ text: "{not valid json" }] } }] });
      }
      return Response.json({ candidates: [{ content: { parts: [{ text: validAiPayloadJson() }] } }] });
    },
    openRouterHandler: async () => { throw new Error("Channel Doctor must never call OpenRouter"); }
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "invalid-json-user", email: "invalidjson@gmail.com", advancedAccess: "approved" });
    const token = await signTestJwt({ sub: "invalid-json-user", email: "invalidjson@gmail.com" });
    const res = await sendWorker(makeEnv(db), validAuditBody(), { token });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).provider, "gemini-backup");
    assert.ok(fetched.some(url => url.includes("gemini-3.1-flash-lite:generateContent")));
    assert.equal(fetched.some(url => url.includes("openrouter.ai")), false);
  } finally { restore(); }
});

test("13b. If both Gemini models fail, audit quota is released and OpenRouter is never called", async () => {
  const fetched = [];
  const restore = installFetchMock({
    fetchedUrls: fetched,
    geminiHandler: async () => Response.json({ error: { message: "Gemini temporarily overloaded" } }, { status: 503 }),
    openRouterHandler: async () => { throw new Error("Channel Doctor must never call OpenRouter"); }
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "both-fail-user", email: "bothfail@gmail.com", advancedAccess: "approved" });
    const token = await signTestJwt({ sub: "both-fail-user", email: "bothfail@gmail.com" });
    const res = await sendWorker(makeEnv(db), validAuditBody(), { token });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).code, "CHANNEL_DOCTOR_PROVIDERS_FAILED");
    assert.equal(fetched.filter(url => url.includes("gemini-3.5-flash-lite")).length, 2);
    assert.equal(fetched.filter(url => url.includes("gemini-3.1-flash-lite")).length, 2);
    assert.equal(fetched.some(url => url.includes("openrouter.ai")), false);
    const reservations = db.sqlite.prepare("SELECT COUNT(*) AS total FROM channel_doctor_rate_reservations").get();
    assert.equal(reservations.total, 0, "Failed Gemini-only audits must release all quota reservations");
  } finally { restore(); }
});

test("14. Successful audit uses Gemini primary, server-computed rubric scores, and trusted labels", async () => {
  const fetched = [];
  let geminiBody = null;
  const restore = installFetchMock({
    fetchedUrls: fetched,
    geminiHandler: async (_url, init) => {
      geminiBody = JSON.parse(init.body);
      return Response.json({ candidates: [{ content: { parts: [{ text: validAiPayloadJson() }] } }] });
    },
    openRouterHandler: async () => { throw new Error("OpenRouter backup must not run when Gemini succeeds"); }
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "gemini-primary", email: "primary@gmail.com", advancedAccess: "approved" });
    const token = await signTestJwt({ sub: "gemini-primary", email: "primary@gmail.com" });
    const res = await sendWorker(makeEnv(db), validAuditBody(), { token });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.provider, "gemini-primary");
    assert.ok(geminiBody.systemInstruction.parts[0].text.includes("You are TrivexaAI AI Channel Doctor"));
    assert.ok(geminiBody.contents[0].parts[0].text.includes("Audit this channel"));
    assert.equal(data.report.scores.readiness.score, 73);
    assert.equal(data.report.sections.overviewSource, "ai_interpretation");
    assert.match(data.report.sections.thumbnail, /Not assessed by AI/);
    assert.ok(fetched.some(u => u.includes("generativelanguage.googleapis.com")));
    assert.equal(fetched.includes("https://openrouter.ai/api/v1/chat/completions"), false);
  } finally { restore(); }
});

test("15. Existing Worker actions remain backward-compatible", async () => {
  const restore = installFetchMock({
    geminiHandler: async () => Response.json({
      candidates: [{ content: { parts: [{ text: "1. Sample Title Idea" }] } }]
    })
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "reg-1", email: "reg1@gmail.com", advancedAccess: "approved" });
    seedUser(db, { uid: "reg-admin", email: "admin@gmail.com", role: "admin", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "reg-1", email: "reg1@gmail.com" });
    const adminToken = await signTestJwt({ sub: "reg-admin", email: "admin@gmail.com" });

    const authMe = await sendWorker(env, { action: "auth_me" }, { token });
    assert.equal(authMe.status, 200);
    assert.equal((await authMe.json()).access.advancedFeatures, true);

    const notifs = await sendWorker(env, { action: "notification_list" }, { token });
    assert.equal(notifs.status, 200);

    const dash = await sendWorker(env, { action: "dashboard_data" }, { token });
    assert.equal(dash.status, 200);

    const cloudList = await sendWorker(env, { action: "cloud_project_list" }, { token });
    assert.equal(cloudList.status, 200);

    const adminUsers = await sendWorker(env, { action: "admin_list_users" }, { token: adminToken });
    assert.equal(adminUsers.status, 200);

    const ciAccess = await sendWorker(env, { action: "creator_intelligence_workspace_access" }, { token });
    assert.equal(ciAccess.status, 200);

    const genText = await sendWorker(env, { action: "generate_text", toolId: "titles", prompt: "Give a title" }, { token });
    assert.equal(genText.status, 200);
    assert.equal((await genText.json()).text, "1. Sample Title Idea");
  } finally {
    restore();
  }
});

test("16. Concurrency: only one checkup can claim a saved channel's scheduled date", async () => {
  const restore = installFetchMock({
    geminiHandler: async () => {
      await new Promise(resolve => setTimeout(resolve, 15));
      return Response.json({ candidates: [{ content: { parts: [{ text: validAiPayloadJson() }] } }] });
    }
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "conc-acct", email: "concacct@gmail.com", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "conc-acct", email: "concacct@gmail.com" });

    // Send 6 simultaneous requests across distinct IPs so only account limits govern
    const responses = await Promise.all(
      Array.from({ length: 6 }, (_, idx) =>
        sendWorker(env, validAuditBody(), { token, ip: `198.51.101.${idx + 1}` })
      )
    );
    const statuses = responses.map(r => r.status);
    assert.equal(statuses.filter(s => s === 200).length, 1, "Only one checkup may succeed for this channel's scheduled date");
    assert.equal(statuses.every(s => [200,409,429].includes(s)), true, "Competing requests must be rejected by the due-date claim or existing rate limits");

    const acctRows = db.sqlite.prepare("SELECT rate_key FROM channel_doctor_rate_reservations WHERE rate_key LIKE 'cd24:acct:conc-acct:%' ORDER BY rate_key").all();
    assert.equal(acctRows.length, 1, "Only the winning checkup should consume a daily slot");
  } finally {
    restore();
  }
});

test("17. Concurrency: simultaneous requests from multiple accounts on one IP enforce 10/24h IP limit and release failed account reservations", async () => {
  const restore = installFetchMock({
    geminiHandler: async () => {
      await new Promise(resolve => setTimeout(resolve, 15));
      return Response.json({ candidates: [{ content: { parts: [{ text: validAiPayloadJson() }] } }] });
    }
  });
  try {
    const db = createTestD1();
    const env = makeEnv(db);
    const sharedIp = "203.0.113.250";
    const tokens = [];
    for (let i = 1; i <= 15; i++) {
      const uid = `conc-ip-${i}`;
      seedUser(db, { uid, email: `${uid}@gmail.com`, advancedAccess: "approved" });
      tokens.push({ uid, token: await signTestJwt({ sub: uid, email: `${uid}@gmail.com` }) });
    }

    const responses = await Promise.all(
      tokens.map(item => sendWorker(env, validAuditBody(), { token: item.token, ip: sharedIp }))
    );
    const results = await Promise.all(responses.map(async (r, i) => ({ uid: tokens[i].uid, status: r.status, body: await r.json() })));

    const succeeded = results.filter(x => x.status === 200);
    const ipRejected = results.filter(x => x.status === 429 && x.body.code === "CHANNEL_DOCTOR_IP_RATE_LIMITED");
    assert.equal(succeeded.length, 10, "Exactly 10 concurrent audits per IP should succeed");
    assert.equal(ipRejected.length, 5, "Remaining 5 concurrent audits must be blocked by IP limit");

    // Verify exactly 10 unique IP slots allocated and no raw IP stored
    const ipRows = db.sqlite.prepare("SELECT rate_key FROM channel_doctor_rate_reservations WHERE rate_key LIKE 'cd24:ip:%' ORDER BY rate_key").all();
    assert.equal(ipRows.length, 10);
    assert.equal(ipRows.some(r => r.rate_key.includes(sharedIp)), false);

    // Verify all 5 IP-rejected accounts had their account reservations safely released!
    for (const rejected of ipRejected) {
      const leftover = db.sqlite.prepare("SELECT rate_key FROM channel_doctor_rate_reservations WHERE rate_key LIKE ?").all(`cd24:acct:${rejected.uid}:%`);
      assert.equal(leftover.length, 0, `Account reservation for ${rejected.uid} should be released after IP rejection`);

      // Confirm each rejected account can still run 2 audits from a non-limited IP
      const t = tokens.find(x => x.uid === rejected.uid).token;
      assert.equal((await sendWorker(env, validAuditBody(), { token: t, ip: `203.0.114.${rejected.uid.split("-")[2]}` })).status, 200);
    }
  } finally {
    restore();
  }
});

test("18. Concurrency: simultaneous audit requests enforce 3 requests/minute per account without race bypass", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    seedUser(db, { uid: "conc-min", email: "concmin@gmail.com", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "conc-min", email: "concmin@gmail.com" });

    // Send 6 simultaneous requests in the same minute (invalid toolId so 24h audit quota isn't hit before 3/min)
    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        sendWorker(env, validAuditBody({ topLevel: { toolId: "wrong-tool" } }), { token, ip: "198.51.102.5" })
      )
    );
    const statuses = responses.map(r => r.status);
    assert.equal(statuses.filter(s => s === 400).length, 3, "Only 3 requests/min should pass the minute limiter");
    assert.equal(statuses.filter(s => s === 429).length, 3, "Remaining 3 requests/min must return 429");
  } finally {
    restore();
  }
});

test("19. Concurrency: simultaneous provider failures safely release all account and IP reservations", async () => {
  const restore = installFetchMock({
    geminiHandler: async () => {
      await new Promise(resolve => setTimeout(resolve, 15));
      return Response.json({ error: { message: "Provider overloaded" } }, { status: 503 });
    },
    openRouterHandler: async () => Response.json({ error: { message: "Backup unavailable" } }, { status: 503 })
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "conc-fail", email: "concfail@gmail.com", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "conc-fail", email: "concfail@gmail.com" });

    const responses = await Promise.all([
      sendWorker(env, validAuditBody(), { token, ip: "198.51.103.10" }),
      sendWorker(env, validAuditBody(), { token, ip: "198.51.103.10" })
    ]);
    assert.deepEqual(responses.map(r => r.status).sort((a,b)=>a-b), [409, 503]);

    const remainingAcct = db.sqlite.prepare("SELECT rate_key FROM channel_doctor_rate_reservations WHERE rate_key LIKE 'cd24:acct:conc-fail:%'").all();
    const remainingIp = db.sqlite.prepare("SELECT rate_key FROM channel_doctor_rate_reservations WHERE rate_key LIKE 'cd24:ip:%'").all();
    assert.equal(remainingAcct.length, 0);
    assert.equal(remainingIp.length, 0);
    assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS total FROM channel_doctor_checkup_claims").get().total, 0, "Failed checkups must release the schedule claim");
  } finally {
    restore();
  }
});

test("20. Verified admin role bypasses account, tool, per-IP, and Channel Doctor daily rate limits", async () => {
  const restore = installFetchMock({
    geminiHandler: async () => Response.json({
      candidates: [{ content: { parts: [{ text: validAiPayloadJson() }] } }]
    })
  });
  try {
    const db = createTestD1();
    seedUser(db, { uid: "verified-admin", email: "verified-admin@gmail.com", role: "admin", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "verified-admin", email: "verified-admin@gmail.com" });

    // Use four distinct saved channels so the due-date rule is respected while
    // verifying that the verified admin bypasses ordinary rate limits.
    for (let i = 0; i < 4; i++) {
      const channelId = "00000000-0000-4000-8000-00000000001" + (i + 1);
      seedChannel(db,"verified-admin",channelId);
      const res = await sendWorker(env, validAuditBody({topLevel:{channelId}}), { token, ip: "203.0.113.199" });
      assert.equal(res.status, 200, "Verified admin audits must not be blocked by account, IP, or per-minute limits");
    }

    // Exceed the account-action limiter's ordinary 10/minute threshold.
    for (let i = 0; i < 12; i++) {
      const res = await sendWorker(env, { action: "dashboard_data" }, { token, ip: "203.0.113.199" });
      assert.equal(res.status, 200, "Verified admin account actions must bypass account rate limits");
    }

    const adminCounters = db.sqlite.prepare(
      "SELECT rate_key FROM api_rate_limits_v2 WHERE rate_key LIKE 'account:verified-admin:%' OR rate_key LIKE 'ip:%:account:%'"
    ).all();
    assert.equal(adminCounters.length, 0, "Admin requests must not consume account-action rate counters");

    const adminAuditSlots = db.sqlite.prepare(
      "SELECT rate_key FROM channel_doctor_rate_reservations WHERE rate_key LIKE 'cd24:acct:verified-admin:%' OR rate_key LIKE 'cd24:ip:%'"
    ).all();
    assert.equal(adminAuditSlots.length, 0, "Admin audits must not consume daily account/IP reservation slots");
  } finally {
    restore();
  }
});

test("21. Saved channel URLs require HTTPS and profile metric updates reject invalid numbers", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    seedUser(db, { uid: "channel-validation", email: "channel-validation@gmail.com", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "channel-validation", email: "channel-validation@gmail.com" });

    const unsafe = await sendWorker(env, {
      action: "channel_doctor_channel_create",
      channelName: "Unsafe Channel",
      niche: "Technology",
      channelUrl: "javascript://youtube.com/@unsafe"
    }, { token });
    assert.equal(unsafe.status, 400);

    const created = await sendWorker(env, {
      action: "channel_doctor_channel_create",
      channelName: "Safe Channel",
      niche: "Technology",
      channelUrl: "https://www.youtube.com/@safechannel"
    }, { token });
    assert.equal(created.status, 200);
    const { channelId } = await created.json();

    const invalidUpdate = await sendWorker(env, {
      action: "channel_doctor_channel_update",
      channelId,
      channelName: "Safe Channel",
      niche: "Technology",
      subscribers: -1,
      averageViews: 100
    }, { token });
    assert.equal(invalidUpdate.status, 400);
  } finally {
    restore();
  }
});

test("22. Full checkup persists Doctor treatments and a supported in-product follow-up notification", async () => {
  const restore = installFetchMock();
  try {
    const db = createTestD1();
    seedUser(db, { uid: "medical-save", email: "medical-save@gmail.com", advancedAccess: "approved" });
    const env = makeEnv(db);
    const token = await signTestJwt({ sub: "medical-save", email: "medical-save@gmail.com" });

    const created = await sendWorker(env, {
      action: "channel_doctor_channel_create",
      channelName: "Medical Record Channel",
      niche: "Technology",
      channelUrl: "https://www.youtube.com/@medicalrecord"
    }, { token });
    assert.equal(created.status, 200);
    const { channelId } = await created.json();

    const audit = await sendWorker(env, { ...validAuditBody(), channelId }, { token });
    assert.equal(audit.status, 200);
    const result = await audit.json();
    assert.equal(result.report.sections.treatments.length, 1);
    assert.equal(result.checkup.caseClosed, false);
    const history = await sendWorker(env, { action: "channel_doctor_medical_history", channelId }, { token });
    assert.equal(history.status, 200);
    const medical = await history.json();
    assert.equal(medical.checkups[0].sections.treatments.length, 1);
    assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS total FROM channel_doctor_treatments WHERE uid=?").get("medical-save").total, 1);
    assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS total FROM channel_doctor_followups WHERE uid=?").get("medical-save").total, 1);
    const notification = db.sqlite.prepare("SELECT category,href FROM user_notifications WHERE uid=?").get("medical-save");
    assert.equal(notification.category, "tools");
    assert.equal(notification.href, "channel-doctor/");
  } finally {
    restore();
  }
});

test("23. A second audit on the same channel is rejected until its exact due date", async () => {
  let geminiCalls=0;
  const restore=installFetchMock({geminiHandler:async()=>{geminiCalls++;return Response.json({candidates:[{content:{parts:[{text:validAiPayloadJson()}]}}]})}});
  try{
    const db=createTestD1();
    seedUser(db,{uid:"due-lock-user",email:"due-lock@gmail.com",advancedAccess:"approved"});
    const env=makeEnv(db),token=await signTestJwt({sub:"due-lock-user",email:"due-lock@gmail.com"});
    const first=await sendWorker(env,validAuditBody(),{token});
    assert.equal(first.status,200);
    assert.equal(geminiCalls,1);
    const second=await sendWorker(env,validAuditBody(),{token});
    assert.equal(second.status,409);
    assert.equal((await second.json()).code,"CHECKUP_NOT_DUE");
    assert.equal(geminiCalls,1,"A premature request must be blocked before calling Gemini");
    const pending=db.sqlite.prepare("SELECT COUNT(*) AS total FROM channel_doctor_followups WHERE uid=? AND status IN ('upcoming','due_today','overdue')").get("due-lock-user");
    assert.equal(pending.total,1,"A premature attempt must not create another follow-up");
  }finally{restore()}
});

test("24. Existing test-shifted follow-up date is restored to the earliest scheduled date once", async () => {
  const restore=installFetchMock();
  try{
    const db=createTestD1();
    seedUser(db,{uid:"repair-due-user",email:"repair-due@gmail.com",advancedAccess:"approved"});
    const env=makeEnv(db),token=await signTestJwt({sub:"repair-due-user",email:"repair-due@gmail.com"});
    const first=await sendWorker(env,validAuditBody(),{token});
    assert.equal(first.status,200);
    const now=Math.floor(Date.now()/1000);
    const channelId=testChannelByUid.get("repair-due-user");
    const checkup=db.sqlite.prepare("SELECT id,case_id FROM channel_doctor_checkups WHERE uid=?").get("repair-due-user");
    const pending=db.sqlite.prepare("SELECT id,due_at FROM channel_doctor_followups WHERE uid=? AND status IN ('upcoming','due_today','overdue')").get("repair-due-user");
    const earliest=now+5*86400,shifted=now+90*86400;
    db.sqlite.prepare("UPDATE channel_doctor_followups SET due_at=?,updated_at=? WHERE id=?").run(shifted,now,pending.id);
    db.sqlite.prepare("INSERT INTO channel_doctor_followups(id,uid,channel_id,case_id,checkup_id,due_at,status,recommendation,created_at,updated_at) VALUES(?,?,?,?,?,?,'completed','Earlier original schedule',?,?)")
      .run("00000000-0000-4000-8000-000000000099","repair-due-user",channelId,checkup.case_id,checkup.id,earliest,now-100,now-100);
    const status=await sendWorker(env,{action:"channel_doctor_checkup_status",channelId},{token});
    assert.equal(status.status,200);
    const data=await status.json();
    assert.equal(data.dueAt,earliest);
    const stored=db.sqlite.prepare("SELECT due_at FROM channel_doctor_followups WHERE id=?").get(pending.id);
    assert.equal(stored.due_at,earliest);
    assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS total FROM channel_doctor_due_date_repairs WHERE case_id=?").get(checkup.case_id).total,1);
    assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS total FROM channel_doctor_checkups WHERE uid=?").get("repair-due-user").total,1,"Repair must preserve the original checkup");
  }finally{restore()}
});

test("cloud recent text history is account-scoped and supports save, list, delete and clear", async () => {
  const db = createTestD1();
  seedUser(db,{uid:"history-user-1",email:"history1@gmail.com"});
  seedUser(db,{uid:"history-user-2",email:"history2@gmail.com"});
  const env = makeEnv(db);
  const token1 = await signTestJwt({sub:"history-user-1",email:"history1@gmail.com"});
  const token2 = await signTestJwt({sub:"history-user-2",email:"history2@gmail.com"});
  const id = "result_12345678";

  const saved = await sendWorker(env,{
    action:"recent_result_save",id,tool:"titles",title:"Saved title ideas",
    text:"1. A useful title\n2. Another useful title",createdAt:Date.now()
  },{token:token1});
  assert.equal(saved.status,200);
  assert.equal((await saved.json()).success,true);

  const ownList = await sendWorker(env,{action:"recent_result_list"},{token:token1});
  assert.equal(ownList.status,200);
  const ownItems = (await ownList.json()).results;
  assert.equal(ownItems.length,1);
  assert.equal(ownItems[0].id,id);
  assert.equal(ownItems[0].text,"1. A useful title\n2. Another useful title");

  const otherList = await sendWorker(env,{action:"recent_result_list"},{token:token2});
  assert.equal(otherList.status,200);
  assert.equal((await otherList.json()).results.length,0);

  const otherDelete = await sendWorker(env,{action:"recent_result_delete",id},{token:token2});
  assert.equal(otherDelete.status,200);
  const stillOwned = await sendWorker(env,{action:"recent_result_list"},{token:token1});
  assert.equal((await stillOwned.json()).results.length,1);

  const deleted = await sendWorker(env,{action:"recent_result_delete",id},{token:token1});
  assert.equal(deleted.status,200);
  const emptyAfterDelete = await sendWorker(env,{action:"recent_result_list"},{token:token1});
  assert.equal((await emptyAfterDelete.json()).results.length,0);

  await sendWorker(env,{
    action:"recent_result_save",id,tool:"titles",title:"Saved title ideas",
    text:"A result to clear",createdAt:Date.now()
  },{token:token1});
  const cleared = await sendWorker(env,{action:"recent_result_clear"},{token:token1});
  assert.equal(cleared.status,200);
  const emptyAfterClear = await sendWorker(env,{action:"recent_result_list"},{token:token1});
  assert.equal((await emptyAfterClear.json()).results.length,0);
});

test("cloud recent text history rejects oversized or malformed results", async () => {
  const db = createTestD1();
  seedUser(db,{uid:"history-invalid-user",email:"history-invalid@gmail.com"});
  const env = makeEnv(db);
  const token = await signTestJwt({sub:"history-invalid-user",email:"history-invalid@gmail.com"});
  const response = await sendWorker(env,{
    action:"recent_result_save",id:"bad",tool:"titles",title:"Invalid",
    text:"x".repeat(40001),createdAt:Date.now()
  },{token});
  assert.equal(response.status,400);
  assert.equal((await response.json()).code,"INVALID_RECENT_RESULT");
});

