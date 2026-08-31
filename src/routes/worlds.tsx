import { createFileRoute, Link } from "@tanstack/react-router";
import { HydrateGate } from "@/components/hydrate";
import { WORLD_CATALOGUE } from "@/worlds/catalogue";
import { loadWorldEvidence } from "@/worlds/evidence";
import { useMemo } from "react";

export const Route = createFileRoute("/worlds")({ component: WorldsPage });

function WorldsPage() {
  return (
    <HydrateGate>
      <WorldsReady />
    </HydrateGate>
  );
}

function WorldsReady() {
  const evidence = useMemo(() => loadWorldEvidence(), []);
  const done = new Set(evidence.records.filter((r) => r.completed).map((r) => `${r.seed}:${r.difficultyBand}`));

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-xs tracking-[0.18em] text-muted uppercase">Worlds</p>
      <h1 className="mt-2 font-display text-3xl tracking-tight">Investigate a system</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">
        A World is not a quiz. Hidden causes produce observable evidence through a real simulator.
        Same seed always regenerates the same case. Completing a World records practice evidence only
        — it never assigns mastery.
      </p>
      <p className="mt-2 text-xs text-subtle">
        SME gate on cpu-memory and networking kernel rules is still PENDING human sign-off. These worlds train
        diagnostic heuristics inside a disclosed model; they are not certified production physics.
      </p>

      <form
        className="mt-8 grid gap-3 rounded-xl bg-surface p-4 text-sm shadow-[0_0_0_1px_rgba(255,255,255,0.08)] sm:grid-cols-2"
        method="get"
        action="/worlds/play"
      >
        <label className="flex flex-col gap-1 text-muted">
          Domain
          <select name="domain" defaultValue="cpu-memory" className="rounded-md bg-bg px-2 py-2 text-fg">
            <option value="cpu-memory">cpu-memory</option>
            <option value="networking">networking</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted">
          Template
          <select name="template" defaultValue="regression-diagnosis" className="rounded-md bg-bg px-2 py-2 text-fg">
            <option value="regression-diagnosis">regression-diagnosis</option>
            <option value="path-diagnosis">path-diagnosis</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted">
          Band
          <select name="band" defaultValue="3" className="rounded-md bg-bg px-2 py-2 text-fg">
            <option>1</option>
            <option>2</option>
            <option>3</option>
            <option>4</option>
            <option>5</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-muted sm:col-span-2">
          Seed
          <input name="seed" defaultValue="first-world" className="rounded-md bg-bg px-2 py-2 text-fg" />
        </label>
        <button type="submit" className="rounded-md bg-primary px-3 py-2 text-primary-fg sm:col-span-2">
          Enter world
        </button>
      </form>

      <h2 className="mt-10 font-display text-xl">Pinned diagnostic cases</h2>
      {["cpu-memory", "networking"].map((domain) => {
        const entries = WORLD_CATALOGUE.filter((e) => e.domainId === domain);
        if (entries.length === 0) return null;
        return (
          <section key={domain} className="mt-6">
            <h3 className="text-xs tracking-[0.16em] text-muted uppercase">{domain}</h3>
            <ul className="mt-3 space-y-3">
              {entries.map((entry) => {
                const finished = done.has(`${entry.seed}:${entry.difficultyBand}`);
                return (
                  <li key={entry.id} className="rounded-xl bg-surface p-4 shadow-[0_0_0_1px_rgba(255,255,255,0.08)]">
                    <a
                      href={`/worlds/play?domain=${encodeURIComponent(entry.domainId)}&template=${encodeURIComponent(entry.templateId)}&seed=${encodeURIComponent(entry.seed)}&band=${entry.difficultyBand}`}
                      className="font-medium text-fg no-underline hover:underline"
                    >
                      {entry.title}
                    </a>
                    <p className="mt-1 text-sm text-muted">{entry.description}</p>
                    <p className="mt-2 font-mono text-xs text-subtle">
                      {entry.domainId}/{entry.templateId} · {entry.seed} · band {entry.difficultyBand}
                      {finished ? " · investigated on this device" : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
