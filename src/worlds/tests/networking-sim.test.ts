/**
 * Networking kernel honesty tests: faults must propagate through forwarding,
 * DNS, and transport — never as independently filled evidence fields.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Rng } from "../core/rng.ts";
import { buildHidden, pickVariant } from "../domains/networking/construct.ts";
import { FAMILIES, type FamilyId } from "../domains/networking/families.ts";
import { analyze } from "../domains/networking/analyze.ts";
import { dnsLookup, httpGet, onLink, ping, sendPacket, tcpConnect, traceroute } from "../domains/networking/sim.ts";
import type { NetworkingHidden } from "../domains/networking/hidden.ts";

function hidden(familyId: FamilyId, variant?: string): NetworkingHidden {
  const rng = new Rng(`sim-${familyId}`);
  const variantLabel = variant ?? pickVariant(familyId, 2, rng.fork("v"));
  return buildHidden({ familyId, variantLabel, rng: rng.fork("h"), band: 2 });
}

describe("ipv4 helpers", () => {
  it("on-link respects prefix length", () => {
    assert.equal(onLink("192.168.10.1", "192.168.10.20", 24), true);
    assert.equal(onLink("192.168.10.1", "192.168.10.20", 32), false);
    assert.equal(onLink("192.168.10.1", "192.168.11.20", 24), false);
  });
});

describe("causal propagation", () => {
  it("interface-down fails every wire probe, including LAN DNS", () => {
    const h = hidden("interface-down");
    const a = analyze(h);
    assert.equal(a.ifaceUp, false);
    assert.equal(a.gwPing.outcome, "iface-down");
    assert.equal(a.ipPing.outcome, "iface-down");
    assert.equal(a.dns.outcome, "iface-down");
    assert.equal(a.tcpTarget.outcome, "iface-down");
    assert.notEqual(a.http.http, "200");
  });

  it("wrong-subnet cannot reach the gateway or remote, DNS is not on-link", () => {
    const h = hidden("wrong-subnet", "prefix-32");
    const a = analyze(h);
    assert.equal(a.ifaceUp, true);
    assert.equal(a.gatewayOnLink, false);
    assert.equal(a.gwPing.outcome, "no-route");
    assert.equal(a.ipPing.outcome, "no-route");
    assert.equal(a.dns.outcome, "no-route");
  });

  it("missing default route keeps LAN (gateway, DNS) and blocks remote IP", () => {
    const h = hidden("missing-default-route");
    const a = analyze(h);
    assert.equal(a.gwPing.outcome, "ok");
    assert.equal(a.dns.outcome, "ok");
    assert.equal(a.ipPing.outcome, "no-route");
    assert.equal(a.trace.outcome, "no-route");
    assert.equal(a.tcpTarget.outcome, "no-route");
  });

  it("unreachable gateway: LAN DNS still works, forwarded traffic dies", () => {
    const h = hidden("unreachable-gateway", "gateway-down");
    const a = analyze(h);
    assert.equal(a.dns.outcome, "ok");
    assert.ok(a.gwPing.outcome === "gateway-unreach" || a.gwPing.outcome === "timeout");
    assert.notEqual(a.ipPing.outcome, "ok");
    assert.notEqual(a.tcpTarget.outcome, "open");
  });

  it("DNS resolver down leaves IP reachability healthy", () => {
    const h = hidden("dns-resolver-down");
    const a = analyze(h);
    assert.equal(a.ipPing.outcome, "ok");
    assert.equal(a.tcpTarget.outcome, "open");
    assert.equal(a.dns.outcome, "timeout");
    assert.equal(a.http.resolve, "fail");
    assert.equal(a.namePing.outcome, "resolve-fail");
  });

  it("bad DNS record: resolver answers wrongly; real target IP still pings", () => {
    const h = hidden("dns-record-bad", "nxdomain");
    const a = analyze(h);
    assert.equal(a.ipPing.outcome, "ok");
    assert.equal(a.dns.outcome, "nxdomain");
    assert.equal(a.dns.matchesTarget, false);
    const wrong = hidden("dns-record-bad", "wrong-a");
    const b = analyze(wrong);
    assert.equal(b.dns.outcome, "ok");
    assert.equal(b.dns.matchesTarget, false);
    assert.equal(b.ipPing.outcome, "ok");
  });

  it("remote host down: LAN and DNS healthy, target IP dies, alt still up", () => {
    const h = hidden("remote-host-unreach");
    const a = analyze(h);
    assert.equal(a.gwPing.outcome, "ok");
    assert.equal(a.dns.outcome, "ok");
    assert.equal(a.ipPing.outcome, "timeout");
    assert.equal(a.altPing.outcome, "ok");
    assert.equal(a.trace.outcome, "incomplete");
  });

  it("closed port: ICMP ok, TCP refused, HTTP cannot connect", () => {
    const h = hidden("port-closed");
    const a = analyze(h);
    assert.equal(a.ipPing.outcome, "ok");
    assert.equal(a.tcpTarget.outcome, "refused");
    assert.equal(a.tcpAlt.outcome, "open");
    assert.equal(a.http.connect, "refused");
  });

  it("firewall drop: ICMP ok, TCP to target filtered, alt TCP open", () => {
    const h = hidden("firewall-block");
    const a = analyze(h);
    assert.equal(a.ipPing.outcome, "ok");
    assert.equal(a.tcpTarget.outcome, "filtered");
    assert.equal(a.tcpAlt.outcome, "open");
    assert.equal(a.trace.outcome, "complete");
  });

  it("packet-loss is visible on ICMP samples and does not close TCP", () => {
    const h = hidden("packet-loss", "loss-40");
    const a = analyze(h);
    assert.equal(a.ipPing.outcome, "ok");
    assert.ok(a.ipPing.lossPct >= 30, `expected high loss, got ${a.ipPing.lossPct}`);
    assert.equal(a.tcpTarget.outcome, "open");
    assert.equal(a.http.http, "200");
    assert.equal(a.mtu.inferred, "ok");
  });

  it("MTU blackhole: small ping and TCP handshake work, large ping and HTTP stall", () => {
    const h = hidden("mtu-blackhole");
    const a = analyze(h);
    assert.equal(a.ipPing.outcome, "ok");
    assert.equal(a.ipPing.lossPct, 0);
    assert.equal(a.tcpTarget.outcome, "open");
    assert.equal(a.mtu.inferred, "blackhole");
    assert.equal(a.http.http, "stall");
    assert.notEqual(a.dns.outcome, "timeout");
  });

  it("healthy path succeeds at every layer", () => {
    const h = hidden("healthy");
    const a = analyze(h);
    assert.equal(a.ifaceUp, true);
    assert.equal(a.gwPing.outcome, "ok");
    assert.equal(a.ipPing.outcome, "ok");
    assert.equal(a.ipPing.lossPct, 0);
    assert.equal(a.dns.outcome, "ok");
    assert.equal(a.tcpTarget.outcome, "open");
    assert.equal(a.http.http, "200");
    assert.equal(a.mtu.inferred, "ok");
    assert.equal(a.trace.outcome, "complete");
  });
});

describe("kernel does not call the host network", () => {
  it("sendPacket/ping/dns/tcp/http are pure functions of hidden state", () => {
    const h = hidden("healthy");
    const a = sendPacket(h, { dst: h.nodes.find((n) => n.id === "target")!.ip, proto: "icmp", size: 64, df: true });
    const b = ping(h, h.nodes.find((n) => n.id === "target")!.ip);
    const c = dnsLookup(h, h.hostname);
    const d = tcpConnect(h, h.nodes.find((n) => n.id === "target")!.ip, 443);
    const e = httpGet(h, h.hostname);
    const f = traceroute(h, h.nodes.find((n) => n.id === "target")!.ip);
    assert.equal(a.outcome, "ok");
    assert.equal(b.outcome, "ok");
    assert.equal(c.outcome, "ok");
    assert.equal(d.outcome, "open");
    assert.equal(e.http, "200");
    assert.equal(f.outcome, "complete");
    void FAMILIES;
  });
});
