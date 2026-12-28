# Original exact WebGPU scenarios (#1452)

Read-only archival definitions from 775770744e0a86d5c406e3789534739023f7c954. Not current GitHub workflows. Do not execute Linux/Xvfb/SwiftShader paths on EVPC as if they were hardware acceptance. Adapt launch/shell only per EVPC_WEBGPU_ACCEPTANCE_1452.md. The #550 block is outside scope and not reproduced here.

## agent1-s005-real-journey-evidence.yml

~~~yaml
name: Validate S005 real resident bridge and home journey
on:
  workflow_dispatch:
  push:
    branches: [main]
    paths:
      - 'src/resident-transport-events.ts'
      - 'src/resident-transport-journey.ts'
      - 'src/simulation.ts'
      - 'src/main.ts'
      - 'src/geometry.ts'
      - 'src/npc-popup.ts'
      - 'src/site-geometry.ts'
      - 'src/site-visit-advice.ts'
      - 'tests/resident-transport-journey.test.ts'
      - '.github/workflows/agent1-s005-real-journey-evidence.yml'
permissions:
  contents: read
concurrency:
  group: agent1-s005-real-journey-${{ github.ref }}
  cancel-in-progress: true
jobs:
  journey-evidence:
    # Real native Chrome + Mac renderer avoids software-renderer readback stalls.
    # Test the actual saved original actor on the owned wet deck, site, and
    # home/explicit refusal at both mandatory 1920x1080 / 1080x1920 sizes.
    runs-on: macos-26
    timeout-minutes: 30
    strategy:
      fail-fast: false
      matrix:
        renderer: [webgpu, webgl2]
        profile: [fullhd-landscape, fullhd-portrait]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: python -m pip install playwright==1.63.0 mss==10.1.0 pillow==11.3.0
      - name: Validate real Campaign-SEED witness and capture original-game-state PNGs
        shell: bash
        run: |
          set -euo pipefail
          mkdir -p test-results
          # The SAME release-proven original actor must pass personality,
          # physical five-road bridge, site arrival and event replay here.
          # The optional witness is generated only from a successful REAL
          # Simulation test, never by hardcoding an acceptedByResident flag.
          export S005_VISUAL_WITNESS="$PWD/test-results/real-s005-witness.json"
          node --experimental-strip-types --test --test-name-pattern="a real independently deciding SEED resident reaches a legal bridge site and reloads the same travel" tests/resident-transport-journey.test.ts > test-results/real-witness-test.log 2>&1 || {
            cat test-results/real-witness-test.log
            exit 1
          }
          test -s "$S005_VISUAL_WITNESS"
          npm run preview -- --port 4174 > /tmp/s005-journey-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill "$PREVIEW_PID" 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          # Produce three separate actual-game screenshots so changes in
          # Fantasy time cannot be represented by a synthetic animation frame.
          # Each new browser reconstructs the saved IDs at its fixed Fantasy
          # time and revalidates all route stations, streets, decks and grades.
          SCENES="outboundbank bridge site home"
          if python -c 'import json,sys; sys.exit(0 if json.load(open(sys.argv[1]))["homeStarted"] else 1)' "$S005_VISUAL_WITNESS"; then
            SCENES="outboundbank bridge site returnbank returnbridge home"
          fi
          for SCENE in $SCENES; do
            eval "$(python - "$S005_VISUAL_WITNESS" "$SCENE" <<'PY'
          import base64,json,shlex,sys
          w=json.load(open(sys.argv[1],encoding='utf-8'))
          scene=sys.argv[2]
          if scene=='home':
              success=w['homeStarted']
              point=w['ownedDoorPoint'] if success else w['site']
              saved=w['homeHistory'] if success else w['outboundHistory']
              fixed=w['homeFixedMs'] if success else w['siteFixedMs']
              caption='home-door-arrival' if success else 'truthful-return-refusal'
          elif scene=='outboundbank':
              point=w['outboundBank']; saved=w['outboundHistory']
              fixed=w['outboundBankFixedMs']; caption='real-owned-outbound-dry-landing'
          elif scene=='returnbank':
              point=w['returnBank']; saved=w['homeHistory']
              fixed=w['returnBankFixedMs']; caption='real-owned-return-dry-landing'
          elif scene=='returnbridge':
              point=w['returnBridge']; saved=w['homeHistory']
              fixed=w['returnBridgeFixedMs']; caption='real-owned-return-bridge'
          else:
              point=w[scene]; saved=w['outboundHistory']
              fixed=w[scene+'FixedMs']
              caption='real-owned-bridge' if scene=='bridge' else 'real-site-arrival'
          values={'CAPTURE_X':repr(point['x']),'CAPTURE_Z':repr(point['z']),
                  'CAPTURE_MS':str(fixed),'CAPTURE_CAPTION':caption,
                  'CAPTURE_CODE_B64':base64.b64encode(w['residentCode'].encode()).decode(),
                  'CAPTURE_SAVE_B64':base64.b64encode(json.dumps(saved,separators=(',',':')).encode()).decode(),
                  'CAPTURE_REFUSAL':'true' if scene=='home' and not w['homeStarted'] else 'false'}
          for key,value in values.items():print(key+'='+shlex.quote(value))
          PY
            )"
            STEPS="eval:localStorage.setItem('advisor-game:s005:ALDERWICK:v5:site-visits',atob('${CAPTURE_SAVE_B64}'));eval:window.__s005ReloadPending=true;eval:setTimeout(()=>location.reload(),100);until:window.advisorWorld?.state?.ready&&!window.__s005ReloadPending;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.hydrology.toLonLat(${CAPTURE_X},${CAPTURE_Z}));eval:window.advisorWorld.setHalfHeight(16);settle;shot:${CAPTURE_CAPTION}-terrain;eval:window.advisorWorld.setHalfHeight(0.421875);settle;shot:${CAPTURE_CAPTION}-hero-physical-scene;until:(window.__s006Resident=window.advisorWorld.residentEvidencePick())?.code===atob('${CAPTURE_CODE_B64}');tap:resident;visible:#npc-popup:not([hidden]);eval:document.getElementById('npc-seed-code')?.textContent===atob('${CAPTURE_CODE_B64}')||Promise.reject(new Error('Original SEED actor not rendered/picked'));eval:document.querySelector('#npc-popup .npc-technical').open=true;settle;shot:${CAPTURE_CAPTION}-hero-canonical-resident"
            # The original resident has already accepted an outbound visit
            # at this exact wet-bridge Fantasy tick. Asking to return early is
            # a genuine rejected PLAYER request: Simulation must refuse while
            # the same actor remains on the road. It is not a synthetic removed
            # bridge or an assertion-only mock of a blocked route.
            if [ "${SCENE}" = bridge ]; then
              STEPS="$STEPS;click:#npc-popup [data-advice-site];until:(e=>e&&e.textContent?.includes('must physically reach the site before returning'))(document.getElementById('npc-advice-result'));eval:(r=>r?.code===atob('${CAPTURE_CODE_B64}')&&r.route.startsWith('SITE VISIT:'))(window.advisorWorld.residentEvidencePick())||Promise.reject(new Error('Refused early return changed the original travel state'));settle;shot:real-premature-return-refusal"
            fi
            # The site arrival and owned doorway must be judged from real
            # unobstructed camera angles, not merely a canonical popup or a
            # depth-blind projected pixel pick. Rotation and the existing home
            # inspection action are camera-only and never relocate the actor.
            if [ "${SCENE}" = site ]; then
              STEPS="$STEPS;click:#rotate;click:#rotate;settle;shot:real-site-arrival-hero-turned-90;click:#rotate;click:#rotate;settle;shot:real-site-arrival-hero-turned-180"
            fi
            # Original selected SEED resident stays at the SAME Fantasy tick.
            # Frame the actual dry-bank/deck join, not only a 1m feet crop or
            # a top-down view whose bridge approaches are too small to inspect.
            if [ "${SCENE}" = outboundbank ] || [ "${SCENE}" = returnbank ]; then
              STEPS="$STEPS;eval:window.advisorWorld.setHalfHeight(4);settle;shot:${CAPTURE_CAPTION}-landfall-3quarter"
            fi
            if [ "${SCENE}" = home ] && [ "${CAPTURE_REFUSAL}" = false ]; then
              STEPS="$STEPS;click:#npc-popup [data-go^='home:'];settle;shot:home-door-arrival-actual-front-wall"
            fi
            if [ "${CAPTURE_REFUSAL}" = true ]; then
              STEPS="$STEPS;click:#npc-popup [data-advice-site];until:(e=>e&&e.textContent?.trim()&&!e.textContent.includes('considering'))(document.getElementById('npc-advice-result'));shot:lawful-return-refusal"
            fi
            if [ "${SCENE}" = home ] && [ "${CAPTURE_REFUSAL}" = false ]; then
              # A SEED-owned position without any drawn house cannot be scored
              # as physical home-door acceptance. Keep the real PNGs, fail closed.
              STEPS="$STEPS;until:window.advisorWorld?.state?.visibleMeshes?.structures>0"
            fi
            python tools/screenshot_tool.py http://127.0.0.1:4174/ \
              --headed --browser-channel chrome \
              --out "test-results/${SCENE}-${{ matrix.renderer }}-${{ matrix.profile }}" \
              --name "s005-${SCENE}" --profile "${{ matrix.profile }}" \
              --renderer "${{ matrix.renderer }}" --fixed-time-ms "${CAPTURE_MS}" \
              --initial-ready-only --timeout 180 --steps "$STEPS"
          done
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: s005-real-journey-${{ matrix.renderer }}-${{ matrix.profile }}
          path: test-results/
          if-no-files-found: warn
~~~

## agent1-s006-resident-evidence.yml

