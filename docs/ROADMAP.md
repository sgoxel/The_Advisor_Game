# The Advisor Game — ROADMAP

## Fundamental Planning Rules — Exception to Roadmap Minimalism

These rules are the explicit exception to the compact ROADMAP format below and must remain at the top of this file.

1. **GENERAL → SPECIFIC ARCHITECTURE FIRST.** Every new system, Stage, or material redesign must be planned from general foundations toward specific implementation. Planning order is: authoritative world/domain model → root invariants and contracts → shared system architecture → subsystem implementation → presentation/integration → performance optimization and polish. Do not begin by patching narrow symptoms while a broader unresolved architectural cause can produce them. Before implementation WPs are planned, identify the system's root invariants, ownership boundaries, canonical identities/data flow, and deterministic behavior. If a narrow WP reveals a broader architectural cause, feed that finding back into ROADMAP planning before creating further narrower implementation WPs. This is a planning-order rule, not an Issue dependency: WPs must be independently actionable and can be delivered as successive safe increments while their full acceptance remains open.
2. **REFERENCE ANALYSIS MUST BE THE FIRST WP FOR A SYSTEM.** Whenever ROADMAP introduces a new system or materially redesigns an existing system, the first WP for that system must be a dedicated research/analysis WP. It must use current internet research to examine the best-known and most relevant proven examples available—such as leading games, engines, platforms, standards, production systems, technical documentation, or academic/industry references as appropriate. The analysis must identify the examples' general architecture, invariants, proven patterns, tradeoffs, failure modes, performance implications, and lessons applicable to The Advisor Game under `docs/README.md`. It must not blindly copy proprietary implementations. Subsequent implementation WPs for that system must be created or revised from the documented analysis conclusions rather than from unverified assumptions or isolated symptoms.
3. **UI/UX/VISUAL-FIRST IMPLEMENTATION.** After the required reference analysis and root architecture/invariants are defined, implementation for every Stage or major system must first establish the intended player-facing UI, UX flow and visible presentation before deeper feature coding. The visible surface must make the Stage understandable and testable early, while remaining consistent with `docs/README.md`, deterministic world authority and performance budgets. Use WebGPU 3D Visuals whenever possible.

4. **CONTINUOUS INCREMENTAL DELIVERY AND ISSUE REASSESSMENT.** Develop and deploy the smallest safe, useful increment even when a WP remains unfinished. Persistently unresolved failures are living work, not a reason to stop at an arbitrary number of attempts, corrections, reviews, or runs. Re-evaluate each active blocker against the latest source and accepted evidence; record its observed failure, canonical cause or uncertainty, next smallest implementation/test action, acceptance proof, ownership and current status in the existing Issue. After a partial delivery, resume from the next actionable blocker rather than repeating diagnostics already answered. Regularly revisit older open Issues and newly recurring faults; update, de-duplicate and prioritize their concrete next actions without silently closing or claiming them. A separate Agent may own its own independent WP; one Agent retains one active incomplete WP unless the owner explicitly reassigns it. **CONTINUOUS EXECUTION / NO ARBITRARY STOP.** An unresolved test, missing optional asset, unverified visual result or partial deployment is a state to record, not an automatic reason to stop implementing safe work in the assigned WP. Do not invent a global limit on iterations, corrections, commits, PRs or development runs; bound individual operations and reuse already-running checks rather than duplicating them. Recheck the latest source and exact main/deployed SHA before retrying an old diagnosis. After any failed or pending gate, continue the next safe independent in-scope correction or focused evidence action without weakening the gate or abandoning WP ownership. If no safe step exists, name the missing fact/asset and the specific action that becomes executable when it is available. **ACTIONABLE CHECKPOINT CONTRACT.** At each run and whenever new evidence changes the diagnosis, leave every revisited unresolved Issue with one immediately executable next action: the current observed failure and exact-source evidence; root cause or bounded uncertainty; the smallest safe code, test or measurement step; a concrete acceptance check/artifact; owner and DEPLOYED / ACCEPTANCE PENDING / COMPLETED truth. Mark unknowns UNKNOWN, not BLOCKED or PASS. After each partial deployment, reassess the remaining failures and choose the next useful increment instead of recycling stale diagnostics or exhausting a made-up correction budget. Do not hold safe independent progress hostage to optional checks or unrelated open Issues; keep each individual job, test, retry and resource budget bounded.  Individual tests, CI attempts and resource use remain bounded, but there is no global correction-cycle ceiling. Keep release invariants, SEED/Simulation truth, required visual evidence and honest DEPLOYED / ACCEPTANCE PENDING / COMPLETED states; never weaken a failed gate to force completion.

## Roadmap Rule

Apart from the Fundamental Planning Rules above, keep only Stage headings and WP code/title/status lines here. WP details, evidence and implementation notes belong in the corresponding GitHub Issue. WP codes are stable identifiers even when an item is listed under a different Stage.

## STAGE S001 — Seeded 3D World Foundation

