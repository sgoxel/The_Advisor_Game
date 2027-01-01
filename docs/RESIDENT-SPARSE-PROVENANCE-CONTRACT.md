# Sparse resident authority packet (staged only)

This is a pure bounded contract against exact published source tree
d26bd509ba4a79443c0827490880e3249064e0e2. No producer, worker receiver,
physical placement, route, journal, storage, cache or gameplay activation
was changed. It does not replace the separately staged EVPC diagnostic.

## Binding and source ownership

The main owner supplies a sparse packet for the exact resident job. The
decoder requires an independently derived context with campaign, seed,
foundation, restored authority epoch, monotonic authority revision, job ID,
view key, tick, shard and exact locally relevant settlement owner codes.
The worker derives relevant owner scope from the same existing
nearbyPlaces + active-country predicate as focusedResidents; a caller
must not establish expected scope by reading the packet being validated.

| Main source | Relevant positive protection |
| --- | --- |
| Validated campaign-scoped character store | Saved profile, minimal accepted evening destination (no full profile) |
| Main LazySimulation focusedRoutineWalks | Current carried, held, blocked, or positively observed-settled authority |
| Accepted site visit / return journal | Accepted journey remains main-owned |
| Existing active route dependencies / closure events | Affected, pending or held current route; preserve actual delay |
| Verified campaign restore and owner scope | Explicit completeness for each of those four sources |

The producer must establish a complete, consistent sparse snapshot after
validated restore, not assume missing storage means empty. Build only for
the relevant settlement scope and maintain through existing event
boundaries, not full roster scans or repeated polling. If a relevant owner
has uncertain/incomplete authority, mark that source incomplete. A single
positive record can combine protection flags. Never transfer full profile
text, route history, geometry or the city population.

The decoder can enforce shape, identity, limits and binding; **it cannot
prove the producer's assertion of completeness or stored history**. The
main producer must use the actual validated records and authoritative
revision. It must recheck current campaign, epoch, revision and tick
when accepting an asynchronous worker result; an older job/packet pair
may be internally consistent but no longer current. Never accept late
untouched classification after a new interaction or closure invalidates it.

## Decisions

- Verified complete owner, no protected entry: known untouched. Current
  stationary intent permits direct scheduled anchor, with existing legal
  native door/ground validation still required. Do not invent a physical
  arrival receipt.
- Positive protected entry: preserve main authority. Existing projection
  reconciles carried/delayed/blocked or accepted journey state, once per
  identity. Accepted advice remains attached to its saved profile. This
  packet is an authority discriminator, not an actor/pose or route receipt.
- Missing/corrupt/stale/foreign/overflow packet, out-of-scope resident,
  or incomplete owner without positive entry: unknown. Existing safe
  authority fallback remains; no direct fast path.
- Known untouched and validated CURRENT walking intent: use existing
  needsLivingRouteObstacleCheck conservative physical 1000m relevance
  gate. Only a proven far envelope defers work; no fake stationary pose,
  completed leg or skipped unknown reach. Current closure legality remains
  required when planning the actual relevant walk.
- A protected held/blocked route never gets replaced by a fresh nominal
  stationary anchor (even if far); event-driven main lifecycle owns its
  actual state.

Caps (64 owners, 512 sparse records, 64 KiB serialized) are decoder intake
limits, NOT newly imposed actor or per-frame quotas. Exceeding any cap
invalidates the whole packet; no truncation may silently mark an actor
untouched. The validated result is detached/frozen and lookup is by exact
owner/code. Existing protected route and interaction records are never
deleted on refusal.

## Remaining finite gate

Actual main must demonstrate all four completeness flags, sparse updates
on real interaction/closure/route events, consistent worker binding and
late-response rejection before activating policy. Then compare actual
A/K local NPC identities and legal positions with the existing authority:
stationary untouched home/work/watch has zero historical checks, relevant
current walk has actual route, proven far walk defers, carried/accepted
profile/blocked/held and closure records are unchanged. Explicitly document
intentional changed legacy hypothetical overdue behavior for a **proven**
untouched actor; never change already materialized history. No readiness
timeout or synthetic arrival, no duplicate actor or profile loss.

