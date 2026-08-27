import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { HydrateGate } from "@/components/hydrate";
import { Investigation } from "@/worlds/ui/Investigation";
import { parseWorldSearch } from "@/worlds/catalogue";

const searchSchema = z.object({
  domain: z.string().optional(),
  template: z.string().optional(),
  seed: z.string().optional(),
  band: z.union([z.string(), z.number()]).optional(),
});

export const Route = createFileRoute("/worlds_/play")({
  validateSearch: (search) => searchSchema.parse(search),
  component: PlayPage,
});

function PlayPage() {
  const raw = Route.useSearch();
  const coords = parseWorldSearch(raw);
  return (
    <HydrateGate>
      <div className="mx-auto max-w-3xl">
        <Link to="/worlds" className="text-sm text-muted no-underline hover:text-fg">
          ← Worlds
        </Link>
        <div className="mt-4">
          <Investigation
            domainId={coords.domain}
            templateId={coords.template}
            seed={coords.seed}
            difficultyBand={coords.band}
          />
        </div>
      </div>
    </HydrateGate>
  );
}
