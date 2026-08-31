/**
 * Learner-facing World catalogue. Coordinates (domain, template, seed, band)
 * are the historical identifier: the same tuple regenerates the same world.
 */
export interface WorldCatalogueEntry {
  id: string;
  title: string;
  domainId: string;
  templateId: string;
  seed: string;
  difficultyBand: 1 | 2 | 3 | 4 | 5;
  conceptIds: string[];
  familyHint: string;
  description: string;
}

export const WORLD_CATALOGUE: WorldCatalogueEntry[] = [
  {
    id: "conflict-miss-band2",
    title: "Conflict-miss regression (band 2)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "conflict-miss-band2",
    difficultyBand: 2,
    conceptIds: ["cpu-cache-miss"],
    familyHint: "conflict-miss",
    description: "A working cache workload slowed down. Diagnose the miss class from counters and set maps.",
  },
  {
    id: "conflict-miss-band4",
    title: "Conflict-miss regression (band 4)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "conflict-miss-band4",
    difficultyBand: 4,
    conceptIds: ["cpu-cache-miss"],
    familyHint: "conflict-miss",
    description: "Same family, tighter probe budget and more alive distractors.",
  },
  {
    id: "compulsory-miss-surge-band2",
    title: "Compulsory-miss surge (band 2)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "compulsory-miss-surge-band2",
    difficultyBand: 2,
    conceptIds: ["cpu-cache-miss"],
    familyHint: "compulsory-miss-surge",
    description: "Cold-start pressure vs capacity: first-touch evidence is the tell.",
  },
  {
    id: "compulsory-miss-surge-band4",
    title: "Compulsory-miss surge (band 4)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "compulsory-miss-surge-band4",
    difficultyBand: 4,
    conceptIds: ["cpu-cache-miss"],
    familyHint: "compulsory-miss-surge",
    description: "Cold-start family at a harder band.",
  },
  {
    id: "spatial-locality-loss-band2",
    title: "Spatial locality loss (band 2)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "spatial-locality-loss-band2",
    difficultyBand: 2,
    conceptIds: ["cpu-cache-miss"],
    familyHint: "spatial-locality-loss",
    description: "Prefetch used to hide sequential walks. Then the pattern scattered.",
  },
  {
    id: "spatial-locality-loss-band4",
    title: "Spatial locality loss (band 4)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "spatial-locality-loss-band4",
    difficultyBand: 4,
    conceptIds: ["cpu-cache-miss"],
    familyHint: "spatial-locality-loss",
    description: "Harder spatial-locality diagnosis.",
  },
  {
    id: "false-sharing-band2",
    title: "False sharing (band 2)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "false-sharing-band2",
    difficultyBand: 2,
    conceptIds: ["cpu-cache-coherency", "cpu-cache-miss"],
    familyHint: "false-sharing",
    description: "Coherence traffic without true same-word sharing.",
  },
  {
    id: "false-sharing-band4",
    title: "False sharing (band 4)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "false-sharing-band4",
    difficultyBand: 4,
    conceptIds: ["cpu-cache-coherency", "cpu-cache-miss"],
    familyHint: "false-sharing",
    description: "Harder coherence diagnosis.",
  },
  {
    id: "true-sharing-band2",
    title: "True sharing (band 2)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "true-sharing-band2",
    difficultyBand: 2,
    conceptIds: ["cpu-cache-coherency"],
    familyHint: "true-sharing",
    description: "Writers actually contend on the same word.",
  },
  {
    id: "true-sharing-band4",
    title: "True sharing (band 4)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "true-sharing-band4",
    difficultyBand: 4,
    conceptIds: ["cpu-cache-coherency"],
    familyHint: "true-sharing",
    description: "Harder true-sharing diagnosis.",
  },
  {
    id: "phase-change-band2",
    title: "Phase change (band 2)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "phase-change-band2",
    difficultyBand: 2,
    conceptIds: ["cpu-cache-miss"],
    familyHint: "phase-change",
    description: "The miss mix is not stationary. Timeline shape matters.",
  },
  {
    id: "phase-change-band4",
    title: "Phase change (band 4)",
    domainId: "cpu-memory",
    templateId: "regression-diagnosis",
    seed: "phase-change-band4",
    difficultyBand: 4,
    conceptIds: ["cpu-cache-miss"],
    familyHint: "phase-change",
    description: "Harder non-stationary miss mix.",
  },
  {
    id: "nw-dash-b2-a",
    title: "The dashboard will not load (band 2)",
    domainId: "networking",
    templateId: "path-diagnosis",
    seed: "ops-morning-01",
    difficultyBand: 2,
    conceptIds: ["net-ip", "net-icmp"],
    familyHint: "path-diagnosis",
    description: "A production HTTP dashboard stopped loading. Probe the simulated path; the catalogue does not name the fault.",
  },
  {
    id: "nw-dash-b2-b",
    title: "East office outage (band 2)",
    domainId: "networking",
    templateId: "path-diagnosis",
    seed: "ops-morning-02",
    difficultyBand: 2,
    conceptIds: ["net-ip", "net-dns-intro"],
    familyHint: "path-diagnosis",
    description: "One office cannot reach the operations dashboard. Differential probes are available.",
  },
  {
    id: "nw-dash-b2-c",
    title: "Support ticket after the change window (band 2)",
    domainId: "networking",
    templateId: "path-diagnosis",
    seed: "ops-morning-03",
    difficultyBand: 2,
    conceptIds: ["net-ip", "net-tcp-state"],
    familyHint: "path-diagnosis",
    description: "A change window ended. The dashboard did not come back. Diagnose from evidence.",
  },
  {
    id: "nw-dash-b2-d",
    title: "Warehouse report (band 2)",
    domainId: "networking",
    templateId: "path-diagnosis",
    seed: "ops-morning-04",
    difficultyBand: 2,
    conceptIds: ["net-cidr", "net-icmp"],
    familyHint: "path-diagnosis",
    description: "Remote warehouse cannot load the dashboard. Same seed always replays the same hidden path.",
  },
  {
    id: "nw-dash-b4-a",
    title: "The dashboard will not load (band 4)",
    domainId: "networking",
    templateId: "path-diagnosis",
    seed: "ops-night-01",
    difficultyBand: 4,
    conceptIds: ["net-ip", "net-mtu"],
    familyHint: "path-diagnosis",
    description: "Harder path diagnosis: more alive distractors, same probe set.",
  },
  {
    id: "nw-dash-b4-b",
    title: "Conflicting rumours (band 4)",
    domainId: "networking",
    templateId: "path-diagnosis",
    seed: "ops-night-02",
    difficultyBand: 4,
    conceptIds: ["net-dns-intro", "net-middlebox"],
    familyHint: "path-diagnosis",
    description: "Overnight notes mention resolver, firewall, cabling, and jumbo frames. Only one of them is true.",
  },
  {
    id: "nw-dash-b4-c",
    title: "NOC annex (band 4)",
    domainId: "networking",
    templateId: "path-diagnosis",
    seed: "ops-night-03",
    difficultyBand: 4,
    conceptIds: ["net-icmp", "net-tcp-state"],
    familyHint: "path-diagnosis",
    description: "Tighter reasoning, not hidden evidence. Every probe still exists.",
  },
];

