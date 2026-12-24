# Incremental underground topology (WP-S010-005-044, first candidate slice)

Issue [#1300](https://github.com/sgoxel/The_Advisor_Game/issues/1300) remains open. This pure candidate model is **not connected to the game**, nor is it permission to walk into a chunk. It describes a finite, seeded, addressable continuation of a native mine and tests it without generating a world mesh.

## Contract

- Start with the existing `planMineInterior` for the installed mouth, retaining its source owner, exact stock entrance and work section. Only an explicit bridge links the latter to the first expansion seam at the first half-metre boundary beyond the stock room envelope. The bridge does not change the current game geometry.
- A chunk is a half-open 24 × 24 m address with a bounded 48 × 48 candidate-cell roster. The mine grid has a connected trunk with lateral branches, deterministic reconnects, dead ends, and occasional 17 m diameter halls. One canonical undirected edge supplies a reciprocal seam ID, opening width, centre, floor, and clearance. It has no independent random neighbour state.
- Each chamber is level; a connector has its own shared end height and a bounded rise or fall. Candidate cells return floor and roof corner heights in the same 0.5 m native raster convention. No per-address lookup scans the rest of the grid.
- `planMineExpansionWindow` holds the current section plus three ahead and three behind when available. It contains only these descriptors, not the full layout. Use `chooseMineExpansionAhead` before committing a selected branch, then `advanceMineExpansionWindow` after certified crossing. Real recent traversal history is separately bounded; on reversing, already prepared route padding is not labelled visited. A genuine dead end or initial entrance may have fewer available sections.
- `measureMineExpansionChunk` audits only one address for walkable area and estimated air volume. Budgets vary by volume; route guide intervals are bounded in metres, additional hall light zones are distributed, and prop slot IDs are stable. Guide points and budgets are not actual mounted fixtures or placed objects.

## Next native integration gate

The existing `buildCaveShell` admits only 2–9 rooms, requires the entrance in every section selection, and rasterises the entire bounding rectangle up to 24,000 cells. It must not be fed a concatenated 100-room plan. An incremental shell/contact producer should instead consume the bounded local cell roster, using the shared seam corner heights, and atomically install collision and visible surfaces for each certified window. Keep the actual entrance identity as metadata; do not keep its geometry loaded arbitrarily.

The first stock WORK-to-extension bridge needs a native fixture-safe contact opening, not a deletion of the whole work face; preserve the pail, ore tub, rails and current entrance. Validate actual absolute terrain cover and intersections with foreign underground owners before admitting **any** new volume. The candidate floor elevations do not certify overburden. If a needed candidate is invalid, establish a deterministic terrain-aware alternate or grade transition before traversal; do not claim the full candidate area is accessible.

At a loaded reciprocal seam, matching floor and roof vertices define a single continuous opening. When a neighbour is not ready, retain the actual frontier/contact boundary until both are installed; prevent the player from crossing before that. A closed exterior, unrelated world surface or absent candidate never inherits the expansion's ownership.

Native fixture placements must match guide-derived route intervals (≤10 m), actual clearance and section volume, and must use the same seed-stable identities. Normal EVPC play, backtracking after window eviction, same-seed reload, real material/light/prop placement, surface cover, mobile budget, cave and dungeon adaptation, and parameterless Pages publication remain separate acceptance gates.
