# WP-S005-002-005 — bridge physically readable entry thickness

At public 5b468754, the refined native bridge still has the #1011 shallow
0.48m outward deck side and underside only; no actual terminal cross-face.
The conspicuous projected upper rail cap is a single zero-thickness quad
(per side per road station). Its two original vertical rail faces share the
same deck-side coordinate and cannot close the outer projected cap edge.
Historical Kerran #1011 captures show a masonry-like texture on the stock
timber walking surface. Current emitter is always the original timber
deck/rails recipe; unrelated masonry geometry is not changed.

The owner annotated the visible vertical walls on candidate 4e05b2c,
not the upper cap rim. This follow-up replaces the coincident outward
rail faces with a genuine full-height 1.15m parapet body, 0.32m wide,
projecting only outward from the exact existing inner face. Its upper cap
is flush with that solid body instead of overhanging 0.70m, and its lower
face is joined to the deck-side boundary. Original inner collision face,
deck top/width, posts, bridge/road owner and dry approach remain unchanged.
The deck shell remains 0.80m deep. All new outward, underside and full-height
end facets are tagged render-only, with no additional floor or obstacle.
Terminal fascia and parapet end faces are only emitted when the actual
adjacent authored road station is a valid dry, same-owner, non-deck bank.
At a polyline fragment endpoint the exact unique adjacent fragment is
queried with its own midpoint spacing. Internal station, fragment and tile
seams never get caps. Owning midpoint still owns the exact geometry.
Existing alpha224 timber tag applies only to the native refined bridge;
reuse existing procedural wood texture/normal, no additional texture/draw.

## Actual native CPU receipts

Kerran primary source owner:
`ADVISOR-0126-KERRAN/macro-roads-v2/ROAD/0/3/0~0/3/0/4`.
Fragment 5, 346 stations, owned deck stations 30–38.
Dry near-bank normal focus at x=-34659.11987309869, z=35871.74590979768;
far-bank focus x=-34649.15673192486, z=35871.07441818033.
Deck y about 17.69–17.73 m. 24 actual refined native tile packets, 18
unchanged top triangles, four terminal deck-cap triangles and eight
full-height parapet end triangles, +84 total render-only triangles. Native ordinary
60Hz walk 99.815135m on each dry-to-dry crossing direction, both grounded
with final target error below 0.001m. Use the same bare-URL seed and these
normal dry focus/eye-level stands for before/after, additionally look down
at both full-height terminal parapet ends and three-quarter from dry bank along the bridge; no teleport
onto water. Browser visual/public acceptance remains Agent #1.

Alderwick alternate actual native bridge:
`ADVISOR-0126-ALDERWICK/macro-roads-v2/ROAD/0/0/0/0~0/0/2/2`.
Fragment 4, 209 stations, deck 49–56. Dry midpoints:
(-48312.64167259455, 11532.469852882681) and
(-48307.33222300419, 11525.212681841967). 30 native tiles, 16 unchanged top
triangles, four terminal deck-cap and eight full-height parapet end triangles, +76
render-only triangles. The prior exact public 5b468754 *already* stops
7.891467026m outbound and 133.873264825m reverse before targets on these
steep dry-bank seams. Candidate replays exactly those same two stop
positions, both grounded. No separate #546 seam or #1010 flicker rewrite
is included, and Alderwick must not be claimed as full passage.

Focused existing shell test and the two actual native geometry/route
receipts pass. No new authoritative upper support or coincident outward rail face. Two
coincident old outward quads (four triangles per deck station) are removed,
so the new parapet is cheaper than the 4e05b2c presentation. No new browser
or performance claims.
