# Shared renderer road-fragment query validation — 2027-01-01

Parent: WP-S011-001-002 / #1460. This is an exact reusable renderer geometry lookup, not an NPC route-policy change. Tested source 5accb4fa7a5dfecceded5cea322333b3322a824c; reproof baseline 6405c8b46d7ff89fb2a0e23c9e4d52bc5bb38eef. Source base db940c95 matches public merge 7ab8ad0b's tree.

## EVPC receipts

- Independent actual terrain parity on ALDERWICK (73) and KERRAN (72): 145 exact ordered fragment/station queries, 2,150,255 legacy fragment scans versus 2,262 reference tests and 452 matches. Aggregate query time 255.94 ms to 3.55 ms, excluding one-time per-realm index construction (37.9 / 40.2 ms). No claim of 70x FPS or startup gain.
- Production native A/K: twelve full emitted geometry and metadata hashes matched the independent legacy harness, covering road-rich, bridge, tile seams and wilderness. One index build, eleven cache hits and twelve queries per realm. Forced and oversized fallback preserved exact sequence. Nine focused tests and TSC passed.
- Actual protected native eagle 6/6, 28 legs, and crow 58/58 exact hashes; strict release build passed with three rabbit proofs. Only reproof manifests changed for these protected assets.
- Matched reverse-order real WebGL2 A/K: equal stable geometry, actor identity/position/draw counts/frame workload; bridge A 4.036 to 4.017 s, K 4.315 to 4.382 s. ALDERWICK cached reentry 0.735 to 0.727 s; both variants had 49 A / 63 K cache hits and zero generation. K immediate reentry timing not comparable; no claim. Matched first focus A 16.277 to 16.591 s, K 49.951 to 51.095 s, small difference. Earlier unmatched first-focus outlier A 15.935 to 21.515 s had changing resident admission and draw workload, not an equivalent frame benchmark. No measurable frame-rate gain claimed.
- Owner 23:18 TRT: prioritize repeat loads, runtime fluidity and removing redundant work, not minor first-generation variation. Do not treat this small first-focus difference as release blocker. #1478 separately corrects unnecessary unseen historical NPC route computations under the existing owner schedule/1000m rule; no change to NPC route semantics in this release.

Final steps: mandatory normal CI and actual parameterless public behavior verification before claiming live. Parent #1460 remains open for broader fauna authority work.
