# Enclosed circulation audit — WP-S010-005-018

Baseline: `fa6e5c15`. This is a plan audit, not a claim of a new shipped route.

| Space | Existing topology | Missing coverage |
| --- | --- | --- |
| Residence | The old eligible one-storey recipe divided the whole width into two or three rooms in sequence. Upper floors have known stair and landing geometry. | #1207 supplies common-space, I, L and H layouts on compatible ground floors; stair-aware joint layout generation remains separate. Approx. 90% usable volume suffices if access and clearances are coherent. |
| Cave | `planCaveInterior` selects a curved corridor or a branched hall with side pockets. | Branches terminate. No route rejoins to create a cycle. |
| Mine | `planMineInterior` chains the mouth, entry chamber, three braced tunnel segments and work chamber. | No separately walkable branches or loops, despite variant dimensions. |
| Dungeon | `planSunkenStairInterior` links entrance stairs, landing, turns, junction, hall and two pockets. | Branches terminate. No second physically walkable route between the same junctions. |

Castles and other large public buildings also belong in the review. #1135 and the interior architecture specify a first enterable cluster, but no castle-specific generated floor-plan runtime was identified in this baseline. Verify an actual entrance and cluster before claiming those interiors are covered.

Implementation boundaries:
- Start with a single bounded cave cycle that departs from the main route after the entrance hall and rejoins farther underground. Keep its doorway, exit ownership and neighbouring-tile protection unchanged. The branching recipe remains an independent option.
- A mine may branch along an excavated side drift; add a return drift only when the level, room supports and clearance fit. A dungeon may reconnect using walled stone passages around a chamber. No decorative closed loop presented as a traversable route.
- Certify every junction and edge with the collision mesh. Detect dangling or out-of-envelope connections in plan tests; validate actual flooring and repeated bidirectional walking under native controls.
- No new global preload, extra active-world scan, or change to #1205's surface dynamics. Start with seed and canonical entrance identity; only green verified cycles progress to live.
