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
