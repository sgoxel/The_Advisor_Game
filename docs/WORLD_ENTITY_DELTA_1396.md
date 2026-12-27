# WP-S010-008-005: first permanent player delta slice
The existing Millwell physical prop pilot accepts an actual reachable player impulse.
Only when its solver subsequently reports an irreversible break and the physical
object is replaced by its bounded fragments does the scoped callback store a
terminal fracture. A denied interaction, observation, preload, idle prop, or
non-breaking push/toss does not write this store. Evidence-clock sessions are
blocked at the actual durable write boundary; a confirmed save bars later pins.

The durable record is separate from streaming/cache admission, keyed by exact
campaign, SEED, native owner and entity identity, plus mutation kind. Rebuilding
the room reads only its currently known prop IDs. The record is bounded, strictly
validated against the live prop profile and room, and read back after writing.
Repeating the same terminal mutation does not write again; a stale/conflicting
mutation cannot overwrite a terminal record. A storage failure is reported to
the transient Debug Log and never represented as confirmed durability.
This localStorage adapter does not promise multi-tab transactions or survive
clearing browser site storage. No eviction/visibility/timekeeper writes.

Historical residence fracture records remain untouched and are read only; never
migrate them or write a duplicate. The existing inventory and campaign-journal
stores are independent authority and are not mirrored. The underlying physical
prop pilot still has its original single native owner (separate global-eligibility
work under #1393). The sparse API itself requires canonical seed-scoped identity,
not a literal pilot owner. This first slice is not the complete #1396 delivery:
movement/take/ordinary NPC effects need their own authoritative accepted state
transitions; no new kill/HP behavior was invented where no accepted authority
exists. Future mutable deltas require explicit revision/replay semantics rather
than weakening this terminal-only store.

## Native receipt and routine verification
Fresh native scout completed 27 December 2026 on the implementation before
malformed-URI/UTF-16 hardening and nonbreakable-read optimization (same native
producer and fracture authority), **PASS 1/1 in 130.521s**, full generated
Alderwick at (-48958.6611101429,11606.306284732935) and Kerran Millwell at
(-30818.430299504722,14953.6824095376). The exact console receipt:
`ADVISOR-0126-ALDERWICK/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/0`
and
`ADVISOR-0126-KERRAN/v4/CONT/0/COUNTRY/0/SETTLEMENT/v2/CITY/0/VILLAGE/0/RESIDENT/1`.
It resolved the actual Millwell native owner and four physics specs, then
passed every storage, denial, replay, corruption, legacy and evidence-clock
assertion with synthetic storage. This is source/CPU evidence, not browser
gameplay or rendering. The exact hardened candidate's repeated native scout
timed out during cold alternate-SEED Kerran road generation (120s child
bound, total 206.447s under Cloud contention), before storage assertions.
No threshold was raised. The same fresh-world scout remains explicit via
`npm run test:world-delta:native`, and invokes the same assertion helper
with fresh real native specs. The routine test uses the previously verified
native owner IDs and the existing measured Millwell recipe to rebuild stable
prop IDs; it shares every storage assertion, avoids re-generating the planet
on every release, and does not claim a fresh native scene. Actual normal
player fracture/reload proof is still required.

## Second slice: accepted NPC journey and crash-safe receipt
Normal browser reload already resumes the exact stored CampaignRecord (SEED,
creation epoch and ID); the campaign panel/seed dialog explicitly labels New
campaign as replacement. Do not silently merge two campaigns that selected
the same procedural SEED. The old per-campaign journal remains untouched when
a new active pointer is chosen. There is no existing selector to return to
an orphaned historical campaign, and no such UI or migration is added here.
The synthetic reboot test exercises the actual existing resolveCampaign
lookup, plus the same-SEED new ID and different-SEED isolation.

The existing Simulation-approved site-visit/home-return action is authoritative.
The existing journal remains its **only** durable representation. The
accepted callback now validates the exact actor, selected campaign/SEED,
native foundation version, and actual saved Simulation history; it records
only that actor's approved event(s), never unrelated resident observations
or transient movement/cache state. Refused advice makes no write; repeated
identical accepted receipts make no write; conflicting decisions for the
same actor fail closed. A newly accepted return extends that same resident's
history. No new NPC transfer/kill authority or item seeding is introduced.
The fresh inventory currently lacks a native baseline admission in the live
handler and is a separate task, not a fabricated test action.

At the actual commit boundary evidence-clock activity blocks writes, and
confirmed durable changes bar further evidence pins. The no-campaign or
different-SEED context may not write. Failed persistence is reported honestly
to the player; the lawful accepted journey can still exist for the session.
The existing validated legacy import protocol is not duplicated or extended.

The previous journal loader removed every pending receipt whenever any valid
live history existed. A committed older live plus a valid strict pending
superset after interruption therefore lost a genuine accepted change. Now
the live/pending receipts are compared by exact event content: a newer valid
superset is loaded without modifying storage, Simulation must revalidate the
actual native route, then the evidence-safe commit promotes the exact receipt.
Identical or older pending debris is not a new action. Divergent or invalid
records are preserved, with a problem reported, rather than guessing which
one wins. A stale writer cannot remove an existing accepted event; promotion
requires exact byte read-back, not an equal event count. This synchronous
localStorage protocol still does not promise cross-tab atomicity.

The existing native Alderwick bridge-site test now uses the actual
`considerAdvisorSiteVisit` accepted event and its journal receipt for the
same physical replay; the routine focused storage suite uses synthetic
storage and confirmed canonical world identities to prove denial, replay,
pending recovery and campaign isolation. No real user save is inspected.

## Third slice: accepted ordinary native room light switches
This is a durable extension of #1210's exact session-only light choice and
stale-stream/board guards (prior source ef6d927, included in c6d650). Only a
real accepted switch on an ordinarily authorized camera-only residence,
through the existing entrance-hall reach and current installed native
owner/frame/serial, can save. The logical circuit must have a real native
lamp support proof. This support check runs only for that explicit action;
it does not admit or generate the room's furnishings. No new geometry,
positions, lighting permissions, or debug access are introduced.

Default ON is procedural; the sparse record stores OFF for the exact
campaign + SEED + interior + room/floor identity. An accepted reversal to
ON removes only that same verified record, after checking current bytes and
reading back the removal. No-op or identical replay makes no write.
Malformed/foreign/stale or denied actions and evidence-clock sessions
cannot modify durable data; a storage failure is reported in Debug Log.
The ordinary stream retains the existing session-only choice when storage
cannot save (including an explicit ON override of an older stored OFF).
On a fresh document only confirmed durable state is read. This localStorage
protocol does not claim multi-tab atomicity.

Hydrate only known native circuits when their owner stream is constructed.
No record is written for loading a room, opening the light-control board,
looking, unloading, changing daylight, or removing the geometry cache.
The existing lamp receives the stored state on later lazy admission.
Debug-only and special keep/chateau/watchhouse/forge control paths keep their
previous session behavior and do not write permanent room changes here.
A circuit without a real native lamp is not persisted. Existing legacy
sources and campaign boundaries are unchanged; no new save migration.

Focused proof: 2/2 sparse storage tests on the existing measured Kerran
Millwell identities (0.45s) including distinct same-SEED campaign and foreign
SEED negative, stale and no-op, evidence block, corrupt record preservation,
session failed-write behavior and one-record default reversal. Existing actual
native Alderwick Hearthbrook installed shell/owner/fixture test
(`AD_GENERIC_HOME_TEST_SEED=ADVISOR-0126-ALDERWICK node --experimental-strip-types --test tests/residence-dressing-generic.test.ts`)
PASS 1/1 in 24.64s: real ceiling/floor support, switch OFF before admission,
fresh stream and session retain OFF on actual fixture, unchanged sibling,
one scoped removal on accepted ON. This is native source/CPU evidence;
normal browser switch/reload and live publication remain pending.

## Fourth slice: bounded accepted physically settled translation
A direct ordinary authorized push of a balanced nonfragile box can now
persist its **actual final translation**, only if the real packaged physics
solver reports both the initial and final orientation unchanged/upright,
resting and the final body genuinely asleep after a real substep. All
promoted peers must also be asleep. A meaningful horizontal movement of at
least 10 mm is necessary; no timer, observation, unsuccessful input,
intermediate solver frame or disposal writes a record. Accepted tosses
cancel this pending translation path. No rotation is approximated or
restored in this slice.

The current native geometry is the authority at both save and restore.
The conservative complete footprint must remain on the real floor support
in the original bounded room, outside the existing centre route, outer
hinge sweep, native partitions/circulation, table/stool, immutable original
peer placements, and actual current peer envelope at save. The existing
passive solver reinstalls the same translated centre with its unchanged
identity orientation, and promotion preserves that centre. No solver,
collision model, placement, asset or gameplay authority is invented or
modified. One exact campaign/SEED/interior/prop delta is stored only
relative to the stock placement. A later valid reversal removes only
that exact record. An unsafe/foreign/stale/invalid change does not overwrite
a previously confirmed move. Terminal fracture authority wins over any old
movement. Evidence sessions and debug-only access cannot write movement.

The profile rule is semantic, not a named owner allowlist. The existing
physical pilot itself still only admits its previously certified native
room; wider admission remains separate. The first genuine eligible stock
object is the balanced light crate, not the off-centre loaded crate,
cylinder/barrel, breakable vase, rotated object, arbitrary carried object
or a pickup/inventory/kill action. Collision-induced moves without the direct
accepted push receipt and moving objects whose final pose is not certified
are not claimed durable. No synthetic gameplay or real user save is touched.

Actual packaged-Ammo focused proof PASS 1/1: from the existing measured
native Kerran Millwell crate fixture, the ordinary 6 Ns +X impulse moved
27.600 mm and slept at 2.008333 s. Real final saved centre [1.2676,.26,.72],
zero motion, upright identity within tolerance. A new solver's passive
collider and subsequent promotion retained the centre within 1e-6 metres;
a real reverse push returned to stock and removed only this exact sparse
record. Unsafe locations/peer overlap, rotated, floating, moving, denied,
evidence, stale/foreign campaign and terminal precedence negatives all pass.
The routine fixture executes the actual local packaged backend in Node, not
a physics mock or rendered live browser. The existing migrated native
Millwell route test also runs the same proof using the actual native packet
and checks the restored conservative box against the actual original
circulation and door sweeps; normal gameplay visuals remain pending.

## Fifth slice: exact upright circular yaw and translation

The next existing admitted semantic object is the nonfragile balanced
upright barrel (circular X/Z dimensions, zero horizontal COM offset and
within the existing pilot height envelope). The prior identity-only
approach was deliberately rejected: an actual reverse impulse generated
yaw outside its numerical identity budget. This is not an arbitrary
rotation, carried placement, toss or rotation-only persistence extension.

A separate `prop-upright-cylinder-transform-v1` record stores true settled
horizontal solver coordinates and canonical upright yaw. The cylinder's
initial and final tilted components must be within the existing numerical
upright quaternion tolerance, with zero velocity and actual sleeping
receipts; the same >=10 mm translation gate remains. No yaw magnitude is
silently normalized away. Stock reversal only means stock center within
Float32's numeric roundtrip tolerance (1 micrometre), and zero canonical
yaw. A real nonzero residual center or yaw remains a delta. The existing
box codec, 0.1 mm default threshold, translation quantization and strict
identity orientation remain unchanged.

The packaged solver's actual rotation API installs the saved circular
yaw before creating the passive body; promotion preserves that same
retained orientation using the real balanced COM and identical collision
shape. The renderer uses the same existing solver-to-render quaternion
convention on restored initial visuals. The conservative native FPS
horizontal radius and vertical envelope are unchanged. The shared native
worker profile bytes and existing canonical admission are unchanged; the
new circular yaw policy is a consumer-only module. Same current native
floor, route, door, peers, campaign/seed/owner, terminal fracture, evidence
and actual accepted push guards apply. No actual user save was inspected.

Focused packaged Ammo proof: prior box outward and reverse unchanged.
Real barrel +6 Ns settled [1.252440610731985,.42,2.0295757865838566],
yaw -0.00005212505856163578 rad. On new solver passive installation
and promotion preserve center/rotation to 1e-6; the genuine reverse
settled [1.2400669249097052,.42,2.029579583441738],
yaw -0.00035945261674402826 rad, so the single scoped delta is updated,
not falsely deleted. A fresh passive mount and promotion preserve both
actual residual coordinates and yaw. Normal gameplay, physical live
appearance and broader native admission remain separate.

The exact current native Millwell worker test
`timeout 180s node --experimental-strip-types --test tests/residence-millwell-circulation-native-1207.test.ts`
also passed 1/1 (7.791 s actual test; 157.578 s cold start), using the
real F4/L21/93660/517339 tile and native room/door/support packet. Both the
outward and reversed actual cylinder poses, together with the actual
translated box, preserve the native independent room routes and door
sweeps. This covers exact source and CPU authority, not a published
gameplay browser acceptance.
