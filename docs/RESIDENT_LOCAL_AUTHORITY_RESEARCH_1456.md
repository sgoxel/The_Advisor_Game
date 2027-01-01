# WP-S006-008-003 — Local spatial-temporal resident lookup and event-driven routes

**Scope:** Architecture research for #1456, against published main `7ab8ad0b2ee2f45591f115fdf6238e9fb2e12e1c` (tree `d26bd509ba4a79443c0827490880e3249064e0e2`). This document does not activate a new resident policy or claim a new performance result.

## Measured remaining problem

The earlier #1457 and #1458 changes established local lookup and relevance-/event-based active route checks. However, the remaining cold `scheduledResidentAt` path can reconstruct historical walks for untouched residents before their current scheduled state is known. The following are actual EVPC WebGL2 measurements from a read-only worker message diary on the published build, with the same SEED, tick and local visible NPC identities confirmed:

| SEED | Evaluated residents | Worker query | Schedule phase | Historical route checks | Warm same-query total |
|---|---:|---:|---:|---:|---:|
| ALDERWICK | 32 | 14.055 s | 10.502 s | 63 | 5.3 ms |
| ALDERWICK | 160 | 18.603 s | 18.546 s | 297 | 14.6 ms |
| KERRAN | 32 | 19.955 s | 14.701 s | 86 | 6.7 ms |
| KERRAN | 160 | 13.357 s | 13.295 s | 388 | 18.2 ms |

The phase timers are nested, not additive. The corresponding warm schedule phases are 0.9/2.1 ms and 0.4/2.1 ms. Exact observed local actor identities and positions were preserved on return. Source timing confirms that reusing the existing caches is effective; merely retaining a partially scanned spatial prefix is not enough to remove historical route reconstruction. No FPS gain is asserted. The isolated road-index optimization was held after matched A/K actual game tests because reduced fragment lookup work did not reduce first-focus readiness.

Evidence: #1456 comment 8289737779 and root EVPC reports `qa-1459-local-resident-diary-A-normal-1798833390725` and `qa-1459-local-resident-diary-K-normal-1798833740435`. K confirmation extends the earlier recorded A result.

## Primary references and applicability

- [Epic Mass Gameplay — simulation and representation LOD](https://dev.epicgames.com/documentation/en-us/unreal-engine/overview-of-mass-gameplay-in-unreal-engine): separate detailed processing from visual representation; group entities by local relevance. The Advisor uses this principle in its existing TypeScript worker pools, not an Unreal dependency.
- [SQLite R*Tree range queries](https://sqlite.org/rtree.html): a conservative spatial candidate index should narrow possible intersections before expensive exact calculations. Reuse the existing SEED spatial-time data structures; no SQLite migration is proposed.
- [Microsoft Azure Architecture Center — Event Sourcing pattern](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing): sparse authoritative events and current projections can avoid reconstructing redundant historical work. Only actual accepted player interactions, active observed transitions and relevant road-event changes belong in the existing authority records; no new event store for every ambient NPC is proposed.

## Current ownership and intended policy

- `simulation.ts`: `standingAreaSchedules` caches exact area/day plans; `residentIndexFor` currently constructs broad home/work/garden/shared-anchor envelopes. The cold actor callback in the local-query path calls `residentViewAt`, which can reconstruct historical legs in `scheduledResidentAt`; an incomplete prefix is not a complete spatial index.
- `simulation.ts`: `focusedRoutineWalks`, `siteVisitJournal`, existing focus checkpoints and `roadClosureHost` own observed movement, accepted site visits and event-invalidated active routes; `projectResidentView` reconciles actual carried residents with query results. Preserve these mechanisms and their original authority.
- `character-state.ts`: canonical per-resident profile/interaction state is owned by the main realm. `tile-worker.ts` runs a separate lazy simulation; a worker lacking a local movement record does not establish that a resident was untouched. Propagate only the relevant sparse protected-authority metadata with the existing resident job, bound to campaign, SEED, tick, foundation/record revision and an explicit completeness declaration. No global profile list or second persistence system. Unknown, stale, corrupt or incomplete proof must retain the current conservative behavior.
- For a verified untouched, stationary resident at home, job, duty or other declared anchor, resolve the current SEED schedule interval and lawful native anchor directly; do not compute prior unseen route legs. A current walk uses the existing physical route/obstacle authority only when the conservative walk envelope may intersect the player's 1000 m region. Interior and visible physical support rules remain in force. An observed/recorded delayed or blocked route, closure transition, or accepted interaction is authoritative over the generic baseline; never reset it because a worker, camera or cache changes.
- Keep one canonical resident identity (SEED/place/index), one local time interval query, one shared bounded scheduler and existing immutable cache; avoid per-species/per-role engines, arbitrary new quotas, global roster scans, fake arrivals and forced loading timeouts. Route closures identify affected relevant active routes once, as already implemented in #1458. Current lawful visible movement remains unchanged.

## Finite migration and acceptance

The follow-on implementation is [WP-S006-008-006 — Resolve untouched stationary NPCs from current schedule without replaying unseen routes](https://github.com/sgoxel/The_Advisor_Game/issues/1478). First add bounded observation/provenance tests and a validated sparse packet in the existing message path. Then enable direct stationary resolution only for verified untouched records, keep explicit protected/unknown fallback and current-walker checks. Test exact source-defined anchors and visible physical legality; do not merely remove an expensive call or lower readiness requirements.

Acceptance: (1) synthetic 10,000 records, 12 intersecting local records, no unrelated 9,988 schedule/route evaluations; (2) same SEED/day/tick deterministic scheduled home/work/duty with zero historical route calls for verified untouched stationary cases, current walkers only relevant and active, matched protected blocked/delayed/door/interacted/road-event controls remain exact, invalid packet is unknown; (3) boundary at 1000 physical metres, seam, active route crossing the radius, no duplicate resident or false interior occupancy; (4) two actual SEEDs on EVPC matched local first focus, repeat/reentry and reload profile with cold/warm timing, worker route-call counts, readiness before loading 100%, local identity/activity/position/geometry and WebGL2/WebGPU visible integrity. Observe actual before/after and accept only material initial-work reduction without regression or lost legality. If ineffective, restore prior path; preserve evidence. Ordinary exact bare-URL release required before public claim. No unlimited monitoring task or unexplained timeout is part of this WP.
