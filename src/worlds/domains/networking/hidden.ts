/**
 * Hidden state for one generated networking world.
 *
 * Compact topology plus the single injected fault. Opaque to the core engine.
 * Learner-facing UI must never render this object.
 */

import type { FamilyId } from "./families";

export type NodeRole = "client" | "gateway" | "dns" | "router" | "service";
export type Proto = "icmp" | "tcp" | "udp";

export interface NetNode {
  id: string;
  role: NodeRole;
  ip: string;
  up: boolean;
  /** Port number as decimal string → open/closed. Empty for non-services. */
  tcpPorts: Record<string, "open" | "closed">;
}

export interface NetLink {
  id: string;
  a: string;
  b: string;
  latencyMs: number;
  /** 0–1. Applied to ICMP echo samples only (see kernel rules). */
  loss: number;
  mtu: number;
  /** DF packets > mtu are dropped with no ICMP too-big. */
  blackhole: boolean;
}

export interface FirewallRule {
  at: string;
  proto: Proto;
  dstIp: string;
  dstPort: number;
  action: "drop";
}

export interface DnsZone {
  records: Record<string, string>;
  /** Hostnames that return NXDOMAIN even if a record could exist. */
  nxdomain: string[];
}

export interface ClientConfig {
  iface: string;
  ifaceUp: boolean;
  ip: string;
  prefixLen: number;
  /** Configured default next hop, or null if the route is missing. */
  defaultRoute: string | null;
  dnsServer: string;
}

export interface NetworkingHidden {
  familyId: FamilyId;
  variantLabel: string;
  client: ClientConfig;
  nodes: NetNode[];
  links: NetLink[];
  firewall: FirewallRule[];
  dns: DnsZone;
  hostname: string;
  altHostname: string;
  targetId: string;
  altId: string;
  targetPort: number;
  pingSampleSize: number;
  /** Extra entropy so loss draws are seed-stable and independent of other streams. */
  lossSeed: string;
}

export function isNetworkingHidden(x: unknown): x is NetworkingHidden {
  return Boolean(
    x &&
      typeof x === "object" &&
      "client" in x &&
      "nodes" in x &&
      "links" in x &&
      "familyId" in x,
  );
}

export function nodeById(h: NetworkingHidden, id: string): NetNode | undefined {
  return h.nodes.find((n) => n.id === id);
}

export function nodeByIp(h: NetworkingHidden, ip: string): NetNode | undefined {
  return h.nodes.find((n) => n.ip === ip);
}

export function targetNode(h: NetworkingHidden): NetNode {
  const n = nodeById(h, h.targetId);
  if (!n) throw new Error("hidden state missing target node");
  return n;
}

export function altNode(h: NetworkingHidden): NetNode {
  const n = nodeById(h, h.altId);
  if (!n) throw new Error("hidden state missing alt node");
  return n;
}