## Main source adapter candidate (#1478)

The next staged change adds `src/resident-main-provenance.ts` and dormant
`stagedMainResidentProvenance` in `main.ts`; there are **no calls from
dispatch, progress, preview or result handlers**. No worker policy use or
physical behavior changes. The main caller must provide independently
issued restored epoch and current monotonic revision; this candidate
does not invent those from packet echoes. Capture and accept verify exact
campaign, seed, foundation, job ID/key/tick/shard and actual local scope,
with current Simulation tick, current nearest place and country. Cached
movement/closure/journey sources are read only for the exact scoped
settlement codes. Local owner derivation reuses existing resident bucket
and country filters and refuses broad/unmatched scope; no roster scan.

Actual source readers:
- `cachedResidentProfileEvidence` enumerates at most 1,024 existing cache
  keys (these are only previously loaded/saved states, not NPC identities
  from the world generator), then re-reads matching local keys through
  the current campaign's existing validated store. The old cache is not
  campaign-tagged; its values alone are NOT scope authority. It cannot
  distinguish missing/corrupt/unavailable persistent keys or missed
  cold-reload profiles, so profile completeness is always false. Unsaved
  session-only profiles are also not promoted to authority on this pass.
- `LazySimulation.residentSparseMovementEvidence` reads the actual
  focused walk, local closure and still-current settled-proof maps;
  held/blocked/pending/affected events are not recomputed. The source
  witness contains only bounded local actor stamps (not routes). Existing
  checkpoint restores active walks, not all prior observations; evicted
  settled proofs or a cold reload remain unknown. Movement and closure
  completeness always false, including when the road host is disabled.
  Unsupported/overflow history refuses the whole capture.
- Actual accepted journeys use existing `savedVisits()` (16 max), including
  accepted home-return timestamp. Affirmative journey completeness requires
  successful real `restoreSiteVisitHistory` replay followed by trusted
  journal status and current campaign; even an empty/unreadable legacy
  record is conservatively incomplete on this pass.

No full profile, route samples or local geometry is transferred. Only
sparse merged authority rows go in the packet. Acceptance reconstructs
the same bounded snapshot, compares the exact packet and private
main-only route/journey stamp witness under the freshly supplied job
binding, rejecting stale/changed evidence; no late untouched result
can pass. Explicit source caps (1,024 inspected positive/cache entries,
512 transmitted rows, 64KiB packet, 128KiB main witness) fail closed
without truncation. They are not entity limits. An actual worker receipt
still needs the independent owner scope and epoch/revision authority.
There is currently no complete provenance proof that can promote
absence into known untouched.

Contract + host merge/currentness tests: 12/12 CPU-only Node tests;
no native world/renderer import, build or browser run. Need TypeScript
check on EVPC and actual root diagnostic verifying source reads and
restore/event lifecycle; then stage actual source completeness before
any worker policy activation. This candidate intentionally leaves
cold-reload and non-persisted observations unknown.

## Owner correction: sparse exception absence is normal (#1478 next source)

This supersedes the earlier conservative all-absence-unknown rule. The game
does not reconstruct unobserved lives. Actual character changes and accepted
movement/road/journey records are **exceptions** to the current SEED schedule.
When the existing scoped exception stores load validly, an ordinary missing
record is known untouched. No evidence of every previous home/market visit,
global actor registry, new persistence layer, or proof of historical events
that never materialized is required.

- One bounded scan of existing browser **keys** restores the current
  campaign's sparse saved profile exceptions into its existing state cache;
  it does not enumerate or generate NPCs. Existing session writes continue
  to update that cache. Foreign/corrupt records mark the affected owner
  incomplete (unreadable overall scope refuses); a cross-tab profile change
  invalidates the snapshot, not a recurrent storage scan. A later valid
  page/campaign restore reopens it. Only matching owner positive rows reach
  the worker.
