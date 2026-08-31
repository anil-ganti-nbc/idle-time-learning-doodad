/**
 * Native DAU Worlds subsystem.
 *
 * Absorbed from anil-ganti-nbc/dau-world-generator @ 4445092.
 * This module owns generation, simulation, validation, and investigation
 * session state. DAU owns launch, learner identity, curriculum, and
 * mastery/SRS. Worlds never write SRS or mastery.
 */
export { WorldEngine, ENGINE_VERSION, sessionMetadata, UnknownDomainError, WorldGenerationError } from "./core/engine";
export * from "./core/index";
export { CpuMemoryDomain, DOMAIN_ID as CPU_MEMORY_DOMAIN_ID, DOMAIN_VERSION, TEMPLATE_ID } from "./domains/cpu-memory/plugin";
export { NetworkingDomain, DOMAIN_ID as NETWORKING_DOMAIN_ID, DOMAIN_VERSION as NETWORKING_DOMAIN_VERSION, TEMPLATE_ID as NETWORKING_TEMPLATE_ID } from "./domains/networking/plugin";
export { createWorldEngine } from "./create-engine";
export {
  WORLD_CATALOGUE,
  DOMAIN_TEMPLATES,
  catalogueEntry,
  worldHref,
  parseWorldSearch,
  worldCoordinateKey,
  worldLaunchPairs,
  templatesForDomain,
  isSupportedWorldPair,
  type WorldCatalogueEntry,
  type WorldCoordinates,
} from "./catalogue";
export {
  WORLD_EVIDENCE_KEY,
  loadWorldEvidence,
  recordWorldEvidence,
  completedWorldKeys,
  worldEvidenceDoesNotTouchSrs,
  type WorldEvidenceRecord,
} from "./evidence";

export { WORLD_LAB_ID, buildWorldLaunchParameters, worldResultMetadata } from "./adapter/practice-labs";