export function catalogueEntry(id: string): WorldCatalogueEntry | undefined {
  return WORLD_CATALOGUE.find((e) => e.id === id);
}

export function worldHref(opts: {
  domainId: string;
  templateId: string;
  seed: string;
  difficultyBand: number;
}): string {
  const q = new URLSearchParams({
    domain: opts.domainId,
    template: opts.templateId,
    seed: opts.seed,
    band: String(opts.difficultyBand),
  });
  return `/worlds/play?${q.toString()}`;
}

export interface WorldSearch {
  domain: string;
  template: string;
  seed: string;
  band: number;
}

export interface WorldCoordinates {
  domainId: string;
  templateId: string;
  seed: string;
  difficultyBand: number;
}

/**
 * Legal domain/template pairs the launcher may emit. Templates belong to
 * exactly one domain; the Cartesian product of independent selects is not
 * a valid API.
 */
export const DOMAIN_TEMPLATES: Readonly<Record<string, readonly string[]>> = {
  "cpu-memory": ["regression-diagnosis"],
  networking: ["path-diagnosis"],
};

export function templatesForDomain(domainId: string): readonly string[] {
  return DOMAIN_TEMPLATES[domainId] ?? [];
}

export function defaultTemplateForDomain(domainId: string): string {
  return templatesForDomain(domainId)[0] ?? "regression-diagnosis";
}

/** Drop a leading `domain/` prefix so evidence records and catalogue entries share a key. */
export function shortTemplateId(templateId: string): string {
  const i = templateId.lastIndexOf("/");
  return i >= 0 ? templateId.slice(i + 1) : templateId;
}

export function isSupportedWorldPair(domainId: string, templateId: string): boolean {
  return templatesForDomain(domainId).includes(shortTemplateId(templateId));
}

export function worldLaunchPairs(): ReadonlyArray<{ domainId: string; templateId: string }> {
  return Object.entries(DOMAIN_TEMPLATES).flatMap(([domainId, templates]) =>
    templates.map((templateId) => ({ domainId, templateId })),
  );
}

/**
 * Canonical World identity. Completing cpu-memory/foo@3 must not complete
 * networking/foo@3. Evidence records store composite templateIds
 * (`domain/template`); catalogue entries store the short form — both hash equal.
 */
export function worldCoordinateKey(coords: WorldCoordinates): string {
  return `${coords.domainId}/${shortTemplateId(coords.templateId)}#${coords.seed}@${coords.difficultyBand}`;
}

export function parseWorldSearch(search: Record<string, unknown>): WorldSearch {
  const domain = typeof search.domain === "string" && search.domain ? search.domain : "cpu-memory";
  const rawTemplate = typeof search.template === "string" && search.template ? search.template : "";
  const requested = shortTemplateId(rawTemplate);
  const allowed = templatesForDomain(domain);
  const template = allowed.includes(requested) ? requested : defaultTemplateForDomain(domain);
  const seed = typeof search.seed === "string" && search.seed ? search.seed : "first-world";
  const raw = search.band;
  const band = Math.min(5, Math.max(1, Math.round(Number(raw ?? 3) || 3)));
  return { domain, template, seed, band };
}