~~~yaml
name: Validate S006 living residents
on:
  workflow_dispatch:
  # Capture actual current-main actor evidence separately per viewport/backend.
  # WP-S006-001-001: exact-main actor click then camera-only SEED home-door proof, both real screencast PNGs (2026-10-25).
  push:
    branches: [main]
    paths:
      # Acceptance needs screenshots of deployed gameplay, not only edits to this workflow.
      - 'src/main.ts'
      - 'src/render-resolution.ts'
      - 'src/npc-popup.ts'
      - 'src/simulation.ts'
      - 'src/settlement-exterior.ts'
      - 'src/settlement-exterior-core.ts'
      - 'src/world.ts'
      # WP-S009-001-001: changes to real worker/terrain hot paths also need
      # exact-main cold resident/worker/upload measurements. Prior changes to
      # geography.ts and natural-surface-mesh.ts silently skipped this evidence.
      - 'src/geography.ts'
      - 'src/natural-surface-mesh.ts'
      - 'src/surface-refinement.ts'
      - 'src/vegetation-render.ts'
      - 'src/tile-worker.ts'
      - 'src/hydrology.ts'
      - 'src/world-core.ts'
      - 'src/resident-inspector.css'
      - 'src/default-character.ts'
      - 'src/resident-query.ts'
      - 'src/resident-foot-ring.ts'
      - 'tools/screenshot_tool.py'
      - '.github/workflows/agent1-s006-resident-evidence.yml'
concurrency:
  group: s006-resident-${{ github.ref }}
  cancel-in-progress: true
permissions:
  contents: read
jobs:
  resident-diagnostics:
    if: github.event_name == 'workflow_dispatch'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - name: Full resident authority diagnostics (on demand)
        run: node --experimental-strip-types --test tests/simulation.test.ts
  resident-evidence:
    # Release invariants/build are already mandatory in pages.yml for PRs.
    # Keep four genuine screenshot_tool.py views on main or explicit dispatch.
    strategy:
      fail-fast: false
      matrix:
        renderer: [webgl2, webgpu]
        profile: [fullhd-landscape, fullhd-portrait]
    # Real Chrome/Metal presentation avoids the reproducible Linux software
    # WebGPU compositor stall. WebGL2 keeps the proven Xvfb/Linux surface.
    runs-on: ${{ matrix.renderer == 'webgpu' && 'macos-26' || 'ubuntu-latest' }}
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      # Linux software Vulkan presentation needs an actual ICD/runtime. The
      # Playwright browser dependency installer does not guarantee Mesa's ICD.
      # Limit this package install to the WebGPU evidence jobs only.
      - name: Install Vulkan software ICD for WebGPU
        if: runner.os == 'Linux' && matrix.renderer == 'webgpu'
        run: sudo apt-get update -qq && sudo apt-get install -y --no-install-recommends libvulkan1 mesa-vulkan-drivers
      - run: python -m pip install playwright==1.63.0 mss==10.1.0 pillow==11.3.0
      # Active WP-S010-003-001: a real 1920x1080 night gate in the same
      # screenshot_tool.py pipeline. Full landscape evidence is essential:
      # selecting a character indoors or far from a gate is not proof of watch.
      # Do not substitute simulated pixels or counts for this real PNG.
