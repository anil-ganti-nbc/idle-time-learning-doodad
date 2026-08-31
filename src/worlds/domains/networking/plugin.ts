/**
 * networking domain plugin.
 *
 * Compact path-diagnosis worlds. Laws:
 *  - all evidence derives from the networking kernel over hidden state;
 *  - the solver sees learner-visible observations only;
 *  - generate() never calls solve(); validation proves solvability.
 */

import type { CauseDescriptor, DomainPlugin, GenerateInput, GeneratedWorldContent } from "../../core/plugin";
import type { DifficultyProfile, Hypothesis, Observation, WorldAction, WorldSpec } from "../../core/types";
import { Rng } from "../../core/rng";
import { FAMILIES, family, separableAlternatives, SOLVER_SUPPORTED, type FamilyDef, type FamilyId } from "./families";
import { buildHidden, pickVariant } from "./construct";
import { analyze, type NetAnalysis } from "./analyze";
import type { NetworkingHidden } from "./hidden";
import type { PingResult } from "./sim";

export const DOMAIN_ID = "networking";
export const DOMAIN_VERSION = "1.0.0";
export const TEMPLATE_ID = "path-diagnosis";

interface ActionDef extends WorldAction {
  cost: number;
}

const ACTIONS: ActionDef[] = [
  { id: "interfaces", kind: "inspect", label: "Show interfaces", description: "Link state, address, and prefix on the client NIC.", cost: 0 },
  { id: "routes", kind: "inspect", label: "Show route table", description: "Local subnet and default route as installed on the client.", cost: 0 },
  { id: "ping-gateway", kind: "measure", label: "Ping gateway", description: "ICMP echo to the configured default next hop.", cost: 1 },
  { id: "ping-ip", kind: "measure", label: "Ping target IP", description: "ICMP echo sample to the service address (not the hostname).", cost: 1 },
  { id: "dns-lookup", kind: "measure", label: "DNS lookup", description: "Resolve the service hostname via the configured resolver.", cost: 1 },
  { id: "ping-hostname", kind: "measure", label: "Ping hostname", description: "Resolve, then ICMP echo to whatever address DNS returned.", cost: 1 },
  { id: "traceroute", kind: "measure", label: "Traceroute to target", description: "Hop-by-hop ICMP TTL sketch toward the service address.", cost: 1 },
  { id: "tcp-connect", kind: "measure", label: "TCP connect", description: "TCP handshake to the service port on the target and the alternate host.", cost: 1 },
  { id: "http-probe", kind: "run", label: "HTTP probe by hostname", description: "Resolve the dashboard name, handshake, then a large GET.", cost: 1 },
  { id: "mtu-probe", kind: "measure", label: "Path MTU probe", description: "Small vs DF-large ICMP echo to the target address.", cost: 1 },
];

function toWorldAction(a: ActionDef): WorldAction {
  return { id: a.id, kind: a.kind, label: a.label, description: a.description };
}

const ALL_IDS = FAMILIES.map((f) => f.id);

function pingLabel(p: PingResult): string {
  return p.outcome;
}

function fmtHops(a: NetAnalysis): string {
  if (a.trace.hops.length === 0) return "none";
  return a.trace.hops.map((h) => `${h.ttl} ${h.ip}`).join("  ");
}

function exclusions(keep: FamilyId[]): string[] {
  const keepSet = new Set<string>(keep);
  return ALL_IDS.filter((id) => !keepSet.has(id));
}

