# WP-S007-003-004 water reflection verification

## Bridge-release integration (native Chrome on EVPC)

Public base: `6b24e1cf854aae3b9580ff2c52bc8933b61ac0ef`. Water shader blob: `6dca081f04cf3f419d65699acfa60bf3f9bb1284`. The existing terrain UV0 anchors both glint bands to the map rather than the camera origin. The existing small-ripple shading, wet-material guard, and shoreline blend remain in place. No new mesh, texture, sampler, or draw is required.

[Rendered frame review](evpc-anchor-v2-frames.jpg): the same view across each row at three animation phases. These are resized compositor frames, with brightness unmodified and no difference overlay. The measurements below compare highlight-on and highlight-off compositor frames at 12 identical phases, spaced 125 ms apart. Scene: `ADVISOR-0126-KERRAN`, Kerran river near 49.26290 S, 47.59513 W.

| View | Wet witnesses | At least one gain >2 luma | At every phase | Peak gain |
|---|---:|---:|---:|---:|
| 12:00 map, aligned | 10,699 | 949 | 0 | 3.64 |
| 01:16 map, aligned | 11,360 | 1,877 | 2 | 83.76 |
| 18:30 grounded FPS, aligned (+0.994 reflection dot) | 422 | 7 | 0 | 19.84 |
| 18:30 grounded FPS, off angle (-0.005) | 619 | 0 | 0 | 0 |
| 01:39 grounded FPS, aligned (+0.967) | 163 | 8 | 0 | 124.59 |
| 01:39 grounded FPS, off angle (+0.085) | 169 | 0 | 0 | 0 |

The FPS controls are two dry, grounded eye positions viewing the same river patch, not simply rotating in place. In the noon map check, no dry witness of 13,012 gained above 2 luma. In the moonlit map check, one of 13,659 canonically dry projected witnesses next to the shoreline gained +4.35; its screen position was ~3 pixels from the nearest wet witness. This comparison samples the projected canonical surface, not the render triangle that owns a boundary pixel.

The denser 24-phase moonlit repeat (250 ms spacing, 5.75 s) found **zero gain on all 13,717 dry-only projected pixels**. The earlier boundary witness was one of 35 pixels to which both wet and dry canonical samples projected; it is not an unambiguous land pixel. Of 11,493 wet-only pixels, 1,919 gained above +2 luma at least once, and one did so through all 24 phases. This supports localized flashes rather than a persistent sheet.

With fixed camera, clock, and four matched phases, a real ~92 m render recenter changed witness projection by at most 0.043 px. Positive wet-point overlap (Jaccard) was 0.710–0.754, versus 0.004–0.019 before anchoring. This is strong but not pixel-identical agreement. The 16 focused tests and strict production build passed. The earlier draft section is historical and is not used to validate this shader blob.

### Native WebGPU moon verification

At the same 12 paired phases, native WebGPU captured 24 map and 48 FPS frames at 1280 × 720, with no page error or fallback. In the 01:16 settled map, 1,836 of 11,360 wet witnesses flashed above +2 luma (peak +84.04), none at every phase. Two coarse nominally dry projections gained above +2; both were Riverbank within 3 screen pixels of the closest wet witness, including the pixel independently confirmed ambiguous in the denser WebGL2 check. The GPU test does not claim pixel-perfect shoreline identity. At 01:39 grounded FPS, the aligned view gave 10/163 intermittent wet witnesses (peak +124.59), none persistent. The off-angle control had zero above +2 among 169 wet witnesses. Results are functional graphics checks, not performance benchmarks.

## Earlier draft measurements (historical)

Issue: [#1012](https://github.com/sgoxel/The_Advisor_Game/issues/1012). Comparison base: `014439f`.
Scene: Kerran river (`ADVISOR-0126-KERRAN`; map center −49.26290°, −47.59513°). The clock and camera stay fixed per case. Water-highlight-on and highlight-off are paired at the same 12 animation phases, 125 ms apart. The test switch suppresses only water glints, not the underlying water colour, wave pattern, scene light or geometry.

The two strips are fixed crops of rendered frames at original brightness; they do not show a difference mask.

- [Noon map frame strip](map-day-tuned-wgsl.webp)
- [Sunset first-person frame strip](fps-day-tuned-wgsl.webp)

| View / local time | Backend | Observation |
|---|---|---|
| Top-down, 12:00 | WebGL2 | 627–2,353 pixels above +2 luma per phase, 5,957 at least once, none throughout all phases. Largest connected component: 103 pixels. |
| Top-down, 12:00 | WebGPU | 623–2,352 above +2 per phase, 5,953 at least once, none throughout. Largest component: 103 pixels. |
| Grounded first-person, 18:30 | WebGL2 | Same 1 m-radius river patch: 220 pixels lit at least once, none throughout, peak +43.54 luma. |
| Grounded first-person, 18:30 | WebGPU | Same patch: 216 lit at least once, none throughout, peak +44.47 luma. |

Both noon runs projected canonical wet and dry samples from the actual rendered Kerran terrain. Across 78 coherent dry samples adjacent to the river, the extra brightness was exactly zero in every phase. The ground camera at 18:30 had a reflection-vector dot product of +0.9868 in both backends. Near-water ripples still animate in the off-control. The shader change does not add a mesh, texture, or draw. These browser runs use software renderers, not physical device benchmarks.

## Moonlight and view angle

At 01:39 the exact same 1 m river patch was viewed from two dry, grounded eye positions. A reflection-vector dot of +0.9824 activates intermittent light; −0.5474 looks into the same patch from outside the reflected lobe. This tests the physical view angle, not merely rotating the camera from one position.

| First-person case | Backend | Ever above +2 luma | Persistent across 12 intervals | Peak luma gain |
|---|---|---:|---:|---:|
| Aligned | WebGL2 | 234 | 0 | 178.04 |
| Aligned | WebGPU | 221 | 0 | 178.04 |
| Off-angle | WebGPU | 0 | 0 | 0 |

The separate 01:16 map captures (pre-solar tuning) showed soft, intermittent glints in both renderers. The subsequent solar adjustment changes only the day-weighted map response; it leaves the FPS path and night-only setting intact. Comparison against the deployed 01:39 FPS control found about 21,000 persistent bright pixels before removing the steady moonlight sheen, versus zero afterward in the matched controlled viewport. The 05:00 no-caster WebGL2 capture found zero added brightness across 349,327 coherent water-colored samples.

To review in play: use the Kerran seed, approach the named riverbank, look along and then across the moon or sun reflection, and switch between first-person and the closest top-down view. The white sheet should not return, the shoreline should not flash, and the underlying small ripples should still be visible.
