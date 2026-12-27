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
