# WP-S010-005-067 / #1376 — whole-residence fixture and interior wall correction

Status: EVPC WebGL2 and WebGPU candidate passed; publication still pending.

## Rules

- Use existing twilight/day presentation gate, not the camera's current room, to power all actual room lamps. Explicit per-room ON/OFF controls remain separate and persistent.
- Reflect the fixture's light on the owning home's measured interior surfaces. Tag only the inward native plaster geometry, preserving outside texture, positions and physical geometry. Reflections remain bounded to the exact room and its inward surface normals.
- Use exact emitted pane ID, aperture bounds, floor and native index ranges; never infer by window centre or a hardcoded home. Keep unchanged geometry and sibling panes, reuse recent masks. Unknown/ambiguous circuits do not guess.

## Verified on EVPC

- 17 focused source tests and two actual native house geometries passed. One-storey Pineley: 8 real apertures; two-storey Wheatfield: 4 actual upper apertures. Same source vertices, correct unique circuits and original sibling index ranges.
- Ordinary mobile UI, normal touch-only walking; 19:47, same reported rear-room view (294°). Four real fixture lights remain active through room transitions. Rear room OFF: three actual fixtures remain and only its three panes turn off (8→5). ON restores four and eight. Inward plaster walls visibly receive lamp light; zero application errors on both WebGL2 and WebGPU.
- Bounded eagle replay: six tests, 28 canonical legs, real native game worker receipt; no regression. Crow replay: cold and hydrated 29/29 exact original receipts each, zero errors. Three rabbit native proofs passed on the local build.
- Tests are local EVPC checks, not GitHub Actions visual tests.

Release gate: strict current native-proof build, normal required source checks, then actual public verification.

## Durable exterior circuit follow-up

A room switch persisted its true ON/OFF delta, but the previous exterior renderer had no retained aperture mapping before reopening the home. Cache the exact derived pane/circuit relation only after an accepted real switch, in a compact per-owner, per-campaign, per-SEED record. The existing room delta remains authoritative. Reading a visible building performs at most one lookup per emitted geometry lifetime; no shell, geometry, routes or unseen world computation is triggered. Stale signatures and foreign owners do not resolve a circuit.

EVPC: 7 focused tests and strict build passed; unchanged eagle/crow proof scopes. Two separate ordinary mobile browser sessions used the same saved campaign: first switched rear room OFF (4 to 3 lamps, 8 to 5 panes), then closed browser. On restart, **before opening the home**, the exterior had exactly 5 enabled panes. Entering retained 3 lamps and 5 panes. The actual aimed wall-mounted switch restored 4 lamps and 8 panes; rear room walls lit at the reported view, zero errors. No test-only persistence path or fixed home-specific runtime logic.