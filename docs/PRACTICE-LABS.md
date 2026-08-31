# Practice Labs

External apps practise a concept DAU taught. DAU records that practice occurred. DAU never lets the app assign mastery or schedule reviews.

Native Worlds are **not** Practice Labs. See [WORLDS.md](./WORLDS.md).

## Contract

Vendored from the canonical handshake, owned here:

- `schemaVersion`: `1`
- Request: lab, concept, lesson, goal, optional handshake fields
- Result: lab, concept, lesson, completed, attempts, timeSpentMs, optional selfRating/metadata/handshake fields
- Extra keys fail. `masteryScore`, SRS intervals, and quiz scores fail.
- Transport: `postMessage({ type: "dau:practice-result", result })` plus origin check

DAU adds a session layer the lab does not have to implement:

| Field | Owner | On the wire? |
| --- | --- | --- |
| `sessionId` / `nonce` | DAU | optional echo |
| `exerciseId` / `exerciseVersion` | DAU pin of the lab | optional echo |
| `learnerKey` | DAU, anonymous device | never sent |
| `allowedOrigins` | DAU | never sent |
| mastery / SRS | DAU only, never from this path | rejected if present |

See [ADR-0001](./ADR-0001-practice-labs-trust-boundary.md).

## Handbook v0.1

First-class external consumer via `src/practice-labs/adapters/handbook.ts`.

Launch: `{handbookOrigin}/labs/inc-materialization?practice=...`  
Result identity Handbook actually emits: `labId=clank-systems-handbook`, `conceptId=scheduler`, `lessonId=inc-materialization`.

The in-app fixture at `/practice-labs/handbook-v0.1.html` speaks that protocol so `/labs` is playable without a second repo.