# Put night-watch metadata in a subfolder: the resident screenshot tool
      # writes its own capture.json at the parent root and otherwise overwrites it.
      # WP-S010-003-001: the original full-HD night-gate PNG shows the
      # second genuinely on-duty guard from Simulation behind a solid sloping
      # gate-wall roof. Pixel (980,720) is the foreground opaque wall over
      # that guard's grounded projected lower body. Tap the *real canvas*
      # before the single original PNG: a hidden resident must never open
      # an NPC inspector through this wall. Keep the same fixed tick, actual
      # PlayCanvas render, camera, backends, resolution and screenshot count.
      - name: Capture physically staffed night gate at 1920x1080
        if: matrix.profile == 'fullhd-landscape'
        run: |
          npm run preview -- --port 4174 > /tmp/advisor-gate-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          NIGHT_TIME_MS=$(node --experimental-strip-types --input-type=module -e '
            import { FantasyClock, TIME_SCALE, localSecondOfDay } from "./src/clock.ts";
            import { villages } from "./src/geography.ts";
            const start=1792874335750, clock=new FantasyClock();
            const now=localSecondOfDay(clock.tickAt(start), villages[0].canonicalPosition.lon);
            const delta=(21*3600-now+86400)%86400;
            console.log(start+Math.ceil(delta/TIME_SCALE*1000));
          ')
          GATE_STEPS='eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.villages[0].canonicalPosition);eval:window.advisorWorld.setHalfHeight(3);click:#focus-gate-watch;until:(window.__watch=window.advisorWorld.gateWatchEvidence())&&window.__watch.dutyCodes.length>0&&window.__watch.displayed.some(g=>g.mesh);settle;shot:village-night-gate-1920x1080;tap:980,720;wait:2000;eval:!document.querySelector("#npc-popup:not([hidden]) #npc-seed-code")||Promise.reject(new Error("WP-S010-003-001: a night guard was selected through the real gate-wall roof. Ray="+JSON.stringify(window.__wp353Ray)))'
          if [ "${{ runner.os }}" = "macOS" ]; then
            python tools/screenshot_tool.py 'http://127.0.0.1:4174/?resident-route-probes=1' --headed --browser-channel chrome --out test-results/s006-${{ matrix.renderer }}-${{ matrix.profile }}/night-watch --name gate-watch --width 1920 --height 1080 --profile fullhd-landscape --renderer ${{ matrix.renderer }} --fixed-time-ms "$NIGHT_TIME_MS" --initial-ready-only --timeout 180 --steps "$GATE_STEPS"
          else
            xvfb-run -a -s '-screen 0 2560x2560x24' timeout --signal=TERM --kill-after=10s 420s python tools/screenshot_tool.py 'http://127.0.0.1:4174/?resident-route-probes=1' --headed --out test-results/s006-${{ matrix.renderer }}-${{ matrix.profile }}/night-watch --name gate-watch --width 1920 --height 1080 --profile fullhd-landscape --renderer ${{ matrix.renderer }} --fixed-time-ms "$NIGHT_TIME_MS" --initial-ready-only --timeout 180 --steps "$GATE_STEPS"
          fi
      - name: Capture resident inspector evidence
        run: |
          npm run preview -- --port 4174 > /tmp/advisor-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          # Freeze the same legitimate, seeded Fantasy tick for every viewport and renderer.
          # This does not freeze browser timers/animation or change game code/SEED.
          FIXED_TIME_MS=1792874335750 # Fantasy tick 36274242 (same proven daylight evidence tick)
          RESIDENT_STEPS='eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.villages[0].canonicalPosition);eval:window.advisorWorld.setHalfHeight(18);wait:1500;until:(window.__s006Resident=window.advisorWorld.residentEvidencePick());eval:(()=>{const r=window.__s006Resident\;const p=window.advisorWorld.navigation.surfaceAtScreen(r.clientX,r.clientY)\;if(!p)throw Error("S006 selected actor has no real ground anchor")\;window.advisorWorld.navigation.setFocus(p.lon,p.lat)\;window.advisorWorld.setHalfHeight(10)})();wait:1500;until:(window.__s006Resident=window.advisorWorld.residentEvidencePick());eval:window.advisorWorld.state.settlementPresentation==="buildings"||(()=>{throw Error("S006 captured icon zoom instead of resident-building detail")})();eval:window.__s006Focus=JSON.stringify(window.advisorWorld.state.focus);tap:resident;visible:#npc-popup:not([hidden]);eval:window.__s006Focus===JSON.stringify(window.advisorWorld.state.focus)||(()=>{throw Error("S006 resident inspection changed geographic focus")})();eval:(()=>{const r=window.__s006Resident\;const get=id=>document.getElementById(id)?.textContent\;for(const [id,expected] of [["npc-seed-code",r.code],["npc-home-entrance",r.homeEntrance],["npc-workplace-code",r.workplace],["npc-current-task",r.task],["npc-route-code",r.route]])if(get(id)!==expected)throw new Error("S006 actual browser click mismatch: "+id+" expected "+expected+" found "+get(id))\;return true})();visible:#selected-resident-marker:not([hidden]);eval:document.getElementById("selected-resident-marker").dataset.residentCode===window.__s006Resident.code||(()=>{throw Error("S006 on-scene selected marker identity mismatch")})();until:(window.__ring=window.advisorWorld.residentFootRingEvidence())&&window.__ring.shown&&window.__ring.grounded&&window.__ring.depthTest&&!window.__ring.depthWrite&&window.__ring.meshCount===1&&window.__ring.code===window.__s006Resident.code&&window.__ring.actorCode===window.__s006Resident.code;click:#npc-popup [data-go^="resident:"];until:(window.__ring=window.advisorWorld.residentFootRingEvidence())&&window.__ring.shown&&window.__ring.grounded&&window.__ring.depthTest&&!window.__ring.depthWrite&&window.__ring.meshCount===1&&window.__ring.code===window.__s006Resident.code&&window.__ring.actorCode===window.__s006Resident.code&&document.getElementById("selected-resident-marker").dataset.residentCode===window.__s006Resident.code;eval:window.advisorWorld.state.view.halfHeight<=0.76||(()=>{throw Error("S006 resident not framed at true scale")})();eval:document.querySelector("#npc-popup .npc-technical").open=true;until:window.advisorWorld.state.settled;eval:(()=>{const r=window.__s006Resident\;if(document.getElementById("selected-resident-marker").dataset.residentCode!==r.code||document.getElementById("npc-seed-code").textContent!==r.code||!((window.__ring=window.advisorWorld.residentFootRingEvidence())&&window.__ring.shown&&window.__ring.grounded&&window.__ring.depthTest&&!window.__ring.depthWrite&&window.__ring.meshCount===1&&window.__ring.code===window.__s006Resident.code&&window.__ring.actorCode===window.__s006Resident.code))throw Error("S006 settled 3D foot ring lost its original Simulation actor or depth testing")\;return true})();shot:resident-canonical-details;click:#npc-popup [data-go^="home:"];until:!document.getElementById("selected-home-door-marker").hidden;eval:document.getElementById("selected-home-door-marker").dataset.homeEntrance===window.__s006Resident.homeEntrance||Promise.reject(new Error("S006 owned doorway identity mismatch"));eval:document.getElementById("npc-seed-code").textContent===window.__s006Resident.code||Promise.reject(new Error("S006 lost original SEED resident identity"));until:window.advisorWorld.state.settled;shot:owned-home-entrance'
          # Require the actual enabled, actor-grounded, depth-tested 3D ring and fully settled mandatory geometry
          # before judging the actual SEED-owned doorway; failing the bounded wait is
          # PENDING/FAIL, never a photograph of an incomplete house.
          # Prove the real rendered actor/pointer/authoritative five-field click before
          # the first GPU readback. Historical pre-click screenshots consumed >10m
          # and were canceled before testing a single click; time-bound each job.
          # Keep the full real resident click + owned-door evidence. Use a visible
          # Xvfb-backed Chromium compositor because the headless runner returned
          # no screencast frames after a successful canvas click (4/4 zero PNG).
          # One consolidated real-click/details tool PNG per job avoids a second very slow GPU readback. A failed WebGPU or portrait
          # cannot withhold already-produced PNGs for another backend/viewport.
          if [ "${{ runner.os }}" = "macOS" ]; then
            # Native Apple Silicon Chrome uses the real Metal WebGPU device.
            # Keep all renderer/SEED/canvas-click/fresh-POST PNG checks active.
            python tools/screenshot_tool.py 'http://127.0.0.1:4174/?resident-route-probes=1' --headed --browser-channel chrome --out test-results/s006-${{ matrix.renderer }}-${{ matrix.profile }} --name residents --profile ${{ matrix.profile }} --renderer ${{ matrix.renderer }} --fixed-time-ms "$FIXED_TIME_MS" --initial-ready-only --timeout 180 --steps "$RESIDENT_STEPS"
          else
            xvfb-run -a -s '-screen 0 2560x2560x24' timeout --signal=TERM --kill-after=10s 840s python tools/screenshot_tool.py 'http://127.0.0.1:4174/?resident-route-probes=1' --headed --out test-results/s006-${{ matrix.renderer }}-${{ matrix.profile }} --name residents --profile ${{ matrix.profile }} --renderer ${{ matrix.renderer }} --fixed-time-ms "$FIXED_TIME_MS" --initial-ready-only --timeout 180 --steps "$RESIDENT_STEPS"
          fi
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: s006-resident-${{ matrix.renderer }}-${{ matrix.profile }}
          path: test-results/s006-${{ matrix.renderer }}-${{ matrix.profile }}/
          if-no-files-found: warn
~~~

## agent1-wp15-evidence.yml

~~~yaml
name: AGENT1 WP15 hydrology evidence
on:
  push:
    branches: [agent1/wp-s003-003-001-natural-authority]
    paths: [.github/workflows/agent1-wp15-evidence.yml]
permissions:
  contents: read
jobs:
  evidence:
    runs-on: ubuntu-latest
    timeout-minutes: 120
    env:
      EVIDENCE_REVISION: "18"
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: python -m pip install pillow numpy playwright==1.63.0
      - name: WebGPU browser suite
        run: xvfb-run -a npx playwright test --config tests/config/playwright.webgpu.config.js
      - name: WebGL2 browser suite
        run: xvfb-run -a npx playwright test --config tests/config/playwright.fallback.config.js
      - name: Responsive navigation suite
        run: xvfb-run -a npx playwright test --config tests/config/playwright.navigation.config.js
      - name: Perceptual continuous-zoom gate
        run: |
          python tools/verify-zoom-images.py --self-test
          python tools/verify-zoom-images.py test-results/zoom-webgpu/pairs.json
          python tools/verify-zoom-images.py test-results/zoom-webgl2/pairs.json
      - name: Capture natural terrain and hydrology
        run: |
          npm run preview -- --port 4174 > /tmp/advisor-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          HYDRO_STEPS='eval:window.__r=window.advisorWorld.hydrology.recipes[0];eval:window.__p=window.__r.points[Math.floor(window.__r.points.length*0.55)];eval:window.__ll=window.advisorWorld.hydrology.toLonLat(window.__p.x,window.__p.z);eval:window.advisorWorld.navigation.setFocus(window.__ll.lon,window.__ll.lat);eval:window.advisorWorld.setHalfHeight(450);settle;shot:river-province;eval:window.advisorWorld.setHalfHeight(95);settle;shot:river-local;eval:window.__t=window.__r.tributary[Math.floor(window.__r.tributary.length*0.55)];eval:window.__ll=window.advisorWorld.hydrology.toLonLat(window.__t.x,window.__t.z);eval:window.advisorWorld.navigation.setFocus(window.__ll.lon,window.__ll.lat);eval:window.advisorWorld.setHalfHeight(230);settle;shot:tributary;eval:window.__lake=Array.from({length:88},(_,iz)=>Array.from({length:88},(_,ix)=>({x:-130000+ix*3000,z:-125000+iz*3000}))).flat().find(p=>window.advisorWorld.hydrology.sampleSource(p.x,p.z).water.kind==="lake");eval:window.__ll=window.advisorWorld.hydrology.toLonLat(window.__lake.x,window.__lake.z);eval:window.advisorWorld.navigation.setFocus(window.__ll.lon,window.__ll.lat);eval:window.advisorWorld.setHalfHeight(1800);settle;shot:lake-shore-context;eval:window.__steep=window.__r.points[0];eval:window.__ll=window.advisorWorld.hydrology.toLonLat(window.__steep.x,window.__steep.z);eval:window.advisorWorld.navigation.setFocus(window.__ll.lon,window.__ll.lat);eval:window.advisorWorld.setHalfHeight(230);settle;shot:steep-river-source;click:#overview;settle;shot:realm'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp15-natural-webgl2 --name wp15-natural --steps "$HYDRO_STEPS" --profile desktop,phone --renderer webgl2 --timeout 420
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp15-natural-webgpu --name wp15-natural --steps "$HYDRO_STEPS" --profile desktop,phone --renderer webgpu --timeout 420
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: wp15-current-run-attempt1-evidence
          path: test-results/
~~~

## orientation-validation.yml

~~~yaml
name: Validate globe-local orientation
on:
  workflow_dispatch:
  pull_request:
    paths:
      - 'src/render-frame.ts'
      - 'src/main.ts'
      - 'src/globe-view.ts'
      - 'tests/*orientation*'
      - 'tests/globe.test.ts'
      - 'tests/browser/orientation.spec.js'
      - 'tests/webgpu/orientation.spec.js'
      - '.github/workflows/orientation-validation.yml'
permissions:
  contents: read
concurrency:
  group: orientation-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
jobs:
  orientation:
    runs-on: ubuntu-latest
    timeout-minutes: 50
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - name: Focused orientation invariants (bounded PR gate)
        run: timeout 8m node --experimental-strip-types --test-isolation=none --test tests/planet.test.ts tests/render-frame.test.ts tests/globe.test.ts tests/handoff.test.ts
      - name: Full unit diagnostics (on demand)
        if: github.event_name == 'workflow_dispatch'
        run: timeout 20m npm test
      - run: timeout 5m npm run build
        if: github.event_name == 'workflow_dispatch'
      - run: timeout 5m npx playwright install --with-deps chromium
        if: github.event_name == 'workflow_dispatch'
      - run: timeout 5m xvfb-run -a npx playwright test --config tests/config/playwright.webgpu.config.js orientation.spec.js render-frame.spec.js
        if: github.event_name == 'workflow_dispatch'
      - run: timeout 5m xvfb-run -a npx playwright test --config tests/config/playwright.fallback.config.js orientation.spec.js render-frame.spec.js
        if: github.event_name == 'workflow_dispatch'
      - run: timeout 5m xvfb-run -a npx playwright test --config tests/config/playwright.navigation.config.js --grep 'pointer touch keyboard'
        if: github.event_name == 'workflow_dispatch'
      - uses: actions/upload-artifact@v4
        if: github.event_name == 'workflow_dispatch' && always()
        with:
          name: orientation-evidence
          path: test-results/
~~~

## pages.yml

~~~yaml
name: Build and deploy world atlas
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened, closed]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  # Closing a PR cancels its obsolete long checks; main deploys independently.
  # PR close events must not cancel a still-running original PNG capture.
  # Ordinary new pushes/synchronizations still cancel superseded active runs.
  group: github-pages-${{ github.event.pull_request.number || github.ref }}-${{ github.event.action == 'closed' && 'closed' || 'active' }}
  cancel-in-progress: true
