/**
 * Networking simulation kernel.
 *
 * Compact causal model over a five-hop-class topology:
 *
 *   client ── gateway ── router ── target
 *                │                    └── alt (differential service)
 *                └── dns (on-link resolver)
 *
 * Laws:
 *  - no host sockets, no browser network, no wall clock;
 *  - every probe is a pure function of hidden state + seeded RNG;
 *  - a fault has an effect only by changing forwarding, DNS, or transport
 *    outcomes — evidence channels are never filled independently.
 *
 * Deliberate simplifications (inventoried in kernel-rules.networking.json):
 *  - IPv4 only, no NAT, no IPv6, no BGP, no TCP retransmission;
 *  - packet loss applies to ICMP echo samples, not to TCP/UDP control;
 *  - PMTUD blackhole = DF drop, no ICMP fragmentation-needed;
 *  - firewall is a silent drop (filtered), closed port is RST (refused).
 */

import { Rng } from "../../core/rng";
import type { NetworkingHidden, Proto } from "./hidden";
import { nodeById, nodeByIp } from "./hidden";

export const ICMP_SMALL = 64;
export const ICMP_LARGE = 1472;
export const HTTP_PAYLOAD = 1450;
export const TCP_SYN_SIZE = 64;
export const DNS_QUERY_SIZE = 80;

export function ipToInt(ip: string): number {
  const p = ip.split(".").map((x) => Number(x));
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    throw new Error(`invalid ipv4: ${ip}`);
  }
  return (((p[0]! << 24) | (p[1]! << 16) | (p[2]! << 8) | p[3]!) >>> 0);
}