- `readLocalResidentExceptionScope` reads the existing single focus key,
  existing pending road/focus transaction key, and exact local owner
  closure keys. Valid absent focus/road keys are normal defaults. A valid
  old checkpoint with un-restored walks marks only those owners uncertain;
  ordinary other owners still use current schedule. Corrupt focus or
  pending recovery refuses the scope. A corrupt road record is isolated to
  its owner. Current closure envelope checksum is included in the private
  acceptance witness, not transmitted geometry.
- A trusted empty journal with no legacy site-visit blob, or a trusted
  actual replay, provides journey completeness. A corrupt/unreadable
  legacy blob, failed replay or pending promotion does not.
- `LazySimulation` sparse actual carried/held/blocked states, accepted
  journeys and current settled proofs are still protected. Incomplete
  source does not delete a known positive old record.

`evaluateVerifiedUntouchedResident` is the narrow actual source evaluator.
The old `scheduleAt` direct-anchor path had erroneously required no anchor
change earlier that day. Under the new internal verified-policy token,
current noncommute (including genuine home/work/watch) goes directly to
its current scheduled standing anchor, existing resolved native door and
legal ground, independent of earlier trips; no synthetic arrival receipt.
The old legacy settled memo is not consulted or populated by this branch.
The ordinary existing code path and historical-leg inspection are unchanged.

For an actual current commute, use only previous/current scheduled anchor.
An identical repeated homeward anchor has no walk. The relevant physical
1000m envelope uses only the current scheduled leg window, existing
walk speed, standing-slot displacement bound, and interpolation window;
remote candidates defer without building standing ranks or route work.
A relevant current leg uses exactly one existing `routinePath` operation
(with its existing closure detour behavior, if needed); it must receive
an actual native open/blocked owner closure snapshot, never infer open
because no worker data. Missing/invalid native closure authority refuses
that candidate path. Native ground, doors, actual route geometry and
current time interpolation remain. No prior morning leg replay and no
new per-species or per-actor framework.

### Finite next activation gate (no indefinite dormant iteration)
1. Typecheck/build the isolated candidate on EVPC. Bind the host adapter
   at resident batch dispatch with independently derived current owner
   scope, campaign epoch/revision; worker validates exactly same context.
   At each incoming preview/progress/final response revalidate actual
   authority snapshot. Use the existing native closure owner identity
   and its exact edge IDs to independently resolve current owner closure
   geometry on demand for a relevant walk (the existing
   `historicalOwnerClosures` resolver); no geometry demand for stationary
   or proven far walking actors. Do not change legacy outside this verified
   local scope and do not add a second worker queue.
2. Connect the local evaluator to existing candidate visit/return logic.
   Deferred far walks contribute no pose/actor, no synthetic membership;
   protected identities retain their existing main projection even if
   absent from the worker's nominal scan. Direct stationary residents may
   legitimately differ from old hypothetical overdue results. Actual
   carried/blocked/delayed/accepted-journal actor history must not change.
3. Actual EVPC A/K at 03:00,09:00,15:00,21:00 and close current commute:
   local scheduled home/work/watch exists at lawful position; stationary
   historicalRouteChecks=0, currentRouteChecks=0; relevant walk has
   currentRouteChecks=1 and historicalRouteChecks=0; proven remote walk
   zero route checks and no fake position. Existing late/held/blocked
   closure event and reopening must preserve exact old recorded state,
   accepted profile/advice/visits remain, no duplicate actor or hidden
   indoor/outdoor duplicate. Verify actual native owner closure and
   actor-specific event dependency retention. Compare first/second
   query/cache reuse and frame cadence, not first-load time alone.
4. If those pass, publish through normal live gates. No scope-wide
   completeness or historical-simulation expansion is an acceptance
   criterion; conservative fallback is only corrupt/unavailable/migration
   cases and real existing exceptions.

