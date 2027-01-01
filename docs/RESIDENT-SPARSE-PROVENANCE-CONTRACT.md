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