export function prefixMask(prefix: number): number {
  if (prefix <= 0) return 0;
  if (prefix >= 32) return 0xffffffff;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

export function onLink(ip: string, myIp: string, prefix: number): boolean {
  const m = prefixMask(prefix);
  return (ipToInt(ip) & m) === (ipToInt(myIp) & m);
}

export interface Packet {
  dst: string;
  proto: Proto;
  dport?: number;
  size: number;
  df: boolean;
  /** Sequence number for ICMP samples (loss mask). */
  seq?: number;
  ttl?: number;
}

export type ForwardOutcome =
  | "ok"
  | "port-open"
  | "port-closed"
  | "iface-down"
  | "no-route"
  | "gateway-unreach"
  | "filtered"
  | "timeout"
  | "mtu-exceeded"
  | "ttl-exceeded";

export interface ForwardResult {
  outcome: ForwardOutcome;
  hops: string[];
  lastHop?: string;
  rttMs: number;
  lost: boolean;
  detail: string;
}

function linkBetween(h: NetworkingHidden, a: string, b: string) {
  return h.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
}

/**
 * Path from the client to destIp as node ids, not including the client.
 * Returns null when the client has no route.
 */
export function pathTo(h: NetworkingHidden, destIp: string): string[] | null {
  if (destIp === h.client.ip) return [];
  const dest = nodeByIp(h, destIp);
  const destOnLink = onLink(destIp, h.client.ip, h.client.prefixLen);

  if (destOnLink) {
    if (dest) return [dest.id];
    return ["blackhole"];
  }

  if (!h.client.defaultRoute) return null;
  if (!onLink(h.client.defaultRoute, h.client.ip, h.client.prefixLen)) return null;

  const gw = nodeByIp(h, h.client.defaultRoute);
  if (!gw) return ["blackhole"];
  const gwId = gw.id;
  if (dest?.id === gwId) return [gwId];

  const path = [gwId, "router"];
  if (dest?.id === "router") return [gwId, "router"];
  if (dest?.id === "target") {
    path.push("target");
    return path;
  }
  if (dest?.id === "alt") {
    path.push("alt");
    return path;
  }
  path.push("blackhole");
  return path;
}

function icmpLost(h: NetworkingHidden, linkId: string, seq: number, loss: number): boolean {
  if (loss <= 0) return false;
  const n = h.pingSampleSize;
  const loseCount = Math.max(1, Math.round(n * loss));
  const rng = new Rng(`${h.lossSeed}:pingmask:${linkId}`);
  const idxs = rng.shuffled(Array.from({ length: n }, (_, i) => i)).slice(0, loseCount);
  return idxs.includes(((seq % n) + n) % n);
}

function firewallDrop(h: NetworkingHidden, at: string, pkt: Packet): boolean {
  return h.firewall.some(
    (r) =>
      r.at === at &&
      r.action === "drop" &&
      r.proto === pkt.proto &&
      r.dstIp === pkt.dst &&
      (pkt.dport === undefined || r.dstPort === pkt.dport),
  );
}

export function sendPacket(h: NetworkingHidden, pkt: Packet): ForwardResult {
  if (!h.client.ifaceUp) {
    return { outcome: "iface-down", hops: [], rttMs: 0, lost: false, detail: "interface down" };
  }

  const path = pathTo(h, pkt.dst);
  if (path === null) {
    return { outcome: "no-route", hops: [], rttMs: 0, lost: false, detail: "no route to host" };
  }
  if (path.length === 0) {
    return { outcome: "ok", hops: [], rttMs: 0, lost: false, detail: "local" };
  }

  const hops: string[] = [];
  let rtt = 0;
  const ttlCap = pkt.ttl ?? 16;
  let hopsUsed = 0;

  for (let i = 0; i < path.length; i++) {
    const hopId = path[i]!;
    hopsUsed += 1;
    const prev = i === 0 ? "client" : path[i - 1]!;
    const link = hopId === "blackhole" ? linkBetween(h, prev, "router") : linkBetween(h, prev, hopId);

    if (link) {
      if (pkt.size > link.mtu && pkt.df) {
        return {
          outcome: "mtu-exceeded",
          hops,
          lastHop: hops[hops.length - 1],
          rttMs: rtt,
          lost: false,
          detail: link.blackhole ? "df drop, no icmp" : "packet too big",
        };
      }
      if (pkt.proto === "icmp" && pkt.seq !== undefined && icmpLost(h, link.id, pkt.seq, link.loss)) {
        return {
          outcome: "timeout",
          hops,
          lastHop: hops[hops.length - 1],
          rttMs: rtt + 80,
          lost: true,
          detail: "icmp sample lost",
        };
      }
      rtt += link.latencyMs;
    }

    if (hopsUsed > ttlCap) {
      return {
        outcome: "ttl-exceeded",
        hops,
        lastHop: hops[hops.length - 1],
        rttMs: rtt,
        lost: false,
        detail: "ttl exceeded",
      };
    }

    if (hopId === "blackhole") {
      return {
        outcome: "timeout",
        hops,
        lastHop: hops[hops.length - 1],
        rttMs: rtt + 80,
        lost: false,
        detail: "no host at address",
      };
    }

    const node = nodeById(h, hopId);
    if (!node || !node.up) {
      const outcome = hopId === "gateway" || hopId === (nodeByIp(h, h.client.defaultRoute ?? "")?.id ?? "")
        ? "gateway-unreach"
        : "timeout";
      return {
        outcome,
        hops,
        lastHop: hops[hops.length - 1],
        rttMs: rtt + 80,
        lost: false,
        detail: `${hopId} down`,
      };
    }

    if (firewallDrop(h, node.id, pkt)) {
      return {
        outcome: "filtered",
        hops: [...hops, hopId],
        lastHop: hopId,
        rttMs: rtt + 80,
        lost: false,
        detail: "silent drop",
      };
    }

    hops.push(hopId);

    if (hopsUsed === ttlCap && node.ip !== pkt.dst) {
      return {
        outcome: "ttl-exceeded",
        hops,
        lastHop: hopId,
        rttMs: rtt,
        lost: false,
        detail: "ttl exceeded",
      };
    }

    if (node.ip === pkt.dst) {
      if (pkt.proto === "tcp") {
        const st = node.tcpPorts[String(pkt.dport ?? "")] ?? "closed";
        if (st === "closed") {
          return { outcome: "port-closed", hops, lastHop: hopId, rttMs: rtt, lost: false, detail: "rst" };
        }
        return { outcome: "port-open", hops, lastHop: hopId, rttMs: rtt, lost: false, detail: "syn-ack" };
      }
      return { outcome: "ok", hops, lastHop: hopId, rttMs: rtt, lost: false, detail: "delivered" };
    }
  }

  return { outcome: "timeout", hops, lastHop: hops[hops.length - 1], rttMs: rtt + 80, lost: false, detail: "undelivered" };
}

export interface PingResult {
  outcome: "ok" | "timeout" | "no-route" | "iface-down" | "gateway-unreach";
  sent: number;
  received: number;
  lossPct: number;
  rttMs: number | null;
}

function classifyPing(r: ForwardResult): PingResult["outcome"] {
  if (r.outcome === "ok" || r.outcome === "port-open" || r.outcome === "port-closed") return "ok";
  if (r.outcome === "iface-down") return "iface-down";
  if (r.outcome === "no-route") return "no-route";
  if (r.outcome === "gateway-unreach") return "gateway-unreach";
  return "timeout";
}

export function ping(h: NetworkingHidden, destIp: string, count = h.pingSampleSize, size = ICMP_SMALL): PingResult {
  let received = 0;
  let rttSum = 0;
  let hard: PingResult["outcome"] | null = null;
  for (let seq = 0; seq < count; seq++) {
    const r = sendPacket(h, { dst: destIp, proto: "icmp", size, df: true, seq });
    const cls = classifyPing(r);
    if (cls === "ok") {
      received += 1;
      rttSum += r.rttMs;
    } else if (cls !== "timeout") {
      hard = cls;
    }
  }
  if (received === 0 && hard) {
    return { outcome: hard, sent: count, received: 0, lossPct: 100, rttMs: null };
  }
  const lossPct = count === 0 ? 0 : Math.round(((count - received) / count) * 100);
  return {
    outcome: received > 0 ? "ok" : "timeout",
    sent: count,
    received,
    lossPct,
    rttMs: received > 0 ? Math.round(rttSum / received) : null,
  };
}

export interface DnsResult {
  outcome: "ok" | "timeout" | "nxdomain" | "iface-down" | "no-route";
  address: string | null;
  matchesTarget: boolean;
  rcode: string;
}

export function dnsLookup(h: NetworkingHidden, hostname: string): DnsResult {
  const r = sendPacket(h, {
    dst: h.client.dnsServer,
    proto: "udp",
    dport: 53,
    size: DNS_QUERY_SIZE,
    df: true,
  });
  if (r.outcome === "iface-down") {
    return { outcome: "iface-down", address: null, matchesTarget: false, rcode: "n/a" };
  }
  if (r.outcome === "no-route") {
    return { outcome: "no-route", address: null, matchesTarget: false, rcode: "n/a" };
  }
  if (r.outcome !== "ok") {
    return { outcome: "timeout", address: null, matchesTarget: false, rcode: "timeout" };
  }
  if (h.dns.nxdomain.includes(hostname)) {
    return { outcome: "nxdomain", address: null, matchesTarget: false, rcode: "NXDOMAIN" };
  }
  const address = h.dns.records[hostname] ?? null;
  if (!address) {
    return { outcome: "nxdomain", address: null, matchesTarget: false, rcode: "NXDOMAIN" };
  }
  const target = nodeById(h, h.targetId);
  return {
    outcome: "ok",
    address,
    matchesTarget: Boolean(target && address === target.ip),
    rcode: "NOERROR",
  };
}

export interface TraceHop {
  ttl: number;
  ip: string | "*";
  rttMs: number | null;
}

export interface TraceResult {
  outcome: "complete" | "incomplete" | "no-route" | "iface-down";
  hops: TraceHop[];
}

export function traceroute(h: NetworkingHidden, destIp: string, maxTtl = 5): TraceResult {
  if (!h.client.ifaceUp) return { outcome: "iface-down", hops: [] };
  if (pathTo(h, destIp) === null) return { outcome: "no-route", hops: [] };

  const hops: TraceHop[] = [];
  for (let ttl = 1; ttl <= maxTtl; ttl++) {
    const r = sendPacket(h, { dst: destIp, proto: "icmp", size: ICMP_SMALL, df: true, ttl });
    if (r.outcome === "no-route") return { outcome: "no-route", hops };
    if (r.outcome === "iface-down") return { outcome: "iface-down", hops };
    if (r.outcome === "ok" || r.outcome === "port-open" || r.outcome === "port-closed") {
      const dest = nodeByIp(h, destIp);
      hops.push({ ttl, ip: dest?.ip ?? destIp, rttMs: r.rttMs });
      return { outcome: "complete", hops };
    }
    if (r.outcome === "ttl-exceeded" && r.lastHop) {
      const n = nodeById(h, r.lastHop);
      hops.push({ ttl, ip: n?.ip ?? "*", rttMs: r.rttMs });
      continue;
    }
    hops.push({ ttl, ip: "*", rttMs: null });
  }
  return { outcome: "incomplete", hops };
}

export interface TcpResult {
  outcome: "open" | "refused" | "filtered" | "unreachable" | "iface-down" | "no-route";
  rttMs: number | null;
}

export function tcpConnect(h: NetworkingHidden, destIp: string, port: number): TcpResult {
  const r = sendPacket(h, { dst: destIp, proto: "tcp", dport: port, size: TCP_SYN_SIZE, df: true });
  switch (r.outcome) {
    case "port-open":
      return { outcome: "open", rttMs: r.rttMs };
    case "port-closed":
      return { outcome: "refused", rttMs: r.rttMs };
    case "filtered":
      return { outcome: "filtered", rttMs: null };
    case "iface-down":
      return { outcome: "iface-down", rttMs: null };
    case "no-route":
      return { outcome: "no-route", rttMs: null };
    default:
      return { outcome: "unreachable", rttMs: null };
  }
}

export interface HttpResult {
  resolve: "ok" | "fail";
  resolveDetail: string;
  connect: TcpResult["outcome"] | "n/a";
  http: "200" | "stall" | "n/a";
}

export function httpGet(h: NetworkingHidden, hostname: string): HttpResult {
  const dns = dnsLookup(h, hostname);
  if (dns.outcome !== "ok" || !dns.address) {
    return { resolve: "fail", resolveDetail: dns.rcode, connect: "n/a", http: "n/a" };
  }
  const conn = tcpConnect(h, dns.address, h.targetPort);
  if (conn.outcome !== "open") {
    return { resolve: "ok", resolveDetail: dns.address, connect: conn.outcome, http: "n/a" };
  }
  const body = sendPacket(h, {
    dst: dns.address,
    proto: "tcp",
    dport: h.targetPort,
    size: HTTP_PAYLOAD,
    df: true,
  });
  if (body.outcome === "mtu-exceeded" || body.outcome === "timeout" || body.outcome === "filtered") {
    return { resolve: "ok", resolveDetail: dns.address, connect: "open", http: "stall" };
  }
  if (body.outcome === "port-open" || body.outcome === "ok") {
    return { resolve: "ok", resolveDetail: dns.address, connect: "open", http: "200" };
  }
  return { resolve: "ok", resolveDetail: dns.address, connect: conn.outcome, http: "n/a" };
}

export interface MtuResult {
  small: PingResult;
  large: PingResult;
  inferred: "ok" | "blackhole" | "path-down";
}

export function mtuProbe(h: NetworkingHidden, destIp: string): MtuResult {
  const small = ping(h, destIp, h.pingSampleSize, ICMP_SMALL);
  const large = ping(h, destIp, h.pingSampleSize, ICMP_LARGE);
  let inferred: MtuResult["inferred"];
  if (small.outcome !== "ok") inferred = "path-down";
  else if (large.outcome !== "ok" || large.lossPct >= 80) inferred = "blackhole";
  else inferred = "ok";
  return { small, large, inferred };
}

export function gatewayOnLink(h: NetworkingHidden): boolean {
  if (!h.client.defaultRoute) {
    const gw = nodeById(h, "gateway");
    return gw ? onLink(gw.ip, h.client.ip, h.client.prefixLen) : false;
  }
  return onLink(h.client.defaultRoute, h.client.ip, h.client.prefixLen);
}