17/17 focused CPU source-light tests passed (5 new, 12 prior); no actual
native/world/browser performance test run on Cloud. Current commit does
not activate worker dispatch; the remaining gate is explicit integration
and native reproduction, not additional conceptual architecture.

## Actual production wiring candidate

The preceding activation step is now wired in the isolated source branch.
Current game runtime dispatches the existing `ResidentQueryJob` shards with
a validated local sparse authority packet when the actual local stores are
readable. There is no URL feature flag, second worker, new persistent
registry, global resident scan or readiness timeout. Workers independently
derive their local owner scope from their actual SEED/country/job, validate
exact job/shard/seed/foundation and authority binding, and receive only
the existing exact closure edge identities for those owners. One native
`historicalOwnerClosures` resolution per owner per job is lazy, triggered
only by current physically relevant walking. Actual valid open rows have an
explicit empty edge list; missing/invalid authority falls back conservatively.

All existing focusedResidents candidate paths (priority guard/standing,
cold prefix, indexed early and ordinary candidate) use the same evaluator.
Deferred walkers return no actor and do not replay historical route; old
protected/unknown records use the old path. Protected advice is passed to
the existing routine context. Main existing carried/accepted-journey
projection remains authoritative, including still-local carried identities
outside nominal worker membership.

Sampled query age remains the existing ResidentQueryQueue's 3600-tick
freshness rule: a naturally ticking clock does NOT introduce exact-tick
deadlock. Each first/partial/final worker result validates its assigned
shard and independently recreated dispatch binding plus current local
source witness. Changes to profile/advice, protection, accepted journey,
closure or storage scope invalidate affected batch; ordinary movement
cursor progress of already protected actors does not invalidate its
main-owned authority. The same-view flight remains occupied until its
worker(s) finish; no duplicate retry or fabricated complete/empty-ready
result. Other view flights retain original behavior. Main local projection
uses the latest accepted scope, clearing it on changed view, actual road
event, relevant external storage mutation or cleared query. Actual current
focus admission skips stationary records without recomputation and
constructs only the current leg. Existing exact current-route admission
receipt carries a narrowly scoped marker and initial native closure edge
identities for future restore, so that route stamp is independently
reconstructed from its original current schedule without old morning
routes. Old v2/v3 receipt and explicit historical inspection code remains
unchanged for its legacy contract. No persistent new subsystem.

Actual worker count receipt on the existing resident timing summary:
`lastAcceptedResidentPolicy` includes authorityUsed, historicalRouteChecks,
currentRouteChecks, directStationary, deferredWalks, protectedEvaluations,
legacyEvaluations. For multiple shards this timing receipt describes the
last completing shard, not a summed whole-batch count; use actual worker
messages for complete per-shard verification. No FPS claim from CPU tests.

### Remaining finite gate
- EVPC TSC and existing focused/legacy stationary, movement/road/checkpoint
  regressions, protected bird/native manifests and build. Cloud had no
  TypeScript compiler/dependencies; syntax and diff checks passed.
- Same actual public candidate A/K 03/09/15/21 current native door/ground,
  stationary home/work/watch zero historical checks for ordinary valid
  scope; current nearby commute exactly current leg, remote deferred no
  historical path/pose, no stale empty-ready or same-view duplicate.
- Actual current focus checkpoint save/reload of a newly observed current
  walk, closure-held/reopening and prior carried/accepted trips. Confirm
  exact real route cursor, no duplicated actor. Source-only test did not
  execute this real native persistence path.
- Matched repeated warm query/cache and frame cadence, then release by
  existing verification procedure if correct. No new world-wide
  observation-history or extra architecture gate.

21/21 focused CPU source-light tests pass (4 new worker/queue integration
tests plus 17 prior). These assert exact binding, actual transport closure
scope, source policy zero/one/zero route callback shape, old recorded
overdue vs current ordinary duty distinction, protected cursor progression
vs actual source mutation, and no duplicate same-view stale retry. They do
not replace the actual native replay or game-frame checks.