jobs:
  build:
    if: github.event.action != 'closed'
    runs-on: ubuntu-latest
    # Build <=45m plus deploy <=10m, leaving room before the one-hour ceiling.
    timeout-minutes: 45
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: timeout --signal=TERM --kill-after=10s 30m npm run test:release
        if: github.event_name != 'workflow_dispatch'
      - run: npm test
        if: github.event_name == 'workflow_dispatch'
      - run: npm run build
      - run: npx playwright install --with-deps chromium
        if: github.event_name == 'workflow_dispatch'
      - run: xvfb-run -a npm run test:webgpu
        if: github.event_name == 'workflow_dispatch'
      - run: xvfb-run -a npx playwright test --config tests/config/playwright.fallback.config.js
        if: github.event_name == 'workflow_dispatch'
      - run: xvfb-run -a npx playwright test --config tests/config/playwright.navigation.config.js
        if: github.event_name == 'workflow_dispatch'
      - name: Capture handoff, canonical inspector, ENU rebase, travel, route, macro geography and final-surface evidence
        if: github.event_name == 'workflow_dispatch'
        run: |
          python -m pip install playwright==1.63.0
          npm run preview -- --port 4174 > /tmp/advisor-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/handoff-capture-webgl2 --scenario handoff --profile desktop,phone,phone-landscape --renderer webgl2 --timeout 180
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/handoff-capture-webgpu --scenario handoff --profile desktop,phone,phone-landscape --renderer webgpu --timeout 180
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/canonical-inspector-webgl2 --scenario cell --profile desktop,phone --renderer webgl2 --timeout 180
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/canonical-inspector-webgpu --scenario cell --profile desktop,phone --renderer webgpu --timeout 180
          ENU_STEPS='eval:window.advisorWorld.navigation.setFocus(window.advisorWorld.state.navigation.focus.lon+0.001,window.advisorWorld.state.navigation.focus.lat);eval:window.advisorWorld.setHalfHeight(70);settle;tap;visible:#cell-panel;shot:before-rebase;eval:window.advisorWorld.navigation.forceRebase();settle;shot:after-rebase;click:#close-cell;eval:window.advisorWorld.navigation.setFocus(window.advisorWorld.geography.villages.reduce((a,b)=>Math.hypot(b.x,b.z)>Math.hypot(a.x,a.z)?b:a).canonicalPosition.lon,window.advisorWorld.geography.villages.reduce((a,b)=>Math.hypot(b.x,b.z)>Math.hypot(a.x,a.z)?b:a).canonicalPosition.lat);settle;tap;visible:#cell-panel;shot:farthest-settlement'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/enu-rebase-webgl2 --name enu-rebase --steps "$ENU_STEPS" --profile desktop,phone --renderer webgl2 --timeout 360
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/enu-rebase-webgpu --name enu-rebase --steps "$ENU_STEPS" --profile desktop,phone --renderer webgpu --timeout 360
          TRAVEL_STEPS='click:#open-travel;visible:#travel-panel;visible:#travel-summary;shot:travel'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp12-travel-webgl2 --name travel --profile desktop,phone --renderer webgl2 --timeout 180 --steps "$TRAVEL_STEPS"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp12-travel-webgpu --name travel --profile desktop,phone --renderer webgpu --timeout 180 --steps "$TRAVEL_STEPS"
          ROUTE_STEPS='click:#open-travel;visible:#route-list .route-row[data-state=ready];click:#route-list .route-row;settle;shot:road;eval:window.advisorRoutes.select("1/8/0/2","1/8/1/2");settle;shot:mountain;eval:window.advisorRoutes.select("1/0/0/0","1/7/2/2");settle;shot:water'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp18-routes-webgl2 --name routes --profile desktop,phone --renderer webgl2 --timeout 300 --steps "$ROUTE_STEPS"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp18-routes-webgpu --name routes --profile desktop,phone --renderer webgpu --timeout 300 --steps "$ROUTE_STEPS"
          MACRO_STEPS='click:#overview;settle;shot:realm-home;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.continents[1].canonicalPosition);settle;shot:realm-westreach;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.continents[2].canonicalPosition);settle;shot:realm-dawnlands;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="low-highlands"));eval:window.advisorWorld.setHalfHeight(3000);settle;shot:low-highlands-local;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="long-chain"));settle;shot:long-chain-local;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="dominant-spine"));settle;shot:dominant-spine-local;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="hooked-range"));settle;shot:hooked-range-local;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="volcano"));eval:window.advisorWorld.setHalfHeight(1400);settle;shot:volcano-local'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp13-macro-webgl2 --name macro --profile desktop,phone,phone-landscape --renderer webgl2 --timeout 360 --steps "$MACRO_STEPS"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp13-macro-webgpu --name macro --profile desktop,phone,phone-landscape --renderer webgpu --timeout 360 --steps "$MACRO_STEPS"
          SURFACE_STEPS='eval:window.__s003Bridge=(r=>({x:(r.fromX+r.toX)/2,z:(r.fromZ+r.toZ)/2}))(window.advisorWorld.geography.roads[0]);eval:(a=>(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.planet.sourceToLonLat(a.x,a.z)))(window.__s003Bridge);eval:window.advisorWorld.setHalfHeight(35);settle;shot:bridge-geometry;tap;visible:#cell-panel;shot:bridge-inspector;click:#close-cell;eval:window.__s003Cut=window.advisorWorld.geography.roads.slice(0,24).flatMap(r=>Array.from({length:9},(_,i)=>((t)=>({r,x:r.fromX+(r.toX-r.fromX)*t,z:r.fromZ+(r.toZ-r.fromZ)*t}))((i+1)/10))).map(p=>({...p,d:window.advisorWorld.surface.debugAtSource(p.x,p.z)})).filter(p=>p.d.base.water.kind==="none"&&p.d.modifiers.some(m=>m.id===p.r.code)).sort((a,b)=>(a.d.final.groundHeight-a.d.base.groundHeight)-(b.d.final.groundHeight-b.d.base.groundHeight))[0];eval:(a=>(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.planet.sourceToLonLat(a.x,a.z)))(window.__s003Cut);eval:window.advisorWorld.setHalfHeight(35);settle;shot:road-cut-geometry;tap;visible:#cell-panel;shot:road-cut-inspector;click:#close-cell;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.villages[0].canonicalPosition);eval:window.advisorWorld.setHalfHeight(80);settle;shot:house-terrace;tap;visible:#cell-panel;shot:terrace-inspector;click:#close-cell;eval:window.__s003Veg=window.advisorWorld.geography.villages.find(v=>window.advisorWorld.surface.debugAtSource(v.x+180,v.z).base.material==="Woodland")||window.advisorWorld.geography.villages[0];eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__s003Veg.canonicalPosition);eval:window.advisorWorld.setHalfHeight(230);settle;shot:vegetation-clearance;tap;visible:#cell-panel;shot:vegetation-inspector'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp23-final-surface-webgl2 --name final-surface --profile desktop --renderer webgl2 --timeout 360 --steps "$SURFACE_STEPS"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp23-final-surface-webgpu --name final-surface --profile desktop --renderer webgpu --timeout 360 --steps "$SURFACE_STEPS"
      - uses: actions/upload-artifact@v4
        if: github.event_name == 'workflow_dispatch' && always()
        with:
          name: webgpu-evidence
          path: test-results/
      - uses: actions/configure-pages@v5
        if: github.event_name != 'pull_request'
        with:
          enablement: true
      - uses: actions/upload-pages-artifact@v3
        if: github.event_name != 'pull_request'
        with:
          path: dist
  deploy:
    if: github.event_name != 'pull_request'
    needs: build
    runs-on: ubuntu-latest
    timeout-minutes: 10
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Deploy
        id: deployment
        uses: actions/deploy-pages@v4
~~~

## s004-settlement-evidence.yml

~~~yaml
name: Validate S004 settlement exteriors
on:
  pull_request:
    branches: [main]
    paths:
      - "src/world.ts"
      - "src/world-core.ts"
      - "src/geometry.ts"
      - "src/geometry-core.ts"
      - "src/settlement-exterior.ts"
      - "src/settlement-exterior-core.ts"
      - "tests/settlement-exterior.test.ts"
      - ".github/workflows/s004-settlement-evidence.yml"
permissions:
  contents: read
concurrency:
  group: s004-settlement-pr-${{ github.event.pull_request.number }}
  cancel-in-progress: true
jobs:
  evidence:
    strategy:
      fail-fast: false
      matrix:
        renderer: [webgpu, webgl2]
    runs-on: ubuntu-latest
    timeout-minutes: 50
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - name: Run S004 and world regressions
        run: >-
          node --experimental-strip-types --test
          tests/settlement-exterior.test.ts
          tests/political-atlas.test.ts
          tests/macro-road-network.test.ts
          tests/streaming-coverage-geometry.test.ts
          tests/sites.test.ts
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: python -m pip install playwright==1.63.0
      - name: Capture exact-head settlement evidence
        env:
          RENDERER: ${{ matrix.renderer }}
        run: |
          npm run preview -- --port 4174 > /tmp/advisor-s004-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          STEPS='eval:window.__v=window.advisorWorld.geography.villages[0];eval:window.advisorWorld.navigation.setFocus(window.__v.canonicalPosition.lon,window.__v.canonicalPosition.lat);eval:window.advisorWorld.setHalfHeight(115);settle;shot:village-a;eval:window.__v=window.advisorWorld.geography.villages[Math.floor(window.advisorWorld.geography.villages.length/2)];eval:window.advisorWorld.navigation.setFocus(window.__v.canonicalPosition.lon,window.__v.canonicalPosition.lat);eval:window.advisorWorld.setHalfHeight(115);settle;shot:village-b;eval:window.__v=window.advisorWorld.geography.villages[Math.floor(window.advisorWorld.geography.villages.length*2/3)];eval:window.advisorWorld.navigation.setFocus(window.__v.canonicalPosition.lon,window.__v.canonicalPosition.lat);eval:window.advisorWorld.setHalfHeight(115);settle;shot:village-c;eval:window.__c=window.advisorWorld.geography.cities[0];eval:window.advisorWorld.navigation.setFocus(window.__c.canonicalPosition.lon,window.__c.canonicalPosition.lat);eval:window.advisorWorld.setHalfHeight(115);settle;shot:city;eval:window.advisorWorld.setHalfHeight(48);settle;shot:city-close'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ \
            --out "test-results/s004-${RENDERER}" \
            --name settlement-exterior \
            --profile fullhd-landscape,phone,phone-landscape \
            --renderer "$RENDERER" \
            --timeout 300 \
            --steps "$STEPS"
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: s004-settlement-${{ matrix.renderer }}-${{ github.event.pull_request.head.sha }}
          path: test-results/s004-${{ matrix.renderer }}/
