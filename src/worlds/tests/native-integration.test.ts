import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createWorldEngine } from "../create-engine.ts";
import { WORLD_CATALOGUE, worldLaunchPairs } from "../catalogue.ts";

describe("native DAU world integration", () => {
  it("factory registers cpu-memory and networking and generates catalogue seeds", () => {
    const engine = createWorldEngine();
    assert.deepEqual(engine.domains(), ["cpu-memory", "networking"]);
    for (const entry of WORLD_CATALOGUE) {
      const spec = engine.generate({
        domainId: entry.domainId,
        templateId: entry.templateId,
        seed: entry.seed,
        difficultyBand: entry.difficultyBand,
      });
      assert.equal(spec.seed, entry.seed);
      assert.equal(spec.hypotheses.filter((h) => h.isTrue).length, 1);
      assert.ok(spec.concepts.length > 0);
    }
  });

  it("observe + isCorrect + explain stay available inside DAU", () => {
    const engine = createWorldEngine();
    const spec = engine.generate({
      domainId: "cpu-memory",
      templateId: "regression-diagnosis",
      seed: "native-loop",
      difficultyBand: 3,
    });
    const first = spec.actions[0];
    const obs = engine.observe(spec, first.id, 0);
    assert.ok(obs);
    assert.equal(obs!.actionId, first.id);
    const json = JSON.stringify(obs);
    assert.doesNotMatch(json, /causeId/);
    assert.equal(engine.isCorrect(spec, spec.solution.correctHypothesisId), true);
    assert.ok(engine.explain(spec).length > 20);
  });

  it("networking path-diagnosis generates, probes, and explains without leaking hidden state", () => {
    const engine = createWorldEngine();
    const spec = engine.generate({
      domainId: "networking",
      templateId: "path-diagnosis",
      seed: "ops-morning-01",
      difficultyBand: 2,
    });
    assert.equal(spec.domainId, "networking");
    assert.equal(spec.hypotheses.filter((h) => h.isTrue).length, 1);
    const obs = engine.observe(spec, "ping-ip", 0);
    assert.ok(obs);
    assert.doesNotMatch(JSON.stringify(obs), /causeId/);
    assert.ok(engine.explain(spec).length > 20);
  });

  it("every launcher pair generates a sealed world", () => {
    const engine = createWorldEngine();
    for (const pair of worldLaunchPairs()) {
      const spec = engine.generate({
        domainId: pair.domainId,
        templateId: pair.templateId,
        seed: `launch-${pair.domainId}`,
        difficultyBand: 2,
      });
      assert.equal(spec.domainId, pair.domainId);
      assert.equal(spec.templateId, `${pair.domainId}/${pair.templateId}`);
    }
  });
});
