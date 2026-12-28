# WP-S007-002-011 - Hosted WebGL2 and EVPC-native WebGPU (#1452)

Owner decision, updated 28 Dec 2026 10:30 TRT: WebGL2 is the primary browser release acceptance renderer. GitHub-hosted browser jobs use only actual WebGL2. Keep source/unit/release invariants, builds, applicable hosted WebGL2 scenes, profiles, readiness, errors, physical/visual gates and existing trigger/timeout scope. Do not substitute a source check for an actual browser check. WebGPU is optional compatibility only on the user's EVPC; nonblocking for otherwise accepted WebGL2 releases. Report EVPC failures, fallback, or untested/deferred explicitly. No WebGPU on Cloud PC, sgserver or GitHub-hosted runner. No self-hosted runner, secrets, branch rules, deployment bypass or policy change. Protected #550 block remains byte-identical.

## Hosted retained acceptance

- Pages manual: fallback/navigation Playwright suites; handoff, canonical inspector, ENU rebase, travel, routes, macro and final-surface captures with unchanged profiles/steps/time limits. #550 separate unchanged.
- WP validation: fallback/navigation suites; inspector, wrap, north/south poles, travel, macro, biome, political captures.
- WP15 hydrology: fallback/navigation suites, image validator including self-test and real WebGL2 pairs, hydrology capture.
- S004 settlement: all original three profiles and five actual geography views, native source tests unchanged. Critical-site workflow retains existing complete hosted WebGL2 site suite, full landscape/portrait captures and telemetry. Cross-renderer parity retained locally, never replaced by false WebGL2-to-WebGL2 comparison.
- S005 real journey: actual original actor/campaign witness and outbound/return route/bridge/site/home/refusal screenshots in both full-HD orientations. Native source generation and validators retained.
- S005 transport: original push bridge-only WebGL2 capture preserved (prior full route still manual); full manual dispatch retains real junction-to-site verdict, bridge views and original four-scale graph-answer assertions (20, 50, 100, 250). No physical-travel claim from graph timing.
- S006 residents: both full-HD orientations, original real browser inspector details and selected owned-door receipt; landscape night-watch actual opaque-wall click rejection. PR/source diagnostics and Linux/Xvfb WebGL2 path unchanged.
- S008: both full-HD orientations, original seven responsive viewports and canonical focus-return test retained.
- Orientation: focused unit invariants, optional full source/build, hosted original orientation/render-frame and pointer/touch/keyboard suites.
- Zoom: original WebGL2 continuous zoom full suite (66-minute shell cap), image validator; both Country orientations and five real PNGs, exact renderer/no fallback, ready/settled/no pending/no errors and image dimensions. Bounded PR release invariants previously attached to WebGPU cell now run in the sole hosted WebGL2 cell (same 12-minute cap). Scope classifier unchanged.
- Mobile landscape lens and Millwell crate already require actual WebGL2; untouched, as is source-only S005 route diagnostics.

The fallback renderer suite intentionally simulates missing/blocked/device-failure/late-failure WebGPU startup to verify real WebGL2 recovery; this is not native WebGPU rendering or compatibility acceptance. Trigger path references to tests/webgpu remain so test-source edits trigger applicable hosted checks.

## Optional EVPC compatibility: original exact procedure

Complete original immutable executable definitions (all long STEPS expressions, fixed ticks, profiles, actual receipts and PNG validators) pinned to main 775770744e0a86d5c406e3789534739023f7c954: see [exact original blocks](EVPC_WEBGPU_ORIGINAL_1452.md). No original browser tests or screenshot/zoom validators altered. Do not execute archived Linux SwiftShader/Xvfb commands as a substitute for hardware acceptance.

On EVPC use a clean checkout of exact candidate/public merge SHA/tree, record both, build revision normally once (no proof bypass), and record exact content hashes and preview address. Fresh standalone preview loopback port 4174 for screenshot captures (Playwright suites own port 4173), unchanged SEED/clock/profile controls and native Chrome channel. Existing screenshot_tool.py flag --browser-channel chrome selects installed native channel and removes bundled SwiftShader/Vulkan flags. Retain --headed where originally used, original steps/profiles/timeouts; translate Bash variables/quoting into PowerShell and bound owned process using original overall cap. Record actual GPU adapter/device (Chrome GPU information and adapter info/fallback flag), actual game backend, actual PNGs, page/console error records, exact revision and validator output. Software adapter, fallback, genuine failure or unproven hardware identity must not be called native PASS. Use owner's compatibility priority and existing serial EVPC queue.

Original Playwright config tests/config/playwright.webgpu.config.js forces SwiftShader on bundled Chromium. Keep it and all tests unchanged; do not claim hardware evidence from that launch. For an optional native Playwright run, create an untracked local config inside tests/config named playwright.evpc.local.config.js with these exact lines. Preserve original testDir/outputDir/timeout, test files and webServer, replace launch provider only. Do not commit machine-specific file:

~~~js
import { defineConfig } from "@playwright/test";
import original from "./playwright.webgpu.config.js";
export default defineConfig({ ...original, use: { ...original.use, channel: "chrome", launchOptions: { ...original.use.launchOptions, args: ["--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"] } } });
~~~

Run npx playwright test --config tests/config/playwright.evpc.local.config.js for original full suite; append original file selectors for orientation/render-frame, site and zoom. Preserve 5-minute orientation and 66-minute zoom shell caps with EVPC process supervisor. Native suite optional compatibility only.

Manual site compatibility parity: save matching-revision hosted WebGL2 wp-s004-site-parity.json under parity/webgl2 and actual EVPC native WebGPU JSON under parity/webgpu. First verify exact source and renderer receipts; then python tools/compare-site-renderer-parity.py from repo root. Original comparator byte-identical (except extraction indentation), including exact fields/types/topology and 1e-9 metre prepared height allowance. Missing artifact/revision mismatch means untested parity. Never compare WebGL2 to itself.

For Country and continuous zoom, keep both profiles and all five exact PNGs (before, middle, after, handoff, globe), existing capture metadata and PNG validator. Zoom imagery: preserve python tools/verify-zoom-images.py --self-test and python tools/verify-zoom-images.py test-results/zoom-webgpu/pairs.json on actual native EVPC output. Capture tools unchanged; original full steps in companion archive.

## Publication

Static YAML verification is not runtime PASS. Record applicable actual hosted WebGL2 results on same candidate before release, plus actual ordinary WebGL2 public verification. WebGPU compatibility is optional; if tested record true PASS/FAIL with version. If EVPC unavailable, mark deferred/not tested. Independent eligible WebGL2 release work continues.
