# FPS resident admission follows real player pose (#1410)

Two actual private Alderwick HUD records, 01.11.0129 08:45 and 09:11,
60-degree horizontal portrait camera. Standard immutable resident routines
at that same absolute calendar time (no private campaign save access).
Village population 80. At 08:45, 50 actual valid outdoor, 26 indoor, 4
legally unresolved; only 2 outdoor residents in the roughly 100m horizontal
cone. At 09:11, 52 outdoor, 24 indoor, 4 unresolved; 3 within the cone.
These are horizontal native candidate counts, not screen/occlusion claims.

The old resident query used the map anchor/yaw while FPS movement changed
the separate inspection pose, and disabled existing #1388 view priority
in FPS. Even using the correct camera point, the old 32-evaluation cold scan
admitted only one of the actual cone residents (#64) at both timestamps.
Edaston Moss #1 is approximately 1.61m at 09:11 and matches the foreground
position in the second image. Prior full 160 cap scans all 80 in this village;
the true radius sets are 11/12 valid outdoor residents, of which 2/3 are
horizontal cone candidates.

New query takes exact current inspection pose, physical yaw and actual
horizontal lens. Preserve preexisting actor query radius and budgets 32/160;
no terrain-distance extension, no population or routine change. Priority
is a bounded horizontal sector, not visible pixel/occlusion authority.
Small hysteresis (<=2.5m, <=5 degrees with genuine previous coverage) avoids
invalidating workers on tiny motion. Meaningful new heading/pose uses fresh
query center. Old map footprint and roof/world authority unchanged.
Native cold budget now admits 2/2 and 3/3 actual cone identities respectively;
full settled radius rosters remain exact. Guard and country focus follow
current source; retained FPS results still require real current radius,
grounded and outdoor state.

Kerran second seeded village native doorstep test and map priority, empty
and stale-query checks cover independent source cases. No browser/physical
device or GPU visibility certification is inferred from this source evidence.
Further outdoor route distribution or expanded actor range is separate work.
