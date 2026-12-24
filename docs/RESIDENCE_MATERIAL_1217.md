# WP-S007-005-017 — #1217 native residence material slice

Root cause: the original home shell used the plain vertex-colour
`makeWorldMaterial(false)` because its unlabelled brown and cream surfaces
would otherwise be misclassified by the outdoor heuristic. This is also
the original template for caves; changing that template itself would
corrupt their distinct lighting/material channels.

The native abode now shares the already shipped lit procedural surface
implementation. Only the residence shell and its interior hinge choose
the new lit material; all underground producers keep their original plain
template and existing specialised shaders. The native facade already uses
the outdoor lit material; its close opaque walls, wood frames/jambs,
vertical plank doors and stone threshold now explicitly identify their
own finish before colour/orientation heuristics. Glass, window-spill and
emissive packets are not touched. Interior walls/ceiling and floor now
use the existing deterministic seeded residence plan's timber/limewash
and plank/flagstone finishes (Millwell's existing visible wood inset
retains its wood base); stairs, doors and existing simple furniture
remain timber; existing wainscot remains stone. The generated outer wall
that also belongs to the facade keeps its established plaster facade
finish, including from inside. No unsupported recolouring of glass.

The semantic tags occupy otherwise unused opaque vertex alpha, remain
outside the exposed-metal range, use the same RGBA byte stride, and
leave all geometry, collision, supports, door ranges, window openings and
cast-shadows conditions unchanged. Existing colour/normal patterns are
metre anchored and fade with pixel footprint. The explicitly tagged
plaster only receives 1.65x existing tonal deviation and 1.5x height-field
amplitude (no additional noise evaluations); vertical door surfaces use
the existing wood grain with swapped material axes for upright planks.
No new texture, fetch, UV attribute, draw call, triangle, light or
shadow pass. World-space grain remains subject to the original engine's
frame recentering/rotating door projection; its texture phase on a
moving leaf is not a separately authored persistent UV.

Focused native test: exact Ironley residence in
ADVISOR-0126-ALDERWICK at (-48946.87182514745,11613.9552240047),
owner F1/L21/1488958/723576/PATCH. Native facade emits plaster232,
stone236, and unchanged non-tagged roof; exact recessed exterior leaf
retains all 30 indices and doorWood228. Native Ironley compact interior plan
is plank/timber, 264 vertices, 132 triangles, two room-leaf ranges
and 1056 RGBA bytes. Both seeded finish choices exercised on the same
shell prove identical position, normal, triangle and support/door
receipts; no change to their contact authority. Texture-free GLSL/WGSL
source checks passed. Actual visual and matched warmed EVPC WebGPU/
WebGL2 low-quality performance gates remain with Agent #1. This does not
close the broader game-wide #1217 umbrella.


## Current four-house pilot (parent 67144009)
The material change is applied to the shared shell builder callback before
each existing stock, Ironley compact, and seeded compact/I/L admission.
No room layout, door frame, owner, fixture planner or contact logic changed.
Native tests ran both the tagged material assertions and the existing
actual owner exterior→private room→same exterior route checks:

| House | Native design | Seeded floor | Wall/ceiling | Existing shell triangles | Colour bytes |
|---|---|---|---|---:|---:|
| Ironley | compact (original pilot) | timber planks | timber | 132 | 1056 |
| Moss | compact | timber planks | limewash | 132 | 1056 |
| Mossford | I | flagstone | limewash | 144 | 1152 |
| Crowwright | L | timber planks | limewash | 144 | 1152 |

All four leaf/floor/wall semantic checks passed; all three seeded design
native walking/contact tests passed with their existing three furnishing
receipts. Positions, normals, index ranges, support and doorway ranges
were identical between finish alternatives for every design. Existing
lighting and furniture plans were not changed by this slice; visual
verification of furniture/light and performance remain separate gates.
