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

export function parseWorldSearch(search: Record<string, unknown>): WorldSearch {
  const domain = typeof search.domain === "string" && search.domain ? search.domain : "cpu-memory";
  const template = typeof search.template === "string" && search.template ? search.template : "regression-diagnosis";
  const seed = typeof search.seed === "string" && search.seed ? search.seed : "first-world";
  const raw = search.band;
  const band = Math.min(5, Math.max(1, Math.round(Number(raw ?? 3) || 3)));
  return { domain, template, seed, band };
}
