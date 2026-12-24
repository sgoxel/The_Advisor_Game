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
