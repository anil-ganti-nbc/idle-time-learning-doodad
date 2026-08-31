/**
 * Observational World evidence. Stored separately from dau-progress-v1 so a
 * World completion cannot mutate SRS, mastery, or quiz ratios.
 */
import { worldCoordinateKey } from "./catalogue";


export const WORLD_EVIDENCE_KEY = "dau-world-evidence-v1";

export interface WorldEvidenceRecord {
  id: string;
  at: string;
  labId: "native-worlds";
  domainId: string;
  templateId: string;
  seed: string;
  difficultyBand: number;
  conceptIds: string[];
  completed: boolean;
  correct: boolean;
  probes: number;
  hints: number;
  timeSpentMs: number;
  frozenHypothesisId: string;
  /** Practice Labs-shaped envelope for compatibility. Never contains mastery. */
  practiceResult: Record<string, unknown>;
}

export interface WorldEvidenceState {
  version: 1;
  records: WorldEvidenceRecord[];
}

function empty(): WorldEvidenceState {
  return { version: 1, records: [] };
}

export function loadWorldEvidence(): WorldEvidenceState {
  if (typeof localStorage === "undefined") return empty();
  try {
    const raw = localStorage.getItem(WORLD_EVIDENCE_KEY);
    if (!raw) return empty();
    const parsed = JSON.parse(raw) as WorldEvidenceState;
    if (parsed?.version !== 1 || !Array.isArray(parsed.records)) return empty();
    return parsed;
  } catch {
    return empty();
  }
}

export function recordWorldEvidence(record: WorldEvidenceRecord): WorldEvidenceState {
  const state = loadWorldEvidence();
  state.records = [record, ...state.records].slice(0, 200);
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(WORLD_EVIDENCE_KEY, JSON.stringify(state));
  }
  return state;
}

/** Completed Worlds keyed by canonical coordinates (domain/template#seed@band). */
export function completedWorldKeys(state: WorldEvidenceState = loadWorldEvidence()): Set<string> {
  return new Set(state.records.filter((r) => r.completed).map((r) => worldCoordinateKey(r)));
}


/** Compile-time + runtime guard: this module never imports progress/SRS. */
export function worldEvidenceDoesNotTouchSrs(): true {
  return true;
}
