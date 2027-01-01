# WP-S009-006-003 — Native local-scene cache validation (#1461)

Agent: Agent #1. Product tree tested: `7a84220bad9b1d2959052987e3c6cd6fd24cb968`; main baseline product `cac57aaeff40333a24d70d8dfc16984408dd5997` (the same source as `7029448af8d009fab652e9fa45298919c2bc2c84`, with docs and CI triggers only changed). Evidence is candidate-only; final public URL verification is pending.

## Coverage
- EVPC 24/24 focused source tests, strict build and native bird/rabbit proofs; 8/8 compiled worker terrain cold + three persistent profile restarts across ALDERWICK and KERRAN. All actual geometry buffers and precision match, one valid record per key, no new natural generator scratch on persistent hits. ALDERWICK exact digest `4e86d1618c36c41a`, KERRAN `47a228059f866fbb`.
- Real WebGL2 actual terrain visibility: EVPC ALDERWICK two launches, 99.785% exact screenshot pixels, stable cache/geometry; Cloud PC KERRAN two launches, same expected record, visually equivalent (99.575% of pixels within 5/255). The small rendering/overlay differences are not cache geometry differences.
- Real native room entry: Cloud PC (EVPC and sgserver offline), ALDERWICK and KERRAN four independent browser launches each, actual keyboard movement through the admitted door. First generated, next three persisted, all records byte/digest/payload identical. Same chest/lantern render IDs. ALDERWICK `78b8c03054560367` (1426 bytes), KERRAN `d9fcea1b2eb6017c` (1399 bytes). No game errors; optional remote font failed on Cloud. Existing stale lease, ownership, changed key, quota/miss, corruption and invalidation checks are covered by focused tests. No global all-room claim.

## Cloud PC diagnostic timings (not EVPC, not FPS)
Four fresh compiled worker realms per version; timings after worker seed acknowledgement, same native terrain fixture and geometry oracle, current vs baseline.

| SEED | Natural surface cold old/new ms | Revisit median old/new ms | Worker total revisit median old/new ms |
| --- | --- | --- | --- |
| ALDERWICK | 67.5 / 141.7 | 46.8 / 8.0 | 2995 / 3636 |
| KERRAN | 34.4 / 162.1 | 33.4 / 25.9 | 43378.3 / 43053.1 |

Natural-surface stage reuse improves, while total worker preparation is noisy and ALDERWICK total did not establish a speedup. Cold validation/storage has a measurable cost; estimated generator scratch drops from 1025960/595072 bytes to 0 on revisit. No claim of overall frame-time improvement.

Actual native room recipe input, real Chromium IndexedDB, four independent page reloads per version. Old planner runs each time; new planner executes exactly once, then zero generator calls, complete placements identical. ALDERWICK old 2.5/0.2/0.1/0.0 ms vs new 18.8/3.6/1.8/1.4 ms; KERRAN old 0.7/0.1/0.1/0.1 ms vs new 17.5/3.2/7.5/2.2 ms. Persistent retrieval costs more than trivial one-slot planning on these fixtures. The async stream does not synchronously block the renderer; this is a record-reuse trade-off, not proof of faster room presentation. Further EVPC matched whole-game acceptance before release remains required.

Receipts SHA256: EVPC ALDERWICK terrain `56c678351b4b09b338e05fc465b9eda246a5f69b066f3a31f5b9a91b1e1e9a5c`; Cloud KERRAN terrain `56ba378d05e3f0f60592fc92d6276dd25e6013c2d21f91f1fcca29a2c600ccbe`; room A `668661efefefe6c36231410cad222b5f12fe61b8679134e5d142cfee06bbc6da`, K `7eb40b7b969c673a7b6c9d6020b9e32247a24f344c1b4bcf176e8da958f23f06`; timing stage A `92ecfb417e0b416524502bcf8fbb9d860c2a6789c52354398a72e165f547eddd`, K `7be60dcbcfb87b3a857a0ce0ab9b0790248e75b0aef5d6444611b8da67ca1570`, room `bbf8a7d465db1a20476d9329903d86b81cc3d5632345339870270ceadfe2313e`.

