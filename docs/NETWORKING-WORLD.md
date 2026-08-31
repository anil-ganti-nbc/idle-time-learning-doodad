# Networking Native Worlds

Educational **causal simulator** of a compact network path. It is **not** a
packet-level Internet emulator, not a quiz generator, and not a wrapper around
the host or browser network.

Hidden network state produces deterministic system behaviour. The learner sees
only probe evidence, investigates, freezes a diagnosis, and commits. An
independent solver derives the expected answer from that evidence. The LLM
never determines the physics or the truth of a World.

Replay: `/worlds/play?domain=networking&template=path-diagnosis&seed=<seed>&band=<1-5>`

## Topology

Every world is this compact graph (addresses vary with the seed):

```text
client (eth0)
  ├── gateway          (LAN next hop)
  ├── dns              (on-link stub resolver)
  └── (default route) → router → target :443   (dash.ops.test)
                              └── alt :443     (status.ops.test)
```

Roles: client, local gateway, DNS resolver, intermediate router, target
service, optional second service for differential TCP.

IPv4 only. Documentation ranges (`192.168.10.0/24`, `198.51.100.0/24`,
`203.0.113.0/24`). No NAT, no IPv6, no BGP.

## Hidden state

`NetworkingHidden` (never rendered) carries:

- client iface / address / prefix / defaultRoute / resolver
- node up/down and TCP port state
- link latency, ICMP loss rate, MTU, PMTUD blackhole flag
- firewall drop rules
- DNS zone (A records and NXDOMAIN)

Exactly one fault class is injected on top of a healthy baseline.

## Fault classes (all solver-namable)

| id | Discriminating signature |
| --- | --- |
| `healthy` | Every layer succeeds (ICMP 0% loss, DNS match, TCP open, HTTP 200, MTU ok) |
| `interface-down` | NIC DOWN; every wire probe is `iface-down` |
| `wrong-subnet` | Iface UP; gateway not on-link; all L3 is `no-route` |
| `missing-default-route` | LAN (gateway, DNS) works; remote is `no-route` |
| `unreachable-gateway` | Default installed; gateway ping fails; on-link DNS still works |
| `dns-resolver-down` | Target IP healthy; UDP/53 times out |
| `dns-record-bad` | Target IP healthy; NXDOMAIN or A record ≠ target |
| `remote-host-unreach` | LAN + DNS + gateway ok; target IP times out; traceroute dies last hop |
| `port-closed` | ICMP ok; TCP **refused** (RST); alt TCP open |
| `firewall-block` | ICMP ok; TCP to target **filtered**; alt TCP open; ICMP traceroute completes |
| `packet-loss` | ICMP sample loss ≥ 25%; TCP still opens (loss is an ICMP instrument) |
| `mtu-blackhole` | Small ping + TCP SYN ok; DF-large ping and HTTP GET stall |

## Probe semantics

All probes are `sendPacket` (or a stack of it). No sockets. No `fetch`.

| action | Cost | What it is |
| --- | --- | --- |
| `interfaces` | 0 | Link state, address, prefix, on-link? |
| `routes` | 0 | Connected prefix + default |
| `ping-gateway` | 1 | ICMP echo to configured next hop |
| `ping-ip` | 1 | 10-packet ICMP sample to the **real** target address |
| `dns-lookup` | 1 | UDP/53 to the configured resolver |
| `ping-hostname` | 1 | Resolve, then ping whatever A came back |
| `traceroute` | 1 | ICMP TTL sketch (not TCP traceroute) |
| `tcp-connect` | 1 | Handshake to target:443 **and** alt:443 |
| `http-probe` | 1 | Hostname → TCP → 1450-byte DF GET |
| `mtu-probe` | 1 | Small vs DF-large ICMP; infers blackhole |

Causal chaining (the point of the domain):

- DNS down ⇒ IP ping still healthy; hostname ping and HTTP cannot start.
- Missing default ⇒ gateway and local DNS work; remote IP is `no-route`; hostname resolves then cannot be reached.
- Closed port ⇒ ICMP ok, TCP RST, HTTP cannot connect.
- Firewall ⇒ ICMP ok, TCP timeout on target only, alt TCP open.
- MTU blackhole ⇒ handshake ok, large GET stalls; DNS is irrelevant.

## Solver boundary

`NetworkingDomain.solve` reads **only** observation readings. It does not see
hidden state, UI copy, or `discriminatesAgainst`. `generate()` never calls
`solve()`; the engine's `solveCheck` does, independently.

The solver is conservative: it returns null on a single probe (no lucky
first click) and only names a class when a discriminating **pair** is present
(for example ping-by-IP ok **and** DNS timeout ⇒ resolver down).

Post-commit explanation is assembled from the kernel trace plus the family's
mechanism. It will claim a causal isolation only when the kernel actually
showed it (e.g. “DNS failed while direct IP reachability remained healthy”).

## Difficulty bands

Same 1–5 profile as cpu-memory.

| Band | Distractors | How it gets harder |
| --- | --- | --- |
| 1 | 1 | One obvious fault; briefing is short |
| 2 | 2 | Several plausible causes until one or two probes |
| 3 | 3 | Probe budget; more rumours in the briefing |
| 4 | 3 | Harder variants (wrong network, wrong next-hop, wrong A, 30% loss) |
| 5 | 3 | Same probe set, vaguer framing |

Difficulty is **not** created by hiding probes. Higher bands demand better
differential reasoning.

## Determinism

`Rng` is forked from `networking/path-diagnosis#<seed>`. Same domain, template,
seed, and band ⇒ same topology, hidden state, observations, and solver result.
No `Math.random()`, no wall clock, no host network.

## Extension points

- New fault class: add to `families.ts`, apply in `construct.ts`, give it a
  unique reading signature, teach `solve()` a two-probe rule, add goldens.
- New probe: implement via `sendPacket`, never via a side channel.
- Do not add a fault the solver cannot uniquely name. Leave it out.

## Deliberately unsupported

See `src/worlds/schemas/kernel-rules.networking.json` `notModeled`. Highlights:
IPv6, NAT, DHCP, BGP, asymmetric routing, TCP retransmission, TLS, DNSSEC,
stateful firewalls, real sockets.
