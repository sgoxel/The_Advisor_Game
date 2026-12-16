# Kerran bridge deck depth (WP-S005-002-003, #1011)

[Matched WebGPU views](webgpu-before-after.jpg): left bank, right bank, three-quarter, and along the deck. Both captures use seed `ADVISOR-0126-KERRAN`, bridge vicinity 49.26290° S, 47.59513° W, fixed fantasy noon, and the same camera poses after the scene finished loading in each view. The comparison uses camera positioning only, not walking. Before is the walking fix alone (`fd8d832`, #1122); after adds deck depth (`f1b8211`). Neither is the live build.

## Walking and geometry

| Renderer | Outbound | Return | Wet frames out / back |
| --- | ---: | ---: | ---: |
| WebGL2 | 88.322 m | 87.977 m | 93 / 87 |
| WebGPU | 88.313 m | 87.986 m | 87 / 87 |

The character stayed grounded on every wet frame and ended on dry ground on both legs, with the deck owner cleared on exit. Browser traversal recorded no page errors. The same bridge top owns footing. The sides and underside add six render triangles per refined segment at 0.48 m depth, using the existing draw and material.

A native index audit after mesh conversion found none of the six shell triangles as obstacles; removing only the collision exclusion made all six appear. All eight material-identified rail triangles remained in the normal obstacle index. Five focused bridge/native tests passed. The broader comparison included one pre-existing dry-road strip assertion that also fails on the parent and the published revision.

The Alderwick scoped native support checks passed (6/6), and the existing crow fixtures matched all 29 streamed tile receipts and 9/9 model requests without fallback. A separate play-through of the strict production build displayed the eagle and all four crows.

In a separate parent replay the player reached dry ground but stopped 0.38 m short of the scripted outbound marker. That replay was not used for the image comparison, and no change to the walking fix is claimed here.

These results do not establish hardware performance or resolve the separate flicker report (#1010).
