# Fixed Alderwick production certificate

The only admitted atlas is the certified Alderwick Campaign SEED's existing cliff. It is not a fallback, a spawn demo, or a search across the world.

- Normal UI, camera, other stand-alone actors, and unrelated public assets are outside the proof fingerprint. The graph starts at the native tile renderer and eagle atlas/rendering modules, follows runtime imports and actual referenced GLB paths, and fingerprints only identified compositor geometry declarations in `main.ts`, not the entire file. The renderer's optional dog survey consumes native geometry and cannot change it.
- The staged game still checks the genuinely streamed finest detail support tile, its exact producer recipe and essentially exact indexed geometry. It reconciles one documented Z encoding difference only, in a tiny signed interval. All other bits remain exact; unverifiable streamed data does not produce a rendered actor.
- Native input changes no longer fail silently: ordinary builds warn and omit this unsupported atlas, and `ADVISOR_REQUIRE_NATIVE_EAGLE_PROOF=1 npm run build` aborts instead. Use strict mode whenever publishing a release expected to contain the eagle. If rolling back from a bad proof revision, restore the matching previously certified **source plus manifest plus input fingerprint**, or explicitly withdraw this atlas; never remove the proof guard.
- A new physical collider emitter, new streamed solid layer, different geometry recipe, revised route or eyrie, or new runtime encoding requires an explicit audit. A new emitter outside the current native registry must be added to the scope and owner-reach audit before its build can be certified. Do not approve a wider exception, omit a native dependency, or reuse an old generated hash to get a green build.

To validate a changed geometry/renderer-owner input on the exact candidate code, capture the actual index.html worker receipt when the renderer changes; the regression fixture lives in `eagle-webgl2/actual-native-support.json`. Then run:

```sh
node --experimental-strip-types --test --test-concurrency=1 tests/eagle-flight-canonical-roads.test.ts tests/eagle-native-physical-veto.test.ts tests/eagle-native-support-packet.test.ts tests/eagle-proof-input-scope.test.mjs > eagle-native-replay.log
node tools/build-eagle-native-manifest.mjs EXACT_BASE_40_HEX_SHA eagle-native-replay.log
ADVISOR_REQUIRE_NATIVE_EAGLE_PROOF=1 npm run build
# Run the deliberate normal index.html WebGL2 clock/camera replay using a working Chromium.
```

The regeneration script refuses an incomplete test log, non-empty adjusted overlap, failed road gate, missing native support, or a raw browser support packet that does not bind to the new native geometry under the existing narrow representation limit. The engineering QA harness for this isolated run is `tools/test-eagle-game.mjs`; it only stages campaign time/camera, not animals or poses. Verify screenshots before a visual claim. Keep current version test results and a native scope inventory from `node tools/eagle-proof-inputs.mjs --list`.

### Capturing the live native receipt for revalidation

Install Chromium for Playwright if necessary: `npx playwright install chromium` (or supply an installed executable with `ADVISOR_CHROMIUM`). A normal non-strict build may warn and omit a stale eagle, but still serves native terrain. Serve that unmodified preview in one terminal (`npm run build && npm run preview -- --port 4173`). In another use:

```sh
export ADVISOR_EAGLE_SUPPORT_RECEIPT=/tmp/eagle-native-support.json
node --experimental-strip-types tools/capture-eagle-native-support.mjs http://127.0.0.1:4173/ "$ADVISOR_EAGLE_SUPPORT_RECEIPT"
```

This is only a tool under `tools/`, not game code or a published artifact. It selects the real fixed SEED/clock/camera and passively observes the normal worker response. Tests and regeneration take the same external receipt path. Do not check the raw geometry, screenshots or a simulated actor fixture into the release. Ordinary Pages configuration remains unchanged: it invokes plain `npm run build`; strict prepublish calibration is an explicit operator step.
