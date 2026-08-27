import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { worldEvidenceDoesNotTouchSrs, WORLD_EVIDENCE_KEY } from "../evidence.ts";
import { parsePracticeResult } from "../../practice-labs/index.ts";
import { createWorldEngine } from "../create-engine.ts";
import { worldResultMetadata } from "../adapter/practice-labs.ts";
import { WORLD_CATALOGUE, parseWorldSearch, worldHref } from "../catalogue.ts";

describe("native world evidence boundary", () => {
  it("does not touch SRS", () => {
    assert.equal(worldEvidenceDoesNotTouchSrs(), true);
    assert.equal(WORLD_EVIDENCE_KEY, "dau-world-evidence-v1");
    assert.notEqual(WORLD_EVIDENCE_KEY, "dau-progress-v1");
  });

  it("practice result validates without mastery fields", () => {
    const engine = createWorldEngine();
    const spec = engine.generate({
      domainId: "cpu-memory",
      templateId: "regression-diagnosis",
      seed: "evidence-boundary",
      difficultyBand: 2,
    });
    const result = {
      schemaVersion: 1,
      labId: "native-worlds",
      conceptId: spec.concepts[0].id,
      lessonId: `${spec.concepts[0].id}-world`,
      completed: true,
      attempts: 2,
      timeSpentMs: 1000,
      metadata: worldResultMetadata(spec, {
        correct: true,
        investigationsUsed: 2,
        hintsUsed: 0,
        firstPredictionCorrect: true,
      }),
    };
    const parsed = parsePracticeResult(result);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal("mastery" in parsed.data, false);
      assert.equal("intervalDays" in parsed.data, false);
      assert.equal("quizScore" in parsed.data, false);
    }
  });

  it("catalogue coordinates are replayable URLs", () => {
    assert.ok(WORLD_CATALOGUE.length >= 12);
    for (const entry of WORLD_CATALOGUE) {
      const href = worldHref(entry);
      assert.match(href, /^\/worlds\/play\?/);
      const q = Object.fromEntries(new URL(href, "https://dau.local").searchParams);
      const parsed = parseWorldSearch(q);
      assert.equal(parsed.domain, entry.domainId);
      assert.equal(parsed.template, entry.templateId);
      assert.equal(parsed.seed, entry.seed);
      assert.equal(parsed.band, entry.difficultyBand);
    }
  });
});
