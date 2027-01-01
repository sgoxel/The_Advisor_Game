# WP-S010-005-067 — occupied residence dusk parity (#1376)

Agent: Agent #1. 2027-01-01.

## Scope

The generated fixture is the normal ALDERWICK Pineley House, three rooms, one
floor, with owner indoors at local fantasy 04.03.0130 19:47. The exterior already
showed occupied window spill, but the real room pendant was disabled until
22:00. No private user attachment is part of this repository.

The existing twilight presentation weight now gates the real occupied
read-only interior and circulation fixture selection together with the facade.
Night remains 22:00–05:00 in the simulation. No new global or per-object light
is introduced. A missing resident remains unpowered; an explicit saved room
OFF remains OFF. A not-yet-streamed lamp no longer disables an otherwise
occupied facade simply because its fixture has not been admitted.

## Validation

- Cloud and EVPC: the focused four tests pass, including actual dusk time,
  dawn, noon, occupied/away, and sparse persisted OFF/ON authorization.
- Cloud: an emitted native /67 geometry read and owner schedule lookup prove
  the real room 0 pendant and bounded room bounce at exactly 19:47, including
  negative day/away/OFF checks; no visual or performance claim.
- EVPC: first exact mobile viewport replay showed occupied exterior and
  admitted room-0 ceiling lantern and bounce together, nine real TV look
  directions, and no errors. The corrected LF working copy uses the exact
  live native eagle and crow proof fingerprints, not altered manifests.
- Strict build: canonical source tree 22e19b527e32cd72023c17047e3d4e07d9784913;
  all three bounded rabbit build proofs, existing eagle proof required and
  crow fingerprint verified.
- EVPC final proof-enabled build: repeated the real doorway entry at 19:47,
  all nine look directions retained the same room 0 lamp and bounce; occupied
  window glow persisted outside and inside, zero application errors. Receipt
  SHA256 BEFCC2A3CE2862142E95938089286746A9588D02D8781EAFB9BE919FEEE08C00;
  angle evidence D0391009F051485AED3E9E3F9E7628CFB4670A4BF5B2321B6A6CAC9AF5F8A41A.
  Actual baseline and candidate receipts are retained separately from sources.

The individual exterior pane-to-room circuit mapping remains a bounded open
part of #1376 (including upper floors and an ordinary authorized switch
round-trip); the dusk correction does not claim that remaining scope.