~~~

## s008-accessibility-evidence.yml

~~~yaml
name: S008 accessible atlas visual evidence
on:
  pull_request:
    branches: [main]
    paths:
      - 'index.html'
      - 'src/main.ts'
      - 'src/npc-popup.ts'
      - 'src/style.css'
      - 'src/popup-panels.ts'
      - 'src/popup-panels.css'
      - 'tests/browser/accessibility.spec.js'
      - '.github/workflows/s008-accessibility-evidence.yml'
  workflow_dispatch:
permissions:
  contents: read
jobs:
  accessible-atlas:
    strategy:
      fail-fast: false
      matrix:
        renderer: [webgl2, webgpu]
        profile: [fullhd-landscape, fullhd-portrait]
    runs-on: ${{ matrix.renderer == 'webgpu' && 'macos-26' || 'ubuntu-latest' }}
    timeout-minutes: 22
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: python -m pip install playwright==1.63.0 mss==10.1.0 pillow==11.3.0
      - name: Seven responsive viewports and canonical focus-return task
        if: matrix.renderer == 'webgl2' && matrix.profile == 'fullhd-landscape'
        run: xvfb-run -a npx playwright test tests/browser/accessibility.spec.js --config tests/config/playwright.navigation.config.js --workers=1 --reporter=line
      - name: Capture genuine S008 UI on the selected backend and orientation
        run: |
          npm run preview -- --port 4174 > /tmp/s008-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          STEPS='click:#open-travel;visible:#travel-panel;settle;shot:travel-menu;click:#inspect-village;visible:#npc-popup;eval:document.getElementById("npc-popup").dataset.canonicalId===document.getElementById("village-select").value||Promise.reject(new Error("S008 canonical identity mismatch"));settle;shot:settlement-inspection;click:#npc-popup [data-close];eval:document.activeElement.id===(document.getElementById("open-travel").getClientRects().length?"open-travel":"toggle-region-panel")||Promise.reject(new Error("S008 popup did not restore visible opener focus"))'
          if [ "${{ runner.os }}" = "macOS" ]; then
            python tools/screenshot_tool.py http://127.0.0.1:4174/ --headed --browser-channel chrome --out test-results/s008-${{ matrix.renderer }}-${{ matrix.profile }} --name accessible-atlas --profile ${{ matrix.profile }} --renderer ${{ matrix.renderer }} --initial-ready-only --timeout 180 --steps "$STEPS"
          else
            xvfb-run -a -s '-screen 0 2560x2560x24' timeout --signal=TERM --kill-after=10s 900s python tools/screenshot_tool.py http://127.0.0.1:4174/ --headed --out test-results/s008-${{ matrix.renderer }}-${{ matrix.profile }} --name accessible-atlas --profile ${{ matrix.profile }} --renderer ${{ matrix.renderer }} --initial-ready-only --timeout 180 --steps "$STEPS"
          fi
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: s008-atlas-${{ matrix.renderer }}-${{ matrix.profile }}
          path: test-results/s008-${{ matrix.renderer }}-${{ matrix.profile }}/
          if-no-files-found: warn
~~~

## wp-s004-002-001-site-evidence.yml

