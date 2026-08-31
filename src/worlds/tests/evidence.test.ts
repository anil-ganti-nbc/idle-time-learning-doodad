import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { worldEvidenceDoesNotTouchSrs, WORLD_EVIDENCE_KEY, completedWorldKeys, type WorldEvidenceRecord, type WorldEvidenceState } from "../evidence.ts";
import { parsePracticeResult } from "../../practice-labs/index.ts";
import { createWorldEngine } from "../create-engine.ts";
import { worldResultMetadata } from "../adapter/practice-labs.ts";
import {
  WORLD_CATALOGUE,
  DOMAIN_TEMPLATES,
  isSupportedWorldPair,
  parseWorldSearch,
  templatesForDomain,
  worldCoordinateKey,
  worldHref,
  worldLaunchPairs,
} from "../catalogue.ts";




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

describe("world launcher pairs", () => {
  it("enumerates only supported domain/template pairs", () => {
    const pairs = worldLaunchPairs();
    assert.ok(pairs.length >= 2);
    for (const pair of pairs) {
      assert.equal(isSupportedWorldPair(pair.domainId, pair.templateId), true);
    }
    const encoded = new Set(pairs.map((p) => `${p.domainId}/${p.templateId}`));
    assert.ok(encoded.has("cpu-memory/regression-diagnosis"));
    assert.ok(encoded.has("networking/path-diagnosis"));
    assert.equal(encoded.has("cpu-memory/path-diagnosis"), false);
    assert.equal(encoded.has("networking/regression-diagnosis"), false);
  });

  it("cannot produce the unsupported Cartesian combinations", () => {
    const domains = Object.keys(DOMAIN_TEMPLATES);
    const allTemplates = [...new Set(Object.values(DOMAIN_TEMPLATES).flat())];
    const illegal = [];
    for (const domainId of domains) {
      for (const templateId of allTemplates) {
        if (!isSupportedWorldPair(domainId, templateId)) illegal.push(`${domainId}/${templateId}`);
      }
    }
    assert.ok(illegal.includes("cpu-memory/path-diagnosis"));
    assert.ok(illegal.includes("networking/regression-diagnosis"));
    for (const domainId of domains) {
      const templates = templatesForDomain(domainId);
      assert.ok(templates.length >= 1);
      for (const templateId of templates) {
        assert.equal(isSupportedWorldPair(domainId, templateId), true);
      }
      for (const templateId of allTemplates) {
        if (!templates.includes(templateId)) {
          assert.equal(isSupportedWorldPair(domainId, templateId), false);
        }
      }
    }
  });

  it("parseWorldSearch coerces illegal pairs onto the domain's template", () => {
    const cpu = parseWorldSearch({ domain: "cpu-memory", template: "path-diagnosis", seed: "x", band: 3 });
    assert.equal(cpu.domain, "cpu-memory");
    assert.equal(cpu.template, "regression-diagnosis");
    const net = parseWorldSearch({ domain: "networking", template: "regression-diagnosis", seed: "x", band: 3 });
    assert.equal(net.domain, "networking");
    assert.equal(net.template, "path-diagnosis");
    const ok = parseWorldSearch({ domain: "networking", template: "path-diagnosis", seed: "ops-morning-01", band: 2 });
    assert.equal(ok.template, "path-diagnosis");
  });

  it("every catalogue entry is a supported launch pair", () => {
    for (const entry of WORLD_CATALOGUE) {
      assert.equal(isSupportedWorldPair(entry.domainId, entry.templateId), true, entry.id);
    }
  });
});

describe("world coordinate identity", () => {
  function record(over: Partial<WorldEvidenceRecord>): WorldEvidenceRecord {
    return {
      id: "r",
      at: "2026-08-31T00:00:00.000Z",
      labId: "native-worlds",
      domainId: "cpu-memory",
      templateId: "cpu-memory/regression-diagnosis",
      seed: "foo",
      difficultyBand: 3,
      conceptIds: ["cpu-cache-miss"],
      completed: true,
      correct: true,
      probes: 2,
      hints: 0,
      timeSpentMs: 1,
      frozenHypothesisId: "conflict-miss",
      practiceResult: {},
      ...over,
    };
  }

  it("same seed+band in two domains are distinct keys", () => {
    const cpu = worldCoordinateKey({
      domainId: "cpu-memory",
      templateId: "regression-diagnosis",
      seed: "foo",
      difficultyBand: 3,
    });
    const net = worldCoordinateKey({
      domainId: "networking",
      templateId: "path-diagnosis",
      seed: "foo",
      difficultyBand: 3,
    });
    assert.notEqual(cpu, net);
    assert.equal(
      worldCoordinateKey({
        domainId: "networking",
        templateId: "networking/path-diagnosis",
        seed: "foo",
        difficultyBand: 3,
      }),
      net,
    );
    assert.notEqual(cpu, `${"foo"}:${3}`);
  });

  it("completing a CPU world does not mark the same seed networking world done", () => {
    const state: WorldEvidenceState = {
      version: 1,
      records: [record({ domainId: "cpu-memory", templateId: "cpu-memory/regression-diagnosis", seed: "foo", difficultyBand: 3 })],
    };
    const done = completedWorldKeys(state);
    assert.equal(
      done.has(worldCoordinateKey({ domainId: "cpu-memory", templateId: "regression-diagnosis", seed: "foo", difficultyBand: 3 })),
      true,
    );
    assert.equal(
      done.has(worldCoordinateKey({ domainId: "networking", templateId: "path-diagnosis", seed: "foo", difficultyBand: 3 })),
      false,
    );
    assert.equal(done.has("foo:3"), false);
  });
});
