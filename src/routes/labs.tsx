import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { HydrateGate } from "@/components/hydrate";
import {
  HANDBOOK_EXERCISES,
  HANDBOOK_FIXTURE_PATH,
  cancelPracticeSession,
  createHandbookSession,
  createPracticeHost,
  ingestPracticeMessage,
  loadPracticeEvidence,
  loadPracticeSessions,
  type PracticeEvidenceRecord,
  type PracticeParseErr,
  type PracticeSession,
} from "@/practice-labs";

export const Route = createFileRoute("/labs")({ component: LabsPage });

const ORIGIN_KEY = "dau-practice-lab-base-v1";

function LabsPage() {
  return (
    <HydrateGate>
      <LabsReady />
    </HydrateGate>
  );
}

function defaultBase() {
  if (typeof window === "undefined") return "http://127.0.0.1:8080" + HANDBOOK_FIXTURE_PATH;
  return `${window.location.origin}${HANDBOOK_FIXTURE_PATH}`;
}

function LabsReady() {
  const host = useMemo(() => createPracticeHost(), []);
  const [baseUrl, setBaseUrl] = useState(defaultBase);
  const [session, setSession] = useState<PracticeSession | null>(null);
  const [verdict, setVerdict] = useState<string>("No launch yet.");
  const [error, setError] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<PracticeEvidenceRecord[]>([]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(ORIGIN_KEY);
      if (stored) setBaseUrl(stored);
    } catch {
      /* ignore */
    }
    const open = loadPracticeSessions(host).sessions.find((s) => s.status === "open");
    if (open) {
      setSession(open);
      setVerdict(`Reattached to open session ${open.sessionId.slice(0, 8)}…`);
    }
    setEvidence(loadPracticeEvidence(host.evidence).records);
  }, [host]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const data = event.data;
      if (!data || typeof data !== "object" || !("type" in data)) return;
      const type = (data as { type: unknown }).type;
      if (type !== "dau:practice-result" && type !== "chudbox:practice-result") return;
      const result = ingestPracticeMessage(data, event.origin, host);
      if (result.ok) {
        setSession(result.data.session);
        setError(null);
        setVerdict(
          result.data.evidence.completed
            ? "Practice evidence recorded. Mastery was not assigned."
            : "Lab reported failure. Evidence recorded; mastery was not assigned.",
        );
        setEvidence(loadPracticeEvidence(host.evidence).records);
        return;
      }
      const err = result as PracticeParseErr;
      setError(`${err.code}: ${err.message}`);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [host]);

  function persistBase(next: string) {
    setBaseUrl(next);
    try {
      localStorage.setItem(ORIGIN_KEY, next);
    } catch {
      /* ignore */
    }
  }

  function launch() {
    setError(null);
    const launched = createHandbookSession(
      { baseUrl, returnOrigin: window.location.origin },
      host,
    );
    if (!launched.ok) {
      setError(`${launched.code}: ${launched.message}`);
      return;
    }
    setSession(launched.data.session);
    setVerdict("Lab opened. Waiting for an untrusted result.");
    const popup = window.open(launched.data.launchUrl, "dau-practice-lab", "width=720,height=820");
    if (!popup) {
      setError("Popup blocked. Allow popups for this origin, or open the launch URL yourself.");
    }
  }

  function cancel() {
    if (!session) return;
    const cancelled = cancelPracticeSession(session.sessionId, host);
    if (!cancelled.ok) {
      setError(`${cancelled.code}: ${cancelled.message}`);
      return;
    }
    setSession(cancelled.data);
    setVerdict("Session cancelled. A later result will be rejected.");
  }

  const exercise = HANDBOOK_EXERCISES[0]!;

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-xs tracking-[0.18em] text-muted uppercase">Practice Labs</p>
      <h1 className="mt-2 font-display text-3xl tracking-tight">External practice, local authority</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        DAU launches a specialised app, then records that practice happened. The app owns its content.
        The result is untrusted evidence — it never writes mastery or spaced repetition. Native Worlds
        stay native and do not use this handshake.
      </p>

      <section className="mt-8 rounded-xl bg-surface p-4 shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
        <p className="text-xs tracking-[0.16em] text-muted uppercase">Clank Systems Handbook v0.1</p>
        <h2 className="mt-2 font-display text-xl">{exercise.title}</h2>
        <p className="mt-2 text-sm text-muted">{exercise.goal}</p>
        <p className="mt-2 font-mono text-xs text-subtle">
          {exercise.exerciseId} · {exercise.exerciseVersion} · expected {exercise.conceptId}/{exercise.lessonId}
        </p>
        <label className="mt-4 flex flex-col gap-1 text-sm text-muted">
          Lab origin or fixture URL
          <input
            value={baseUrl}
            onChange={(e) => persistBase(e.target.value)}
            className="rounded-md bg-bg px-2 py-2 font-mono text-xs text-fg"
            name="lab-base"
          />
        </label>
        <p className="mt-2 text-xs text-subtle">
          Default is a same-origin v0.1 protocol fixture. Point this at a running Handbook origin to use
          the real app without DAU copying its curriculum.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={launch} className="rounded-md bg-primary px-3 py-2 text-sm text-primary-fg">
            Launch lab
          </button>
          <button
            type="button"
            onClick={cancel}
            disabled={!session || session.status !== "open"}
            className="rounded-md px-3 py-2 text-sm text-fg shadow-[0_0_0_1px_rgba(255,255,255,0.12)] disabled:opacity-40"
          >
            Cancel session
          </button>
        </div>
        <p className="mt-4 text-sm" data-testid="labs-verdict">
          {verdict}
        </p>
        {error ? (
          <p className="mt-2 text-sm text-red-300" data-testid="labs-error">
            {error}
          </p>
        ) : null}
        {session ? (
          <p className="mt-2 font-mono text-xs text-subtle" data-testid="labs-session">
            session {session.sessionId} · {session.status}
          </p>
        ) : null}
      </section>

      <section className="mt-10">
        <h2 className="font-display text-xl">Evidence on this device</h2>
        {evidence.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Nothing recorded yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {evidence.slice(0, 8).map((row) => (
              <li key={row.id} className="rounded-xl bg-surface p-4 text-sm shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
                <p className="font-medium">
                  {row.labId} · {row.exerciseId}
                </p>
                <p className="mt-1 font-mono text-xs text-subtle">
                  {row.conceptId}/{row.lessonId} · {row.completed ? "completed" : "not completed"} · {row.origin}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-10 text-sm text-muted">
        Causal simulators live under{" "}
        <Link to="/worlds" className="text-fg underline-offset-4 hover:underline">
          Worlds
        </Link>
        , not this contract.
      </p>
    </div>
  );
}
