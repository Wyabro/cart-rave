# GFX-1D · Storerooms HDR checks

Night Shift and Red Rock Rim now use HDR automatically on High and Ultra. Chrome reported WebGL High and native WebGPU Ultra on both arenas without a bloom override. Medium, High Lite and Low retain their existing behavior. ACES is unchanged.

Wyatt approved Storerooms HDR on High and Ultra. Select `?bloompipe=display` for the previous effect. The threshold is 1.12, transition width 0.32, strength 0.42 and radius 0.38. The gradual transition limits changes as the ceiling lights dim. Their programmed flicker, the VHS effect, exposure, void lighting and cart materials are unchanged.

## Results

Local build index-CNZ6ya81. QA passed with 3,057 tests. Chrome on an RTX 4090 used a 2880 × 1620 canvas. Each drive used the same ten-second input sequence. In the center aisle, a local diagnostic hook switched modes within one game. After warm-up, eight 3.5-second windows alternated in display / HDR / HDR / display order and then the reverse. The timing table averages each metric by mode except the longest frame. Timing excludes pixel capture. Both backends also resized to 1280 × 720 and back.

Pixel checks used separate seven-second windows per mode and view, sampling the rendered canvas at 160 × 90. Dark pixels have luminance below 6 on a 0–255 scale. A black frame exceeds 95% dark pixels. Flash flags count a jump over 8 brightness levels with an immediate return within 4. Review flags count large changes or dark regions, including a dark center. The moving views cover different cart interactions.

Checked 16,570 frames, including 7,886 HDR frames.

| Tier | View | Bloom | Frames | Max dark area | Black frames | Flash flags | Review flags |
|---|---|---|---:|---:|---:|---:|---:|
| High | center | display | 1632 | 2.5% | 0 | 0 | 0 |
| High | center | hdr | 1548 | 2.9% | 0 | 0 | 0 |
| High | ceiling | display | 1373 | 1.7% | 0 | 0 | 0 |
| High | ceiling | hdr | 954 | 2.0% | 0 | 0 | 0 |
| High | drive | display | 1717 | 55.9% | 0 | 0 | 6 |
| High | drive | hdr | 1621 | 63.3% | 0 | 2 | 15 |
| Ultra | center | display | 1779 | 2.4% | 0 | 0 | 0 |
| Ultra | center | hdr | 1660 | 2.5% | 0 | 1 | 1 |
| Ultra | ceiling | display | 1031 | 2.8% | 0 | 0 | 0 |
| Ultra | ceiling | hdr | 978 | 12.6% | 0 | 0 | 0 |
| Ultra | drive | display | 1152 | 51.4% | 0 | 0 | 2 |
| Ultra | drive | hdr | 1125 | 78.6% | 0 | 1 | 9 |

### Ten-second drives

| Arena | Run | FPS | Median ms | P95 ms | P99 ms | Slowest 1% FPS | Longest ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Storerooms High | display-store | 277.2 | 3.6 | 3.7 | 3.7 | 138.1 | 42.8 |
| Storerooms Ultra | display-store | 274.2 | 3.6 | 3.7 | 7.1 | 100.4 | 35.7 |
| Storerooms High | hdr-store | 277 | 3.6 | 3.7 | 3.7 | 136.7 | 35.8 |
| Storerooms Ultra | hdr-store | 270.8 | 3.6 | 3.7 | 7.2 | 89.7 | 35.7 |

### Center aisle

| Arena | Run | FPS | Median ms | P95 ms | P99 ms | Slowest 1% FPS | Longest ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Storerooms High | display | 279.7 | 3.6 | 3.7 | 3.7 | 236.45 | 7.3 |
| Storerooms High | hdr | 279.38 | 3.6 | 3.7 | 4.55 | 237.45 | 7.3 |
| Storerooms Ultra | display | 279.73 | 3.6 | 3.7 | 3.7 | 240.63 | 7.2 |
| Storerooms Ultra | hdr | 280.05 | 3.6 | 3.7 | 3.7 | 264.1 | 7.2 |

## Follow-up

The fixed Ultra view caught a passing cart. Drive flags included falling through a shaft and cart impacts. A repeat with carts parked across 5,256 frames produced no flags. The largest frame-to-frame change in mean brightness was 0.07. This test found no recurring bloom flicker.

A separate stress check rendered the same scene twice with bloom disabled and enabled. Of 4,507 pairs, 26 High frames and one Ultra frame exceeded 95% darkness. All were also dark with bloom disabled. The saved camera positions for those events were below the floor in the intended dark void. The Ultra paired readings were identical across modes, so the separate display and HDR runs provide the stronger Ultra comparison. No full-screen bloom blackout was isolated. These results cover one GPU and cannot exclude a fault on another driver.

Open `.diag-captures/gfx1d/review.html` for six comparisons and the driving samples. Local raw evidence lives in `.diag-captures/gfx1b/` under display-store, hdr-store, hdr-watch, hdr-park, hdr-storecatch and auto-approved. The local server logged external DNS and service failures. No missing game assets, page errors or shader builder warnings were reported in the main comparisons.
