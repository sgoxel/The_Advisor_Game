# World surface textures: coverage and budget

Tracking issue [#1217](https://github.com/sgoxel/The_Advisor_Game/issues/1217). Source baseline, not visual or performance sign-off.

| Family | Current route | Next check |
| --- | --- | --- |
| Ground, grass, soil, rock, sand, snow, path | `src/surface-detail.ts`, `src/surface-presentation.ts`, `src/geometry-core.ts` | Shared procedural color/normal, with distance fade. Verify near-FPS transition per biome (#1133). |
| Forest stands and glades | `src/forest-texture.ts`, `src/forest-cover.ts`, `src/world-core.ts` | CPU value noise uses WORLD_SEED via coordinateValue. Check ground color versus tree density through streaming. The layout seed is not an input to every shader. |
| Water and shores | `src/surface-detail.ts` | Reuse ripples and shore patterns; no new geometry or opaque coating. |
| Facade, wood, glass, metal, roofs | `src/surface-detail.ts`, `src/surface-presentation.ts`, `src/world-metal.ts` | Existing shared color/normal classifier; audit ambiguous dark gray surfaces before adding metalness. Glass and stone stay nonmetal. |
| Houses and other building interiors | `src/residence-shell.ts`, `src/residence-lived-in-plan.ts`, `src/main.ts` | Install explicit material recipes in the existing indoor pass rather than reusing the outdoor classifier. Audit enterable castle, chateau and warehouse coverage separately. |
| Cave, mine, dungeon, fixtures | `src/cave-shell-mesh.ts`, `src/mine-shell-geometry.ts`, `src/moss-cave-material.ts` | Distinguish natural stone, worked stone and structural timber. Follow #1216, #1204, #1198; don't overpaint fixtures. |
| Plant cards and trunks | `src/foliage-card-material.ts`, `src/conifer-crow-atlas.ts`, `src/eagle-native-atlas.ts` | Preserve alpha cutouts and budget already allocated to atlases; compare the near profile. |
| Props, clothing and characters | `src/surface-presentation.ts`, `public/characters/models.json`, `public/models/npcs/manifest.json` | Inventory existing model/embedded materials before adding maps. Preserve authored identity. |

Use existing vertex color or shared procedural albedo first. Add near-only normal/roughness where a matched screenshot demonstrates a difference. Use an authored atlas only when smaller options fail, verify actual compressed bytes and residency, and load it only as needed. Keep dry rock, soil, glass and wood nonmetallic. Seed variants must remain stable through view changes and streaming.

Each slice adds no triangles, draws, shadows or startup requests. Compare warm p95 frame times and cold startup/approach on EVPC (Cloud PC fallback; never sgserver) under matched native WebGPU and Low WebGL2 conditions. A repeatable regression blocks shipment; noise between samples is not a guarantee of zero cost.

Start with an exterior wall where timber and stucco meet, and with the Millwell interior timber/stone material gap. Compare the same angles before/after without changing lighting. Keep each change separately verifiable and publish only after two positive checks and verification through the ordinary public URL.
