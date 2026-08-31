/**
 * Causal family catalogue for networking worlds.
 *
 * Twelve failure classes, each with a unique evidence signature under the
 * compact path-diagnosis probe set. All twelve are solver-namable graded
 * truths: the model is small enough that every class is separable.
 *
 * This is an educational causal simulator, not a packet-level Internet
 * emulator. Families that would not be uniquely solvable (asymmetric
 * routing, NAT hairpinning, BGP policy, TLS, application 5xx) are
 * deliberately omitted rather than faked.
 */

export type FamilyId =
  | "healthy"
  | "interface-down"
  | "wrong-subnet"
  | "missing-default-route"
  | "unreachable-gateway"
  | "dns-resolver-down"
  | "dns-record-bad"
  | "remote-host-unreach"
  | "port-closed"
  | "firewall-block"
  | "packet-loss"
  | "mtu-blackhole";

export type EvidenceChannel =
  | "interface"
  | "routing"
  | "lan-reachability"
  | "remote-reachability"
  | "dns"
  | "transport"
  | "application"
  | "path-quality";

export interface FamilyDef {
  id: FamilyId;
  label: string;
  mechanism: string;
  channels: ReadonlyArray<EvidenceChannel>;
  concepts: ReadonlyArray<{ id: string; tier: number }>;
}

export const FAMILIES: readonly FamilyDef[] = [
  {
    id: "healthy",
    label: "Path is healthy",
    mechanism:
      "Every modelled layer — interface, addressing, default route, gateway, DNS, IP reachability, TCP port, and path MTU — succeeds. The reported outage is outside this network path.",
    channels: ["interface", "routing", "lan-reachability", "remote-reachability", "dns", "transport", "application", "path-quality"],
    concepts: [
      { id: "net-ip", tier: 1 },
      { id: "net-icmp", tier: 1 },
      { id: "net-layering", tier: 1 },
    ],
  },
  {
    id: "interface-down",
    label: "Client interface down",
    mechanism:
      "The client NIC is administratively down, so no frame leaves the host. Local configuration may still show an address and a route, but every probe that needs the wire fails.",
    channels: ["interface", "lan-reachability", "remote-reachability"],
    concepts: [
      { id: "net-ethernet", tier: 1 },
      { id: "net-ip", tier: 1 },
    ],
  },
  {
    id: "wrong-subnet",
    label: "Wrong local addressing",
    mechanism:
      "The client address or prefix no longer covers the gateway, so the default next hop is not on-link. ARP cannot resolve the gateway and no L3 packet is forwarded.",
    channels: ["interface", "routing", "lan-reachability"],
    concepts: [
      { id: "net-cidr", tier: 1 },
      { id: "net-arp", tier: 1 },
      { id: "net-ip", tier: 1 },
    ],
  },
  {
    id: "missing-default-route",
    label: "Missing default route",
    mechanism:
      "The interface and LAN are healthy, so on-link destinations (gateway, local DNS) work, but there is no default route for remote prefixes.",
    channels: ["routing", "lan-reachability", "remote-reachability"],
    concepts: [
      { id: "net-ip", tier: 1 },
      { id: "net-forwarding-vs-routing", tier: 2 },
    ],
  },
  {
    id: "unreachable-gateway",
    label: "Gateway unreachable",
    mechanism:
      "A default route is installed, but the configured next hop does not answer. On-link LAN peers can still be reached; anything that must be forwarded dies at the first hop.",
    channels: ["routing", "lan-reachability", "remote-reachability"],
    concepts: [
      { id: "net-arp", tier: 1 },
      { id: "net-icmp", tier: 1 },
      { id: "net-ip", tier: 1 },
    ],
  },
  {
    id: "dns-resolver-down",
    label: "DNS resolver unavailable",
    mechanism:
      "IP reachability to the target is healthy, but the configured resolver does not answer, so every hostname-dependent action fails before a packet is aimed at the service.",
    channels: ["dns", "application"],
    concepts: [
      { id: "net-dns-intro", tier: 1 },
      { id: "net-udp", tier: 1 },
    ],
  },
  {
    id: "dns-record-bad",
    label: "DNS name or record failure",
    mechanism:
      "The resolver answers, but the name does not map to the real service address (NXDOMAIN or a wrong A record). Direct IP probes still succeed.",
    channels: ["dns", "application"],
    concepts: [
      { id: "net-dns-intro", tier: 1 },
      { id: "net-dns-system", tier: 2 },
    ],
  },
  {
    id: "remote-host-unreach",
    label: "Remote host unreachable",
    mechanism:
      "Local addressing, the default route, the gateway, and DNS are healthy, but the target host itself does not answer. Traceroute dies at the last hop.",
    channels: ["remote-reachability", "transport", "application"],
    concepts: [
      { id: "net-icmp", tier: 1 },
      { id: "net-ip", tier: 1 },
    ],
  },
  {
    id: "port-closed",
    label: "Target port closed",
    mechanism:
      "The host is reachable at IP, but the application port is closed and returns TCP RST (connection refused). ICMP echo still succeeds.",
    channels: ["transport", "application"],
    concepts: [
      { id: "net-tcp-state", tier: 2 },
      { id: "net-socket-api", tier: 1 },
    ],
  },
  {
    id: "firewall-block",
    label: "Path firewall drop",
    mechanism:
      "An intermediate filter silently drops TCP to the target port. ICMP echo and TCP to the alternate service still succeed, so the block is path-and-port specific, not a dead host.",
    channels: ["transport", "application"],
    concepts: [
      { id: "net-tcp-state", tier: 2 },
      { id: "net-middlebox", tier: 2 },
    ],
  },
  {
    id: "packet-loss",
    label: "Path packet loss",
    mechanism:
      "The path to the target forwards, but a configured fraction of ICMP echo samples are dropped. TCP in this model still completes (retries are not simulated); the loss signal is the ping sample.",
    channels: ["path-quality", "remote-reachability"],
    concepts: [
      { id: "net-icmp", tier: 1 },
      { id: "net-measurement", tier: 2 },
    ],
  },
  {
    id: "mtu-blackhole",
    label: "Path MTU blackhole",
    mechanism:
      "Small packets and the TCP handshake succeed, but DF packets larger than a hop MTU are dropped with no ICMP fragmentation-needed. Application payloads stall while ping-by-size is the tell.",
    channels: ["path-quality", "application"],
    concepts: [
      { id: "net-mtu", tier: 1 },
      { id: "net-fragment", tier: 2 },
      { id: "net-icmp", tier: 1 },
    ],
  },
];

const BY_ID = new Map(FAMILIES.map((f) => [f.id, f]));

export function family(id: FamilyId): FamilyDef {
  const f = BY_ID.get(id);
  if (!f) throw new Error(`unknown family ${id}`);
  return f;
}

/** All twelve classes are uniquely namable with the current probe set. */
export const SOLVER_SUPPORTED: ReadonlySet<FamilyId> = new Set<FamilyId>(FAMILIES.map((f) => f.id));

/**
 * Distractors: other solver-supported families that share at least one
 * evidence channel (plausible from the opening symptom) and are separable.
 */
export function separableAlternatives(id: FamilyId): FamilyId[] {
  const self = family(id);
  return FAMILIES.filter(
    (f) => f.id !== id && SOLVER_SUPPORTED.has(f.id) && f.channels.some((c) => self.channels.includes(c)),
  ).map((f) => f.id);
}

export function plausibleAlternatives(id: FamilyId): FamilyId[] {
  return separableAlternatives(id);
}
