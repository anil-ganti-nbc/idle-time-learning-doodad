import { WorldEngine } from "./core/engine";
import { CpuMemoryDomain } from "./domains/cpu-memory/plugin";
import { NetworkingDomain } from "./domains/networking/plugin";

/** Factory used by UI and tests. Always registers shipped domain plugins. */
export function createWorldEngine(): WorldEngine {
  const engine = new WorldEngine();
  engine.register(new CpuMemoryDomain());
  engine.register(new NetworkingDomain());
  return engine;
}
