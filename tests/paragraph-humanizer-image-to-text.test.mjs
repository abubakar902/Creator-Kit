import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, client, worker, privacy] = await Promise.all([
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../index-tools.js", import.meta.url), "utf8"),
  readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js", import.meta.url), "utf8"),
  readFile(new URL("../privacy.html", import.meta.url), "utf8")
]);

test("both new tools are registered in the directory and workspaces", () => {
  assert.match(html, /data-tool="image-to-text"/);
  assert.match(html, /data-tool="paragraph-humanizer"/);
  assert.match(html, /id="imageToTextWorkspace"/);
  assert.match(html, /id="paragraphHumanizerWorkspace"/);
  assert.match(client, /"image-to-text": document\.getElementById\("imageToTextWorkspace"\)/);
  assert.match(client, /"paragraph-humanizer": document\.getElementById\("paragraphHumanizerWorkspace"\)/);
});

test("Image to Text uses local OCR and validates file types and size", () => {
  assert.match(client, /Tesseract\.createWorker/);
  assert.match(client, /10\*1024\*1024/);
  assert.match(client, /image\/png/);
  assert.match(client, /worker\.recognize\(file\)/);
  assert.match(privacy, /recognize text locally/);
  const ocrStart = client.indexOf("// IMAGE TO TEXT");
  const humanizerStart = client.indexOf("// AI PARAGRAPH HUMANIZER", ocrStart);
  const ocrCode = client.slice(ocrStart, humanizerStart);
  assert.doesNotMatch(ocrCode, /workerFetch|saveRecentResult/);
  assert.match(client, /tesseract.js-core@v5.0.0/);
});

test("Paragraph Humanizer is authenticated, rate-limited and Gemini-only", () => {
  assert.match(worker, /"paragraph_humanize"/);
  assert.match(worker, /paragraph_humanize: 8/);
  assert.match(worker, /sourceText\.length < 20 \|\| sourceText\.length > 8000/);
  const start = worker.indexOf('// AI PARAGRAPH HUMANIZER');
  const end = worker.indexOf('// EXISTING TEXT AI TOOLS', start);
  assert.ok(start >= 0 && end > start, "dedicated Worker route exists");
  const route = worker.slice(start, end);
  assert.match(route, /env\.GEMINI_API_KEY/);
  assert.match(route, /gemini-3\.5-flash-lite/);
  assert.match(route, /gemini-3\.1-flash-lite/);
  assert.doesNotMatch(route, /OPENROUTER|openrouter/i);
  assert.match(route, /HUMANIZER_TOOL_MISMATCH/);
  assert.match(route, /HUMANIZER_OPTIONS_INVALID/);
});
