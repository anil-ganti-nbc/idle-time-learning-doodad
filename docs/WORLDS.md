# Native Worlds in Dead Air University

Absorbed from [`dau-world-generator`](https://github.com/anil-ganti-nbc/dau-world-generator)
commit `4445092f943b25be4e9265def274a41215d2197f`. That repository remains intact
as historical provenance. **This repository is now authoritative for the World engine.**

## Boundary

| Concern | Owner |
| --- | --- |
| Routing, shell, learner identity | DAU |
| Curriculum / concept ids | DAU |
| Mastery, SRS, placement, progression | DAU only |
| World definitions, RNG, generation, simulation | `src/worlds` |
| Investigation UI/session | `src/worlds/ui` |
| Observational completion evidence | `dau-world-evidence-v1` (not `dau-progress-v1`) |

LLMs must not become the physics engine, truth oracle, or unsupervised grader.

## Replay

`/worlds/play?domain=cpu-memory&template=regression-diagnosis&seed=<seed>&band=<1-5>`

`/worlds/play?domain=networking&template=path-diagnosis&seed=<seed>&band=<1-5>`

The same coordinates regenerate the same sealed `WorldSpec`.

## Domains

| Domain | Template | Simulator |
| --- | --- | --- |
| `cpu-memory` | `regression-diagnosis` | Set-associative cache / coherence / prefetch kernels |
| `networking` | `path-diagnosis` | Compact path-diagnosis kernel (see [NETWORKING-WORLD.md](./NETWORKING-WORLD.md)) |

Networking is an educational causal simulator, not a full network emulator.
The SME gate on both kernel-rule inventories is pending human sign-off.

## Practice Labs

External labs still use the vendored canonical contract in `src/practice-labs`.
Native Worlds do not launch as an external lab. The external handshake is documented in [ADR-0001](./ADR-0001-practice-labs-trust-boundary.md). They optionally emit a
Practice-Labs-shaped result envelope (`labId: native-worlds`) so DAU can store
lightweight evidence without growing CPU-cache fields on the generic schema.
