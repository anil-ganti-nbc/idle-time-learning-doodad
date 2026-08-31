/**
 * Hidden-state construction for networking worlds.
 *
 * Start from a healthy compact topology, then apply exactly one fault.
 * Address octets vary with the seeded RNG so worlds are not byte-identical
 * across seeds of the same family.
 */

import type { Rng } from "../../core/rng";
import type { FamilyId } from "./families";
import type { ClientConfig, DnsZone, FirewallRule, NetLink, NetNode, NetworkingHidden } from "./hidden";

export const HOSTNAME = "dash.ops.test";
export const ALT_HOSTNAME = "status.ops.test";
export const TARGET_PORT = 443;

const VARIANTS: Record<FamilyId, string[]> = {
  healthy: ["nominal"],
  "interface-down": ["admin-down"],
  "wrong-subnet": ["prefix-32", "wrong-network"],
  "missing-default-route": ["no-default"],
  "unreachable-gateway": ["gateway-down", "wrong-nexthop"],
  "dns-resolver-down": ["resolver-down"],
  "dns-record-bad": ["nxdomain", "wrong-a"],
  "remote-host-unreach": ["target-down"],
  "port-closed": ["443-closed"],
  "firewall-block": ["router-drop-443"],
  "packet-loss": ["loss-40", "loss-30"],
  "mtu-blackhole": ["pmtud-1400"],
};

export { VARIANTS };

export interface BuildArgs {
  familyId: FamilyId;
  variantLabel: string;
  rng: Rng;
  band: 1 | 2 | 3 | 4 | 5;
}

function healthyTopology(rng: Rng): Omit<NetworkingHidden, "familyId" | "variantLabel"> {
  const clientOctet = rng.int(20, 40);
  const targetOctet = rng.int(80, 89);
  const altOctet = rng.int(90, 94);
  const lan = "192.168.10";
  const remote = "203.0.113";
  const clientIp = `${lan}.${clientOctet}`;
  const gwIp = `${lan}.1`;
  const dnsIp = `${lan}.53`;
  const routerIp = "198.51.100.1";
  const targetIp = `${remote}.${targetOctet}`;
  const altIp = `${remote}.${altOctet}`;

  const client: ClientConfig = {
    iface: "eth0",
    ifaceUp: true,
    ip: clientIp,
    prefixLen: 24,
    defaultRoute: gwIp,
    dnsServer: dnsIp,
  };

  const nodes: NetNode[] = [
    { id: "gateway", role: "gateway", ip: gwIp, up: true, tcpPorts: {} },
    { id: "dns", role: "dns", ip: dnsIp, up: true, tcpPorts: {} },
    { id: "router", role: "router", ip: routerIp, up: true, tcpPorts: {} },
    { id: "target", role: "service", ip: targetIp, up: true, tcpPorts: { "443": "open" } },
    { id: "alt", role: "service", ip: altIp, up: true, tcpPorts: { "443": "open" } },
  ];

  const links: NetLink[] = [
    { id: "client-gateway", a: "client", b: "gateway", latencyMs: 1, loss: 0, mtu: 1500, blackhole: false },
    { id: "client-dns", a: "client", b: "dns", latencyMs: 1, loss: 0, mtu: 1500, blackhole: false },
    { id: "gateway-dns", a: "gateway", b: "dns", latencyMs: 1, loss: 0, mtu: 1500, blackhole: false },
    { id: "gateway-router", a: "gateway", b: "router", latencyMs: 8, loss: 0, mtu: 1500, blackhole: false },
    { id: "router-target", a: "router", b: "target", latencyMs: 12, loss: 0, mtu: 1500, blackhole: false },
    { id: "router-alt", a: "router", b: "alt", latencyMs: 12, loss: 0, mtu: 1500, blackhole: false },
  ];

  const dns: DnsZone = {
    records: {
      [HOSTNAME]: targetIp,
      [ALT_HOSTNAME]: altIp,
    },
    nxdomain: [],
  };

  return {
    client,
    nodes,
    links,
    firewall: [],
    dns,
    hostname: HOSTNAME,
    altHostname: ALT_HOSTNAME,
    targetId: "target",
    altId: "alt",
    targetPort: TARGET_PORT,
    pingSampleSize: 10,
    lossSeed: `loss-${rng.int(1, 1_000_000)}`,
  };
}

function applyFault(base: Omit<NetworkingHidden, "familyId" | "variantLabel">, familyId: FamilyId, variant: string, band: number): void {
  const gw = base.nodes.find((n) => n.id === "gateway")!;
  const dns = base.nodes.find((n) => n.id === "dns")!;
  const target = base.nodes.find((n) => n.id === "target")!;
  const rt = base.links.find((l) => l.id === "router-target")!;

  switch (familyId) {
    case "healthy":
      return;
    case "interface-down":
      base.client.ifaceUp = false;
      return;
    case "wrong-subnet":
      if (variant === "wrong-network") {
        base.client.ip = "192.168.11." + base.client.ip.split(".")[3];
      } else {
        base.client.prefixLen = 32;
      }
      return;
    case "missing-default-route":
      base.client.defaultRoute = null;
      return;
    case "unreachable-gateway":
      if (variant === "wrong-nexthop") {
        base.client.defaultRoute = "192.168.10.99";
      } else {
        gw.up = false;
      }
      return;
    case "dns-resolver-down":
      dns.up = false;
      return;
    case "dns-record-bad":
      if (variant === "wrong-a") {
        base.dns.records[base.hostname] = "203.0.113.200";
      } else {
        base.dns.nxdomain = [base.hostname];
        delete base.dns.records[base.hostname];
      }
      return;
    case "remote-host-unreach":
      target.up = false;
      return;
    case "port-closed":
      target.tcpPorts["443"] = "closed";
      return;
    case "firewall-block": {
      const rule: FirewallRule = {
        at: "router",
        proto: "tcp",
        dstIp: target.ip,
        dstPort: 443,
        action: "drop",
      };
      base.firewall = [rule];
      return;
    }
    case "packet-loss":
      rt.loss = variant === "loss-30" || band >= 4 ? 0.3 : 0.4;
      return;
    case "mtu-blackhole":
      rt.mtu = 1400;
      rt.blackhole = true;
      return;
  }
}

export function pickVariant(familyId: FamilyId, band: number, rng: Rng): string {
  const options = VARIANTS[familyId];
  if (familyId === "wrong-subnet") return band >= 4 ? "wrong-network" : "prefix-32";
  if (familyId === "unreachable-gateway") return band >= 4 ? "wrong-nexthop" : "gateway-down";
  if (familyId === "dns-record-bad") return band >= 4 ? "wrong-a" : "nxdomain";
  if (familyId === "packet-loss") return band >= 4 ? "loss-30" : "loss-40";
  return rng.pick(options);
}

export function buildHidden(args: BuildArgs): NetworkingHidden {
  const topoRng = args.rng.fork("topo");
  const base = healthyTopology(topoRng);
  applyFault(base, args.familyId, args.variantLabel, args.band);
  return {
    ...base,
    familyId: args.familyId,
    variantLabel: args.variantLabel,
  };
}
