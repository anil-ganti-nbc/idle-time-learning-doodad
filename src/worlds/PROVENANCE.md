# Worlds subsystem provenance

Absorbed from `anil-ganti-nbc/dau-world-generator` at commit
`4445092f943b25be4e9265def274a41215d2197f` (main, 2026-08-24).

That repository remains intact as historical provenance. This directory is
the native DAU World engine. Do not treat the standalone app as authoritative
after this absorption lands.

Engine guarantees preserved:
- deterministic seeded generation
- byte-stable golden fixtures
- causal simulation (cpu-memory kernels; networking path-diagnosis kernel)
- domain plugin architecture
- independent solver validation
- distractor / unrefutable / no-lucky-single-probe checks
- seed-fuzz property tests

LLMs must not become the physics engine, truth oracle, or unsupervised grader.

