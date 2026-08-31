# ADR-0001: Practice Labs trust boundary

Status: accepted  
Date: 2026-08-31

## Context

DAU, the published Practice Labs handshake (`dau-practice-labs`), and Clank Systems Handbook v0.1 need a product integration that is strong for learners and weak in code/data coupling.

The v1 wire contract was a skeleton: `schemaVersion`, `labId`, `conceptId`, `lessonId`, optional origin checks, no session, no nonce, no exercise version, no duplicate/stale/cancel lifecycle. Handbook v0.1 is frozen. It parses `?practice=` but emits incident-derived identity, does not echo a session, and `postMessage`s to `"*"`.

Native Worlds are a separate, in-process simulator. They must not be forced through the external-app handshake.

## Decision

DAU owns the contract, launch, session, learner identity, and mastery. External apps own their content. Results are untrusted evidence.

1. Keep **schemaVersion 1** on the wire so Handbook v0.1 and Chudbox stay valid. Handshake fields (`sessionId`, `nonce`, `exerciseId`, `exerciseVersion`, `issuedAt`, `expiresAt`, `returnOrigin`) are optional.
2. DAU creates a **session before launch**. Session state lives in `sessionStorage` (`dau-practice-sessions-v1`). Evidence lives in `localStorage` (`dau-practice-evidence-v1`). Neither key is `dau-progress-v1`.
3. Ingest origin-checks `event.origin` against the session allow-list. `"*"` is never a valid allow-list entry. Handbook's wildcard *target* origin is a v0.1 limitation, not DAU policy.
4. A thin lab result without `sessionId` binds to the unique open session for that `labId`. Duplicates, cancelled sessions, expired sessions, and nonce mismatch are rejected.
5. A Handbook v0.1 adapter pins one published incident (`inc-materialization`) and expects the IDs Handbook actually emits (`scheduler` / `inc-materialization`). DAU does not import Handbook source or curriculum.
6. Native Worlds remain native. They may emit a Practice-Labs-*shaped* envelope for storage compatibility; they do not launch as an external lab and do not share this session table.
7. No plugin SDK, no backend, no new hub repo, no SRS write from lab results.

## Canonical ownership

DAU is the product owner of the contract. `anil-ganti-nbc/dau-practice-labs` is the published handshake copy. Changes land in DAU first, then the contract repo, as separate unmerged PRs.

Handbook v0.1 is not modified. There is no genuine interop bug that a Handbook patch must fix: DAU can correlate without an echoed nonce.

## Consequences

- Learners can launch Handbook (or the protocol fixture) from `/labs` and see evidence without gaining mastery.
- A replay, evil origin, or mismatched concept cannot complete a session.
- Frozen consumers do not need a schemaVersion bump.
- Future labs that echo `sessionId`/`nonce` get stricter correlation for free.