~~~yaml
name: WP-S004-002-001 critical-site evidence
on:
  pull_request:
    branches: [main]
    paths:
      - 'src/site*'
      - 'src/natural-surface-mesh.ts'
      - 'src/surface-presentation.ts'
      - 'src/political-atlas.ts'
      - 'src/continuity-corridor.ts'
      - 'src/world-core.ts'
      - 'src/planet.ts'
      - 'src/geometry.ts'
      - 'src/final-surface.ts'
      - 'src/transport-inspector.css'
      - 'tests/site-browser.js'
      - 'tools/screenshot_tool.py'
      - '.github/workflows/wp-s004-002-001-site-evidence.yml'
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: s004-site-${{ github.event.pull_request.number || github.run_id }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
jobs:
  webgl2-evidence:
    runs-on: macos-latest
    timeout-minutes: 50
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - name: Verify canonical site-access road metadata and bounded terrain profiles
        run: |
          node --experimental-strip-types -e 'import("./src/sites.ts").then(({siteAccessRoads,siteAcceptanceSummary})=>{const max=siteAcceptanceSummary().accessProfileSegmentMaxM;if(max!==75)throw new Error(`Unexpected site access profile segment target ${max}`);for(const road of siteAccessRoads){if(road.networkId!==road.code||road.networkKind!=="link"||road.coarseFallback!==false)throw new Error(`Invalid site access metadata ${road.code}`);const expected=Math.max(1,Math.ceil(road.surfaceLengthM/max))+1;if(road.centerline?.length!==expected)throw new Error(`Unbounded site access profile ${road.code}: ${road.centerline?.length} != ${expected}`)}})'
      - run: npm run build
      - run: npx playwright install chromium
      - name: Install Python screenshot harness
        run: |
          python3 -m venv .venv-evidence
          .venv-evidence/bin/python -m pip install playwright==1.63.0
      - name: Verify site interaction on WebGL2
        run: npx playwright test site.spec.js --config tests/config/playwright.fallback.config.js
      - name: Capture WebGL2 critical-place evidence
        run: |
          npm run preview -- --port 4174 > /tmp/advisor-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          RUIN='eval:window.__wpSite=window.advisorSites.sites.find(s=>s.kind==="ruin");eval:window.advisorWorld.navigation.setFocus(window.__wpSite.canonicalPosition.lon,window.__wpSite.canonicalPosition.lat);select:#map-scale=1000;settle;eval:window.advisorSites.state.visibleCodes.includes(window.__wpSite.code)||Promise.reject(new Error("Focused ruin not visible at 1/1000"));shot:ruin-1000;select:#map-scale=20;settle;eval:window.advisorSites.state.visibleCodes.includes(window.__wpSite.code)||Promise.reject(new Error("Focused ruin not visible locally"));shot:ruin-local;eval:window.advisorSites.select(window.__wpSite.code);visible:#critical-site-panel;eval:document.getElementById("critical-site-code").textContent===window.__wpSite.code||Promise.reject(new Error("Wrong ruin inspected"));shot:ruin-inspection'
          CRITICAL='eval:window.__wpSite=[...window.advisorSites.sites].filter(s=>s.kind==="critical-place").sort((a,b)=>b.preparedHeightM-a.preparedHeightM||(a.code<b.code?-1:a.code>b.code?1:0))[0];eval:window.advisorWorld.navigation.setFocus(window.__wpSite.canonicalPosition.lon,window.__wpSite.canonicalPosition.lat);select:#map-scale=1000;settle;eval:window.advisorSites.state.visibleCodes.includes(window.__wpSite.code)||Promise.reject(new Error("Focused critical place not visible at 1/1000"));shot:critical-1000;select:#map-scale=20;settle;eval:window.advisorSites.state.visibleCodes.includes(window.__wpSite.code)||Promise.reject(new Error("Focused critical place not visible locally"));shot:critical-local;eval:window.advisorSites.select(window.__wpSite.code);visible:#critical-site-panel;eval:document.getElementById("critical-site-code").textContent===window.__wpSite.code||Promise.reject(new Error("Wrong critical place inspected"));shot:critical-inspection'
          .venv-evidence/bin/python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp-s004-sites-webgl2 --name sites --profile fullhd-landscape,fullhd-portrait --renderer webgl2 --timeout 240 --steps "$RUIN;click:#close-critical-site;$CRITICAL"
      - name: Record acceptance telemetry
        run: |
          mkdir -p test-results
          node --experimental-strip-types -e 'import("./src/sites.ts").then(m=>console.log(JSON.stringify(m.siteAcceptanceSummary(),null,2)))' | tee test-results/wp-s004-site-summary.json
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: wp-s004-002-001-site-evidence-webgl2
          path: test-results/

  webgpu-evidence:
    runs-on: ubuntu-latest
    timeout-minutes: 50
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: python3 -m pip install playwright==1.63.0
      - name: Verify site interaction on WebGPU
        run: npx playwright test site.spec.js --config tests/config/playwright.webgpu.config.js
      - name: Capture WebGPU critical-place evidence
        run: |
          npm run preview -- --port 4174 > /tmp/advisor-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          RUIN='eval:window.__wpSite=window.advisorSites.sites.find(s=>s.kind==="ruin");eval:window.advisorWorld.navigation.setFocus(window.__wpSite.canonicalPosition.lon,window.__wpSite.canonicalPosition.lat);select:#map-scale=1000;settle;eval:window.advisorSites.state.visibleCodes.includes(window.__wpSite.code)||Promise.reject(new Error("Focused ruin not visible at 1/1000"));shot:ruin-1000;select:#map-scale=20;settle;eval:window.advisorSites.state.visibleCodes.includes(window.__wpSite.code)||Promise.reject(new Error("Focused ruin not visible locally"));shot:ruin-local;eval:window.advisorSites.select(window.__wpSite.code);visible:#critical-site-panel;eval:document.getElementById("critical-site-code").textContent===window.__wpSite.code||Promise.reject(new Error("Wrong ruin inspected"));shot:ruin-inspection'
          CRITICAL='eval:window.__wpSite=[...window.advisorSites.sites].filter(s=>s.kind==="critical-place").sort((a,b)=>b.preparedHeightM-a.preparedHeightM||(a.code<b.code?-1:a.code>b.code?1:0))[0];eval:window.advisorWorld.navigation.setFocus(window.__wpSite.canonicalPosition.lon,window.__wpSite.canonicalPosition.lat);select:#map-scale=1000;settle;eval:window.advisorSites.state.visibleCodes.includes(window.__wpSite.code)||Promise.reject(new Error("Focused critical place not visible at 1/1000"));shot:critical-1000;select:#map-scale=20;settle;eval:window.advisorSites.state.visibleCodes.includes(window.__wpSite.code)||Promise.reject(new Error("Focused critical place not visible locally"));shot:critical-local;eval:window.advisorSites.select(window.__wpSite.code);visible:#critical-site-panel;eval:document.getElementById("critical-site-code").textContent===window.__wpSite.code||Promise.reject(new Error("Wrong critical place inspected"));shot:critical-inspection'
          python3 tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp-s004-sites-webgpu --name sites --profile fullhd-landscape,fullhd-portrait --renderer webgpu --timeout 240 --steps "$RUIN;click:#close-critical-site;$CRITICAL"
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: wp-s004-002-001-site-evidence-webgpu
          path: test-results/

  parity-evidence:
    needs: [webgl2-evidence, webgpu-evidence]
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - name: Download WebGL2 runtime site evidence
        uses: actions/download-artifact@v4
        with:
          name: wp-s004-002-001-site-evidence-webgl2
          path: parity/webgl2
      - name: Download WebGPU runtime site evidence
        uses: actions/download-artifact@v4
        with:
          name: wp-s004-002-001-site-evidence-webgpu
          path: parity/webgpu
      - name: Compare browser runtime site authority
        run: |
          python3 - <<'PY'
          import json
          import math
          from pathlib import Path

          webgl = json.loads(Path("parity/webgl2/wp-s004-site-parity.json").read_text())
          webgpu = json.loads(Path("parity/webgpu/wp-s004-site-parity.json").read_text())
          height_differences = []

          def compare(left, right, path="$"):
              if type(left) is not type(right):
                  raise AssertionError(f"{path}: type mismatch {type(left).__name__} != {type(right).__name__}")
              if isinstance(left, dict):
                  if left.keys() != right.keys():
                      raise AssertionError(f"{path}: different canonical fields")
                  for key in left:
                      compare(left[key], right[key], f"{path}.{key}")
              elif isinstance(left, list):
                  if len(left) != len(right):
                      raise AssertionError(f"{path}: different canonical array lengths")
                  for index, (a, b) in enumerate(zip(left, right)):
                      compare(a, b, f"{path}[{index}]")
              elif path.startswith("$.sites[") and path.endswith("].preparedHeightM"):
                  # Height is a continuous result recomputed across OS/browser
                  # maths libraries; all identity, position and topology stays exact.
                  if not math.isfinite(left) or not math.isfinite(right) or abs(left - right) > 1e-9:
                      raise AssertionError(f"{path}: prepared height differs beyond 1 nanometre")
                  if left != right:
                      height_differences.append(abs(left - right))
              elif left != right:
                  raise AssertionError(f"{path}: canonical mismatch {left!r} != {right!r}")

          compare(webgl, webgpu)
          print(f"Canonical parity PASS; {len(height_differences)} height roundoff differences; "
                f"maximum absolute delta {max(height_differences, default=0):.3g} m")
          PY
~~~

## wp-s005-001-001-transport-evidence.yml

~~~yaml
name: S005 transport visual evidence
on:
  workflow_dispatch:
  push:
    branches: [main, "agent1/wp-s005-001-001-native-evidence-*", "agent1/wp-s005-001-001-canonical-bridge-evidence-*", "agent1/wp-s005-001-001-route-answer-clearview-*", "agent1/wp-s005-001-001-first-answer-summary-*"]
    paths:
      - ".github/workflows/wp-s005-001-001-transport-evidence.yml"
      - "src/transport-inspector.ts"
      - "src/wilderness-overlay.ts"
      - "src/world-core.ts"
      - "src/transport-route-corridor.ts"
permissions:
  contents: read
jobs:
  transport-evidence:
    # Use native Chrome/Metal for both actual renderer backends: Linux software
    # WebGL2 kept unfinished tiles at the 180s settled bound even bridge-first,
    # yielding zero inspectable PNGs. Keep renderer=webgl2 (no WebGPU fallback)
    # and screenshot_tool.py's unchanged real readiness/settled requirements.
    runs-on: macos-26
    timeout-minutes: 20
    strategy:
      fail-fast: false
      matrix:
        backend: [webgpu, webgl2]
        profile: [fullhd-landscape, fullhd-portrait]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: python -m pip install playwright==1.63.0 mss==10.1.0 pillow==11.3.0
      - name: Capture canonical junction, bridge, grade, harbor and ferry
        run: |
          mkdir -p test-results
          node --experimental-strip-types --input-type=module -e '
            import { writeFileSync } from "node:fs";
            import { siteTransportNetwork as transportNetwork, siteTransportAcceptanceSummary as transportAcceptanceSummary } from "./src/site-transport-network.ts";
            const summary = transportAcceptanceSummary();
            if (summary.uncoveredNodeCodes.length || !summary.junctions || !summary.harbors || !summary.ferries ||
                !summary.siteNodes || summary.siteAccessBranches !== summary.siteNodes)
              throw new Error("Missing canonical transport endpoint or transfer evidence");
            writeFileSync("test-results/transport-authority.json", JSON.stringify({
              digest: transportNetwork.digest,
              roads: summary.roads,
              junctions: summary.junctions,
              harbors: summary.harbors,
              ferries: summary.ferries,
              criticalSiteNodes: summary.siteNodes,
              criticalSiteBranches: summary.siteAccessBranches,
              crossingCodes: transportNetwork.borderCrossings.map(c => c.code),
              ferryCodes: transportNetwork.ferryEdges.map(e => e.code),
            }, null, 2));
          '
          npm run preview -- --port 4174 > /tmp/advisor-s005-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          # Capture the SAME exact Campaign-SEED-owned, sampled-legal bridge
          # across both backends and viewports, even when lazy nearby bridge
          # caches differ. An absent/changed SEED code fails evidence closed.
          # Require the verdict itself to be in the viewport, not below the
          # scrollable inspector fold while a misleadingly named PNG is written.
          # A third capture shows the actual on-demand bounded physical verdict;
          # it is NOT an autonomous-actor passage or full-route certification.
          # Two real S005 player surfaces: an authoritative SEED graph route
          # preview (not an actor-travel claim) and the selected physical bridge.
          # Preserve the original final-surface tests as separate authority.
          # Use the previously proven fixed daylight tick so the real bridge,
          # banks and grade can be visually inspected rather than lost in night shading.
          FIXED_TIME_MS=1792874335750
          STEPS='eval:window.advisorTransport.selectEvidence("junction");select:#map-scale=50;settle;eval:document.querySelector("#transport-site-route").click();eval:window.advisorTransport.telemetry().firstSiteRouteStatus==="canonical walking graph preview ready"||Promise.reject(new Error("Real selected junction-to-site route unavailable"));settle;shot:junction-site-route;click:#transport-route-corridor;until:!document.querySelector("#transport-route-corridor").disabled;eval:document.querySelector("#transport-corridor-result .transport-route-verdict")?.textContent?.includes("character has not moved")||Promise.reject(new Error("Physical verdict falsely claims actor travel or is missing"));eval:document.querySelector("#transport-corridor-result .transport-route-verdict").scrollIntoView({block:"center",inline:"nearest"});until:(r=>r.top>=0&&r.bottom<=window.innerHeight-100)(document.querySelector("#transport-corridor-result .transport-route-verdict").getBoundingClientRect());shot:junction-site-physical-verdict;eval:window.advisorTransport.selectEvidence("bridge","ADVISOR-0126-ALDERWICK/macro-roads-v2/ROAD/J/0/11/1/1~J/0/11/1/3/BRIDGE/ADVISOR-0126-ALDERWICK-v5-DRAINAGE-0-69-MAIN-19");eval:window.advisorTransport.telemetry().selection?.code==="ADVISOR-0126-ALDERWICK/macro-roads-v2/ROAD/J/0/11/1/1~J/0/11/1/3/BRIDGE/ADVISOR-0126-ALDERWICK-v5-DRAINAGE-0-69-MAIN-19"||Promise.reject(new Error("Wrong canonical bridge evidence target"));click:#transport-bridge-closeup;settle;shot:owned-bridge-low-angle;click:#transport-bridge-clearview;settle;shot:owned-bridge-unobstructed;click:#transport-resume;eval:!document.querySelector("#transport-panel").hidden||Promise.reject(new Error("Inspector did not return after clear view"))'
          # Real first graph answers at all four required S005 scales; graph
          # timing is never physical passage or a rendered-pixel measurement.
          if [ "${{ matrix.backend }}" = "webgpu" ]; then
            # Selecting evidence explicitly focuses the camera at 1/100.
            # Select the canonical Y ONCE, then let each user-selected scale
            # persist through the actual first-answer click. Previously the
            # second selection reset all 1/20 and 1/250 samples to 1/100.
            STEPS="$STEPS;eval:window.advisorTransport.selectEvidence(\"junction\")"
            for SCALE in 20 50 100 250; do
              STEPS="$STEPS;select:#map-scale=$SCALE;until:window.advisorWorld?.state?.scaleLabel===\"1/$SCALE\";eval:document.querySelector(\"#transport-site-route\").click();eval:window.advisorTransport.telemetry().firstSiteRouteStatus===\"canonical walking graph preview ready\"||Promise.reject(new Error(\"No graph answer at $SCALE\"))"
            done
            STEPS="$STEPS;eval:Object.values(window.advisorTransport.telemetry().fourScaleSiteRouteTimings).every(v=>v.samples>0&&v.ready>0&&Number.isFinite(v.calculationP95Ms))||Promise.reject(new Error(\"First-answer scale unmeasured\"))"
          fi
          # WebGL2's remote-junction 1/50 warm-up fails to settle on both
          # Linux viewport sizes (0 captured PNGs). Capture the actual selected
          # bridge FIRST at Street scale for both; keep full junction→site
          # route scenes on native WebGPU and optional manual dispatch.
          # Never bypass screenshot_tool.py readiness/settled assertions.
          if [ "${{ github.event_name }}" = "push" ] && [ "${{ matrix.backend }}" = "webgl2" ]; then
            STEPS='eval:window.advisorTransport.selectEvidence("bridge","ADVISOR-0126-ALDERWICK/macro-roads-v2/ROAD/J/0/11/1/1~J/0/11/1/3/BRIDGE/ADVISOR-0126-ALDERWICK-v5-DRAINAGE-0-69-MAIN-19");eval:window.advisorTransport.telemetry().selection?.code==="ADVISOR-0126-ALDERWICK/macro-roads-v2/ROAD/J/0/11/1/1~J/0/11/1/3/BRIDGE/ADVISOR-0126-ALDERWICK-v5-DRAINAGE-0-69-MAIN-19"||Promise.reject(new Error("Wrong canonical bridge evidence target"));click:#transport-bridge-closeup;settle;shot:owned-bridge-low-angle;click:#transport-bridge-clearview;settle;shot:owned-bridge-unobstructed;click:#transport-resume;eval:!document.querySelector("#transport-panel").hidden||Promise.reject(new Error("Inspector did not return after clear view"))'
          fi
          if [ "${{ runner.os }}" = "macOS" ]; then
            python tools/screenshot_tool.py http://127.0.0.1:4174/ --headed --browser-channel chrome --out test-results/s005-${{ matrix.backend }}-${{ matrix.profile }} --name s005 --profile ${{ matrix.profile }} --renderer ${{ matrix.backend }} --fixed-time-ms "$FIXED_TIME_MS" --initial-ready-only --timeout 180 --steps "$STEPS"
          else
            xvfb-run -a -s '-screen 0 2560x2560x24' timeout --signal=TERM --kill-after=10s 840s python tools/screenshot_tool.py http://127.0.0.1:4174/ --headed --out test-results/s005-${{ matrix.backend }}-${{ matrix.profile }} --name s005 --profile ${{ matrix.profile }} --renderer ${{ matrix.backend }} --fixed-time-ms "$FIXED_TIME_MS" --initial-ready-only --timeout 180 --steps "$STEPS"
          fi
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: s005-transport-${{ matrix.backend }}-${{ matrix.profile }}
          path: test-results/s005-${{ matrix.backend }}-${{ matrix.profile }}/
          if-no-files-found: warn
~~~

## wp-validation.yml

~~~yaml
name: Validate work package
on:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  validate:
    runs-on: ubuntu-latest
    timeout-minutes: 60
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: timeout 12m npm run test:release
        if: github.event_name == 'pull_request'
      - run: npm test
        if: github.event_name == 'workflow_dispatch'
      - run: npm run build
        if: github.event_name == 'workflow_dispatch'
      - run: npx playwright install --with-deps chromium
        if: github.event_name == 'workflow_dispatch'
      - run: xvfb-run -a npm run test:webgpu
        if: github.event_name == 'workflow_dispatch'
      - run: xvfb-run -a npx playwright test --config tests/config/playwright.fallback.config.js
        if: github.event_name == 'workflow_dispatch'
      - run: xvfb-run -a npx playwright test --config tests/config/playwright.navigation.config.js
        if: github.event_name == 'workflow_dispatch'
      - name: Capture canonical inspector and WP evidence
        if: github.event_name == 'workflow_dispatch'
        run: |
          python -m pip install playwright==1.63.0
          npm run preview -- --port 4174 > /tmp/advisor-preview.log 2>&1 &
          PREVIEW_PID=$!
          trap 'kill $PREVIEW_PID 2>/dev/null || true' EXIT
          for i in $(seq 1 30); do
            if curl -fsS http://127.0.0.1:4174/ >/dev/null; then break; fi
            sleep 1
          done
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/canonical-inspector-webgl2 --scenario cell --profile desktop,phone --renderer webgl2 --timeout 180
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/canonical-inspector-webgpu --scenario cell --profile desktop,phone --renderer webgpu --timeout 180
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp10-wrap-webgl2 --name wrap --profile desktop,phone --renderer webgl2 --timeout 240 --steps "eval:window.advisorWorld.setHalfHeight(97);eval:window.advisorWorld.navigation.setFocus(Math.PI-0.003,0.12);check:#grid;settle;shot:east;eval:window.advisorWorld.navigation.setFocus(-Math.PI+0.003,0.12);settle;shot:west"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp10-north-webgl2 --name north --profile desktop,phone --renderer webgl2 --timeout 240 --steps "eval:window.advisorWorld.setHalfHeight(97);eval:window.advisorWorld.navigation.setFocus(0.55,Math.PI);check:#grid;settle;shot:pole"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp10-south-webgl2 --name south --profile desktop,phone --renderer webgl2 --timeout 240 --steps "eval:window.advisorWorld.setHalfHeight(97);eval:window.advisorWorld.navigation.setFocus(-0.8,-Math.PI);check:#grid;settle;shot:pole"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp10-wrap-webgpu --name wrap --profile desktop,phone --renderer webgpu --timeout 240 --steps "eval:window.advisorWorld.setHalfHeight(97);eval:window.advisorWorld.navigation.setFocus(Math.PI-0.003,0.12);check:#grid;settle;shot:east;eval:window.advisorWorld.navigation.setFocus(-Math.PI+0.003,0.12);settle;shot:west"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp10-north-webgpu --name north --profile desktop,phone --renderer webgpu --timeout 240 --steps "eval:window.advisorWorld.setHalfHeight(97);eval:window.advisorWorld.navigation.setFocus(0.55,Math.PI);check:#grid;settle;shot:pole"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp10-south-webgpu --name south --profile desktop,phone --renderer webgpu --timeout 240 --steps "eval:window.advisorWorld.setHalfHeight(97);eval:window.advisorWorld.navigation.setFocus(-0.8,-Math.PI);check:#grid;settle;shot:pole"
          TRAVEL_STEPS='click:#open-travel;visible:#travel-panel;visible:#travel-summary;shot:travel'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp12-travel-webgl2 --name travel --profile desktop,phone --renderer webgl2 --timeout 180 --steps "$TRAVEL_STEPS"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp12-travel-webgpu --name travel --profile desktop,phone --renderer webgpu --timeout 180 --steps "$TRAVEL_STEPS"
          MACRO_STEPS='click:#overview;settle;shot:realm-home;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.continents[1].canonicalPosition);settle;shot:realm-westreach;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.continents[2].canonicalPosition);settle;shot:realm-dawnlands;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="low-highlands"));eval:window.advisorWorld.setHalfHeight(3000);settle;shot:low-highlands-local;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="long-chain"));settle;shot:long-chain-local;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="dominant-spine"));settle;shot:dominant-spine-local;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="hooked-range"));settle;shot:hooked-range-local;eval:(m=>window.advisorWorld.navigation.setFocus(m.center.lon,m.center.lat))(window.advisorWorld.geography.mountainSystems.find(m=>m.kind==="volcano"));eval:window.advisorWorld.setHalfHeight(1400);settle;shot:volcano-local'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp13-macro-webgl2 --name macro --profile desktop,phone,phone-landscape --renderer webgl2 --timeout 360 --steps "$MACRO_STEPS"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp13-macro-webgpu --name macro --profile desktop,phone,phone-landscape --renderer webgpu --timeout 360 --steps "$MACRO_STEPS"
          BIOME_STEPS='eval:window.__climateTargets=Array.from({length:72},(_,y)=>Array.from({length:144},(_,x)=>({lon:(x*2.5-178.75)*Math.PI/180,lat:(y*2.5-88.75)*Math.PI/180}))).flat().concat(window.advisorWorld.geography.mountainSystems.flatMap(m=>[m.center,...m.path])).reduce((a,p)=>(c=>a[c.terrainClass]?a:Object.assign(a,{[c.terrainClass]:p}))(window.advisorWorld.planet.climateSampleAt(p)),{});click:#overview;eval:window.advisorWorld.navigation.setFocus(0,Math.PI/2);settle;shot:north-pole-realm;eval:window.advisorWorld.navigation.setFocus(0,-Math.PI/2);settle;shot:south-pole-realm;eval:window.advisorWorld.setHalfHeight(1800);eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__climateTargets.grassland);settle;shot:grassland;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__climateTargets.desert);settle;shot:desert;eval:window.advisorWorld.setHalfHeight(700);eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__climateTargets.beach);settle;shot:beach;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__climateTargets.cliff);settle;shot:cliff;eval:window.advisorWorld.setHalfHeight(300);eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__climateTargets["conifer-forest"]);settle;shot:conifer-forest-close;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__climateTargets["temperate-forest"]);settle;shot:temperate-forest-close;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__climateTargets["dry-woodland"]);settle;shot:dry-woodland-close;eval:window.advisorWorld.setHalfHeight(360);eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.__climateTargets["snowy-mountain"]);settle;shot:snowy-mountain;eval:window.advisorWorld.setHalfHeight(400);eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))((window.__climateTargets["polar-ice"]||window.__climateTargets.tundra||window.__climateTargets["sea-ice"]));settle;shot:frozen-local'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp14-biomes-webgl2 --name biomes --profile desktop,phone --renderer webgl2 --timeout 240 --steps "$BIOME_STEPS"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp14-biomes-webgpu --name biomes --profile desktop,phone --renderer webgpu --timeout 240 --steps "$BIOME_STEPS"
          POLITICAL_STEPS='eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.countries.find(c=>c.continent===0).canonicalPosition);eval:window.advisorWorld.setHalfHeight(6000);settle;shot:country-border;eval:window.advisorWorld.setHalfHeight(3000);settle;shot:mixed-labels;eval:(p=>window.advisorWorld.navigation.setFocus(p.lon,p.lat))(window.advisorWorld.geography.countries.find(c=>c.continent===1).canonicalPosition);settle;shot:second-continent-labels'
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp17-political-webgl2 --name political --profile desktop,phone,phone-landscape --renderer webgl2 --timeout 300 --steps "$POLITICAL_STEPS"
          python tools/screenshot_tool.py http://127.0.0.1:4174/ --out test-results/wp17-political-webgpu --name political --profile desktop,phone,phone-landscape --renderer webgpu --timeout 300 --steps "$POLITICAL_STEPS"
      - uses: actions/upload-artifact@v4
        if: github.event_name == 'workflow_dispatch' && always()
        with:
          name: wp-validation-evidence
          path: test-results/
~~~

## zoom-validation.yml

~~~yaml
name: Validate continuous surface zoom
on:
  workflow_dispatch:
  pull_request:
    types: [opened, synchronize, reopened, closed]
    paths:
      - 'src/continuity*.ts'
      - 'src/final-surface.ts'
      - 'src/globe*.ts'
      - 'src/grass-preview-driver.ts'
      - 'src/ground-billboard-driver.ts'
      - 'tests/grass-*.test.ts'
      - 'tests/ground-billboard.test.ts'
      - 'tests/billboard-edge-guard.test.ts'
      - 'tests/fixtures/grass-release/browser.mjs'
      - 'tools/classify-zoom-scope.mjs'
      - 'tests/zoom-scope-routing.test.mjs'
      - 'src/geometry*.ts'
      - 'src/handoff.ts'
      - 'src/main.ts'
      - 'src/natural-surface-mesh.ts'
      - 'src/navigation.ts'
      - 'src/planet.ts'
      - 'src/render-frame.ts'
      - 'src/renderer*.ts'
      - 'src/streaming*.ts'
      - 'src/surface*.ts'
      - 'src/tile-worker.ts'
      - 'src/world*.ts'
      - 'tests/*zoom*'
      - 'tests/*surface*'
      - 'tests/browser/zoom.spec.js'
      - 'tests/webgpu/zoom.spec.js'
      - 'tools/verify-zoom-images.py'
      - '.github/workflows/zoom-validation.yml'
permissions:
  contents: read
concurrency:
  # A PR merge emits 'closed'; it must not cancel that PR's active zoom
  # screenshot/test job before original evidence is uploaded. New commits still
  # replace older active runs, so no duplicate suites are scheduled.
  group: zoom-validation-${{ github.event.pull_request.number || github.ref }}-${{ github.event.action == 'closed' && 'closed' || 'active' }}
  cancel-in-progress: true
jobs:
  verification-scope:
    if: github.event.action != 'closed'
    runs-on: ubuntu-latest
    timeout-minutes: 5
    outputs:
      scope: ${{ steps.scope.outputs.scope }}
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - name: Route exact PR changes, default to full verification
        id: scope
        env:
          BASE_SHA: ${{ github.event.pull_request.base.sha }}
          HEAD_SHA: ${{ github.event.pull_request.head.sha }}
        run: |
          node tools/classify-zoom-scope.mjs
          node --test tests/zoom-scope-routing.test.mjs
  grass-focused:
    needs: verification-scope
    if: needs.verification-scope.outputs.scope == 'grass'
    runs-on: ubuntu-latest
    timeout-minutes: 8
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: node --experimental-strip-types --test tests/grass-default-sector.test.ts tests/grass-distance-density.test.ts tests/grass-preview-angles.test.ts tests/grass-preview-density.test.ts tests/grass-preview-slots.test.ts tests/ground-billboard.test.ts tests/billboard-edge-guard.test.ts
  full-unit-diagnostics:
    if: github.event_name == 'workflow_dispatch'
    runs-on: ubuntu-latest
    timeout-minutes: 55
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: timeout --signal=TERM --kill-after=30s 45m npm test
  zoom:
    needs: verification-scope
    if: always() && !cancelled() && github.event.action != 'closed' && (needs.verification-scope.result != 'success' || (needs.verification-scope.outputs.scope != 'grass' && needs.verification-scope.outputs.scope != 'policy'))
    strategy:
      fail-fast: false
      matrix:
        backend: [webgpu, webgl2]
    runs-on: ubuntu-latest
    timeout-minutes: 95
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - name: Bounded PR release invariants
        if: github.event_name == 'pull_request' && matrix.backend == 'webgpu'
        run: timeout --signal=TERM --kill-after=30s 12m npm run test:release
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: python -m pip install pillow numpy playwright==1.63.0
      - name: WebGPU browser suite
        if: matrix.backend == 'webgpu'
        run: timeout --signal=TERM --kill-after=30s 66m xvfb-run -a npx playwright test --config tests/config/playwright.webgpu.config.js zoom.spec.js
      - name: WebGL2 browser suite
        if: matrix.backend == 'webgl2'
        run: timeout --signal=TERM --kill-after=30s 66m xvfb-run -a npx playwright test --config tests/config/playwright.fallback.config.js zoom.spec.js
      - name: Perceptual palette and block boundary gate
        run: |
          python tools/verify-zoom-images.py --self-test
          python tools/verify-zoom-images.py test-results/zoom-${{ matrix.backend }}/pairs.json
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: zoom-evidence-${{ matrix.backend }}
          path: test-results/
  country-captures:
    # Both exact orientations remain mandatory for both renderers. Isolate
    # cold starts and compositor readback in independent bounded runner jobs.
    needs: verification-scope
    if: always() && !cancelled() && github.event.action != 'closed' && (needs.verification-scope.result != 'success' || (needs.verification-scope.outputs.scope != 'grass' && needs.verification-scope.outputs.scope != 'policy'))
    strategy:
      fail-fast: false
      matrix:
        backend: [webgpu, webgl2]
        profile: [fullhd-landscape, fullhd-portrait]
    runs-on: ubuntu-latest
    timeout-minutes: 22
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: python -m pip install pillow numpy playwright==1.63.0
      - name: Named owner Country regression captures
        run: |
          mkdir -p test-results
          PREVIEW_URL=http://127.0.0.1:4174/
          PREVIEW_LOG=test-results/zoom-country-preview-${{ matrix.backend }}.log
          FORCE_COLOR=0 NO_COLOR=1 node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4174 --strictPort > "$PREVIEW_LOG" 2>&1 &
          PREVIEW_PID=$!
          trap 'kill "$PREVIEW_PID" 2>/dev/null || true; wait "$PREVIEW_PID" 2>/dev/null || true' EXIT
          ready=false
          deadline=$((SECONDS + 29))
          while (( SECONDS < deadline )) && kill -0 "$PREVIEW_PID" 2>/dev/null; do
            # Require our server's startup banner as well as an HTTP response.
            # A different process occupying the strict port must not pass.
            if grep -Fq "$PREVIEW_URL" "$PREVIEW_LOG" &&
                curl --noproxy '*' --fail --silent --max-time 1 "$PREVIEW_URL" >/dev/null &&
                kill -0 "$PREVIEW_PID" 2>/dev/null; then
              ready=true
              break
            fi
            sleep 0.2
          done
          if [[ $ready != true ]]; then
            echo "::error::Country zoom preview exited or did not become ready within 30 seconds."
            cat "$PREVIEW_LOG"
            exit 1
          fi
          COUNTRY_ARGS=()
          if [[ "${{ matrix.backend }}" == webgpu ]]; then
            COUNTRY_ARGS+=(--country-webgpu)
          fi
          OUT=test-results/zoom-country-${{ matrix.backend }}-${{ matrix.profile }}
          # The landscape WebGL2 headless readback stalled with and without DISPLAY.
          # Use the existing headed Mesa/OpenGL compositor only for that cell.
          if [[ "${{ matrix.backend }}" == webgl2 && "${{ matrix.profile }}" == fullhd-landscape ]]; then
            COUNTRY_ARGS+=(--headed)
          fi
          timeout --signal=TERM --kill-after=30s 12m xvfb-run -a python tools/screenshot_tool.py "$PREVIEW_URL" --out "$OUT" --scenario zoom-country --profile "${{ matrix.profile }}" --renderer "${{ matrix.backend }}" --timeout 240 "${COUNTRY_ARGS[@]}"
          python - "$OUT" "${{ matrix.backend }}" "${{ matrix.profile }}" <<'PY_CAPTURE'
          import json, sys
          from pathlib import Path
          from PIL import Image

          out, backend, profile = sys.argv[1:]
          root = Path(out)
          frames = json.loads((root / "capture.json").read_text())
          size = (1920, 1080) if profile == "fullhd-landscape" else (1080, 1920)
          phases = ("before", "middle", "after", "handoff", "globe")
          expected = [f"zoom-country-{profile}-{phase}.png" for phase in phases]
          assert [frame.get("file") for frame in frames] == expected, "missing or unexpected Country phase"
          for frame in frames:
              name = frame["file"]
              assert frame["scenario"] == "zoom-country" and frame["profile"] == profile, name
              assert frame["backend"] == frame["requestedRenderer"] == backend and not frame["webgpuFellBack"], name
              assert frame["ready"] and frame["settled"] and frame["pending"] == 0, name
              assert not frame["error"] and not frame["pageErrors"] and not frame["consoleErrors"], name
              with Image.open(root / name) as png:
                  assert png.format == "PNG" and png.size == size, name
                  png.verify()
          PY_CAPTURE
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: zoom-country-evidence-${{ matrix.backend }}-${{ matrix.profile }}
          path: test-results/
~~~