function observeAction(h: NetworkingHidden, actionId: string): Observation | null {
  const a = analyze(h);

  switch (actionId) {
    case "interfaces": {
      const state = a.ifaceUp ? "UP" : "DOWN";
      const discriminatesAgainst = a.ifaceUp
        ? a.gatewayOnLink
          ? ["interface-down", "wrong-subnet"]
          : ["interface-down", "healthy", "missing-default-route", "unreachable-gateway", "dns-resolver-down", "dns-record-bad", "remote-host-unreach", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole"]
        : exclusions(["interface-down"]);
      return {
        actionId,
        summary: a.ifaceUp
          ? `${a.iface} is UP with ${a.address}/${a.prefixLen}; gateway is ${a.gatewayOnLink ? "on-link" : "not on-link"}.`
          : `${a.iface} is DOWN. No frame can leave this host.`,
        readings: [
          { name: "iface", value: a.iface },
          { name: "state", value: state },
          { name: "address", value: a.address },
          { name: "prefix", value: String(a.prefixLen) },
          { name: "gateway-on-link", value: a.gatewayOnLink ? "yes" : "no" },
          { name: "dns-server", value: a.dnsServer },
        ],
        discriminatesAgainst,
      };
    }
    case "routes": {
      const defaultValue = a.defaultRoute ? `via ${a.defaultRoute}` : "none";
      const discriminatesAgainst = a.defaultRoute
        ? ["missing-default-route"]
        : exclusions(["missing-default-route"]);
      return {
        actionId,
        summary: a.defaultRoute
          ? `Default route installed via ${a.defaultRoute}.`
          : "No default route. Only on-link destinations are installed.",
        readings: [
          { name: "default", value: defaultValue },
          { name: "local", value: `${a.address}/${a.prefixLen} dev ${a.iface}` },
        ],
        discriminatesAgainst,
      };
    }
    case "ping-gateway": {
      const discriminatesAgainst =
        a.gwPing.outcome === "ok"
          ? ["interface-down", "wrong-subnet", "unreachable-gateway"]
          : a.gwPing.outcome === "iface-down"
            ? exclusions(["interface-down"])
            : a.gwPing.outcome === "no-route"
              ? ["healthy", "missing-default-route", "unreachable-gateway", "dns-resolver-down", "dns-record-bad", "remote-host-unreach", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole"]
              : ["healthy", "missing-default-route", "dns-resolver-down", "dns-record-bad", "remote-host-unreach", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole", "interface-down", "wrong-subnet"];
      return {
        actionId,
        summary:
          a.gwPing.outcome === "ok"
            ? `Gateway answers (${a.gwPing.received}/${a.gwPing.sent}, ${a.gwPing.lossPct}% loss).`
            : `Gateway ping ${a.gwPing.outcome}.`,
        readings: [
          { name: "result", value: pingLabel(a.gwPing) },
          { name: "rtt-ms", value: a.gwPing.rttMs === null ? "-" : String(a.gwPing.rttMs) },
          { name: "loss-pct", value: String(a.gwPing.lossPct) },
          { name: "sent", value: String(a.gwPing.sent) },
          { name: "received", value: String(a.gwPing.received) },
        ],
        discriminatesAgainst,
      };
    }
    case "ping-ip": {
      let discriminatesAgainst: string[];
      if (a.ipPing.outcome === "ok" && a.ipPing.lossPct < 25) {
        discriminatesAgainst = ["interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway", "remote-host-unreach", "packet-loss"];
      } else if (a.ipPing.outcome === "ok") {
        discriminatesAgainst = ["healthy", "interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway", "remote-host-unreach", "mtu-blackhole"];
      } else if (a.ipPing.outcome === "iface-down") {
        discriminatesAgainst = exclusions(["interface-down"]);
      } else if (a.ipPing.outcome === "no-route") {
        discriminatesAgainst = ["healthy", "unreachable-gateway", "dns-resolver-down", "dns-record-bad", "remote-host-unreach", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole"];
      } else {
        discriminatesAgainst = ["healthy", "dns-resolver-down", "dns-record-bad", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole", "missing-default-route"];
      }
      return {
        actionId,
        summary:
          a.ipPing.outcome === "ok"
            ? `Target ${a.targetIp} answers (${a.ipPing.received}/${a.ipPing.sent}, ${a.ipPing.lossPct}% loss).`
            : `Target ${a.targetIp} ping ${a.ipPing.outcome}.`,
        readings: [
          { name: "result", value: pingLabel(a.ipPing) },
          { name: "target", value: a.targetIp },
          { name: "rtt-ms", value: a.ipPing.rttMs === null ? "-" : String(a.ipPing.rttMs) },
          { name: "loss-pct", value: String(a.ipPing.lossPct) },
          { name: "sent", value: String(a.ipPing.sent) },
          { name: "received", value: String(a.ipPing.received) },
        ],
        discriminatesAgainst,
      };
    }
    case "dns-lookup": {
      let discriminatesAgainst: string[];
      if (a.dns.outcome === "ok" && a.dns.matchesTarget) {
        discriminatesAgainst = ["dns-resolver-down", "dns-record-bad", "interface-down", "wrong-subnet"];
      } else if (a.dns.outcome === "ok") {
        discriminatesAgainst = ["dns-resolver-down", "healthy", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole", "remote-host-unreach", "missing-default-route", "unreachable-gateway"];
      } else if (a.dns.outcome === "nxdomain") {
        discriminatesAgainst = exclusions(["dns-record-bad"]);
      } else if (a.dns.outcome === "timeout") {
        discriminatesAgainst = ["healthy", "dns-record-bad", "port-closed", "firewall-block", "remote-host-unreach", "packet-loss", "mtu-blackhole", "missing-default-route", "unreachable-gateway"];
      } else if (a.dns.outcome === "iface-down") {
        discriminatesAgainst = exclusions(["interface-down"]);
      } else {
        discriminatesAgainst = ["healthy", "dns-resolver-down", "dns-record-bad", "remote-host-unreach", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole", "unreachable-gateway", "missing-default-route"];
      }
      return {
        actionId,
        summary:
          a.dns.outcome === "ok"
            ? `${a.hostname} → ${a.dns.address} (${a.dns.matchesTarget ? "matches target" : "does not match target"}).`
            : `Lookup of ${a.hostname} ${a.dns.outcome} (${a.dns.rcode}).`,
        readings: [
          { name: "result", value: a.dns.outcome },
          { name: "rcode", value: a.dns.rcode },
          { name: "address", value: a.dns.address ?? "-" },
          { name: "matches-target", value: a.dns.matchesTarget ? "yes" : "no" },
          { name: "qname", value: a.hostname },
          { name: "resolver", value: a.dnsServer },
        ],
        discriminatesAgainst,
      };
    }
    case "ping-hostname": {
      const fail = a.namePing.outcome === "resolve-fail";
      const result = fail ? "resolve-fail" : pingLabel(a.namePing as PingResult);
      let discriminatesAgainst: string[];
      if (fail) {
        discriminatesAgainst = ["healthy", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole", "remote-host-unreach"];
      } else if ((a.namePing as PingResult).outcome === "ok") {
        discriminatesAgainst = ["interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway", "dns-resolver-down", "dns-record-bad", "remote-host-unreach"];
      } else {
        discriminatesAgainst = ["healthy", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole"];
      }
      const np = a.namePing;
      return {
        actionId,
        summary: fail
          ? `Cannot ping ${a.hostname}: resolution ${np.outcome === "resolve-fail" ? np.detail : "failed"}.`
          : `Hostname ping ${result}.`,
        readings: [
          { name: "result", value: result },
          { name: "qname", value: a.hostname },
          { name: "resolved-address", value: fail ? "-" : a.dns.address ?? "-" },
          { name: "rtt-ms", value: fail || (np as PingResult).rttMs === null ? "-" : String((np as PingResult).rttMs) },
          { name: "loss-pct", value: fail ? "-" : String((np as PingResult).lossPct) },
        ],
        discriminatesAgainst,
      };
    }
    case "traceroute": {
      const discriminatesAgainst =
        a.trace.outcome === "complete"
          ? ["interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway", "remote-host-unreach"]
          : a.trace.outcome === "no-route"
            ? ["healthy", "unreachable-gateway", "dns-resolver-down", "dns-record-bad", "remote-host-unreach", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole"]
            : a.trace.outcome === "iface-down"
              ? exclusions(["interface-down"])
              : ["healthy", "port-closed", "firewall-block", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole"];
      return {
        actionId,
        summary:
          a.trace.outcome === "complete"
            ? `Traceroute reaches ${a.targetIp}: ${fmtHops(a)}.`
            : `Traceroute ${a.trace.outcome}: ${fmtHops(a)}.`,
        readings: [
          { name: "result", value: a.trace.outcome },
          { name: "hops", value: fmtHops(a) },
        ],
        discriminatesAgainst,
      };
    }
    case "tcp-connect": {
      let discriminatesAgainst: string[];
      if (a.tcpTarget.outcome === "open" && a.tcpAlt.outcome === "open") {
        discriminatesAgainst = ["port-closed", "firewall-block", "remote-host-unreach", "interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway"];
      } else if (a.tcpTarget.outcome === "refused") {
        discriminatesAgainst = ["healthy", "firewall-block", "remote-host-unreach", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole", "interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway"];
      } else if (a.tcpTarget.outcome === "filtered" && a.tcpAlt.outcome === "open") {
        discriminatesAgainst = ["healthy", "port-closed", "remote-host-unreach", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole", "interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway"];
      } else if (a.tcpTarget.outcome === "iface-down") {
        discriminatesAgainst = exclusions(["interface-down"]);
      } else if (a.tcpTarget.outcome === "no-route") {
        discriminatesAgainst = ["healthy", "port-closed", "firewall-block", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole", "remote-host-unreach", "unreachable-gateway"];
      } else {
        discriminatesAgainst = ["healthy", "port-closed", "firewall-block", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole"];
      }
      return {
        actionId,
        summary: `TCP ${h.targetPort}: target ${a.tcpTarget.outcome}, alternate ${a.tcpAlt.outcome}.`,
        readings: [
          { name: "target", value: a.tcpTarget.outcome },
          { name: "alt", value: a.tcpAlt.outcome },
          { name: "target-ip", value: a.targetIp },
          { name: "alt-ip", value: a.altIp },
          { name: "port", value: String(h.targetPort) },
        ],
        discriminatesAgainst,
      };
    }
    case "http-probe": {
      let discriminatesAgainst: string[];
      if (a.http.http === "200") {
        discriminatesAgainst = ["interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway", "dns-resolver-down", "dns-record-bad", "remote-host-unreach", "port-closed", "firewall-block", "mtu-blackhole"];
      } else if (a.http.resolve === "fail") {
        discriminatesAgainst = ["healthy", "port-closed", "firewall-block", "packet-loss", "mtu-blackhole", "remote-host-unreach"];
      } else if (a.http.http === "stall") {
        discriminatesAgainst = ["healthy", "port-closed", "firewall-block", "dns-resolver-down", "dns-record-bad", "packet-loss", "interface-down", "wrong-subnet", "missing-default-route", "unreachable-gateway", "remote-host-unreach"];
      } else if (a.http.connect === "refused") {
        discriminatesAgainst = ["healthy", "firewall-block", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole"];
      } else if (a.http.connect === "filtered") {
        discriminatesAgainst = ["healthy", "port-closed", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole"];
      } else {
        discriminatesAgainst = ["healthy", "port-closed", "firewall-block", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole"];
      }
      return {
        actionId,
        summary:
          a.http.http === "200"
            ? `HTTP GET ${a.hostname} returned 200.`
            : `HTTP GET ${a.hostname} failed (resolve ${a.http.resolve}, connect ${a.http.connect}, http ${a.http.http}).`,
        readings: [
          { name: "resolve", value: a.http.resolve },
          { name: "connect", value: a.http.connect },
          { name: "http", value: a.http.http },
          { name: "qname", value: a.hostname },
        ],
        discriminatesAgainst,
      };
    }
    case "mtu-probe": {
      const discriminatesAgainst =
        a.mtu.inferred === "ok"
          ? ["mtu-blackhole"]
          : a.mtu.inferred === "blackhole"
            ? exclusions(["mtu-blackhole"])
            : ["healthy", "port-closed", "firewall-block", "dns-resolver-down", "dns-record-bad", "packet-loss", "mtu-blackhole"];
      return {
        actionId,
        summary:
          a.mtu.inferred === "ok"
            ? `Small and DF-large echoes to ${a.targetIp} both succeed.`
            : a.mtu.inferred === "blackhole"
              ? `Small echo succeeds; DF-large echo fails — path MTU blackhole.`
              : `MTU probe cannot run: small echo already ${a.mtu.small.outcome}.`,
        readings: [
          { name: "small-result", value: a.mtu.small.outcome },
          { name: "large-result", value: a.mtu.large.outcome },
          { name: "small-loss-pct", value: String(a.mtu.small.lossPct) },
          { name: "large-loss-pct", value: String(a.mtu.large.lossPct) },
          { name: "inferred", value: a.mtu.inferred },
        ],
        discriminatesAgainst,
      };
    }
    default:
      return null;
  }
}

export class NetworkingDomain implements DomainPlugin {
  readonly domainId = DOMAIN_ID;
  readonly version = DOMAIN_VERSION;

  causes(): CauseDescriptor[] {
    return FAMILIES.map((f) => ({ id: f.id, label: f.label, mechanism: f.mechanism }));
  }

  generate(input: GenerateInput): GeneratedWorldContent {
    const band = input.difficultyBand;
    const rng = input.rng.fork("world");
    const supported = FAMILIES.filter((f) => SOLVER_SUPPORTED.has(f.id));
    const def = rng.pick(supported) as FamilyDef;
    const variantLabel = pickVariant(def.id, band, rng.fork("variant"));
    const hidden = buildHidden({ familyId: def.id, variantLabel, rng: rng.fork("hidden"), band });
    return this.assemble(def, hidden, band, rng);
  }

  private assemble(def: FamilyDef, hidden: NetworkingHidden, band: number, rng: Rng): GeneratedWorldContent {
    const plausibleIds = separableAlternatives(def.id);
    const distractorCount =
      band <= 1 ? 1 : band === 2 ? Math.min(2, plausibleIds.length) : Math.min(3, plausibleIds.length);
    const distractorDefs = rng.sample(plausibleIds, distractorCount).map((id) => family(id));
    const actions = ACTIONS.map(toWorldAction);
    const hypotheses = this.buildHypotheses(def, distractorDefs, rng);
    const difficulty = this.buildDifficulty(band, hypotheses.length - 1, actions.length);
    return {
      title: this.buildTitle(rng),
      briefing: this.buildBriefing(hidden, band, rng),
      concepts: def.concepts.map((c) => ({ ...c })),
      prerequisiteConceptIds: ["net-ip", "net-icmp"],
      objective:
        "Diagnose why the dashboard path failed by probing the simulated network, then commit to exactly one root cause.",
      difficulty,
      actions,
      hypotheses,
      solution: this.buildSolution(def.id),
      hidden: { causeId: def.id, parameters: hidden as unknown as Record<string, unknown> },
    };
  }

  observe(specHidden: WorldSpec["hidden"], actionId: string, actionCount: number): Observation | null {
    void actionCount;
    return observeAction(specHidden.parameters as unknown as NetworkingHidden, actionId);
  }

  /**
   * Independent solver. Reads ONLY observation readings. Conservative:
   * returns null while the discriminating pair is missing. Never names a
   * cause from a single probe.
   */
  solve(
    _spec: Pick<WorldSpec, "actions" | "hypotheses" | "briefing">,
    observations: Observation[],
  ): { hypothesisId: string } | null {
    if (observations.length < 2) return null;

    const S = {
      iface: "" as string,
      onLink: "" as string,
      defaultRoute: "" as string,
      gwPing: "" as string,
      ipPing: "" as string,
      ipLoss: Number.NaN,
      dns: "" as string,
      dnsMatch: "" as string,
      tcpTarget: "" as string,
      tcpAlt: "" as string,
      http: "" as string,
      mtu: "" as string,
    };

    const reading = (obs: Observation, name: string) => obs.readings.find((r) => r.name === name)?.value ?? "";

    for (const obs of observations) {
      switch (obs.actionId) {
        case "interfaces":
          S.iface = reading(obs, "state");
          S.onLink = reading(obs, "gateway-on-link");
          break;
        case "routes":
          S.defaultRoute = reading(obs, "default") === "none" ? "none" : "present";
          break;
        case "ping-gateway":
          S.gwPing = reading(obs, "result");
          break;
        case "ping-ip":
          S.ipPing = reading(obs, "result");
          S.ipLoss = parseFloat(reading(obs, "loss-pct"));
          break;
        case "dns-lookup":
          S.dns = reading(obs, "result");
          S.dnsMatch = reading(obs, "matches-target");
          break;
        case "tcp-connect":
          S.tcpTarget = reading(obs, "target");
          S.tcpAlt = reading(obs, "alt");
          break;
        case "http-probe":
          S.http = reading(obs, "http");
          break;
        case "mtu-probe":
          S.mtu = reading(obs, "inferred");
          break;
      }
    }

    if (S.iface === "DOWN" && (S.gwPing === "iface-down" || S.ipPing === "iface-down" || S.dns === "iface-down")) {
      return { hypothesisId: "interface-down" };
    }

    if (S.iface === "UP" && S.onLink === "no" && S.gwPing !== "" && S.gwPing !== "ok") {
      return { hypothesisId: "wrong-subnet" };
    }

    if (S.defaultRoute === "none" && (S.ipPing === "no-route" || S.gwPing === "ok")) {
      return { hypothesisId: "missing-default-route" };
    }

    if (
      (S.gwPing === "timeout" || S.gwPing === "gateway-unreach") &&
      S.iface !== "DOWN" &&
      S.defaultRoute !== "none" &&
      (S.defaultRoute === "present" || S.iface === "UP" || S.ipPing !== "")
    ) {
      return { hypothesisId: "unreachable-gateway" };
    }

    if (S.ipPing === "ok" && S.dns === "timeout") {
      return { hypothesisId: "dns-resolver-down" };
    }
    if (S.ipPing === "ok" && (S.dns === "nxdomain" || (S.dns === "ok" && S.dnsMatch === "no"))) {
      return { hypothesisId: "dns-record-bad" };
    }

    if (S.gwPing === "ok" && S.ipPing === "timeout") {
      return { hypothesisId: "remote-host-unreach" };
    }

    if (S.ipPing === "ok" && !Number.isNaN(S.ipLoss) && S.ipLoss >= 25) {
      if (S.mtu === "blackhole") return { hypothesisId: "mtu-blackhole" };
      return { hypothesisId: "packet-loss" };
    }

    if (S.ipPing === "ok" && S.tcpTarget === "refused") {
      return { hypothesisId: "port-closed" };
    }
    if (S.ipPing === "ok" && S.tcpTarget === "filtered") {
      return { hypothesisId: "firewall-block" };
    }

    if (S.ipPing === "ok" && S.mtu === "blackhole") {
      return { hypothesisId: "mtu-blackhole" };
    }

    if (S.ipPing === "ok" && S.ipLoss === 0 && S.http === "200") {
      return { hypothesisId: "healthy" };
    }

    return null;
  }

  explain(specHidden: WorldSpec["hidden"]): string {
    const h = specHidden.parameters as unknown as NetworkingHidden;
    const def = FAMILIES.find((f) => f.id === specHidden.causeId);
    const a = analyze(h);
    const bits: string[] = [];
    if (def) bits.push(def.mechanism);
    bits.push(
      `Kernel trace: iface ${a.ifaceUp ? "UP" : "DOWN"} ${a.address}/${a.prefixLen}, default ${a.defaultRoute ?? "none"}, gateway ping ${a.gwPing.outcome}, target IP ping ${a.ipPing.outcome} (${a.ipPing.lossPct}% loss), DNS ${a.dns.outcome}${a.dns.address ? ` ${a.dns.address}` : ""}, TCP ${a.tcpTarget.outcome}, HTTP ${a.http.http}, MTU ${a.mtu.inferred}.`,
    );
    if (a.dns.outcome !== "ok" && a.ipPing.outcome === "ok") {
      bits.push("DNS failed while direct IP reachability remained healthy, isolating the failure above IP routing.");
    } else if (a.gwPing.outcome === "ok" && a.ipPing.outcome !== "ok") {
      bits.push("The LAN next hop answered and the remote address did not, isolating the failure beyond the local subnet.");
    } else if (a.ipPing.outcome === "ok" && a.tcpTarget.outcome !== "open") {
      bits.push("IP echo succeeded and the TCP handshake did not, isolating the failure above forwarding.");
    } else if (a.mtu.inferred === "blackhole") {
      bits.push("Small packets forwarded; DF-large packets died on the path, isolating a MTU blackhole rather than a DNS or port failure.");
    }
    return bits.join(" ");
  }

  private buildHypotheses(truth: FamilyDef, distractors: FamilyDef[], rng: Rng): Hypothesis[] {
    const mk = (f: FamilyDef, isTrue: boolean): Hypothesis => ({
      id: f.id,
      label: f.label,
      detail: f.mechanism,
      isTrue,
    });
    const list = [mk(truth, true)];
    for (const d of rng.shuffled(distractors)) list.push(mk(d, false));
    return rng.shuffled(list);
  }

  private buildDifficulty(band: number, distractorCount: number, actionCount: number): DifficultyProfile {
    const b = Math.min(5, Math.max(1, Math.round(band))) as 1 | 2 | 3 | 4 | 5;
    return {
      band: b,
      relevantVariables: 3 + distractorCount,
      distractorHypotheses: distractorCount,
      causalDepth: Math.min(4, 1 + Math.floor(b / 2)),
      observability: Math.max(0.35, 0.9 - b * 0.08),
      minInvestigations: Math.min(actionCount - 1, 2 + (b >= 3 ? 1 : 0)),
    };
  }

  private buildSolution(familyId: FamilyId) {
    const primary: Record<FamilyId, string[]> = {
      healthy: ["ping-ip", "http-probe"],
      "interface-down": ["interfaces", "ping-ip"],
      "wrong-subnet": ["interfaces", "ping-gateway"],
      "missing-default-route": ["routes", "ping-ip"],
      "unreachable-gateway": ["routes", "ping-gateway"],
      "dns-resolver-down": ["ping-ip", "dns-lookup"],
      "dns-record-bad": ["ping-ip", "dns-lookup"],
      "remote-host-unreach": ["ping-gateway", "ping-ip"],
      "port-closed": ["ping-ip", "tcp-connect"],
      "firewall-block": ["ping-ip", "tcp-connect"],
      "packet-loss": ["ping-ip", "interfaces"],
      "mtu-blackhole": ["ping-ip", "mtu-probe"],
    };
    return {
      correctHypothesisId: familyId,
      discriminatingActions: primary[familyId],
      explanation: family(familyId).mechanism,
    };
  }

  private buildTitle(rng: Rng): string {
    return rng.pick([
      "The Dashboard Will Not Load",
      "Morning Outage, East Office",
      "Support Ticket After the Change Window",
      "One Service, Many Theories",
      "The Status Page Lied, Or Did It",
    ]);
  }

  private buildBriefing(h: NetworkingHidden, band: number, rng: Rng): string {
    const site = rng.pick(["east office", "the NOC annex", "building 4", "the remote warehouse"]);
    const rumors =
      band <= 2
        ? `A user in ${site} cannot open the operations dashboard at ${h.hostname}.`
        : band <= 4
          ? `A user in ${site} cannot open the operations dashboard at ${h.hostname}. Overnight notes mention a resolver change, a firewall ticket, a cabling job, and a jumbo-frame experiment — none of them confirmed.`
          : `A user in ${site} cannot open the operations dashboard at ${h.hostname}. The report arrived with three conflicting rumours and a packet capture nobody kept.`;
    const budget =
      band >= 3
        ? "Probe time is limited: inspect, measure, then commit to one root cause."
        : "Inspect the path, gather discriminating evidence, and commit to one root cause.";
    return [
      rumors,
      `The client under investigation is supposed to reach ${h.hostname} on TCP/${h.targetPort}. An alternate service exists for differential checks.`,
      budget,
    ].join("\n\n");
  }
}
