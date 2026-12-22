import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const guidePages = [
  "youtube-title-generator.html", "social-media-caption-generator.html",
  "hashtag-generator.html", "youtube-description-generator.html",
  "viral-hook-generator.html", "youtube-shorts-script-generator.html",
  "ai-image-generator.html", "ai-logo-generator.html",
  "youtube-thumbnail-generator.html", "image-background-remover.html",
  "image-compressor.html", "image-enhancer.html", "image-color-picker.html",
  "ai-voice-generator-text-to-speech.html", "video-downloader.html",
  "photo-text-editor.html"
];

test("every guide and directory CTA points to a registered Creator Hub workspace", async () => {
  const tools = await read("index-tools.js");
  const hub = await read("index.html");
  const start = tools.indexOf("const toolWorkspaceByName = {");
  const end = tools.indexOf("\n    };", start);
  assert.ok(start >= 0 && end > start, "toolWorkspaceByName registry must exist");
  const mapping = tools.slice(start, end);
  const directoryStart = hub.indexOf('<section id="all-tool-pages"');
  const directoryEnd = hub.indexOf("</ul>", directoryStart);
  assert.ok(directoryStart >= 0 && directoryEnd > directoryStart, "tool directory list must exist");
  const directory = hub.slice(directoryStart, directoryEnd);
  const directoryKeys = [...directory.matchAll(/href=["']#tool-([A-Za-z0-9_-]+)["']/g)].map((match) => match[1]);
  assert.ok(directoryKeys.length > 0, "tool directory must contain workspace links");
  for (const key of directoryKeys) {
    assert.ok(mapping.includes(key + ":") || mapping.includes('"' + key + '":'), "directory link " + key + " must exist in tool registry");
  }
  for (const page of guidePages) {
    const html = await read(page);
    const href = html.match(/href=["']https:\/\/abubakar902\.github\.io\/Creator-Kit\/#tool-([A-Za-z0-9_-]+)["']/);
    assert.ok(href, page + " must have a workspace CTA");
    const key = href[1];
    assert.ok(mapping.includes(key + ":") || mapping.includes('"' + key + '":'), page + " CTA key " + key + " must exist in tool registry");
  }
});

test("guide hashes open on initial load and remain compatible with browser history", async () => {
  const tools = await read("index-tools.js");
  assert.ok(tools.includes("window.location.hash.match(/^#tool(?:=|-)([A-Za-z0-9_-]+)$/)"));
  assert.ok(tools.includes('window.addEventListener("hashchange", syncToolWorkspaceFromLocation)'));
  assert.ok(tools.includes("requestAnimationFrame(syncToolWorkspaceFromLocation)"));
  assert.ok(tools.includes('window.addEventListener("popstate", syncToolWorkspaceFromLocation)'));
  assert.ok(tools.includes('/^#tool(?:=|-)/'));
});

test("directory and hero counts use the actual launchable tool cards", async () => {
  const tools = await read("index-tools.js");
  const html = await read("index.html");
  assert.ok(tools.includes('querySelectorAll(".tool[data-tool]").length'));
  assert.ok(tools.includes('getElementById("toolCount")'));
  assert.ok(html.includes('id="toolCount"'));
  assert.match(html, /20 free tools on one dashboard/, "homepage showcase must match the 20 launchable tools");
  const readme = await read("README.md");
  assert.match(readme, /## 20 quick creator tools/);
  assert.match(readme, /20\. Video Downloader/);
  assert.match(readme, /These workspaces are separate from the 20 quick-tool count/);
  const cardCount = [...html.matchAll(/class="tool"[^>]*data-tool=/g)].length;
  const sectionStart = html.indexOf('<section id="all-tool-pages"');
  const listEnd = html.indexOf("</ul>", sectionStart);
  const directoryCount = (html.slice(sectionStart, listEnd).match(/<li>/g) || []).length;
  assert.equal(cardCount, 20, "Creator Hub must list all 20 launchable tools");
  assert.match(html, /Explore 20 AI Tools/, "hero CTA must show all 20 tools");
  assert.match(html, /id="tabBadgeSearch">20<\/span>/, "Search tab badge must start at 20");
  assert.ok(tools.includes('getElementById("tabBadgeSearch")'), "Search tab badge must update from the live tool count");
  assert.equal(directoryCount, 20, "the Explore All Tools directory must list all 20 tools");
  assert.equal(cardCount, directoryCount, "all launchable tools should be represented in the directory");
});

test("cloud history sends text only; media remains browser-local", async () => {
  const tools = await read("index-tools.js");
  const worker = await read("cloudflare-worker/trivexaai-worker-auth.js");
  const html = await read("index.html");
  const saveBlock = tools.slice(tools.indexOf("async function saveRecentResult"), tools.indexOf("async function saveRecentBlobFromUrl"));
  assert.ok(saveBlock.includes('if (record.kind === "text")'));
  assert.ok(saveBlock.includes("saveRecentTextToCloud(record)"));
  assert.ok(worker.includes("WHERE uid=? ORDER BY created_at DESC LIMIT 10"));
  assert.ok(worker.includes("WHERE id=? AND uid=?"));
  assert.ok(worker.includes("recent_text_clear"));
  assert.ok(saveBlock.includes("Media result saved on this device only"));
  assert.ok(html.includes("Images, audio and video stay on this device only"));
});
