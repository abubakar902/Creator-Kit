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
  assert.match(client, /T\.createWorker/);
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

test("Math & Formulas is an option in the existing language selector, not a separate tool", () => {
  assert.match(html, /<select id="ocrLanguage">[\\s\\S]*?<option value="math">Math &amp; Formulas<\\/option>[\\s\\S]*?<\\/select>/);
  assert.match(html, /id="ocrMathPreview"/);
  assert.doesNotMatch(html, /id="mathModeSelect"|id="mathWorkspace"/);
  const start=client.indexOf("// IMAGE TO TEXT"),end=client.indexOf("// AI PARAGRAPH HUMANIZER",start),ocr=client.slice(start,end);
  assert.match(ocr,/if\\(isMath\\(\\)\\)\\{await recognizeMath\\(\\);return;\\}/);
  assert.match(ocr,/T\\.createWorker\\(lang\\.value,1/);
  assert.match(ocr,/action:"image_math_ocr"/);
  assert.match(ocr,/MathJax/);
  assert.match(ocr,/TrivexaAI-Math-LaTeX\\.txt/);
});
test("Math OCR Worker route is authenticated, Gemini-only, bounded and rate-limited", () => {
  assert.match(worker,/"image_math_ocr"/);assert.match(worker,/image_math_ocr: 5/);
  const start=worker.indexOf("// IMAGE TO TEXT — Math & Formulas"),end=worker.indexOf("// EXISTING TEXT AI TOOLS",start),route=worker.slice(start,end);
  assert.ok(start>=0&&end>start,"dedicated math OCR route exists");
  assert.match(route,/body\\.toolId !== "image-to-text"/);assert.match(route,/imageBase64\\.length>5_600_000/);
  assert.match(route,/4\\*1024\\*1024/);assert.match(route,/env\\.GEMINI_API_KEY/);
  assert.match(route,/gemini-3\\.5-flash-lite/);assert.match(route,/gemini-3\\.1-flash-lite/);
  assert.doesNotMatch(route,/OPENROUTER|openrouter/i);assert.match(route,/inline_data/);assert.match(route,/IMAGE_MATH_IMAGE_INVALID/);
});
test("Privacy notice distinguishes local language OCR from Gemini Math OCR", () => {
  assert.match(privacy,/Math &amp; Formulas[\\s\\S]*Google Gemini/);assert.match(privacy,/processed locally/);assert.match(privacy,/does not permanently store the image/);
});
