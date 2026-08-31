/**
 * Networking seed-fuzz property tests.
 *
 * Properties (any violation fails CI):
 *   P1  generation never throws for any seed;
 *   P2  every generated world passes structural validation;
 *   P3  every world is solvable via its declared path;
 *   P4  no single probe reveals the answer;
 *   P6  at least one distractor is refuted;
 *   P7  same seed ⇒ byte-identical regeneration;
 *   P8  JSON round-trip is a fixpoint;
 *   P9  all twelve solver-supported causes are reachable;
 *   P10 observations do not contain hidden causeId.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { WorldEngine } from "../core/engine.ts";
import { NetworkingDomain } from "../domains/networking/plugin.ts";
import { SOLVER_SUPPORTED } from "../domains/networking/families.ts";
import { validateWorldStructure } from "../core/validate.ts";

const engine = new WorldEngine();
engine.register(new NetworkingDomain());
const plugin = new NetworkingDomain();

function sweep(band: number, count: number) {
  const specs = new Map<string, ReturnType<WorldEngine["generate"]>>();
  const failures: string[] = [];
  for (let i = 0; i < count; i++) {
    const seed = `net-${band}-sweep-${i}`;
    try {
      specs.set(
        seed,
        engine.generate({
          domainId: "networking",
          templateId: "path-diagnosis",
          seed,
          difficultyBand: band,
        }),
      );
    } catch (e) {
      failures.push(`${seed}: ${String(e).slice(0, 160)}`);
    }
  }
  return { specs, failures };
}

describe("networking seed fuzz (property tests)", () => {
  const BAND = 3;
  const COUNT = 300;
  const { specs, failures } = sweep(BAND, COUNT);

  it(`P1: generation succeeds for all ${COUNT} seeds at band ${BAND}`, () => {
    assert.equal(failures.length, 0, `failures:\n${failures.slice(0, 5).join("\n")}`);
  });

  it("P2+P3+P6: every world validates, solves via declared path, and refutes ≥1 distractor", () => {
    let checked = 0;
    for (const [, spec] of specs) {
      const structural = validateWorldStructure(spec).filter((i) => i.severity === "error");
      assert.equal(structural.length, 0, structural.map((i) => i.message).join("; "));
      const observations = spec.solution.discriminatingActions.map((id, n) => plugin.observe(spec.hidden, id, n));
      assert.ok(observations.every((o) => o !== null));
      const verdict = plugin.solve(spec, observations as NonNullable<(typeof observations)[number]>[]);
      assert.equal(verdict?.hypothesisId, spec.solution.correctHypothesisId);
      const marks = new Set<string>();
      for (const o of observations) {
        for (const h of o?.discriminatesAgainst ?? []) marks.add(h);
      }
      assert.ok(marks.size > 0, "world must refute at least one hypothesis");
      checked++;
    }
    assert.ok(checked >= COUNT * 0.98, `checked ${checked}/${COUNT}`);
  });

  it("P4: no single probe reveals the answer", () => {
    for (const [, spec] of specs) {
      for (const action of spec.actions) {
        const o = plugin.observe(spec.hidden, action.id, 0);
        if (!o) continue;
        const verdict = plugin.solve(spec, [o]);
        assert.notEqual(verdict?.hypothesisId, spec.solution.correctHypothesisId, `${action.id} alone solved`);
      }
    }
  });

  it("P7a: regeneration is byte-identical", () => {
    let verified = 0;
    for (const [seed, spec] of specs) {
      if (verified >= 50) break;
      const again = engine.generate({
        domainId: "networking",
        templateId: "path-diagnosis",
        seed,
        difficultyBand: BAND,
      });
      assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(spec)));
      verified++;
    }
  });

  it("P7b: different seeds produce diverse hidden state", () => {
    const prints = new Set<string>();
    const blobs = new Set<string>();
    for (const [, spec] of specs) {
      const h = spec.hidden.parameters as { variantLabel?: string; client?: unknown };
      prints.add(`${spec.hidden.causeId}|${h.variantLabel}|${JSON.stringify(h.client)}`);
      blobs.add(JSON.stringify(spec.hidden.parameters));
    }
    assert.ok(prints.size >= specs.size * 0.15, `structural diversity ${prints.size}/${specs.size}`);
    assert.ok(blobs.size >= specs.size * 0.9, `parameter-blob diversity ${blobs.size}/${specs.size}`);
  });

  it("P8: JSON round-trip is a fixpoint", () => {
    for (const [, spec] of specs) {
      assert.deepEqual(JSON.parse(JSON.stringify(spec)), spec);
    }
  });

  it(`P9: all twelve solver-supported causes reachable in ${COUNT} seeds`, () => {
    const causes = new Set<string>();
    for (const [, spec] of specs) causes.add(spec.hidden.causeId);
    for (const c of SOLVER_SUPPORTED) {
      assert.ok(causes.has(c), `cause ${c} never generated`);
    }
  });

  it("P10: observations do not leak hidden causeId", () => {
    for (const [, spec] of specs) {
      for (const action of spec.actions) {
        const o = plugin.observe(spec.hidden, action.id, 0);
        if (!o) continue;
        assert.doesNotMatch(JSON.stringify(o), /causeId/);
      }
      for (const h of spec.hypotheses) {
        if (h.id === spec.solution.correctHypothesisId) continue;
        assert.ok(
          !spec.briefing.toLowerCase().includes(h.label.toLowerCase()),
          "briefing must not name distractor causes",
        );
      }
    }
  });
});

describe("networking seed fuzz (other bands)", () => {
  for (const band of [1, 2, 4, 5]) {
    it(`band ${band}: 100 seeds generate + solve + refute`, () => {
      const { specs: s, failures: f } = sweep(band, 100);
      assert.equal(f.length, 0, `band ${band}: ${f.slice(0, 3).join("\n")}`);
      for (const [, spec] of s) {
        const observations = spec.solution.discriminatingActions.map((id, n) => plugin.observe(spec.hidden, id, n));
        assert.ok(observations.every((o) => o !== null));
        const verdict = plugin.solve(spec, observations as NonNullable<(typeof observations)[number]>[]);
        assert.equal(verdict?.hypothesisId, spec.solution.correctHypothesisId);
      }
    });
  }
});
