import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const guidePages = [
  "youtube-title-generator.html",
  "social-media-caption-generator.html",
  "hashtag-generator.html",
  "youtube-description-generator.html",
  "viral-hook-generator.html",
  "youtube-shorts-script-generator.html",
  "ai-image-generator.html",
  "ai-logo-generator.html",
  "youtube-thumbnail-generator.html",
  "image-background-remover.html",
  "image-compressor.html",
  "image-enhancer.html",
  "image-color-picker.html",
  "ai-voice-generator-text-to-speech.html",
  "video-downloader.html",
  "photo-text-editor.html"
];

test("every guide CTA points to a registered Creator Hub workspace", async () => {
  const tools = await read("index-tools.js");
  const mapping = tools.match(/const toolWorkspaceByName = \\{([\\s\\S]*?)\\n    \\};/);
  assert.ok(mapping, "toolWorkspaceByName registry must exist");
  for (const page of guidePages) {
    const html = await read(page);
    const href = html.match(/href=["']https:\\/\\/abubakar902\\.github\\.io\\/Creator-Kit\\/#tool-([A-Za-z0-9_-]+)["']/);
    assert.ok(href, `${page} must have a workspace CTA`);
    const key = href[1];
    assert.match(mapping[1], new RegExp(`(?:^|[,\\n])\\s*["']?${key.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}["']?\\s*:`), `${page} CTA key ${key} must exist in tool registry`);
  }
});

test("guide hashes open on initial load and remain compatible with browser history", async () => {
  const tools = await read("index-tools.js");
  assert.match(tools, /window\\.location\\.hash\\.match\\(\\/\^#tool\\(\\?=\\|-\\)\\(/);
  assert.match(tools, /window\\.addEventListener\\("hashchange", syncToolWorkspaceFromLocation\\)/);
  assert.match(tools, /requestAnimationFrame\\(syncToolWorkspaceFromLocation\\)/);
  assert.match(tools, /window\\.addEventListener\\("popstate", syncToolWorkspaceFromLocation\\)/);
  assert.match(tools, /\^#tool\\(\\?=\\|-\\)/);
});

test("directory and hero counts use the actual launchable tool cards", async () => {
  const tools = await read("index-tools.js");
  const html = await read("index.html");
  assert.match(tools, /querySelectorAll\\("\\.tool\\[data-tool\\]"\\)\\.length/);
  assert.match(tools, /getElementById\\("toolCount"\\)/);
  assert.match(html, /id="toolCount"/);
});

test("cloud history sends text only; media remains browser-local", async () => {
  const tools = await read("index-tools.js");
  const worker = await read("cloudflare-worker/trivexaai-worker-auth.js");
  assert.match(tools, /if \\(record\\.kind === "text"\\) \\{[\\s\\S]*?saveRecentTextToCloud\\(record\\)/);
  assert.match(tools, /recent_text_save/);
  assert.match(worker, /WHERE uid=\\? ORDER BY created_at DESC LIMIT 10/);
  assert.match(worker, /WHERE id=\\? AND uid=\\?/);
  assert.match(worker, /recent_text_clear/);
  assert.match(tools, /Media result saved on this device only/);
  assert.match(tools, /Images, audio and video stay on this device only/);
});
