import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const source = await readFile(new URL("../channel-doctor/scoring.js", import.meta.url), "utf8");
const { RUBRICS, scoreRubric, localChecks } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));

test("all scoring rubrics have weights totaling 100", () => {
  for (const [name, criteria] of Object.entries(RUBRICS)) {
    assert.ok(criteria.length > 0, name);
    assert.equal(criteria.reduce((sum, item) => sum + item[1], 0), 100, name);
  }
});
test("perfect ratings produce 100 and full coverage", () => {
  for (const name of Object.keys(RUBRICS)) {
    const result = scoreRubric(RUBRICS[name].map(() => 5), name);
    assert.equal(result.score, 100, name);
    assert.equal(result.coverage, 100, name);
    assert.equal(result.assessed, result.total, name);
  }
});
test("zero ratings are valid assessed values", () => {
  const result = scoreRubric(RUBRICS.title.map(() => 0), "title");
  assert.equal(result.score, 0);
  assert.equal(result.coverage, 100);
});
test("missing ratings reduce coverage and are not treated as zero", () => {
  const result = scoreRubric([5, null, undefined, "", false], "title");
  assert.equal(result.assessed, 1);
  assert.equal(result.details[1].assessed, false);
  assert.equal(result.details[1].rating, null);
  assert.ok(result.coverage > 0 && result.coverage < 100);
});
test("invalid and out-of-range ratings are excluded", () => {
  const result = scoreRubric(["bad", -1, 6, true, null], "title");
  assert.equal(result.assessed, 0);
  assert.equal(result.score, null);
  assert.equal(result.coverage, 0);
});
test("unknown rubric fails closed", () => {
  assert.throws(() => scoreRubric([5], "unknown"), /Unknown scoring rubric/);
});
test("rubric output disclaims YouTube algorithm prediction", () => {
  const result = scoreRubric([5, 4, 3, 2, 1], "title");
  assert.match(result.limitations, /not a YouTube algorithm score/i);
  assert.match(result.limitations, /prediction of views/i);
});
test("local checks report metadata only", () => {
  const result = localChecks({ title: "How to edit 5 videos?", description: "Start here #editing https://example.com" });
  assert.equal(result.title.hasQuestion, true);
  assert.equal(result.title.hasDigits, true);
  assert.equal(result.description.hasLinks, true);
  assert.equal(result.description.hasHashtags, true);
});