- WP-S001-001-001 — Seeded 3D world atlas, lazy simulation and fantasy clock ([#1](https://github.com/sgoxel/The_Advisor_Game/issues/1))
- WP-S001-002-001 — Explicit WebGPU renderer and real-backend validation ([#2](https://github.com/sgoxel/The_Advisor_Game/issues/2))
- WP-S001-003-001 — Default Chrome rendering with WebGPU preference and WebGL2 fallback ([#3](https://github.com/sgoxel/The_Advisor_Game/issues/3))

## STAGE S002 — Canonical Planet & Macro-World Foundation

- WP-S002-001-001 — Reference analysis and root contracts for canonical planet scale, pure-zoom UX, wrapped coordinates and performance budgets ([#4](https://github.com/sgoxel/The_Advisor_Game/issues/4))
- WP-S002-002-001 — Globe Realm view: the Realm level rendered as a sphere ([#5](https://github.com/sgoxel/The_Advisor_Game/issues/5))
- WP-S002-002-002 — Latency-bounded focus-preserving pure-zoom globe↔local handoff with destination-ready LOD and zero blank frames ([#6](https://github.com/sgoxel/The_Advisor_Game/issues/6))
- WP-S002-002-002 — Rotate the NASA star backdrop with the Globe ([#1087](https://github.com/sgoxel/The_Advisor_Game/issues/1087))
- WP-S002-002-003 — Responsive globe/local navigation HUD and Realm framing: truthful scale/ruler, wrap-safe input, labels and seven-viewport UX ([#7](https://github.com/sgoxel/The_Advisor_Game/issues/7))
- WP-S002-002-004 — Pure-zoom orientation regression: consistent ENU/globe axes, drag/picking continuity and deployed evidence ([#56](https://github.com/sgoxel/The_Advisor_Game/issues/56))
- WP-S002-003-001 — Canonical spherical coordinate and identity authority: remove legacy planar world truth with wrap/pole-safe reversible mapping ([#8](https://github.com/sgoxel/The_Advisor_Game/issues/8))
- WP-S002-003-002 — Precision-safe ENU local rendering: camera-relative patches, canonical picking/labels/shadows and deterministic rebasing ([#9](https://github.com/sgoxel/The_Advisor_Game/issues/9))
- WP-S002-003-003 — Canonical wrap/pole streaming: stable IDs, no-blank coverage, device/byte budgets and eviction-safe caches ([#10](https://github.com/sgoxel/The_Advisor_Game/issues/10))
- WP-S002-004-001 — Reference analysis/contracts for natural-world authority, readable 3D settlement/living-world UX and mobile performance ([#11](https://github.com/sgoxel/The_Advisor_Game/issues/11))
- WP-S002-004-002 — Canonical planet-scale/travel migration UX: physical metres, route-derived time, truthful ruler/copy and legacy cleanup ([#12](https://github.com/sgoxel/The_Advisor_Game/issues/12))
- WP-S002-004-003 — Realm macro-geography visual/performance foundation: seeded continents/islands, distinct mountain/volcanic systems and cross-LOD silhouettes ([#13](https://github.com/sgoxel/The_Advisor_Game/issues/13))
- WP-S002-004-004 — Canonical biome/material readability: diverse climates/terrain, non-color-only semantic cues, cross-LOD identity and mobile/backend parity ([#14](https://github.com/sgoxel/The_Advisor_Game/issues/14))
- WP-S002-004-006 — Vegetation/ground-detail presentation: biome-specific deterministic scatter, instanced/reused assets, stable ownership and mobile budgets ([#16](https://github.com/sgoxel/The_Advisor_Game/issues/16))
- WP-S002-004-007 — Political atlas + settlement-siting completion: preserve full-continent partition/variable registries, canonical-hydrology/final-surface envelopes, connected access, borders and bounded 1/1000 labels ([#17](https://github.com/sgoxel/The_Advisor_Game/issues/17))
- WP-S002-004-008 — Shortest-legal-walk routing/travel UX: all-pair ≥60-minute proof, final-surface routing, bounded search/cache and truthful route preview ([#18](https://github.com/sgoxel/The_Advisor_Game/issues/18))
- WP-S002-004-010 — Continuous-zoom visual identity: canonical material/albedo parity, smooth LOD/handoff blending and no tile/palette pop across backends ([#20](https://github.com/sgoxel/The_Advisor_Game/issues/20))

## STAGE S003 — Physical Terrain, Hydrology & Surface Authority

- WP-S003-001-001 — Unified final-surface authority: deterministic priority 0–9 composition and one render/collision/material/vegetation/hydrology/traversal truth ([#23](https://github.com/sgoxel/The_Advisor_Game/issues/23))
- WP-S003-002-001 — Invisible-world continuity/performance: SEED-defined shared-boundary recipes, bounded on-demand queries, eviction-safe reconstruction, remote-route truth and streaming-independent identity ([#49](https://github.com/sgoxel/The_Advisor_Game/issues/49))
- WP-S003-003-001 — README-compatible natural terrain/hydrology + player readability/performance: canonical drainage/walkability, smooth coasts/relief, bounded mobile generation and renderer parity ([#15](https://github.com/sgoxel/The_Advisor_Game/issues/15))
- WP-S003-004-001 — Hero/Close physical 3D: first-hit cliffs, canonical mesh/feet parity, legal graded street→owned door — 2026-11-06: rock contour shader fix + portrait inspector gutter + Close-stop cliff capture shipped; relief-view Close camera dips under terrain (open); 2026-11-20: map-control tooltip clipping fixed (deployed), Close relief strata-through-plateau overlap reproduced (open); 2026-11-21: camera-under-terrain cause ruled out (eye ~1.5 km above focus, terrain max 356 m); cell-stepped rock colour boundary FIXED (ridge pathPosition relief seam + riverbank tint edge; relief context 8/10); 2026-11-21: Close view flat-shaded triangle X pattern below the bank (7/10, open); 2026-11-21: Close bottom skirt band/X fixed (camera-side relief tile reach), phone UI overlaps + tile seams open
- WP-S003-004-002 — Keep one hillside visibly three-dimensional at close zoom ([#866](https://github.com/sgoxel/The_Advisor_Game/issues/866))
- WP-S003-004-003 — Block walking through a steep cliff face ([#865](https://github.com/sgoxel/The_Advisor_Game/issues/865))


**2 January 2027 — Owner-approved measurable terrain improvements.** [Quantitative terrain plan](WORLD_TERRAIN_IMPROVEMENT_PLAN.md). Shared canonical SEED elevation / water / slope / renderer / collision authority; no second terrain engine. Owner 17:54: continuous terrain profile derives from SEED and canonical position everywhere; regional profile parameters yield natural landform transitions, not fixed special areas or per-location patches. Test locks are evidence only.
- [WP-S003-004-004 — Real terrain comparison and finite final grounded FPS acceptance](https://github.com/sgoxel/The_Advisor_Game/issues/1163): 12 locked witnesses, 3 SEEDs, 50/250/1000m terrain metrics and each actual matched view >8/10.
- [WP-S003-004-005 — Terrain-shaped dry valleys](https://github.com/sgoxel/The_Advisor_Game/issues/1498): 4 locked transects, ≥50% p95 artificial excess dry-grade reduction, 3 real scenes.
- [WP-S003-004-006 — Connected ridges, peak, hills and cliffs](https://github.com/sgoxel/The_Advisor_Game/issues/1499): 9 locked mountain/hill/plain windows, terrain-class metrics, six >8/10 actual views, native cliff proof.
- [WP-S003-004-007 — Variable genuine coastal profiles](https://github.com/sgoxel/The_Advisor_Game/issues/1501): 6 transects; ≥25% compatible-profile median transition-width difference; two real coastline scenes.
- [WP-S003-003-002 — Prospective terrain-derived drainage](https://github.com/sgoxel/The_Advisor_Game/issues/1500): 9 basin networks, zero cycles/uphill unresolved breaks, ≥95% source low-cell conformity, 3 native scenes, deterministic cache.
- Coordinate existing city terrain/road WPs #1486/#1487; no duplicate city or water-pigment tasks, #550 untouched. No high-fidelity erosion, no global dense live simulation, no existing saves overwritten. Each issue finite fixed evidence set, no speculative scope creep.

## STAGE S004 — Settlement Layout, Buildings & World Sites

**Owner-approved city generator plan (2 January 2027):** [Hane bazlı, SEED ile çeşitlenen şehir üretimi](SETTLEMENT_HOUSEHOLD_CITY_GENERATOR_PLAN.md). One generator: six settlement scales, three morphology and three independent theme parameters, provisional demand first / actual native households and worker assignments afterward. All settlement levels have functional appropriate perimeter walls/gates (log, timber, timber-stone, stone/towers where authored); agriculture/gardens/pasture inside the outer boundary. Five finite work packages below and their S006/S009 integrations.

- WP-S004-001-001 — Deterministic settlement distribution & morphology: viable-area density, readable functional villages/cities, legal access and bounded mobile rendering ([#19](https://github.com/sgoxel/The_Advisor_Game/issues/19))
- WP-S004-001-002 — Check where inland settlements are built and how they connect ([#91](https://github.com/sgoxel/The_Advisor_Game/issues/91))
- WP-S004-001-004 — Align visible building doors with their approach paths ([#990](https://github.com/sgoxel/The_Advisor_Game/issues/990))
- WP-S004-001-005 — Close visible gaps between doors and their wall frames ([#991](https://github.com/sgoxel/The_Advisor_Game/issues/991))
- WP-S004-001-006 — Join settlement walls to open double gates ([#996](https://github.com/sgoxel/The_Advisor_Game/issues/996))
- WP-S004-001-014 — Validate road-aligned residential parcels before assigning SEED households ([#1482](https://github.com/sgoxel/The_Advisor_Game/issues/1482))
- WP-S004-001-015 — Admit city street branches and keep sites against actual SEED topography ([#1486](https://github.com/sgoxel/The_Advisor_Game/issues/1486))
  - Actual intercity approaches continue as width/grade-compatible main streets, not paths; no forced antipodal gates. Terrain-first connected developable land, natural slopes, cliffs and local level house pads; no blanket leveling. Existing saved geometry unchanged. Shared source/render/collision relief diagnosis [#1163](https://github.com/sgoxel/The_Advisor_Game/issues/1163).
- WP-S004-001-016 — Resolve public venues from admitted native plots before assigning activities ([#1484](https://github.com/sgoxel/The_Advisor_Game/issues/1484))

#### [WP-S004-001-017 — Scale verified public facilities and occupations to bounded settlement demand](https://github.com/sgoxel/The_Advisor_Game/issues/1485)
- Owner 2 January: each occupied household requires at least one working adult; actual job/site shortages are explicit. Include supported city guard/garrison and administrative/civic roles within household population. Planning sequence: forecast target households, logical population and workforce before geometry (capital reference H=1000, P~2000, W~1200, >=H; provisional role profile 40/20/12/10/7/6/3/2 agriculture/craft/trade/infrastructure/hospitality/guard/admin/healer+faith, varies by SEED and settlement). Forecast is not NPC creation. Size and count of commercial and public venues scale from actual admitted household population and required simultaneous worker+visitor peak; minimum usable volume/access capacity preserved with SEED shape variation. Then reconcile actual native homes/venues and assign actual NPC members afterward. Reuse actual admitted capacity and exact role assignments; distribute market, water and civic functions by useful walking access. No fake capacity or continuous economy simulation.

#### [WP-S004-001-018 — Give neighborhoods deterministic civic/trade/residential character within certified parcels](https://github.com/sgoxel/The_Advisor_Game/issues/1487)
- Owner 2 January: one generator selects from three compatible forms (central market+organic neighborhoods, terrain/road spine, connected multi-centers) based on exact SEED, location/topography/hydrology/road links and settlement scale. Independently choose a supported primary civic/economic theme: fictional defense/guard-garrison administration, trade or agriculture. Theme drives role/land-use/appearance preferences, not actual assignments or fabricated resources. Organic street hierarchy, connected neighborhoods, varied supported house volumes and mixed civic/trade/work/residential function. Scale home and city footprint/room capacity to actual demand; allow SEED shape variety preserving minimum usable volume and actual room/access capacity, larger lawful variants permitted. No arbitrary geometric scaling or fixed growth ratio. Reserve provisional district/work/public areas from forecast job/visitor needs before allocating homes; scale distributed local squares/parks/gardens, service and trade area and count from actual people, jobs and verified visitor capacity. Production fields, vegetable gardens and pasture between built-up core and actual outer wall, internally accessible without an outside gate crossing. Preserve existing legal geometry and saves; actual source/native proof and finite tests.
- WP-S004-002-001 — Critical-site UX: readable 3D access, collision-safe labels & dual-backend parity ([#24](https://github.com/sgoxel/The_Advisor_Game/issues/24))

#### [WP-S004-002-002 — Keep a focused critical-site marker visible at 360 × 800](https://github.com/sgoxel/The_Advisor_Game/issues/1058)

## STAGE S005 — Transport Networks & Physical Traversal

### Streets, bridges & building access

- WP-S005-001-001 — Lawful SEED multi-road travel: grade-safe bridges, actual resident arrival & honest route preview ([#25](https://github.com/sgoxel/The_Advisor_Game/issues/25))
#### [WP-S005-002-003 — Give the existing bridge deck visible side depth](https://github.com/sgoxel/The_Advisor_Game/issues/1011)

#### [WP-S005-002-005 - Restore solid bridge deck thickness from normal entrance views](https://github.com/sgoxel/The_Advisor_Game/issues/1322)

- WP-S005-002-001 — Join both bridge ends to dry land without a gap ([#546](https://github.com/sgoxel/The_Advisor_Game/issues/546))
- WP-S005-002-002 — Merge nearly parallel approaches in the intercity road network ([#899](https://github.com/sgoxel/The_Advisor_Game/issues/899))
- WP-S010-004-002 — Keep the path from the street to the home usable ([#356](https://github.com/sgoxel/The_Advisor_Game/issues/356))

## STAGE S006 — Resident Simulation & Settlement Routines

### Resident schedules & behavior

- WP-S006-001-001 — Same resident's legal home→gate→bridge→work→home journey, real picking & dual-backend proof ([#22](https://github.com/sgoxel/The_Advisor_Game/issues/22))
- WP-S006-002-001 — Same-world interior research: legal entry, persistence & responsive UX ([#83](https://github.com/sgoxel/The_Advisor_Game/issues/83))
- WP-S006-003-001 — Stop residents from idling on their home doorway after arriving ([#920](https://github.com/sgoxel/The_Advisor_Game/issues/920))
- WP-S010-004-001 — Show residents working only when they are actually at work ([#355](https://github.com/sgoxel/The_Advisor_Game/issues/355))
- WP-S010-004-004 — Reroute a resident around a new obstacle without teleporting ([#679](https://github.com/sgoxel/The_Advisor_Game/issues/679))
- WP-S006-004-001 — Deliver legal water to livestock troughs ([#929](https://github.com/sgoxel/The_Advisor_Game/issues/929))

### Focus-area movement timing (people and animals)

- WP-S006-005-001 — Define shared focus-area movement timing for people and animals ([#942](https://github.com/sgoxel/The_Advisor_Game/issues/942)) · [Movement contract and Kerran handoff test](FOCUS_MOVEMENT.md)
- WP-S006-005-002 — Walk at real pace inside the player’s buffered focus area ([#941](https://github.com/sgoxel/The_Advisor_Game/issues/941))
- WP-S006-005-003 — Move animals at natural speeds within the player’s buffered focus area ([#943](https://github.com/sgoxel/The_Advisor_Game/issues/943))

### Ambient conversations

#### [WP-S006-007-001 — Keep ambient NPC conversations paired with physically present residents](https://github.com/sgoxel/The_Advisor_Game/issues/1349)

### Visible resident admission

#### [WP-S006-008-001 - Admit living residents actually inside the close-up camera viewport](https://github.com/sgoxel/The_Advisor_Game/issues/1388)

#### [WP-S006-008-002 — Verify and restore visible morning street resident population](https://github.com/sgoxel/The_Advisor_Game/issues/1410)

#### [WP-S006-008-003 — Research local spatial-temporal resident lookup and event-driven routes](https://github.com/sgoxel/The_Advisor_Game/issues/1456)
- Research, actual cold/warm timing and bounded migration: [Local resident authority research](RESIDENT_LOCAL_AUTHORITY_RESEARCH_1456.md).

#### [WP-S006-008-004 — Query only local scheduled NPCs using a spatial-temporal index](https://github.com/sgoxel/The_Advisor_Game/issues/1457)
- TOP PRIORITY: generate/cache SEED-derived day/anchor records once per exact SEED/day/revision or bounded chunk, query only currently required region/time. A city of 10,000 does not cause 10,000 per-view schedule/route calculations. Retain persistent individual time/profile changes only for NPCs with accepted player interactions; immutable caches and temporary local state are not such records. Reuse authoritative current identity/anchor, do not invent people. Verify same-SEED repeat, two SEEDs, boundary and legitimate-empty controls; actual EVPC before/after local query and startup, exact WebGL2 release acceptance.

#### [WP-S006-008-005 — Evaluate route obstacles only for active walkers that can enter the 1000 m player view](https://github.com/sgoxel/The_Advisor_Game/issues/1458)
- TOP PRIORITY: no route-obstacle recomputation for stationary or provably remote NPCs. Use physical wrapped distance and conservative active-leg reach to determine potential intersection with the player's 1000 m area; if uncertainty intersects, evaluate only while actually walking. Keep ongoing local physical movement legal and grounded. Road mutation invalidates affected active routes once; subsequent walks use current graph. Reuse recorded changed state for interacted NPCs. No all-world scan or fabricated arrival. Verify boundary, road mutation, deterministic identity/time, local visual and real EVPC metrics; revert ineffective/regressive candidate.

#### [WP-S006-008-006 — Resolve untouched stationary NPCs from current schedule without replaying unseen routes](https://github.com/sgoxel/The_Advisor_Game/issues/1478)
- Measured remaining cold schedule/index workload: direct current anchor only with validated untouched provenance; preserve actual interaction/closure/active-walk authority, unknown conservative fallback. No unrelated roster or route scan. Finite A/K local first/reentry, boundary and exact physical readiness tests: [research and acceptance](RESIDENT_LOCAL_AUTHORITY_RESEARCH_1456.md). SG candidate real A/K browser and native closure/checkpoint tests passed; [validation evidence](validation/resident-current-schedule-1478-2027-01-02.md). Mandatory release and public verification remain.

#### [WP-S006-008-007 — Derive deterministic household membership from admitted habitable homes](https://github.com/sgoxel/The_Advisor_Game/issues/1483)
- Owner 2 January supersedes the old flat 1,000 logical-NPC cap: first admit physically habitable homes, then form deterministic household/member identities. Owner-approved target household bands: hamlet5–19, village20–79, small town80–199, town200–399, city400–699, capital700–1000. For new capitals target at most 1,000 households, proportional population bound based on actual H (reference 1.5–2.5H, max floor(2.5H) and verified capacity). Forecast exact one-/two-/three-member household type mix and match genuinely compatible realistic room programs, never overcrowd or silently downgrade. Preserve old homes, member identity, protected saved references and honest shortages. Active actors are a separate local budget. Preserve existing lazy interiors: static exterior/SEED/minimum volume/door and supported class recipe only; individual room/furniture detail generated and cached using existing residence path only on player approach, never whole-city interior prebuild.
- Owner 2 January 22:23 TRT: active H is occupied household count, not all built homes. Additional genuinely admitted habitable vacant homes may remain; no invented household/member/NPC/work record or automatic night light. Distinguish empty built homes from unused provisional parcels and occupied households temporarily away. See #1503.


#### [WP-S006-008-008 — Activate household members only in the player-local scheduled area](https://github.com/sgoxel/The_Advisor_Game/issues/1496)
- Reuse current player-local spatial/time index and active-walker route gating. Logical household population does not mean simultaneously simulated actors. No full-roster per-frame scan, historical route replay or remote obstacle evaluation; persist only actual interacted/changed state. Verify current home/work/leisure and actual local scenes on two SEEDs.

## STAGE S007 — World Visuals, Vegetation & Atmosphere

### World models & character art

- WP-S007-001-001 — Research toon/GLB 3D, 2D residents & semantic zoom: readable mobile WebGPU/WebGL2 ([#78](https://github.com/sgoxel/The_Advisor_Game/issues/78))
- WP-S010-002-001 — Make reused building and prop models sit correctly on their plots ([#352](https://github.com/sgoxel/The_Advisor_Game/issues/352))
- WP-S010-003-003 — Preserve original 2D NPC artwork; ship optional owner GLB pipeline and safe fallback ([#693](https://github.com/sgoxel/The_Advisor_Game/issues/693))

### Terrain appearance

#### [WP-S007-002-008 — Make the portrait forest zoom witness reproducible across the dawn boundary](https://github.com/sgoxel/The_Advisor_Game/issues/1077)

- WP-S007-002-001 — Remove the dark circular terrain stamp around settlements at Town zoom ([#894](https://github.com/sgoxel/The_Advisor_Game/issues/894))

#### [WP-S007-002-011 — Split hosted WebGL2 validation from EVPC-native WebGPU acceptance](https://github.com/sgoxel/The_Advisor_Game/issues/1452)

### Water & shore visuals

#### [WP-S007-003-004 — Make water highlights flash with wave reflections in map and FPS](https://github.com/sgoxel/The_Advisor_Game/issues/1012)

- WP-S007-003-001 — Replace the repeating water grid with small ripples and restrained moonlight ([#900](https://github.com/sgoxel/The_Advisor_Game/issues/900))
- WP-S007-003-002 — Replace the solid lake-edge strip with a naturally curved shallow-water transition ([#903](https://github.com/sgoxel/The_Advisor_Game/issues/903))
- WP-S007-003-003 — Blend sandy ocean shallows along natural S-curves ([#913](https://github.com/sgoxel/The_Advisor_Game/issues/913))

### Vegetation & wind

- WP-S007-004-001 — Show grass and shrubs at the closest map zoom ([#905](https://github.com/sgoxel/The_Advisor_Game/issues/905))
- WP-S007-004-002 — Add gentle wind motion to grass, shrubs, and trees ([#922](https://github.com/sgoxel/The_Advisor_Game/issues/922))
- WP-S007-004-003 — Keep the near forest pattern stable during the 32-to-64 tile zoom switch ([#923](https://github.com/sgoxel/The_Advisor_Game/issues/923))
- WP-S007-004-006 — Vary tree crown heights and show lightweight branches in FPS ([#1039](https://github.com/sgoxel/The_Advisor_Game/issues/1039))
- WP-S007-004-008 — Preserve distant forest canopy in High FPS ([#1108](https://github.com/sgoxel/The_Advisor_Game/issues/1108))
- WP-S007-004-009 — Let sunlight and moonlight pass through warm-dry woodland crowns in normal play ([#1127](https://github.com/sgoxel/The_Advisor_Game/issues/1127))
- WP-S007-004-011 — Preserve the same tree silhouette across FPS detail levels ([#1140](https://github.com/sgoxel/The_Advisor_Game/issues/1140))
- WP-S007-004-013 — Replace cone-only plaza shade trees with leafy crowns ([#1231](https://github.com/sgoxel/The_Advisor_Game/issues/1231))

### Ambient details

#### [WP-S007-005-017 ΓÇö Apply budgeted lightweight textures to all game surfaces](https://github.com/sgoxel/The_Advisor_Game/issues/1217)

See the [surface inventory and budget](SURFACE_TEXTURE_BUDGET.md).

- WP-S007-005-001 — Show light chimney smoke at the closest zoom ([#909](https://github.com/sgoxel/The_Advisor_Game/issues/909))
- WP-S007-005-002 — Add nearby rocks, stones and fallen logs as ground detail ([#948](https://github.com/sgoxel/The_Advisor_Game/issues/948))
- WP-S007-005-003 — Add SEED-based cactus clusters to dry desert ([#950](https://github.com/sgoxel/The_Advisor_Game/issues/950))
- WP-S007-005-004 — Render field crops with lightweight two-dimensional plant cards ([#999](https://github.com/sgoxel/The_Advisor_Game/issues/999))
- WP-S007-005-006 — Apply metallic maps to all applicable world materials ([#1099](https://github.com/sgoxel/The_Advisor_Game/issues/1099))
- WP-S007-005-005 — Add scene-lit normal maps to large world surfaces ([#1098](https://github.com/sgoxel/The_Advisor_Game/issues/1098))
- WP-S010-005-005 — Tie home lighting to actual occupancy at fantasy 22:00–05:00; keep twilight cosmetic ([#545](https://github.com/sgoxel/The_Advisor_Game/issues/545))

#### [WP-S007-005-009 — Match nearby grass and grassy terrain at night in FPS](https://github.com/sgoxel/The_Advisor_Game/issues/1138)

#### [WP-S007-005-011 — FPS grass: compare fixed crossed quads in the existing shared draw](https://github.com/sgoxel/The_Advisor_Game/issues/1169)

#### [WP-S007-005-012 — Publish an opt-in 120┬░ grass preview with seeded irregular X/+ cards](https://github.com/sgoxel/The_Advisor_Game/issues/1170)

#### [WP-S007-005-013 — Reuse the FPS grass buffer across visible-sector changes](https://github.com/sgoxel/The_Advisor_Game/issues/1173)

#### [WP-S007-005-014 — Fill visible grass in interleaved 25/50/75/100 percent stages](https://github.com/sgoxel/The_Advisor_Game/issues/1174)

#### [WP-S007-005-015 — Keep nearby FPS grass dense and thin the distance by 25% overall](https://github.com/sgoxel/The_Advisor_Game/issues/1177)

#### [WP-S007-005-016 — Enable distance grass on the ordinary game address without preview parameters](https://github.com/sgoxel/The_Advisor_Game/issues/1180)

### Sky & lighting

- WP-S007-006-001 — Render local-time sky gradients, clouds, stars and a crescent moon ([#1001](https://github.com/sgoxel/The_Advisor_Game/issues/1001))
- WP-S007-006-006 — Add subtle occlusion-aware sun glare in FPS ([#1093](https://github.com/sgoxel/The_Advisor_Game/issues/1093))
- WP-S007-006-008 — Double streetlamp coverage and cast local object shadows ([#1097](https://github.com/sgoxel/The_Advisor_Game/issues/1097))
- WP-S007-006-004 — Keep moonless FPS nights dark but readable ([#1091](https://github.com/sgoxel/The_Advisor_Game/issues/1091))
- WP-S007-006-009 — Fix FPS sky shader compilation on WebGL2 ([#1106](https://github.com/sgoxel/The_Advisor_Game/issues/1106))
- WP-S007-006-003 — Gently twinkle selected NASA stars in Globe and nighttime FPS ([#1090](https://github.com/sgoxel/The_Advisor_Game/issues/1090))

#### [WP-S007-006-010 — Prevent the brown first FPS sky frame on mobile entry](https://github.com/sgoxel/The_Advisor_Game/issues/1168)

## STAGE S008 — Map Interface, Camera & Accessibility

### Atlas UI & input

- WP-S008-001-001 — Accessible atlas UI: ≥44px touch targets, readable safe-area panels, semantic picking & focus return ([#37](https://github.com/sgoxel/The_Advisor_Game/issues/37))

- WP-S008-002-001 — Owner request: settlement icons from 1/50 outward, close-up buildings inward ([#90](https://github.com/sgoxel/The_Advisor_Game/issues/90))
- WP-S008-002-002 — Keep the map still when a finger slips as a pinch ends ([#883](https://github.com/sgoxel/The_Advisor_Game/issues/883))
- WP-S008-003-001 — Show the released version and build date and time in the game ([#892](https://github.com/sgoxel/The_Advisor_Game/issues/892))

#### [WP-S008-001-002 — Prevent travel summary errors during canonical map selection](https://github.com/sgoxel/The_Advisor_Game/issues/1433)

- Guard direct-road endpoints that are canonical junctions rather than named villages; reset stale travel metrics on every selection refresh. Local focused checks and strict TypeScript passed; normal public Falconcross travel/pan acceptance pending.

### Picking, inspection & follow camera

- WP-S010-003-001 — Keep grounded 2D residents visible; reject roof/wall-occluded picks across WebGPU and WebGL2 ([#353](https://github.com/sgoxel/The_Advisor_Game/issues/353))
- WP-S010-003-002 — Add a separate, accessible inspect and follow camera mode ([#354](https://github.com/sgoxel/The_Advisor_Game/issues/354))

### Development camera

- WP-S010-003-004 — Add development-only first-person keyboard and mouse exploration ([#924](https://github.com/sgoxel/The_Advisor_Game/issues/924))
- WP-S010-003-005 — Open first-person inspection from the ordinary desktop game URL ([#984](https://github.com/sgoxel/The_Advisor_Game/issues/984))
- WP-S010-003-006 — Set the desktop first-person field of view to 90° horizontal at 16:9 ([#986](https://github.com/sgoxel/The_Advisor_Game/issues/986))
- WP-S010-003-007 — Let FPS inspection cross sidewalks, roads and grass ([#987](https://github.com/sgoxel/The_Advisor_Game/issues/987))
- WP-S010-003-008 — Add sprint, jump and crouch to FPS inspection ([#988](https://github.com/sgoxel/The_Advisor_Game/issues/988))
- WP-S010-003-009 — Enter FPS outside the canonical house door ([#992](https://github.com/sgoxel/The_Advisor_Game/issues/992))
- WP-S010-003-011 — Step over low traversable obstacles in FPS ([#1005](https://github.com/sgoxel/The_Advisor_Game/issues/1005))
- WP-S010-003-012 — Open FPS automatically in phone landscape with touch controls ([#1021](https://github.com/sgoxel/The_Advisor_Game/issues/1021))
- WP-S010-003-013 — Keep speech bubbles attached while they fade in ([#1050](https://github.com/sgoxel/The_Advisor_Game/issues/1050))
- WP-S010-003-014 — Default FPS view distance to 500 m; allow 2,000 m in settings ([#1065](https://github.com/sgoxel/The_Advisor_Game/issues/1065))

- WP-S010-003-015 — Start in first person and retain the world map on zoom-out ([#1068](https://github.com/sgoxel/The_Advisor_Game/issues/1068))

- WP-S010-003-016 — Keep phone menus anchored when rotating to portrait ([#1070](https://github.com/sgoxel/The_Advisor_Game/issues/1070))
- WP-S010-003-017 — Widen portrait FPS framing without fisheye distortion ([#1071](https://github.com/sgoxel/The_Advisor_Game/issues/1071))
- WP-S010-003-018 - Keep 2D NPCs from turning edge-on in first person ([#1101](https://github.com/sgoxel/The_Advisor_Game/issues/1101))
- WP-S010-003-020 - Render distant buildings within FPS view distance ([#1104](https://github.com/sgoxel/The_Advisor_Game/issues/1104))

- WP-S010-003-021 — Let first-person walking cross verified bridge decks ([#1121](https://github.com/sgoxel/The_Advisor_Game/issues/1121))

#### [WP-S010-003-022 — Set landscape mobile first-person horizontal FOV to 90 degrees](https://github.com/sgoxel/The_Advisor_Game/issues/1268)

#### [WP-S010-003-023 - Increase mobile first-person touch camera sensitivity](https://github.com/sgoxel/The_Advisor_Game/issues/1308)

#### [WP-S010-003-024 — Narrow portrait mobile FPS horizontal FOV to 60 degrees](https://github.com/sgoxel/The_Advisor_Game/issues/1345)

#### [WP-S010-003-025 — Make portrait phone FPS left and right camera swipes equally smooth](https://github.com/sgoxel/The_Advisor_Game/issues/1350)

#### [WP-S010-003-026 — Keep settlement walls visible continuously through FPS distance transitions](https://github.com/sgoxel/The_Advisor_Game/issues/1352)
- Preserve the actual native enclosure owner through a bounded FPS distance handoff.

#### [WP-S010-003-027 — Display FPS coordinates, SEED and heading ruler](https://github.com/sgoxel/The_Advisor_Game/issues/1358)

#### [WP-S010-003-028 — Compact the FPS compass and unify the top HUD row](https://github.com/sgoxel/The_Advisor_Game/issues/1361)

#### [WP-S010-003-029 — Allow safe FPS entry on native coastal ground beside ocean tiles](https://github.com/sgoxel/The_Advisor_Game/issues/1368)

#### [WP-S010-003-030 - Play the ordinary browser game with an Android TV remote](https://github.com/sgoxel/The_Advisor_Game/issues/1380)

#### [WP-S010-003-031 — Add immersive WebXR VR gameplay with translucent controller hands](https://github.com/sgoxel/The_Advisor_Game/issues/1398)

#### [WP-S010-003-032 — Hide gameplay and VR controls until real startup readiness](https://github.com/sgoxel/The_Advisor_Game/issues/1406)

## STAGE S009 — Performance, Stability & Release Verification

### Device performance & runtime reliability

- WP-S009-001-001 — First-use responsiveness: ≤120s cold, measured +25% CI p95 & SEED-safe streaming ([#21](https://github.com/sgoxel/The_Advisor_Game/issues/21))
- WP-S009-002-001 — Remove unnecessary map-label work while the camera is still ([#81](https://github.com/sgoxel/The_Advisor_Game/issues/81))
- WP-S009-003-001 — Keep app-owned memory within 1 GB and recover the scene after GPU loss ([#82](https://github.com/sgoxel/The_Advisor_Game/issues/82))

#### [WP-S009-003-002 — Recover stale dynamic imports after Android background resume and deployments](https://github.com/sgoxel/The_Advisor_Game/issues/1347)
- Confirmed stale hashed release recovery is bounded and preserves saved campaign.

- WP-S009-006-001 — Persist verified SEED/version-keyed terrain/geography foundations; measure real browser-restart reuse ([#681](https://github.com/sgoxel/The_Advisor_Game/issues/681))

#### [WP-S009-006-003 — Reuse validated generated local scene records without redundant regeneration](https://github.com/sgoxel/The_Advisor_Game/issues/1461)
- TOP PRIORITY owner 31 December: one generation per valid immutable SEED, generator/recipe version, canonical owner/cell/LOD and required input revision. Index and reuse existing terrain/geometry/room/prop recipes, retain exact cache validity and bounded memory/storage. Start with two concrete native families (terrain patch and on-demand room/prop descriptor) after inventory; verify same-revision revisit makes zero duplicate generation calls while cache valid, one changed owner invalidates only its dependent record, misses/corrupt/evicted/different SEED safely rebuild. Distinct from #1132 base macro-road cache, historic #681 and #1457 daily interval data. No mutable interacted state or unauthorized private data in immutable caches. Actual EVPC cold/warm/revisit measurable before-after with native visual/geometry parity; optimize or revert bad candidates.

#### [WP-S009-006-004 — Reuse immutable transport extensions across SEED worker realms](https://github.com/sgoxel/The_Advisor_Game/issues/1469)
- Reuse exact immutable SEED/build road and transport foundations across browser worker realms, with bounded validated reads and existing authoritative generation fallback. Preserve NPC and mutable route state, bridge and protected native geometry authority. Verify actual cold and repeated launches and publish only the scoped cache change.

#### [WP-S009-006-005 — Cache immutable household-based city layout and facility plan once per SEED revision](https://github.com/sgoxel/The_Advisor_Game/issues/1497)
- Compute deterministic SEED parameters with bounded spatial/index work and measure actual first/revisit cost; no per-house repeated full-world scans. Generate and reuse one valid immutable household/road/wall/parcel/facility plan for exact SEED, settlement, generator and authoritative input revision. Reuse existing storage/worker caches, deduplicate physical tiles/verification once, invalidate only changed dependents. Measure cold/reentry and valid zero duplicate generation, memory budget and geometric identity; no city-wide per-tick generation.
- WP-S010-006-001 — Measure close-up game performance on a real Galaxy A55 ([#362](https://github.com/sgoxel/The_Advisor_Game/issues/362))

#### [WP-S009-001-003 — Make startup progress reflect measured work](https://github.com/sgoxel/The_Advisor_Game/issues/1131)

- When no reliable measured overall ETA is available, display a nominal 65-second estimate (owner-reported Galaxy A55 startup); measured comparable history and current rates retain priority, overdue estimates are labeled honestly, and genuine readiness and timeout remain unchanged.

### Readiness, audits & release verification

- WP-S009-004-001 — Audit what the deployed game actually supports ([#38](https://github.com/sgoxel/The_Advisor_Game/issues/38))
- WP-S009-004-002 — Restore the certified Alderwick eagle and conifer flock ([#1114](https://github.com/sgoxel/The_Advisor_Game/issues/1114))
- WP-S009-005-001 — Preserve map focus and readiness while zooming ([#105](https://github.com/sgoxel/The_Advisor_Game/issues/105))
- WP-S009-005-002 — Report unfinished terrain honestly when the opening map times out ([#886](https://github.com/sgoxel/The_Advisor_Game/issues/886))
- WP-S009-005-003 — Show that the local map is loading after zooming in from the globe ([#897](https://github.com/sgoxel/The_Advisor_Game/issues/897))
- WP-S009-005-004 — Let the world open when the external font service is blocked ([#1116](https://github.com/sgoxel/The_Advisor_Game/issues/1116))

#### [WP-S009-005-005 — Apply one foreground-first policy to nearby world loading](https://github.com/sgoxel/The_Advisor_Game/issues/967)

### Lightweight integration & offline asset optimization

- WP-S009-007-001 — [Nice-to-have] Evaluate lightweight glTF Transform integration — Evaluation required; adoption optional ([#1142](https://github.com/sgoxel/The_Advisor_Game/issues/1142))
- WP-S009-007-002 — [Nice-to-have] Evaluate lightweight Meshoptimizer integration — Evaluation required; adoption optional ([#1143](https://github.com/sgoxel/The_Advisor_Game/issues/1143))
- WP-S009-007-003 — [Nice-to-have] Evaluate lightweight Basis Universal integration — Evaluation required; adoption optional ([#1144](https://github.com/sgoxel/The_Advisor_Game/issues/1144))
- WP-S009-007-004 — [Nice-to-have] Evaluate lightweight Material Maker integration — Evaluation required; adoption optional ([#1145](https://github.com/sgoxel/The_Advisor_Game/issues/1145))
- WP-S009-007-005 — [Nice-to-have] Evaluate lightweight FastNoiseLite integration — Evaluation required; adoption optional ([#1146](https://github.com/sgoxel/The_Advisor_Game/issues/1146))
- WP-S009-007-006 — [Nice-to-have] Evaluate lightweight Recast Navigation JS integration — Evaluation required; adoption optional ([#1147](https://github.com/sgoxel/The_Advisor_Game/issues/1147))
- WP-S009-007-007 — [Nice-to-have] Trial offline texture atlas generation for PlayCanvas assets — Evaluation required; adoption optional ([#1148](https://github.com/sgoxel/The_Advisor_Game/issues/1148))
- WP-S009-007-008 — [Nice-to-have] Adopt PlayCanvas native particle systems where beneficial — Evaluation required; adoption optional ([#1149](https://github.com/sgoxel/The_Advisor_Game/issues/1149))
- WP-S009-007-009 — [Nice-to-have] Adopt PlayCanvas hardware instancing where beneficial — Evaluation required; adoption optional ([#1150](https://github.com/sgoxel/The_Advisor_Game/issues/1150))
- WP-S009-007-010 — [Nice-to-have] Adopt PlayCanvas distance-based LOD where beneficial — Evaluation required; adoption optional ([#1151](https://github.com/sgoxel/The_Advisor_Game/issues/1151))
- WP-S009-007-011 — [Nice-to-have] Adopt PlayCanvas character animation where beneficial — Evaluation required; adoption optional ([#1152](https://github.com/sgoxel/The_Advisor_Game/issues/1152))
- WP-S009-007-012 — [Nice-to-have] Adopt PlayCanvas terrain mesh rendering where beneficial — Evaluation required; adoption optional ([#1153](https://github.com/sgoxel/The_Advisor_Game/issues/1153))
- WP-S009-007-013 — [Nice-to-have] Adopt PlayCanvas collision and physics where beneficial — Evaluation required; adoption optional ([#1154](https://github.com/sgoxel/The_Advisor_Game/issues/1154))
- WP-S009-007-014 — [Nice-to-have] Adopt PlayCanvas shared materials where beneficial — Evaluation required; adoption optional ([#1155](https://github.com/sgoxel/The_Advisor_Game/issues/1155))
- WP-S009-007-015 — [Nice-to-have] Adopt PlayCanvas NPC route presentation and local queries where beneficial — Evaluation required; adoption optional ([#1156](https://github.com/sgoxel/The_Advisor_Game/issues/1156))
- WP-S009-007-016 — [Nice-to-have] Adopt PlayCanvas visibility culling and spatial partitioning where beneficial — Evaluation required; adoption optional ([#1157](https://github.com/sgoxel/The_Advisor_Game/issues/1157))
- WP-S009-007-017 — [Nice-to-have] Adopt PlayCanvas compressed textures and atlas loading where beneficial — Evaluation required; adoption optional ([#1158](https://github.com/sgoxel/The_Advisor_Game/issues/1158))

#### [WP-S009-004-003 — Scope exhaustive zoom CI to changes that affect map and LOD](https://github.com/sgoxel/The_Advisor_Game/issues/1172)

#### [WP-S009-004-004 — Keep a local in-game log and add a closed-by-default diagnostics popup](https://github.com/sgoxel/The_Advisor_Game/issues/1182)

#### [WP-S009-004-005 — Toggle Debug Mode and test locked doors from Info](https://github.com/sgoxel/The_Advisor_Game/issues/1190)

#### [WP-S009-004-006 — Remove named-location runtime eligibility from seeded systems](https://github.com/sgoxel/The_Advisor_Game/issues/1393)

#### [WP-S009-004-007 — Audit and streamline test coverage without losing verified behavior](https://github.com/sgoxel/The_Advisor_Game/issues/1481)

## STAGE S010 — Advisor Gameplay, Interiors & Campaign Persistence

### Advisor interaction & inventory

- WP-S010-001-001 — Define the first village-to-advice experience ([#351](https://github.com/sgoxel/The_Advisor_Game/issues/351))
- WP-S010-004-003 — Make inventory playable: Simulation-owned item inspection, legal transfer & replay ([#357](https://github.com/sgoxel/The_Advisor_Game/issues/357))
- WP-S010-007-001 — Research deterministic local-first Sentence Library, bounded LLM commands & autonomy ([#506](https://github.com/sgoxel/The_Advisor_Game/issues/506))
- WP-S010-007-002 — Ship accessible local-first offline Advisor dialogue, bounded LLM commands and autonomous refusal ([#507](https://github.com/sgoxel/The_Advisor_Game/issues/507))
- WP-S010-007-003 — Expand lawful site-visit advice to autonomous accept/refuse→Simulation→persistent visible consequence ([#508](https://github.com/sgoxel/The_Advisor_Game/issues/508))

#### [WP-S010-007-004 — Start lawful direct conversation with a visible nearby FPS resident](https://github.com/sgoxel/The_Advisor_Game/issues/1411)

#### [WP-S010-007-005 — Let nearby residents initiate questions with persistent relationship consequences](https://github.com/sgoxel/The_Advisor_Game/issues/1412)

#### [WP-S010-007-006 — React to nearby characters using actual place, relationship and current NPC context](https://github.com/sgoxel/The_Advisor_Game/issues/1494)

- First bounded slice: real current guard at assigned gate, lawful observed local pair, existing dialogue provider and actual relationship (unknown remains neutral); optional greeting/caution, no inferred arrival/departure, no repeated spam, no unseen persistent simulation.
- Deferred until native authority exists: observed awake homeowner entry and actual public venue access, capacity, stock and lawful offer. Do not invent venue, occupancy, relationship or transaction.
- Acceptance: same shared evaluator for player and NPC pair; exact identity/current duty/physical visibility, negative controls and ordinary interaction preserved. Actual gameplay verification required before publication.

### Same-world interiors

#### [WP-S010-005-010 — Open generated room doors with E or a touch button](https://github.com/sgoxel/The_Advisor_Game/issues/994)

#### [WP-S010-005-006 — Generate a seeded walkable cave interior and enter through its door](https://github.com/sgoxel/The_Advisor_Game/issues/1006)

#### [WP-S010-005-007 — Load a seeded mine interior through a normally closed FPS door](https://github.com/sgoxel/The_Advisor_Game/issues/1007)

#### [WP-S010-005-008 — Lead existing Sunken Stair entrances into large connected caves](https://github.com/sgoxel/The_Advisor_Game/issues/1013)

#### [WP-S010-005-011 — Show real residential windows from inside thick walls and admit daylight](https://github.com/sgoxel/The_Advisor_Game/issues/1194)
  - Follow-on source candidate: admitted native four/five-floor château rear chambers reuse the existing two-pane daylight profile from actual glass and projected room geometry. Greyfield and Ald native fixtures cover both chamber sides on ground/top floors. No gallery widening, caster change, new model, texture or light; actual ordinary visual verification pending.

Reopened daylight regression: actual Kerran Valebrook House room 2 at 07:45 faces away from the directional sun, but is missing diffuse window daylight. Dependent candidate retains the verified lamp material path, adds a bounded actual-room skylight term using at most two certified native panes and current daylight/sky tint, zero at night/underground/outside/no aperture. Existing sun/shadow pass, exterior material, geometry, groups, draw counts and atlases remain unchanged. Ordinary and certified upper-left window plans only; other native service/fortification aperture formats and outer facade wall diffuse treatment remain pending. Source/visual verification distinct: positive directional ray and shaded-room native geometry tests do not certify rendered shadow pixels; paired ordinary-control A/B still required.

#### [WP-S010-005-012 — Make enclosed interiors visually legible: pilot in Moss Sunken Stair](https://github.com/sgoxel/The_Advisor_Game/issues/1198)

#### [WP-S010-005-013 ΓÇö Roll out location-driven visual identity across the game world](https://github.com/sgoxel/The_Advisor_Game/issues/1200)

#### [WP-S010-005-014 — Make Millwell House feel inhabited with local material and a usable room corner](https://github.com/sgoxel/The_Advisor_Game/issues/1201)


- WP-S010-005-001 — Walk into and back out of a home without teleporting ([#358](https://github.com/sgoxel/The_Advisor_Game/issues/358))
- WP-S010-005-002 — Let residents enter a public service and reach its workstation ([#359](https://github.com/sgoxel/The_Advisor_Game/issues/359))
- WP-S010-005-003 — Keep the same NPC when crossing between outdoors and indoors ([#360](https://github.com/sgoxel/The_Advisor_Game/issues/360))
- WP-S010-005-004 — Restore a real interior change after leaving and reloading ([#361](https://github.com/sgoxel/The_Advisor_Game/issues/361))

### Campaign & replay

- WP-S010-008-001 — Document how campaign time and saved events stay consistent ([#509](https://github.com/sgoxel/The_Advisor_Game/issues/509))
- WP-S010-008-002 — Create/resume player-SEED campaigns with real creation-time fantasy clock and persistent protagonist ([#510](https://github.com/sgoxel/The_Advisor_Game/issues/510))
- WP-S010-008-003 — Restore saved game actions exactly once after restart ([#511](https://github.com/sgoxel/The_Advisor_Game/issues/511))
- WP-S010-008-004 — Keep test clock and durable campaign saves mutually exclusive ([#1056](https://github.com/sgoxel/The_Advisor_Game/issues/1056))

#### [WP-S010-008-005 — Persist player-caused world state changes per SEED campaign](https://github.com/sgoxel/The_Advisor_Game/issues/1396)

#### [WP-S010-008-006 — Share the immutable campaign clock across page and workers](https://github.com/sgoxel/The_Advisor_Game/issues/1489)

#### [WP-S010-008-007 — Set game time in Debug Settings without mutating durable campaigns](https://github.com/sgoxel/The_Advisor_Game/issues/1502)
- Debug-only visible local HH:mm control on the same campaign clock; actual day/night, current local NPC/animal schedule and workers agree; normal play and durable campaign saves remain unaffected. Test day/night/reset via ordinary Settings UI, never hidden clock injection. Exact finite acceptance in #1502.

#### [WP-S010-005-015 — Distinguish the worked face of the Alderwick mine without adding geometry](https://github.com/sgoxel/The_Advisor_Game/issues/1204)

#### [WP-S010-005-016 ΓÇö Suspend surface dynamics only in deep underground interiors](https://github.com/sgoxel/The_Advisor_Game/issues/1205)

#### [WP-S010-005-017 ΓÇö Generate distinct house room and hallway layouts from the SEED](https://github.com/sgoxel/The_Advisor_Game/issues/1207)

#### [WP-S010-005-018 ΓÇö Generate branching and looped underground routes from the SEED](https://github.com/sgoxel/The_Advisor_Game/issues/1208)

#### [WP-S010-005-019 — Replace floating window outlines with occupied-home light spill](https://github.com/sgoxel/The_Advisor_Game/issues/1209)

#### [WP-S010-005-020 — Control each room lamp from a house entrance panel](https://github.com/sgoxel/The_Advisor_Game/issues/1210)

#### [WP-S010-005-021 ΓÇö Place indoor lighting at intervals of at most 10 m](https://github.com/sgoxel/The_Advisor_Game/issues/1214)

- Status: ordinary cave route-only intensity calibration candidate; local HALL A/B passed at unchanged light count/range, public verification pending.

#### [WP-S010-005-022 — Apply a lightweight rock texture to natural caves](https://github.com/sgoxel/The_Advisor_Game/issues/1216)

#### [WP-S010-005-023 ΓÇö Keep hinged doors visible, animated and pushable](https://github.com/sgoxel/The_Advisor_Game/issues/1219)

#### [WP-S010-005-024 ΓÇö Pilot shared object physics for moving and breakable props](https://github.com/sgoxel/The_Advisor_Game/issues/1220)

#### [WP-S010-005-025 ΓÇö Stream SEED-driven props by location theme](https://github.com/sgoxel/The_Advisor_Game/issues/1224)
- Actual deferred shrine alternate reed readability: lower the original open bronze collar and reuse one six-facet strip budget for a third seated dry reed; same 144 triangles, native tagged plinth, group/identity/atlas and original recipe provenance. Visual verification pending.
- V1 votive dish reed readability refinement: unchanged 144-triangle slot, bowl, atlas, native plinth and support; three wider, separated inert reeds for ordinary standing views. Visual verification pending.

- Pending candidate: canonical woven market basket closes its grounded concave shell and replaces the segmented handle boxes with a continuous closed grip embedded in the rim. Same 276 triangles, exact .47×.40×.47 m envelope, native IDs, anchor, static profile and shared atlas; no added placement, batch or texture. Actual visual review remains pending.

- Pending candidate: existing votive-incense-dish V1 only uses a low open ceramic shell, six raised bronze collar facets and three visibly protruding unlit dry sticks (144 instead of 276 triangles). Same native support, envelope, pose, atlas bands and grouping; V0 and the existing Rosefen alternate stay unchanged. Dunvale tagged flat plinth full-footprint and closed component contact tests passed; the 144-triangle ornate alternate still fits the exact saturated low cap without displacing a stock ID. Actual visual review remains pending.

- Pending candidate: replace the existing V0 wooden trencher with a closed six-sided timber shell and 31mm open cavity (48 versus 60 triangles). Exact serving slot, atlas band, footprint, pose, dependent trestle-host selection, and other three established tabletop meshes remain unchanged. Four native Alderwick gallery placements on floors 1 and 3 pass complete hosted plank support; actual visual review remains pending.

- Published in 2f986b3f: existing split-log-carrier V0 only uses a distinct low timber cradle and rear carrying handle at the same actual 144 triangles; the native producer, owned slot/footprint, static profile, ID, atlas and draw grouping stay unchanged. Falconcross /610 native worker admission and closed outward mesh/support checks are source verification passed; ordinary public screenshot confirmed the visible carrier but forward approach stalled and two page errors were recorded. Route/error investigation remains open.

- Published in d2fe157d: existing worn ordinary residence low stool receives a closed three-legged timber silhouette (64 triangles instead of 240). Maintained and Briar-specific art, slot IDs, envelope, shared atlas, physics, and prop counts remain unchanged. Two native shell/stream fixtures (Reedwell and Lakewell) passed, including 12 worn-stool foot corners on each native floor; strict TypeScript and the existing Briar shape/slot checks passed. Public source fixture confirmed; stool-specific ordinary screenshot remains pending.
- Published in d2fe157d: existing worn sleeping-pallet gets a supported timber runner frame, cross slats, folded blanket and pillow (168 rather than 180 triangles). Maintained art, slot IDs, placement envelope, atlas, physics, and prop count stay unchanged. Two native owner fixtures (Moss House and Wheatfield House) passed, each with 18 runner support samples; strict TypeScript passed. Actual public Lake House silhouette and return confirmed; per-mesh GPU count unavailable.
- Published in d2fe157d: existing worn washstand receives a supported timber frame, deep ceramic basin and linen folds with lighter material tints (228 rather than 260 triangles). Maintained art, slot IDs, envelope, shared atlas, physics and lighting stay unchanged. Native Wheatfield and Briar worn fixtures passed with 36 leg support samples each, Valefield maintained control passed, and strict TypeScript passed. Actual public Lake House silhouette and return confirmed; per-mesh GPU count unavailable, and separate room-darkness fix remains pending.

#### [WP-S010-005-026 — Make the existing market platform aisle walkable](https://github.com/sgoxel/The_Advisor_Game/issues/1227)

#### [WP-S010-005-027 — Make the Falconcross Town Square west slab approach walkable](https://github.com/sgoxel/The_Advisor_Game/issues/1266)

#### [WP-S010-005-028 — Ground braced wooden crate feet on their support plane](https://github.com/sgoxel/The_Advisor_Game/issues/1271)

#### [WP-S010-005-029 — Reconnect detached details on five existing themed props](https://github.com/sgoxel/The_Advisor_Game/issues/1274)

#### [WP-S010-005-030 — Diagnose the repeated Millwell room draw readiness stall](https://github.com/sgoxel/The_Advisor_Game/issues/1276)

#### [WP-S010-005-031 — Reconnect market stall, travel trunk and small themed prop details](https://github.com/sgoxel/The_Advisor_Game/issues/1280)

#### [WP-S010-005-032 — Add seeded smoked-fish drying racks to market back rows](https://github.com/sgoxel/The_Advisor_Game/issues/1282)

#### [WP-S010-005-033 — Add an incline-supported water pail to the shallow mine work chamber](https://github.com/sgoxel/The_Advisor_Game/issues/1284)

#### [WP-S010-005-034 — Diagnose missing nearby thematic props during ordinary FPS streaming](https://github.com/sgoxel/The_Advisor_Game/issues/1287)

#### [WP-S010-005-035 - Add bread and cheese to Sleepy Cat tables](https://github.com/sgoxel/The_Advisor_Game/pull/1263)

#### [WP-S010-005-036 - Light the shallow mine haul route with timber-post oil lanterns](https://github.com/sgoxel/The_Advisor_Game/issues/1290)

#### [WP-S010-005-037 - Make the shallow mine entry and work props readable at midnight](https://github.com/sgoxel/The_Advisor_Game/issues/1292)

#### [WP-S010-005-038 - Restore readable seeded mine wall, floor and timber surface detail](https://github.com/sgoxel/The_Advisor_Game/issues/1293)

#### [WP-S010-005-039 - Correct chair and market awning material classification](https://github.com/sgoxel/The_Advisor_Game/issues/1294)

#### [WP-S010-005-040 - Animate the residence exterior entrance door like interior hinged doors](https://github.com/sgoxel/The_Advisor_Game/issues/1295)

#### [WP-S010-005-041 - Make the underground stair descent aperture visible through the surface](https://github.com/sgoxel/The_Advisor_Game/issues/1296)

#### [WP-S010-005-042 - Stream underground connector sections before passage](https://github.com/sgoxel/The_Advisor_Game/issues/1298)

#### [WP-S010-005-043 - Keep exterior scenery visible from actual underground entrance](https://github.com/sgoxel/The_Advisor_Game/issues/1299)

#### [WP-S010-005-045 - Make Forgotten Vault a real enterable underground point of interest](https://github.com/sgoxel/The_Advisor_Game/issues/1301)

#### [WP-S010-005-046 - Make Buried Gate a real enterable underground point of interest](https://github.com/sgoxel/The_Advisor_Game/issues/1302)

#### [WP-S010-005-047 - Ensure generated Sunken Stair sites have real accessible entrances](https://github.com/sgoxel/The_Advisor_Game/issues/1303)

#### [WP-S010-005-044 - Expand underground worlds with incremental seeded chambers and tunnels](https://github.com/sgoxel/The_Advisor_Game/issues/1300)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-048 - Expand seeded points of interest tenfold with location-themed structures and props](https://github.com/sgoxel/The_Advisor_Game/issues/1304)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-049 - Stream expanded Oldwatch Ruin chunks with actual native support and collision](https://github.com/sgoxel/The_Advisor_Game/issues/1306)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-050 - Connect the shallow mine WORK passage to native streamed expansion terrain](https://github.com/sgoxel/The_Advisor_Game/issues/1307)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-051 - Give Sunken Stair, Forgotten Vault and Buried Gate distinct seeded interior themes](https://github.com/sgoxel/The_Advisor_Game/issues/1309)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-052 - Generate deep underground cities in vast natural cavern halls](https://github.com/sgoxel/The_Advisor_Game/issues/1310)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-053 - Generate luminous crystal and salt cavern biomes](https://github.com/sgoxel/The_Advisor_Game/issues/1311)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-054 - Generate seeded fungal and climbing vine biomes in caves and dark forests](https://github.com/sgoxel/The_Advisor_Game/issues/1313)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.
- Candidate: native cave-wall bracket fungi can replace one of two certified vine slots per owner, preserving the sibling vine, existing object/light counts and forest vine art. Shared atlas, 120 triangles; native two-seed source checks passed, normal live visual check pending.

#### [WP-S010-005-055 - Generate seeded swamp and wet woodland biomes](https://github.com/sgoxel/The_Advisor_Game/issues/1314)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-056 - Generate varied low-poly tree trunks and block solid trunks and low branches](https://github.com/sgoxel/The_Advisor_Game/issues/1315)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-057 - Generate real coastal harbor towns and fishing settlements](https://github.com/sgoxel/The_Advisor_Game/issues/1317)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-058 - Maintain snow-covered polar harbor landscapes with clear roads](https://github.com/sgoxel/The_Advisor_Game/issues/1318)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-059 - Add lightweight wooden harbor ships with walkable boarding stairs](https://github.com/sgoxel/The_Advisor_Game/issues/1319)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-060 - Generate enterable castle, chateau and tower buildings up to five storeys](https://github.com/sgoxel/The_Advisor_Game/issues/1331)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-061 - Add enterable seeded watchtowers at border gates](https://github.com/sgoxel/The_Advisor_Game/issues/1332)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-062 — Furnish castle halls with at least five times more themed objects](https://github.com/sgoxel/The_Advisor_Game/issues/1346)

#### [WP-S010-005-063 — Remove residence façade and eave coplanar flicker](https://github.com/sgoxel/The_Advisor_Game/issues/1356)
- Native facade owns the exterior front plane. Trim only covered interior slab side skins and disjoint stock corner spans; retain native floor support, door threshold, apertures, foundation and original materials. Visual acceptance remains on the linked issue.

#### [WP-S010-005-064 — Resolve single-room storage and shack entry readiness](https://github.com/sgoxel/The_Advisor_Game/issues/1357)
- Accepted owner request; scoped acceptance and current implementation status are tracked in the linked Issue. Deliver verified increments through the ordinary public game.

#### [WP-S010-005-065 — Apply shared entrance and interior rules to all structure types](https://github.com/sgoxel/The_Advisor_Game/issues/1359)
- Shared structure admission and deterministic interior assembly use canonical physical/semantic type, native authored entrances and current-SEED owner, never a named owner or SEED allowlist. Preserve locks, actual geometry and the shared proximity scheduler (#1135). First barn witness is historical evidence, not global completion.

#### [WP-S010-005-066 - Populate large castle galleries with 25 varied mobile-friendly objects](https://github.com/sgoxel/The_Advisor_Game/issues/1372)

#### [WP-S010-005-067 — Synchronize occupied night windows with real interior illumination](https://github.com/sgoxel/The_Advisor_Game/issues/1376)

Dusk correction: the real occupied Pineley House (ALDERWICK, 19:47) exposed a facade/interior period mismatch. Use one existing twilight presentation threshold for interior lamps, circulation fixtures and the facade's circuit gate without changing canonical 22:00–05:00 night, resident schedules, ambient exposure or switch authorization. Use the saved circuit intent even before its fixture streams in; preserve the occupied ungenerated fallback and fail dark on unknown occupancy. Keep #1376 open for exact individual aperture-to-room switch correspondence on all supported floors. See [dusk verification](validation/residence-twilight-1376-2027-01-01.md).
Whole-residence circuit and wall correction: all genuine supported lamps are powered together during the existing dark/twilight presentation period, independently of the current camera room; day defaults OFF. Explicit per-room manual ON/OFF overrides persist in the room light record. Use only the actual fixture owner and oriented room volume to reflect lamp light on every native inner wall, ceiling, floor and furnishing. Exact emitted pane spans are assigned to the owning room/floor once; toggling a room affects its panes only and reuses native vertices. Do not illuminate exterior wall faces or infer ambiguous ownership. No fixed residence-specific runtime rules. Acceptance: normal mobile and hardware renderer checks; one- and two-storey actual native aperture records; independent switches, no error or sibling-state change; preserve existing wildlife geometry proofs. See [candidate verification](validation/residence-whole-home-1376-2027-01-01.md).

#### [WP-S010-005-068 — Avoid redundant cold resident route reconstruction for window lighting](https://github.com/sgoxel/The_Advisor_Game/issues/1392)

Proven-negative current residence occupancy skips redundant route reconstruction; possible occupancy and actual journey/focus authority keep full projection. Verify native occupancy parity across activity boundaries and the unchanged ordinary FullHD portrait readiness gate, with EVPC CPU sampling against the recorded live baseline. Preserve day/twilight, window spill and room circuits; public verification remains required.

#### [WP-S010-005-069 — Add semantic raw mine rock relief without changing timber](https://github.com/sgoxel/The_Advisor_Game/issues/1403)

#### [WP-S010-005-070 — Keep lit exterior window fallback out of the interior view](https://github.com/sgoxel/The_Advisor_Game/issues/1404)

#### [WP-S010-005-071 — Reserve native entrance corridors against yard props and street lamps](https://github.com/sgoxel/The_Advisor_Game/issues/1408)

#### [WP-S010-005-072 — Render native residential furnishings in loaded lawful room views](https://github.com/sgoxel/The_Advisor_Game/issues/1409)

Candidate: the actual Lake House night room had an enabled 2.41 m ceiling lamp and bright shell bounce, but its worn washstand and sleeping pallet were outside the narrow direct cone and received no reflected fill. Reuse the physically admitted current room volume and lamp for a single shared furnishing material clone, wall-bound fade and diffuse-modulated reflected contribution; retain atlas, gamma, native geometry, prop and light counts, and access/power rules. Foreign/mixed groups fail closed, and OFF/owner/room/rebase are covered locally. Source checks only; paired normal-control visual and performance comparison pending. Related #1376.

#### [WP-S010-005-073 — Remove native residence doorway trim depth conflicts](https://github.com/sgoxel/The_Advisor_Game/issues/1414)

#### [WP-S010-005-074 — Add bounded window-directed furniture shadows indoors](https://github.com/sgoxel/The_Advisor_Game/issues/1442)

Use only admitted near indoor furniture with actual floor support and current native room/SEED ownership. Subtle contact shadow under diffuse window light; actual directional shadow where a window admits the direct ray. Keep room and object state, collision, mobile limits and lighting intact. Exact owner screenshot and criteria in #1442.

#### [WP-S010-005-075 — Seeded city wayfinding and public-building name signs](https://github.com/sgoxel/The_Advisor_Game/issues/1445)

First slice: native public wall name plates; street-junction directions and open-market/awning-mounted signs require a distinct native route/support receipt. Global SEED names come from the existing canonical building identity.

#### [WP-S010-005-077 — Improve themed interior material separation, directional light and contact shadow realism](https://github.com/sgoxel/The_Advisor_Game/issues/1451)

- Owner 28 Dec 11:37–11:41 TRT: hybrid existing directional dynamic fixtures + bounded fake directional falloff, translucent rounded floor-contact shadows under admitted nearby objects, weaker over existing window/direct cues, taper on ceiling, floor, walls and props, without a new dynamic shadow pass.
- Global enclosed material roles: distinct floor, wall, ceiling, native rock and other theme surfaces with shared metre-scale procedural albedo/height-normal/gloss. Keep geometry, support, glass, doors and packed emission state.
- Native illumination: subdued deep underground ambient without outdoor sun, warmer existing actual fixtures, no extra realtime shadow-casting lights. Reuse actual windows and lamp on/off authority; bounded cheap contact cues in later integration. Actual visual/performance acceptance remains pending.
- Generic native three-storey keeps: bounded diffuse daylight using two actual side/rear glazing panes with exact projected entry, native room and tile serial; no direct-sun caster authority while turret/stair occlusion is uncertified. Existing shader/material/draw budget unchanged; native tests and actual WebGL2 visual acceptance pending.
- Directional hybrid reflection: reuse the one actually selected dynamic native lantern and up to three other currently presented enabled native mounts with bounded max-combined warm room-local pools; near floor/props brighten, distant corners and particularly ceiling receive less. No new realtime lights, shadow maps, texture or draw; native and WebGL2 visual acceptance pending.

#### [WP-S010-005-079 — Keep valid vacant homes unoccupied and unlit](https://github.com/sgoxel/The_Advisor_Game/issues/1503)
- Use exact admitted home occupancy for existing local window/lamp lighting: genuine vacancy has no automatic lamp or window glow and no NPC, occupied homes retain existing schedule/manual state; no global scan or fake vacancy from provisional parcels. Actual paired occupied/vacant visual and normal live verification required.

## STAGE S011 — Living Fauna

### SEED habitats, animals & behavior
#### [WP-S011-001-002 - Unify SEED-driven fauna admission, movement and behavior through species profiles](https://github.com/sgoxel/The_Advisor_Game/issues/1460)

Candidate: common canonical habitat spatial buckets, shared schedule windows and native land corridor/authority queue; retain existing species identity, legal ground/water/air behavior and player-local bounds. Cache durable exact native route certificates, no fixed runtime owner/coordinate allowlist. Seven-profile subset (rabbit/gazelle/dog/wolf/duck/frog/pigeon) verified locally on two SEEDs, ready for mandatory source release and public behavior checks. Missing baseline wolves were a real admission defect rather than an equal FPS workload. Parent stays open for camera-local wolf regions beyond the startup region and generic legacy eagle/crow residency; no full-world per-species simulation. [Current candidate evidence](validation/shared-fauna-1460-2027-01-01.md). Shared immutable renderer road-fragment lookup: exact two-SEED native geometry and matched stable browser workload; [road validation](validation/renderer-road-fragment-1460-2027-01-01.md).

- [WP-S011-001-003 - Migrate rabbit and gazelle to shared living entity profiles](https://github.com/sgoxel/The_Advisor_Game/issues/1462): two SEEDs, actual eligible habitats and native supports, invalid/blocked route negatives, identical local identity/position and visible movement; same-settings EVPC performance gate.
- [WP-S011-001-004 - Migrate dog and wolf to shared living entity profiles](https://github.com/sgoxel/The_Advisor_Game/issues/1463): actual registered dwelling/pack authority, no foreign or absent sources, native movement and timing, equivalent local performance.
- [WP-S011-001-005 - Migrate pigeon, duck and frog to shared living entity profiles](https://github.com/sgoxel/The_Advisor_Game/issues/1464): actual SEED water, roof and habitat support, per-profile phase/movement, no fixed eligible-owner quota; equivalent ordinary scene and frame/work counts.


#### [WP-S010-009-005 - Add lightweight species-specific wildlife idle animation and short roaming](https://github.com/sgoxel/The_Advisor_Game/issues/1374)

#### [WP-S010-009-006 - Give house dogs alert patrols and animals field-of-view attention](https://github.com/sgoxel/The_Advisor_Game/issues/1375)

#### [WP-S010-009-007 - Animate wolf repeated leap and bite attacks](https://github.com/sgoxel/The_Advisor_Game/issues/1379)

- WP-S010-009-001 — Research SEED-faithful fauna identity, habitats, legal behavior & 3D mobile LOD ([#547](https://github.com/sgoxel/The_Advisor_Game/issues/547))
- WP-S010-009-002 — Show the required animals in plausible habitats ([#548](https://github.com/sgoxel/The_Advisor_Game/issues/548))
- WP-S010-009-003 — Add living dogs and wolves to the shared animal system ([#860](https://github.com/sgoxel/The_Advisor_Game/issues/860))

#### [WP-S010-009-004 - React to nearby FPS players with predator attacks and prey fleeing](https://github.com/sgoxel/The_Advisor_Game/issues/1373)
- WP-S011-001-001 — Target 50 visible-world animal groups per km² ([#933](https://github.com/sgoxel/The_Advisor_Game/issues/933))
