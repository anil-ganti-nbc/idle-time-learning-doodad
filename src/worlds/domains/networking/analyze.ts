/**
 * Run every kernel probe against hidden state.
 *
 * Observation synthesis and the post-commit explanation both read this
 * structure. The independent solver does NOT: it only sees formatted
 * learner-facing readings.
 */

import type { NetworkingHidden } from "./hidden";
import { altNode, nodeById, targetNode } from "./hidden";
import {
  dnsLookup,
  gatewayOnLink,
  httpGet,
  mtuProbe,
  ping,
  tcpConnect,
  traceroute,
  type DnsResult,
  type HttpResult,
  type MtuResult,
  type PingResult,
  type TcpResult,
  type TraceResult,
} from "./sim";

export interface NetAnalysis {
  ifaceUp: boolean;
  iface: string;
  address: string;
  prefixLen: number;
  gatewayOnLink: boolean;
  defaultRoute: string | null;
  dnsServer: string;
  targetIp: string;
  altIp: string;
  hostname: string;
  gwPing: PingResult;
  ipPing: PingResult;
  altPing: PingResult;
  dns: DnsResult;
  namePing: PingResult | { outcome: "resolve-fail"; detail: string };
  trace: TraceResult;
  tcpTarget: TcpResult;
  tcpAlt: TcpResult;
  http: HttpResult;
  mtu: MtuResult;
}

export function analyze(h: NetworkingHidden): NetAnalysis {
  const target = targetNode(h);
  const alt = altNode(h);
  const gw = nodeById(h, "gateway");
  const gwIp = h.client.defaultRoute ?? gw?.ip ?? "0.0.0.0";
  const dns = dnsLookup(h, h.hostname);
  let namePing: NetAnalysis["namePing"];
  if (dns.outcome !== "ok" || !dns.address) {
    namePing = { outcome: "resolve-fail", detail: dns.rcode };
  } else {
    namePing = ping(h, dns.address);
  }
  return {
    ifaceUp: h.client.ifaceUp,
    iface: h.client.iface,
    address: h.client.ip,
    prefixLen: h.client.prefixLen,
    gatewayOnLink: gatewayOnLink(h),
    defaultRoute: h.client.defaultRoute,
    dnsServer: h.client.dnsServer,
    targetIp: target.ip,
    altIp: alt.ip,
    hostname: h.hostname,
    gwPing: ping(h, gwIp),
    ipPing: ping(h, target.ip),
    altPing: ping(h, alt.ip),
    dns,
    namePing,
    trace: traceroute(h, target.ip),
    tcpTarget: tcpConnect(h, target.ip, h.targetPort),
    tcpAlt: tcpConnect(h, alt.ip, h.targetPort),
    http: httpGet(h, h.hostname),
    mtu: mtuProbe(h, target.ip),
  };
}
