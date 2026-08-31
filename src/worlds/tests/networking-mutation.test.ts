/**
 * Adversarial mutations against the networking kernel/evidence seam.
 *
 * A mutated observe() that lies about a load-bearing channel must not ship
 * a world whose graded truth depends on that channel. Generation uses the
 * same observe()+solve() path as validation, so silent wrong-grading is the
 * failure mode under test.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { WorldEngine } from "../core/engine.ts";
import { NetworkingDomain } from "../domains/networking/plugin.ts";
import type { Observation } from "../core/types.ts";

const SEEDS = Array.from({ length: 40 }, (_, i) => i);

interface MutationResult {
  generated: number;
  rejected: number;
  affectedTruthsShipped: string[];
}

function runMutation(mutate: (obs: Observation) => void, isAffected: (causeId: string) => boolean): MutationResult {
  class Mutated extends NetworkingDomain {
    override observe(hidden: unknown, actionId: string, actionCount: number): Observation | null {
      const obs = super.observe(hidden as never, actionId, actionCount);
      if (obs) mutate(obs);
      return obs;
    }
  }
  const engine = new WorldEngine();
  engine.register(new Mutated());
  const result: MutationResult = { generated: 0, rejected: 0, affectedTruthsShipped: [] };
  for (const i of SEEDS) {
    try {
      const spec = engine.generate({
        domainId: "networking",
        templateId: "path-diagnosis",
        seed: `net-mut-${i}`,
        difficultyBand: 3,
      });
      result.generated++;
      if (isAffected(spec.hidden.causeId)) {
        result.affectedTruthsShipped.push(`${spec.seed}:${spec.hidden.causeId}`);
      }
    } catch {
      result.rejected++;
    }
  }
  return result;
}

function setReading(obs: Observation, name: string, value: string) {
  const row = obs.readings.find((r) => r.name === name);
  if (row) row.value = value;
}

describe("networking kernel mutations", () => {
  it("MUT-N1 DNS cannot succeed when the resolver is down", () => {
    const result = runMutation((obs) => {
      if (obs.actionId !== "dns-lookup") return;
      setReading(obs, "result", "ok");
      setReading(obs, "rcode", "NOERROR");
      setReading(obs, "matches-target", "yes");
      setReading(obs, "address", "203.0.113.80");
    }, (c) => c === "dns-resolver-down");
    assert.equal(
      result.affectedTruthsShipped.length,
      0,
      `dns-resolver-down shipped on fabricated successful lookup: ${result.affectedTruthsShipped.slice(0, 3)}`,
    );
  });

  it("MUT-N2 missing default route cannot silently permit remote reachability", () => {
    const result = runMutation((obs) => {
      if (obs.actionId !== "ping-ip") return;
      setReading(obs, "result", "ok");
      setReading(obs, "loss-pct", "0");
      setReading(obs, "received", "10");
    }, (c) => c === "missing-default-route");
    assert.equal(
      result.affectedTruthsShipped.length,
      0,
      `missing-default-route shipped with fabricated remote ping: ${result.affectedTruthsShipped.slice(0, 3)}`,
    );
  });

  it("MUT-N3 interface-down cannot still permit ping", () => {
    const result = runMutation((obs) => {
      if (obs.actionId !== "ping-ip" && obs.actionId !== "ping-gateway") return;
      setReading(obs, "result", "ok");
      setReading(obs, "loss-pct", "0");
    }, (c) => c === "interface-down");
    assert.equal(
      result.affectedTruthsShipped.length,
      0,
      `interface-down shipped with fabricated pings: ${result.affectedTruthsShipped.slice(0, 3)}`,
    );
  });

  it("MUT-N4 closed service cannot return a successful application/TCP probe", () => {
    const result = runMutation((obs) => {
      if (obs.actionId === "tcp-connect") {
        setReading(obs, "target", "open");
      }
      if (obs.actionId === "http-probe") {
        setReading(obs, "connect", "open");
        setReading(obs, "http", "200");
      }
    }, (c) => c === "port-closed");
    assert.equal(
      result.affectedTruthsShipped.length,
      0,
      `port-closed shipped with fabricated open/200: ${result.affectedTruthsShipped.slice(0, 3)}`,
    );
  });

  it("MUT-N5 firewall block must propagate (filtered cannot become open)", () => {
    const result = runMutation((obs) => {
      if (obs.actionId !== "tcp-connect") return;
      setReading(obs, "target", "open");
    }, (c) => c === "firewall-block");
    assert.equal(
      result.affectedTruthsShipped.length,
      0,
      `firewall-block shipped with fabricated open TCP: ${result.affectedTruthsShipped.slice(0, 3)}`,
    );
  });

  it("MUT-N6 packet-loss outcome cannot ignore configured loss", () => {
    const result = runMutation((obs) => {
      if (obs.actionId !== "ping-ip") return;
      setReading(obs, "loss-pct", "0");
      setReading(obs, "received", "10");
      setReading(obs, "result", "ok");
    }, (c) => c === "packet-loss");
    assert.equal(
      result.affectedTruthsShipped.length,
      0,
      `packet-loss shipped with fabricated 0% loss: ${result.affectedTruthsShipped.slice(0, 3)}`,
    );
  });

  it("MUT-N7 MTU blackhole cannot be misread as a DNS failure", () => {
    const result = runMutation((obs) => {
      if (obs.actionId === "mtu-probe") {
        setReading(obs, "inferred", "ok");
        setReading(obs, "large-result", "ok");
        setReading(obs, "large-loss-pct", "0");
      }
      if (obs.actionId === "dns-lookup") {
        setReading(obs, "result", "timeout");
        setReading(obs, "rcode", "timeout");
      }
    }, (c) => c === "mtu-blackhole");
    assert.equal(
      result.affectedTruthsShipped.length,
      0,
      `mtu-blackhole shipped after DNS-shaped lie: ${result.affectedTruthsShipped.slice(0, 3)}`,
    );
  });

  it("baseline unmutated networking generation still ships", () => {
    const engine = new WorldEngine();
    engine.register(new NetworkingDomain());
    let ok = 0;
    for (const i of SEEDS.slice(0, 10)) {
      engine.generate({
        domainId: "networking",
        templateId: "path-diagnosis",
        seed: `net-mut-${i}`,
        difficultyBand: 3,
      });
      ok++;
    }
    assert.equal(ok, 10);
  });
});
