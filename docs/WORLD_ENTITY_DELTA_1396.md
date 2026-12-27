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
