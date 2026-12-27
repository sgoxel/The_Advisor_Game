# WP-S010-005-020 — Physical switches beside native room doors

Bounded first source slice of #1210, exact public parent a1b20586. The
owner clarified that every room doorway should have a physical switch,
not just the existing entrance Room lights menu. This implementation
keeps that optional panel and uses its existing exact room light state
and persistent-save callback, not a new mutation authority or save.

For genuinely installed ordinary single-storey homes with actual room
partitions, derive real wall-mounted 15 × 20 cm wood/brass plates at
1.26 m height, with visible ON/OFF lever colour. The actual native
room geometry determines which side owns the room circuit; a native
circulation face may control its unique adjacent room. A shared door
controls the actual room on each face, never an invented room from
tuple order. Actual lamp support and current admitted room-leaf owner
are prerequisites. Every mount avoids the full existing hinge sweep,
uses the real wall backing and native floor, and requires a genuinely
clear standing body and aimed reach (1.45 m maximum) on that same face.
Try only bounded alternate mounting/standing points; unsafe faces are
omitted, not force-installed or cleared by removing furnishing.

Once the ordinary actual current residence has opened, the accepted
switches share one small batched mesh (24 triangles per plate, four
plates/96 triangles in both source witnesses). No global houses,
additional lights, shadow pass, or eager room furniture are created.
The renderer reuses the existing opaque native house material, charges
its existing upload/memory budget, and updates only the colour stream
when an existing light state changes. Closing the house hides the model.
Current owner, actor, native serial/SEED, frame, access and actual
grounded clear camera ray govern ordinary E and the current touch action;
a stale displayed offer cannot activate a different switch. A valid
switch calls the existing setRoomLight/saveRoomLight path once. Debug-only
and immersive VR switch interactions, multistorey/fortification doors,
single-room exterior switch and window-spill changes remain outside this
bounded slice; the existing entrance panel remains available.

## Actual focused native source proof

- Alderwick Oakfield House (I corridor): two native X-axis doors, four
  certified plates, 96 triangles. The left private nominal stand
  encountered existing furniture; actual alternate stance x=-1.17,
  z=5.375, plate x=-.826,z=6.025,y=1.26 retains real collision. Both
  private circuits are independently represented, no fixture moved.
- Kerran Valebrook House (compact): two native Z-axis shared doors, four
  certified plates, 96 triangles. Left-mounted plate x=-.99 at native
  common/private z=5.462/5.674, right-mounted x=2.4; actual same-side
  clear standing body and ray. Common-side switch controls the common
  room and reverse face controls the respective private circuit.
- Real backing-wall collision, exact body clearance, clear aim,
  bounds/hinge and route/return, no lamp/missing leaf, blocked ray,
  wrong floor, off-ray, foreign circuit, deterministic repetition.
  Actual admitted native lamp prop enabled state changes independently:
  first OFF leaves sibling ON; second OFF and first ON leave second OFF.

Final two targeted actual native owner checks both passed: Oakfield
1/1 (2.168 s actual, 8.338 s including seed initialization), Valebrook
1/1 (1.913 s actual, 31.930 s including cold initialization). Existing
native route/door/furniture data preserved. Normal real browser visuals
and E/touch acceptance, window aperture linkage (separate work) and live
publication are still pending. Do not close the parent issue on this
source-only result.