## Matched EVPC native timing (RTX 4070, native Chrome, 1 January 2027)
Same product trees and actual fixture; four independent compiled worker realms per version. No FPS or total game startup claim.

| SEED | Natural stage cold old/new ms | Natural stage revisit median old/new ms | Worker total revisit median old/new ms |
| --- | --- | --- | --- |
| ALDERWICK | 38.3 / 50.5 | 37.8 / 6.1 | 6780.4 / 6578.5 |
| KERRAN | 18.6 / 184.4 | 19.2 / 11.8 | 34536.2 / 30050.0 |

Both cold stage costs are below 250 ms. Natural stage revisit improved by 84% and 39%; generator scratch 1025960/595072 bytes to zero. Total worker results also improved in this run; ground-refinement variability prevents attributing the whole difference to this change.

Actual room recipe fixture, fresh Chrome database first access (includes first OS/IDB creation): ALDERWICK 645.9ms then 1.3/1.1/1.6ms; KERRAN 663.3ms then 1.1/1.1/1.5ms. The isolated test includes DB creation, which the normal game performs at bootstrap, before the room is entered (src/bootstrap.ts hydrateSettlementFoundation + same foundationCache singleton). Repeating with the same DB preopened before timing as in normal game: A 2.8/0.7/0.6/0.5ms, K 2.8/0.7/0.7/0.5ms. Old direct planner <1ms on these tiny fixtures. In both tests candidate one generated / three persisted, exact complete rows and zero page errors. This isolates storage initialization rather than hiding it; no extra room-specific DB creation in ordinary already-ready game. No synchronous frame-block or general FPS benefit claimed.

EVPC timing receipts SHA256: stage A 90EDAABD62BC24059583631C0B6347BFA4B111FAE66047643D3D7F7639B4EB32; K D2CDBF8CCE3B85904FE93832513879EB88A254B4D1E0BB4E202ECE12D766A2A7; room cold DB CCAF30F56589564A2F227FCFF7E08A588744C60215660EB56DC208220DBD1872; room preopened D1EC63653277DB96F96EE895E444766A39677888542EF4A80C7D5E41A4B7A9BA.

EVPC additional native KERRAN room test: four independent ordinary WebGL2 browser launches (new profile first time, same persistent profile afterwards), keyboard opened the actual entrance and moved forward, first generated and subsequent persisted descriptor. Exact digest d9fcea1b2eb6017c, 1399 bytes; same two GPU draw IDs, lantern and travel trunk, 2 draws / 408 triangles, no duplicate receipts or game errors. Screenshots captured at consistent entry-facing-wall viewpoint; these prove parity at that viewpoint, not a close-up of the props. Additional ordinary-camera look verification is in progress. Receipt SHA256 69877E6952A76C46955ACC485D32FD314572AAA9E74E0AC27783693303804C1D.

Final EVPC ordinary camera comparison: identical KERRAN doorway approach and keyboard look through 360 degrees in baseline and candidate. Both show the same narrow entry vestibule, wall materials and open door; small heading variation is normal human-control timing. Neither view provides a close-up of lantern/trunk. The actual native graphics model keys, XYZ centers, IDs, draw count (2), triangles (408), owned receipts (2) and duplicate receipts (0) are exactly equal, so this is an existing viewpoint limitation, not a cache regression. Initial baseline harness attempted to open the v1 database as v2, blocking the read; corrected harness does not touch the baseline database. Corrected baseline and candidate both completed without game errors. Baseline receipt 323608499572B9D0F6C08215D29FF0352EF732AF645D51385F99E1387A1728EF; candidate 844E185CE9992D3E71FC4510F25D0C5E1A2A390B100451D4F22919734A7AF4AA. Full source/build/worker and ordinary gameplay validation is sufficient for bounded cache release; exact live verification still pending.
