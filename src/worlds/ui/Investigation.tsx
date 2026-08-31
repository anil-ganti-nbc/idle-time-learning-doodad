import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { createWorldEngine } from "../create-engine";
import { worldResultMetadata } from "../adapter/practice-labs";
import { recordWorldEvidence, type WorldEvidenceRecord } from "../evidence";
import type { Observation, WorldSpec } from "../core/types";
import { parsePracticeResult } from "@/practice-labs";

const ACTION_COST: Record<string, number> = {
  "perf-counters": 1,
  "cache-params": 0,
  "miss-timeline": 1,
  "set-distribution": 1,
  "coherence-probe": 1,
  "prefetch-audit": 1,
  "prefetch-off-run": 2,
  interfaces: 0,
  routes: 0,
  "ping-gateway": 1,
  "ping-ip": 1,
  "dns-lookup": 1,
  "ping-hostname": 1,
  traceroute: 1,
  "tcp-connect": 1,
  "http-probe": 1,
  "mtu-probe": 1,
};

export interface InvestigationProps {
  domainId: string;
  templateId: string;
  seed: string;
  difficultyBand: number;
}

export function Investigation({ domainId, templateId, seed, difficultyBand }: InvestigationProps) {
  const engine = useMemo(() => createWorldEngine(), []);
  const [error, setError] = useState<string | null>(null);
  const [spec, setSpec] = useState<WorldSpec | null>(null);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [actionsRun, setActionsRun] = useState<string[]>([]);
  const [frozen, setFrozen] = useState<string | null>(null);
  const [committed, setCommitted] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [resultRecord, setResultRecord] = useState<WorldEvidenceRecord | null>(null);

  function generate() {
    try {
      const next = engine.generate({ domainId, templateId, seed, difficultyBand });
      setSpec(next);
      setObservations([]);
      setActionsRun([]);
      setFrozen(null);
      setCommitted(false);
      setStartedAt(Date.now());
      setResultRecord(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSpec(null);
    }
  }

  if (!spec && !error) {
    generate();
  }

  function runAction(actionId: string) {
    if (!spec || committed) return;
    const obs = engine.observe(spec, actionId, observations.length);
    if (!obs) return;
    setObservations((prev) => [...prev.filter((o) => o.actionId !== actionId), obs]);
    setActionsRun((prev) => (prev.includes(actionId) ? prev : [...prev, actionId]));
  }

  function commit() {
    if (!spec || !frozen || committed) return;
    const correct = engine.isCorrect(spec, frozen);
    const explanation = engine.explain(spec);
    const timeSpentMs = Date.now() - startedAt;
    const practiceResult = {
      schemaVersion: 1,
      labId: "native-worlds",
      conceptId: spec.concepts[0]?.id ?? "cpu-cache-miss",
      lessonId: `${spec.concepts[0]?.id ?? "cpu-cache-miss"}-world`,
      completed: true,
      attempts: Math.max(1, observations.length),
      timeSpentMs,
      selfRating: 3 as const,
      metadata: worldResultMetadata(spec, {
        correct,
        investigationsUsed: observations.length,
        hintsUsed: 0,
        firstPredictionCorrect:
          observations.length <= spec.difficulty.minInvestigations ? correct : null,
      }),
    };
    const parsed = parsePracticeResult(practiceResult);
    const record: WorldEvidenceRecord = {
      id: `world-${spec.domainId}-${spec.seed}-${Date.now()}`,
      at: new Date().toISOString(),
      labId: "native-worlds",
      domainId: spec.domainId,
      templateId: spec.templateId,
      seed: spec.seed,
      difficultyBand: spec.difficulty.band,
      conceptIds: spec.concepts.map((c) => c.id),
      completed: true,
      correct,
      probes: observations.length,
      hints: 0,
      timeSpentMs,
      frozenHypothesisId: frozen,
      practiceResult: parsed.ok ? parsed.data : practiceResult,
    };
    recordWorldEvidence(record);
    setResultRecord({ ...record, practiceResult: { ...record.practiceResult, explanation } });
    setCommitted(true);
  }

  if (error) {
    return (
      <div className="rounded-xl bg-surface p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
        <p className="text-sm text-bad">This seed failed validation and was not shown.</p>
        <pre className="mt-3 overflow-x-auto font-mono text-xs text-muted">{error}</pre>
        <Link to="/worlds" className="mt-4 inline-block text-sm text-fg underline-offset-4 hover:underline">
          Back to catalogue
        </Link>
      </div>
    );
  }

  if (!spec) {
    return <p className="text-sm text-muted">Generating a causal world from seed…</p>;
  }

  if (committed && resultRecord) {
    const explanation = String(resultRecord.practiceResult.explanation ?? "");
    return (
      <div className="space-y-6">
        <p className={resultRecord.correct ? "text-ok" : "text-bad"}>
          {resultRecord.correct ? "Correct diagnosis." : "Not the root cause."}
        </p>
        <p className="text-sm text-muted">
          You committed to: {spec.hypotheses.find((h) => h.id === resultRecord.frozenHypothesisId)?.label}
        </p>
        <section>
          <h2 className="font-display text-xl">What actually happened</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{explanation}</p>
        </section>
        <section className="rounded-xl bg-surface p-4 text-sm shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
          <h3 className="text-xs tracking-[0.16em] text-muted uppercase">Evidence recorded by DAU</h3>
          <p className="mt-2 text-muted">
            Observational only. This does not change mastery, SRS, or quiz scores.
          </p>
          <pre className="result-json mt-3 overflow-x-auto font-mono text-xs text-subtle">
            {JSON.stringify(resultRecord.practiceResult, null, 2)}
          </pre>
        </section>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link to="/worlds" className="underline-offset-4 hover:underline">
            Catalogue
          </Link>
          <button
            type="button"
            className="underline-offset-4 hover:underline"
            onClick={() => {
              setCommitted(false);
              setResultRecord(null);
              setFrozen(null);
              setObservations([]);
              setActionsRun([]);
              setStartedAt(Date.now());
            }}
          >
            Investigate again (same seed)
          </button>
        </div>
      </div>
    );
  }

  const band = spec.difficulty.band;
  const budget = band >= 3 ? 5 : Infinity;
  const spent = actionsRun.map((id) => ACTION_COST[id] ?? 1).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs tracking-[0.18em] text-muted uppercase">
          {spec.domainId} · seed {spec.seed} · band {band}
        </p>
        <h1 className="mt-2 font-display text-3xl tracking-tight">{spec.title}</h1>
        <p className="mt-2 text-sm text-muted">{spec.objective}</p>
        <p className="mt-1 font-mono text-xs text-subtle">
          Replay URL coordinates: domain={spec.domainId} template={spec.templateId.split("/")[1]} seed={spec.seed}{" "}
          band={band}
        </p>
      </div>

      <section className="space-y-3 text-sm leading-relaxed">
        {spec.briefing.split("\n\n").map((p) => (
          <p key={p.slice(0, 24)}>{p}</p>
        ))}
      </section>

      <div className="grid gap-8 md:grid-cols-2">
        <section>
          <h2 className="text-xs tracking-[0.16em] text-muted uppercase">Evidence budget</h2>
          {band >= 3 && (
            <p className="mt-2 text-sm text-muted">
              Probe budget: {spent}/{budget} rerun-units used
              {spent >= budget ? " · budget exhausted — commit when ready" : ` · ${budget - spent} left`}.
            </p>
          )}
          <div id="actions" className="mt-3 space-y-2">
            {spec.actions.map((action) => {
              const used = observations.some((o) => o.actionId === action.id);
              return (
                <button
                  key={action.id}
                  type="button"
                  className="action-btn w-full rounded-lg bg-surface p-3 text-left text-sm shadow-[0_0_0_1px_rgba(255,255,255,0.08)] hover:shadow-[0_0_0_1px_rgba(255,255,255,0.14)]"
                  onClick={() => runAction(action.id)}
                >
                  {action.label}
                  <small className="mt-1 block text-muted">
                    {ACTION_COST[action.id] ? `[cost ${ACTION_COST[action.id]}] ` : ""}
                    {used ? "already probed (free to re-read)" : action.description}
                  </small>
                </button>
              );
            })}
          </div>
        </section>
        <section>
          <h2 className="text-xs tracking-[0.16em] text-muted uppercase">Hypotheses</h2>
          <p className="mt-2 text-sm text-muted">Freeze a prediction before you commit. Reveal happens after commit.</p>
          <div id="hypotheses" className="mt-3 space-y-2">
            {spec.hypotheses.map((h) => (
              <button
                key={h.id}
                type="button"
                className={`hypothesis w-full rounded-lg p-3 text-left text-sm shadow-[0_0_0_1px_rgba(255,255,255,0.08)] ${
                  frozen === h.id ? "frozen bg-raised shadow-[0_0_0_1px_rgba(200,204,212,0.45)]" : "bg-surface"
                }`}
                onClick={() => setFrozen((cur) => (cur === h.id ? null : h.id))}
              >
                <strong>{h.label}</strong>
                <small className="mt-1 block text-muted">{h.detail}</small>
                {frozen === h.id && <small className="frozen-tag mt-1 block text-fg">· frozen prediction</small>}
              </button>
            ))}
          </div>
        </section>
      </div>

      <section>
        <h2 className="text-xs tracking-[0.16em] text-muted uppercase">Evidence log</h2>
        <div id="log" className="log mt-3 space-y-3">
          {observations.length === 0 ? (
            <p className="hint empty text-sm text-muted">No probes yet.</p>
          ) : (
            observations.map((obs) => (
              <div key={obs.actionId} className="obs rounded-lg bg-surface p-3 text-sm">
                <p className="summary">{obs.summary}</p>
                <table className="mt-2 w-full text-xs text-muted">
                  <tbody>
                    {obs.readings.map((r) => (
                      <tr key={r.name}>
                        <td className="pr-3 font-mono">{r.name}</td>
                        <td>{r.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}
        </div>
      </section>

      <button
        id="commit"
        type="button"
        disabled={!frozen}
        className="rounded-md bg-primary px-4 py-2 text-sm text-primary-fg disabled:opacity-45"
        onClick={commit}
      >
        {frozen ? "Commit diagnosis" : "Freeze a hypothesis to commit"}
      </button>
    </div>
  );
}
