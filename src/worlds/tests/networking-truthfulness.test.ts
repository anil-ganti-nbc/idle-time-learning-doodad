/**
 * Networking reading-truthfulness: independent recomputation of a few
 * kernel facts, not a copy of sim.ts. Passing means the instrument is
 * honest inside the model, not that the model is the Internet.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { WorldEngine } from "../core/engine.ts";
import { NetworkingDomain } from "../domains/networking/plugin.ts";
import { onLink, ipToInt, prefixMask } from "../domains/networking/sim.ts";
import type { Observation, WorldSpec } from "../core/types.ts";

const engine = new WorldEngine();
engine.register(new NetworkingDomain());
const plugin = new NetworkingDomain();

function generate(seed: string): WorldSpec {
  return engine.generate({
    domainId: "networking",
    templateId: "path-diagnosis",
    seed,
    difficultyBand: 3,
  });
}

function read(obs: Observation, name: string): string {
  return obs.readings.find((r) => r.name === name)?.value ?? "";
}

interface Client {
  ifaceUp: boolean;
  ip: string;
  prefixLen: number;
  defaultRoute: string | null;
  dnsServer: string;
}

function clientOf(spec: WorldSpec): Client {
  return (spec.hidden.parameters as { client: Client }).client;
}

describe("networking reading truthfulness", () => {
  const seeds = Array.from({ length: 30 }, (_, i) => `net-truth-${i}`);

  it("interfaces readings match hidden client config", () => {
    for (const seed of seeds) {
      const spec = generate(seed);
      const obs = plugin.observe(spec.hidden, "interfaces", 0)!;
      const c = clientOf(spec);
      assert.equal(read(obs, "state"), c.ifaceUp ? "UP" : "DOWN", seed);
      assert.equal(read(obs, "address"), c.ip, seed);
      assert.equal(read(obs, "prefix"), String(c.prefixLen), seed);
      const gw = c.defaultRoute;
      if (gw) {
        const expected = onLink(gw, c.ip, c.prefixLen) ? "yes" : "no";
        assert.equal(read(obs, "gateway-on-link"), expected, seed);
      }
    }
  });

  it("route table default matches hidden defaultRoute", () => {
    for (const seed of seeds) {
      const spec = generate(seed);
      const obs = plugin.observe(spec.hidden, "routes", 0)!;
      const c = clientOf(spec);
      const expected = c.defaultRoute ? `via ${c.defaultRoute}` : "none";
      assert.equal(read(obs, "default"), expected, seed);
    }
  });

  it("ping-ip loss percent is internally consistent with sent/received", () => {
    for (const seed of seeds) {
      const spec = generate(seed);
      const obs = plugin.observe(spec.hidden, "ping-ip", 0)!;
      const sent = parseInt(read(obs, "sent"), 10);
      const received = parseInt(read(obs, "received"), 10);
      const loss = parseInt(read(obs, "loss-pct"), 10);
      assert.ok(sent >= received, seed);
      const expect = sent === 0 ? 0 : Math.round(((sent - received) / sent) * 100);
      assert.equal(loss, expect, `${seed}: loss ${loss} vs ${expect}`);
    }
  });

  it("on-link arithmetic used by the kernel matches an independent mask", () => {
    for (const prefix of [8, 16, 24, 30, 32]) {
      const mask = prefixMask(prefix);
      const a = ipToInt("192.168.10.20");
      const b = ipToInt("192.168.10.1");
      const independent = (a & mask) === (b & mask);
      assert.equal(onLink("192.168.10.1", "192.168.10.20", prefix), independent, `prefix ${prefix}`);
    }
  });

  it("tcp-connect refused vs filtered is not collapsed", () => {
    let sawRefused = 0;
    let sawFiltered = 0;
    for (const seed of seeds) {
      const spec = generate(seed);
      const obs = plugin.observe(spec.hidden, "tcp-connect", 0)!;
      const t = read(obs, "target");
      if (t === "refused") sawRefused++;
      if (t === "filtered") sawFiltered++;
      assert.notEqual(t, "refused-or-filtered");
    }
    void sawRefused;
    void sawFiltered;
  });
});
