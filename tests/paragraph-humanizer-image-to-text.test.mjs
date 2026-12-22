import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [html, client, worker, privacy, videoScript, videoHtml, doctorApp] = await Promise.all([
  readFile(new URL("../index.html", import.meta.url), "utf8"),
  readFile(new URL("../index-tools.js", import.meta.url), "utf8"),
  readFile(new URL("../cloudflare-worker/trivexaai-worker-auth.js", import.meta.url), "utf8"),
  readFile(new URL("../privacy.html", import.meta.url), "utf8"),
  readFile(new URL("../video-studio/editor.js", import.meta.url), "utf8"),
  readFile(new URL("../video-studio/editor.html", import.meta.url), "utf8"),
  readFile(new URL("../channel-doctor/app.js", import.meta.url), "utf8")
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
  assert.match(privacy, /processed locally/);
  const ocrStart = client.indexOf("// IMAGE TO TEXT");
  const humanizerStart = client.indexOf("// AI PARAGRAPH HUMANIZER", ocrStart);
  const ocrCode = client.slice(ocrStart, humanizerStart);
  assert.doesNotMatch(ocrCode, /saveRecentResult/);
  const localOcr = ocrCode.slice(ocrCode.indexOf("const T=await load()"));
  assert.ok(localOcr.includes("T.createWorker(lang.value,1"));
  assert.doesNotMatch(localOcr.slice(0, localOcr.indexOf("worker=await T.createWorker")), /workerFetch/);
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
  assert.doesNotMatch(route, /gemini-3\.1-flash-lite/);
  assert.doesNotMatch(route, /OPENROUTER|openrouter/i);
  assert.match(route, /HUMANIZER_TOOL_MISMATCH/);
  assert.match(route, /HUMANIZER_OPTIONS_INVALID/);
  assert.match(route, /genuinely fresh, natural-sounding rewrite/);
  assert.match(route, /roughly 20–25% or more/);
  assert.match(route, /Rebuild sentence structures and vary sentence length and rhythm/);
  assert.match(route, /Do not merely replace a few words/);
  assert.match(route, /temperature:0\.65,maxOutputTokens:5000/);
  assert.match(route, /Preserve the complete meaning, factual claims, names, numbers, dates/);
  assert.match(route, /Check whether the rewrite is meaningfully different/);
  assert.match(route, /const needsRepair=/);
  assert.match(route, /qualityRepairAttempted/);
  assert.match(route, /PREVIOUS DRAFT TO IMPROVE/);
  assert.match(route, /temperature:0\.78,maxOutputTokens:5000/);
});

test("Math & Formulas is an option in the existing language selector, not a separate tool", () => {
  assert.ok(html.includes('<option value="math">Math &amp; Formulas</option>'));
  assert.ok(html.includes('id="ocrMathPreview"'));
  assert.ok(!html.includes('id="mathModeSelect"') && !html.includes('id="mathWorkspace"'));
  const start=client.indexOf("// IMAGE TO TEXT"),end=client.indexOf("// AI PARAGRAPH HUMANIZER",start),ocr=client.slice(start,end);
  assert.ok(ocr.includes('action:"image_math_ocr"'));
  assert.ok(ocr.includes('if(isMath()){await recognizeMath();return;}'));
  assert.ok(ocr.includes('T.createWorker(lang.value,1'));
  assert.ok(ocr.includes('MathJax'));
  assert.ok(ocr.includes('TrivexaAI-Math-LaTeX.txt'));
});
test("Math OCR Worker route is authenticated, Gemini-only, bounded and rate-limited", () => {
  assert.ok(worker.includes('"image_math_ocr"'));
  assert.ok(worker.includes('image_math_ocr: 5'));
  const start=worker.indexOf("// IMAGE TO TEXT — Math & Formulas"),end=worker.indexOf("// EXISTING TEXT AI TOOLS",start),route=worker.slice(start,end);
  assert.ok(start>=0&&end>start,"dedicated math OCR route exists");
  assert.ok(route.includes('body.toolId !== "image-to-text"'));
  assert.ok(route.includes('imageBase64.length>5_600_000'));
  assert.ok(route.includes('4*1024*1024'));
  assert.ok(route.includes('env.GEMINI_API_KEY'));
  assert.ok(route.includes('gemini-3.5-flash-lite'));
  assert.ok(!route.includes('gemini-3.1-flash-lite'), 'Math OCR must not switch to a backup model');
  assert.doesNotMatch(route,/OPENROUTER|openrouter/i);
  assert.ok(route.includes('inline_data'));
  assert.ok(route.includes('IMAGE_MATH_IMAGE_INVALID'));
});
test("AI generation statuses and failures do not expose provider names", () => {
  for (const exposed of [
    "Gemini is preparing feedback",
    "Gemini is refining your paragraph",
    "Gemini is comparing both paragraphs",
    "Gemini is recognizing mathematical notation"
  ]) assert.equal(client.includes(exposed), false, exposed);
  assert.match(client, /safeAiUiMessage/);
  assert.match(client, /Reviewing your thumbnail and preparing suggestions/);
  assert.match(client, /Rewriting your paragraph while preserving its meaning/);
  assert.match(client, /Recognizing mathematical notation/);
  assert.match(worker, /delete publicData\.details/);
  assert.match(worker, /This feature is temporarily unavailable/);
});

