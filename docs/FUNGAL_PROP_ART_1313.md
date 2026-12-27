# WP-S010-005-054 — native fungal shared art registry

Two original OpenCode inert geometry sources are byte-for-byte retained and validated:

| Source | SHA-256 | Geometry | Envelope |
|---|---|---|---|
| mushroom-cluster-132.json | a29984c2e4f5633fe1c9366988d835a2475e5e871e556ac4fd267db6bd568697 | 132 triangles, 78 authored vertices | 0.46 × 0.34 × 0.39m |
| climbing-vine-128.json | d8dc66eebb951f1c01833b65f1b5a5b634dfa1a6afb15add0101337dd8b87713 | 128 triangles, 78 authored vertices | 0.48 × 0.90 × 0.14m |

The shared themedArtGeometry registry emits the exact source triangle order
and normalized positions, source RGB for base palette, explicit original stem
material IDs into the common timber atlas band and cap/leaf IDs into the
existing matte-grain band. No custom textures, extra atlas allocation,
per-object physics, dynamic geometry or emitted light. Base stem shading is
unchanged. Violet, jade and azure cap palettes preserve the same geometry,
normals and UVs; source original amber retains all its original RGB.

Integration: `fungalArtForSpecies(prop.kind,prop.species)` maps the existing
#1313 planner species to five stable art group keys (four mushroom cap
palettes, one green vine). Geometry is shared across randomized planner
variants; do not create one group per independent planner random variant.
The source envelope is identical to planner FUNGAL_MODEL_DIMENSIONS.
For a planned ground/face owner use its exact base elevation and transform;
the themed renderer currently expects centre elevation, so add half scaled
height, preserve the planned yaw/scale/heightScale and certified attachment
offset. Native placement/scale/height, admitted same owner serial and the
bounded luminous material/light activation remain Agent #1 integration, not
claimed by these art files.

Two CPU tests pass source digest, exact vertices and material/normal UV
bands, size, nonemissive alpha, five unique groups and a 60-prop shared
render-budget sample. Strict TypeScript passed. No visual/runtime release
is implied by this source-only registry.

### Native forest runtime continuation

The existing dark-forest fungal planner now also accepts a separately verified wet-woodland pocket only when the exact canonical swamp tile proof and local wetness support exist. A worker request reserves unchanged original forest branch/stump/fern footprints (including the smaller marsh driftwood alternate), current shrub and crown halo, rocks, paths and wet terrain authority before adding at most four clusters and two vines. Its separate bounded owner/serial metadata is carried with the current forest request; bad alternate metadata cannot remove stock or marsh branch rows. Current native terrain indices verify nine mushroom footing points, and vines require the actually built close leafy trunk's exact first 30 submitted indices (five faces of the existing 0.48m box), current terrain datum, correct orientation and complete height. Camera promotion, crossed mid/proxy trunk, missing/stale/hidden owner cannot give vine support. The metadata has no geometry/material changes to existing trees.

Both original SHA-verified assets use the existing shared atlas; four mushroom colors and one vine geometry group, 132/128 triangles. There is at most one local no-shadow light candidate per admitted owner and at most three active fungal lights in the shared pool, only for actual selected luminous instance IDs within 8m, with 3.5m range and intensity 0.36. CPU actual refined native terrain and close trunk witness tests admitted 8 clusters+4 vines in two dry dark Alderwick tiles and 4 clusters+2 vines in the verified wet woodland tile -22025,30043; the adjacent wet owner -22025,30045 has no eligible fungal group and remains unchanged. Twelve clusters and six vines, three lights; no duplicate stock identities, stale/hidden/absent terrain and vine prefix tests fail closed. Worker transfer and malformed candidate retirement preserve original and marsh rows. This candidate is localhost-only pending EVPC visual/performance and public bare-URL validation. If merging with cave runtime, retain one shared fungal light pool and select the active domain; never allocate a second pool.

Proposed initial forest-only normal-game activation: exact Alderwick native owner keys F1/L21/613210/1874490, F1/L21/613210/1874407 and F3/L21/446451/2081191, each four mushroom clusters/two true trunk vines when the current native witness allows. The worker and presenter jointly enforce this seed/owner roster without host, URL or debug flag. No other seed or unverified tile is activated; the second marsh tile remains stock-only for fungi. Shared atlas geometry remains 132/128 triangles with one shadowless forest light pool capped at three (3.5 m range, only currently visible admitted sources). Cave activation remains a separate candidate. Ordinary EVPC visual/performance and public verification remain pending.

## Actual ordinary native cave runtime continuation

Ordinary caves are selected by the same deterministic seed/site biome predicate for every seed, without a named owner allowlist. Actual native stock-shell provenance and current committed contact are required independently of that predicate. The seed, stock native cave shell, loaded true wall and floor, current open underground matching section/serial, and authentic native fixture roster are required. Existing route/torch/ordinary dressing exclusions are retained. A mineral-tagged installed section, mine, stair, dungeon, non-stock shell, mismatched seed/tile/plan owner or uncertain fixtures remain outside this ordinary-cave source. No mineral, crystal or ruin content is added. Existing forest runtime and shared atlas remain unchanged; the single three-light pool selects the sole current fungal domain and withdraws stale candidates. Surface ground-shader inputs are forest-only; ordinary cave walls use the existing real shadowless omni lights. Actual native CPU and normal gameplay evidence are distinct and final EVPC visual remains pending.
