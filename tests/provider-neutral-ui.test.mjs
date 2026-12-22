import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

test("Creator tools use neutral provider-free progress and error messages", async () => {
  const source = await read("index-tools.js");
  for (const exposed of [
    "Gemini is preparing feedback",
    "Gemini is refining your paragraph",
    "Gemini is comparing both paragraphs",
    "Gemini is recognizing mathematical notation"
  ]) assert.equal(source.includes(exposed), false, exposed);
  assert.match(source, /safeAiUiMessage/);
  assert.match(source, /Reviewing your thumbnail and preparing suggestions/);
  assert.match(source, /Rewriting your paragraph while preserving its meaning/);
  assert.match(source, /Recognizing mathematical notation/);
});

test("Video Studio generation and clarification UI uses neutral wording", async () => {
  const script = await read("video-studio/editor.js");
  const html = await read("video-studio/editor.html");
  for (const exposed of [
    "Gemini is creating your prompt",
    "Preparing Gemini's response",
    "Gemini is converting your request",
    "Gemini needs one clarification",
    "Gemini needs one detail",
    "Gemini's question is visible above"
  ]) {
    assert.equal(script.includes(exposed) || html.includes(exposed), false, exposed);
  }
  assert.match(script, /Generating prompt/);
  assert.match(script, /aiNeutralUserMessage/);
  assert.match(html, /Generated result/);
});

test("Channel Doctor progress does not identify the provider or model", async () => {
  const source = await read("channel-doctor/app.js");
  assert.equal(source.includes("Gemini 3.5 Flash-Lite primary"), false);
  assert.equal(source.includes("Gemini 3.1 Flash-Lite backup"), false);
  assert.match(source, /Analyzing channel health and available evidence/);
  assert.match(source, /neutralUserMessage/);
});

test("Worker removes raw provider diagnostics from public AI error responses", async () => {
  const source = await read("cloudflare-worker/trivexaai-worker-auth.js");
  assert.match(source, /const PUBLIC_AI_ACTIONS = new Set/);
  assert.match(source, /delete publicData\.details/);
  assert.match(source, /This feature is temporarily unavailable/);
  const publicActions = source.match(/const PUBLIC_AI_ACTIONS = new Set\(\[([\s\S]*?)\]\);/)?.[1] || "";
  assert.equal(publicActions.includes("channel_doctor_provider_diagnostic"), false);
});

test("Provider disclosures remain in privacy and consent information", async () => {
  const privacy = await read("privacy.html");
  const video = await read("video-studio/editor.html");
  assert.match(privacy, /Google Gemini/);
  assert.match(video, /Gemini AI/);
  assert.equal(privacy.includes("<li><strong>OpenRouter</strong>"), false);
  assert.match(privacy, /does not automatically send the same request to OpenRouter/i);
});

test("Worker AI routes never call OpenRouter or switch to a secondary Gemini model", async () => {
  const worker = await read("cloudflare-worker/trivexaai-worker-auth.js");
  const doctorDocs = await read("channel-doctor/README.md");
  assert.match(doctorDocs, /does not use OpenRouter or switch to a secondary Gemini model/i);
  assert.equal(doctorDocs.includes("gemini-3.1-flash-lite"), false);
  assert.equal(worker.includes("env.OPENROUTER_API_KEY"), false);
  assert.equal(worker.includes("fetchOpenRouterText"), false);
  assert.equal(worker.includes("https://openrouter.ai/"), false);
  assert.equal(worker.includes("gemini-backup"), false);
  const modelListStart = worker.indexOf("const geminiModels = [");
  const modelListEnd = worker.indexOf("];", modelListStart);
  assert.ok(modelListStart >= 0 && modelListEnd > modelListStart);
  const channelDoctorModels = worker.slice(modelListStart, modelListEnd);
  assert.ok(channelDoctorModels.includes('model: "gemini-3.5-flash-lite"'));
  assert.equal(channelDoctorModels.includes("gemini-3.1-flash-lite"), false);
  const routeSlices = [
    ["if (a === \"channel_doctor_conversation\")", "if (a === \"channel_doctor_medical_history\")"],
    ["// AI STORYBOARD BREAKDOWN", "// AI IMAGE GENERATOR"],
    ["// Photo Editor AI endpoints", "// AI CHANNEL DOCTOR"],
    ["// AI PARAGRAPH HUMANIZER", "// EXISTING TEXT AI TOOLS"],
    ["// IMAGE TO TEXT — Math & Formulas", "// EXISTING TEXT AI TOOLS"]
  ];
  for (const [startMarker, endMarker] of routeSlices) {
    const start = worker.indexOf(startMarker);
    const end = worker.indexOf(endMarker, start + startMarker.length);
    assert.ok(start >= 0 && end > start, "Expected Worker section: " + startMarker);
    assert.equal(worker.slice(start, end).includes("gemini-3.1-flash-lite"), false, "No backup model in " + startMarker);
  }
});