test("Video Studio uses neutral generation and clarification wording", () => {
  for (const exposed of [
    "Gemini is creating your prompt",
    "Preparing Gemini's response",
    "Gemini is converting your request",
    "Gemini needs one clarification",
    "Gemini needs one detail",
    "Gemini's question is visible above"
  ]) assert.equal(videoScript.includes(exposed) || videoHtml.includes(exposed), false, exposed);
  assert.match(videoScript, /Generating prompt/);
  assert.match(videoScript, /aiNeutralUserMessage/);
  assert.match(videoHtml, /Generated result/);
});

test("Channel Doctor checkup progress uses neutral wording", () => {
  assert.match(doctorApp, /Analyzing channel health and available evidence/);
  assert.doesNotMatch(doctorApp, /Gemini 3\.5 Flash-Lite primary/i);
  assert.doesNotMatch(doctorApp, /Gemini 3\.1 Flash-Lite backup/i);
  assert.match(doctorApp, /neutralUserMessage/);
});

test("Privacy notice distinguishes local language OCR from Gemini Math OCR", () => {
  assert.ok(privacy.includes('Math &amp; Formulas'));
  assert.ok(privacy.includes('Google Gemini'));
  assert.ok(privacy.includes('processed locally'));
  assert.ok(privacy.includes('does not permanently store the image'));
});

test("Paragraph Humanizer includes a bounded Gemini AI-style comparison for original and rewritten text", () => {
  assert.match(html, /humanizerAnalysisPanel/);
  assert.match(html, /humanizerAnalyzeButton/);
  assert.match(html, /humanizerOriginalAI/);
  assert.match(html, /humanizerResultHuman/);
  assert.match(client, /paragraph_humanizer_analyze/);
  assert.match(client, /humanizerAnalysisSummary/);
  assert.match(worker, /paragraph_humanizer_analyze/);
  assert.match(worker, /HUMANIZER_ANALYSIS_INPUT_INVALID/);
  assert.match(worker, /HUMANIZER_ANALYSIS_FAILED/);
  assert.match(worker, /gemini-3\.5-flash-lite/);
  const analysisStart = worker.indexOf('if (body.action === "paragraph_humanizer_analyze")');
  const analysisEnd = worker.indexOf("// IMAGE TO TEXT — Math & Formulas", analysisStart);
  assert.ok(analysisStart >= 0 && analysisEnd > analysisStart);
  assert.equal(worker.slice(analysisStart, analysisEnd).includes("gemini-3.1-flash-lite"), false);
  assert.match(worker, /subjective style estimates/);
  assert.match(privacy, /estimated writing-style comparison/i);
});
