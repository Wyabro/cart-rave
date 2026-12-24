# GFX-3 directional shadows

See [default shadows](#default-shadows) for current behavior. The preview switches and results below describe earlier builds.

## Night Shift preview

Based on 6a70f769 and the earlier 48061a58 experiment. Codex self-review on RTX 4090. Build gameBoot-D3mHW2Ka.js. Use ?room=solo&level=rooftop&preset=high&renderer=webgl&shadows=1&diag=1 or Ultra with renderer=webgpu. Remove shadows=1 for the baseline.

The rooftop uses nightShadows.js, debugParams and qualityTiers for a live 2048 map. The local cart contributed one body, four wheels and six cargo meshes instead of the earlier 24 meshes. No cart material changes. contactShadows.js samples only the six raised surfaces in this preview. The circle stays centered and aligns with the surface. No simulation changes.

High and Ultra fixed driving views on the deck and ramp put the contact center at 3.445 and about 2.184 m respectively. Both were 0.045 m before. Both crest drives passed on both tiers. Captures under .diag-captures include pairhigh.jpg and pairultra.jpg (off left, on right). Dynamic lights, NPCs and particles vary.

| Four-cart Solo Classic, 1080p, 5.5 s | Off p95 / max ms | On p95 / max ms |
| --- | --- | --- |
| High WebGL | 7.6 / 72.4 | 13.3 / 91.8 |
| Ultra WebGPU | 7.6 / 199.7 | 7.6 / 208.8 |

See .diag-captures/frame-gaps-c1xqss and frame-gaps-yAkfNl. Both Ultra gaps started near 2.525 s after similar pipeline requests. No script long task was recorded. This does not establish cause. A separate 1600 × 900 stationary start peaked at 67.2 ms on and 14.4 off for Ultra. High on peaked at 21.4. These short frame intervals do not isolate GPU shadow cost.

Build, typecheck, 3,885 tests and code checks passed. Regenerated the stale architecture manifest and passed architecture, health and replay checks separately (Classic 200, host 600, Blue Light 9,000). Keep disabled by default. Codex to profile GPU cost, repeat Ultra motion, check edge and airborne transitions, rematch, midrange and Friends. Independent review and Wyatt visual decision open.

## Night Shift optimization

Wyatt approved the appearance. Retain the 2048 map, all casters and live updates. stageContact.js indexes upward faces once in one-metre cells. 6,000 browser samples compared with b29ff147 had identical heights and normals, including 2,145 surface hits. Seven batches of 1,200 samples on the same four-cart route gave median High 63.5 to 0.3 ms and Ultra 76.6 to 0.3 ms. This measures only the contact queries. Both ramp crest drives passed on both tiers. Logs in .diag-captures/base.log and after.log. One stationary High start reached 103.8 ms during testing.

An Ultra drive still paused for 225.9 ms near 2.49 s after the contact change. Pipeline IDs 291, 312 and 313 mapped to the rooftop cisterns and marquee. Include these objects in the hidden WebGPU render in levelOrchestration.js. Restore culling immediately after. The two 5.5 s Ultra driving repeats peaked at 85.9 and 65.5 ms with zero new pipeline requests. High peaked at 65.1 ms. See frame-gaps-mmfsSS, qCkw3z and W2vOIW under .diag-captures. Typecheck and 20 focused tests passed. This does not measure loading cost, isolate GPU time or rule out other pauses. Midrange, independent review and multiplayer remain open.

## Sundial Station

Local preview on codex/night-shadow-pass. Shared arenaShadows.js now owns both dynamic maps. Night Shift keeps its moon settings. Sundial uses the existing moving sunset key with a separate light-space fit. The deck, cap, podium and booth slabs receive shadows. Booth legs, slabs, podium, carts and cargo cast. The blade keeps its original single shadow. stageContact.js follows the podium triangles. No simulation, networking or scoring edits. Preview only with shadows=1 on High and Ultra.

Codex self-review in .diag-captures on RTX 4090. Four-cart Solo Classic 1080p drives of 5.5 seconds. Compare frame-gaps-Y4o8J5 (off), 6G693q (on) and GwRfwI (High repeat). High peak 69.4 to 122.7 ms with two gaps above 100 ms. The High run overlapped a separate capture session. Isolated repeat 88.1 ms. Ultra peak 106.2 to 78.6 ms. Original matched run p95 intervals rose from 4.6 to 9.7 ms on High and 6.1 to 10.5 ms on Ultra. Do not infer sustained rates from these samples.

Checked paired 1600 by 900 driving views on the deck, podium, slope and edge (sun, cap, bank, edge files). Contact center rose from 0.045 to 0.545 m on the podium and about 0.283 m midway up the slope. 2048 maps on both tiers. All eight corners through 15 m height tested at both sun drift limits. Full QA passed 3,887 tests and Classic 200, host 600 and Blue Light 9,000 replays. Both local High links reached play on final gameBoot-CpFU7Rh3.js. Instrumented timing runs preceded a return field order correction for the existing bollard test. No changes to that test.

Wyatt reviews the sunset and platform. Repeat timing on midrange hardware, isolate shadow GPU cost, verify multiplayer and rematches and get independent review before enabling by default.

## Lighter cart contact

GFX-3 self-review. arenaShadows.js supplies a 0.25 multiplier to contactShadows.js only while the dynamic map is active. Keep the original height and edge fades. On Sundial High, the same parked cart measured 0.544 then 0.136 on both the deck and cap. See .diag-captures/quarter-cap1.png and quarter-cap0.25.png. Typecheck, build gameBoot-D9d_9MIn.js and 28 focused tests passed, including High and Ultra tier changes and disposal in nightShadows.test.js. Both High local links reached play. Wyatt reviews the appearance. Independent review remains open.

## Sundial batching

GFX-3 self-review on 0e6697c3 plus zanzibarPlatform.js. Four permanent booth slabs and sixteen legs share two instanced meshes. Preserve collision bodies, materials, rail and canopy visibility, 2048 map and contact opacity. 53 focused tests passed.

At 1920 by 1080 on the RTX 4090, four-cart Solo starts (five seconds) showed 20 box casters before and two batches containing all 20 after. High peak 68.7 to 60.3 ms and p95 6.6 to 6.2 ms. Ultra peak 17.1 to 15.5 ms and p95 8.7 to 5.7 ms. These are single samples with variable opponents. They do not isolate GPU time. See .diag-captures/old-sun.log, new-sun.log and batch-pair.jpg. Full rounds, independent review and midrange hardware remain open.

## Red Rock Rim

GFX-3 self-review. arenaShadows.js now handles slickrockDivide using the original sun, map bounds and bias. qualityTiers.js keeps static maps on Medium and High-Lite at 1024 and normal High and Ultra at 2048. Low stays off. With shadows=1 in play, High and Ultra update the 2048 map for moving casters. The indexed cap supplies contact height and slope. Cart contact keeps the approved 25% multiplier only in that dynamic mode. No collision or scoring changes.

RTX 4090, 1080p, four-cart Solo Classic, first five seconds. High WebGL peak 87.4 to 86.1 ms and p95 5.0 to 4.1 ms. Ultra WebGPU peak 38.1 to 34.6 ms and p95 4.3 to 5.6 ms. Single samples with different cart paths are not GPU cost measurements. See .diag-captures/old-rock.log, new-rock.log and rock-pair.jpg. Discard the staged side view that used the center height on a slope. The corrected ride used the surface height and hop input. High and Ultra contact opacity went from about 0.138 to 0.100 during the jump and the circle disappeared beyond the rim. See rock-ride2.log and rock-trio.jpg.

Build gameBoot-aA7NjNBO.js, QA 3,892 tests, Classic 200, host 600 and Blue Light 9,000 replay steps passed. All three local preview links reached play. Wyatt checks appearance. Keep independent, full round, midrange and multiplayer checks open.

## Red Rock optimization

Wyatt approved the Red Rock preview. Self-review of slickrockArt.js and slickrockDivide.test.js. The fixed sun and five stationary scenery batches allow one bounds check at the first shadow draw. Skip the trailing instances whose entire bounds miss the map, then restore the camera count. Keep edge intersections, colors, original order and tier limits. 18 focused tests passed.

On High WebGL and Ultra WebGPU, shadow callbacks reported boulders 346 to 110, junipers 1,926 to 1,244, cottonwoods 294 to 0, trunks 237 to 59 and posts 38 to 0. Those five groups dropped from 79,692 to 30,020 submitted triangles per shadow pass. This excludes other objects. Four-cart 1600 by 900 Solo starts peaked at 74.1 and 38.1 ms respectively (five seconds). These samples do not prove a frame rate gain. See .diag-captures/trim.log and trim-pair.jpg.

## The Last Checkout

Selected for its existing directional sun. Opt-in High and Ultra only. Self-review covered arenaShadows.js, debugParams.js, lastCheckout.js, lastCheckoutArt.js, checkoutFinish.js and nightShadows.test.js. Keep the original sun angle. Receive shadows on the counter, tiles, belts, rails and scanner. Skip the extra painted disk while the shared contact shadow runs at 25%. Skip the preview setting without a shadow renderer. The first QA run caught that case in the belt test.

Four-cart Solo Classic, 1600 by 900, five seconds on RTX 4090. High WebGL and Ultra WebGPU both used a live 2048 map. Peak frame intervals were 92.7 and 73.2 ms. These are single runs. Inspect .diag-captures/checkout-after.log and paired-tile.jpg, paired-belt.jpg and paired-scanner.jpg. The cast shadow is clearest on the pale tiles. Wyatt checks the look next. Independent review, full rounds, midrange and multiplayer checks remain open.

Build gameBoot-7fgqkePl.js passed. Both local links reached play. QA passed all 3,894 tests and replay checks.

## Checkout optimization

Wyatt approved the appearance. Self-review of arenaShadows.js and nightShadows.test.js. Request one map refresh per arena update so the WebGPU mirror can share the main camera map. Keep 2048 and the original shadow settings. In four-cart Solo starts at 1600 by 900 on RTX 4090, shadow.updateMatrices calls per observed frame went from 718/359 to 382/382 on Ultra and 368/368 to 420/420 on High. The 2.6 second samples measure duplicate work, not sustained performance. See .diag-captures/pass-count.mjs and once-pair.jpg. 22 focused tests passed.

## The Storerooms

Self-review covered backroomsSupermarket.js, arenaShadows.js and nightShadows.test.js. The opt-in High and Ultra preview redirects 0.72 of the warm hemisphere light toward the floor. This keeps the upward-facing tile contribution steady while changing side lighting. Keep the blue rim and fixture budget. Use a short cast shadow, 25% contact strength and one map per update. Low, Medium, High Lite and menu retain the old lighting.

On RTX 4090, 1600 by 900 four-cart Solo starts, Ultra went from 470 shadow updates in 235 frames to 300 in 300 frames. High measured 371 in 371. Short samples count work only. Driving views at the pit and center aisle show a subtle shadow. See .diag-captures/aisle-final.jpg and aisle-ultra.jpg. Build gameBoot-B6obFWaH.js reached play on both arenas. QA passed 3,895 tests and replay checks. Wyatt checks appearance next. Independent review, full rounds, midrange and multiplayer checks remain open.

## Storerooms optimization

Wyatt approved the ceiling shadows. Self-review of arenaShadows.js and nightShadows.test.js. Align the shadow camera with the square floor. Reduce the map from 2048 by 2048 to 1536 by 1664 (39.1% fewer pixels). Sampling stays above 18 pixels per meter on both axes. All corner tests passed up to 15 m. Compare .diag-captures/fit-high.jpg and fit-ultra.jpg. One update per frame in 314 High and 295 Ultra frames. Short Solo p95 frame intervals on RTX 4090 at 1600 by 900 went from 9.3 to 12.6 ms and 15.3 to 15.6 ms respectively. This saves map storage. No frame rate gain established.

## Cart Rave

Self-review covered arena.js, arenaShadows.js and nightShadows.test.js. Reuse the vinyl detail geometry with a transparent shadow material. A zero-intensity directional light casts the cart silhouette without adding light to the booths or vinyl. Keep quarter-strength contact and one map update per frame on High and Ultra. The label shows the cast most clearly.

Four-cart Solo, 1600 by 900 on RTX 4090. One map update per frame in 103 High and 197 Ultra frames. Driving views covered the vinyl, center label and hole on both tiers and outer rim on High. See .diag-captures/rave-edges.jpg and rave-verify.jpg. Build gameBoot-93cB5pd8.js reached play in Cart Rave and The Storerooms. QA passed 3,896 tests and replay checks. All six previews are local and opt-in. Wyatt checks Cart Rave next. Independent review, full rounds, midrange and multiplayer checks remain open.

## Cart Rave optimization

Wyatt approved the record shadows. Self-review of arenaShadows.js and nightShadows.test.js. Crop the shadow camera to the 26.4 m radius plus margin. Map storage drops from 2048 by 2048 to 1920 by 1792 (17.97% fewer pixels). The sampling rate stays above 34 pixels per meter horizontally and 35 vertically. Checks cover 64 positions at floor level and 15 m. High and Ultra show the silhouette on the label in .diag-captures/six-label-pair.jpg. This measures map storage, not an FPS improvement.

Build gameBoot-CBDlPBPy.js reached play. QA passed 3,896 tests and replay checks. The first Ultra sample had too few frames. Waiting for 45 frames before driving gave 86 updates in 86 frames. The local static preview returned 404 for /api/analytics. Gameplay continued. See .diag-captures/repeat-rave.log. The six-arena check also found duplicate Night Shift updates on Ultra.

## Six-arena driving checks

Self-review of arenaShadows.js and nightShadows.test.js. Night Shift Ultra made 686 shadow updates in 343 frames. Reuse the map for the reflection until the next arena update. Repeat both Night Shift checks after the fix. No other profile changed in this second checkpoint.

Short four-cart Solo drives on RTX 4090 at 1600 by 900. The table shows observed frames for each accepted run. Each run recorded one shadow update per frame on average, 11 local cart casters and contact scale 0.25. Checked driving captures and map dimensions. Some runs overlapped QA or another browser. These counts do not measure steady frame rate.

| Arena | High WebGL | Ultra WebGPU | Map |
| --- | ---: | ---: | --- |
| Cart Rave | 124 | 86 | 1920 x 1792 |
| The Storerooms | 451 | 292 | 1536 x 1664 |
| Night Shift | 156 | 98 | 2048 x 2048 |
| Sundial Station | 518 | 380 | 2048 x 2048 |
| Red Rock Rim | 555 | 598 | 2048 x 2048 |
| The Last Checkout | 349 | 325 | 2048 x 2048 |

See .diag-captures/six-fit.log, repeat-rave.log and roof-fit.log. The final build gameBoot-DkQ3bDe5.js reached play on Night Shift and Cart Rave. QA passed 3,896 tests and replays (Classic 200, host 600, Blue Light 9,000 steps). Preview stays opt-in. Full rounds, midrange GPUs, multiplayer and independent review remain open.

## Default shadows

Wyatt approved the six arenas. High and Ultra enable moving cart shadows without a URL switch. Use `shadows=0` to compare the original appearance. Low, Medium, High Lite, menu previews and static Red Rock scenery keep their previous behavior. Self-review covered debugParams.js, arenaShadows.js and their tests.

All 12 four-cart Solo driving checks passed without shadow or diagnostics parameters at 1600 by 900 on RTX 4090. High used WebGL and Ultra used WebGPU. The 2,160 sampled frames had 2,160 map updates. All samples used the expected map dimensions and 25% contact scale. The static server returned 404 for /api/analytics on Cart Rave Ultra. Play continued. Additional controls confirmed full contact scale on Low, Medium and High with shadows=0. See .diag-captures/default.log and default-control.log. These short checks do not measure sustained frame rate.

Build gameBoot-BEySq2Ki.js reached play on Night Shift and Cart Rave. All 3,905 tests and Classic 200, host 600 and Blue Light 9,000 replay steps passed. Next check Night Shift reflection cost and visibility on rematch. Independent review, full rounds, multiplayer and midrange testing remain open.

## Night Shift reflections

GFX-4A local comparison on High WebGL and Ultra WebGPU. Self-review covered nightShiftMaterials.js, rooftop.js, nightShiftEffects.js, storeroomsNightShiftTsl.js and nightShiftEffects.test.js. Three reads green for roof roughness. Reuse red for the roof runoff and blue for the membrane grain. Both renderers now vary reflection strength, distortion and blur using those channels. The flat mirror stops inside the coping. The reflection pass skips atmospheric sprites, steam, updrafts and party motes. The driving view retains them. WebGL clips unused rows with a margin for distortion and blur. WebGPU resets the target scissor during its resize step, so it keeps the full image.

Four staged carts at 1600 by 900 on RTX 4090. The 800 by 450 mirror drew once per frame. In the center and side views WebGL used 306 and 300 of 450 rows. The edge view used all rows. Median CPU time inside the nested render at the center was 1.3 to 1.2 ms on High and 2.3 to 1.9 ms on Ultra. These 1.8 second samples vary by cart, scene and load. They do not isolate GPU time or establish an FPS improvement. See .diag-captures/wet-base.log and pool.log. An optional local analytics request returned 404 during the staged Ultra edge check.

Build gameBoot-BGs_IqbZ.js reached play on both tiers. Previous comparison build gameBoot-BEySq2Ki.js. All 21 focused tests, 3,907 full-suite tests and replay checks passed. Check the center, ramps and rim in PLAYTEST.md. Wyatt reviews the appearance. Independent review, midrange hardware and multiplayer checks remain open.

High and Ultra each completed a four-cart Solo round and began a rematch with one visible roof mirror and no logged browser errors. Early texture counts changed from 82 to 83 on High and stayed at 97 on Ultra. One rematch cannot establish long-term memory stability. See .diag-captures/wet-match-high.log and wet-match-ultra.log.

## Night Shift reflection optimization

Wyatt approved the wet roof. Self-review of nightShiftEffects.js and nightShiftEffects.test.js. Use the existing recordCartReflections batches during the mirror draw only. Restore wheel and grocery visibility in finally and dispose both batches on tier changes. All 13 focused tests passed. In the four-cart center view the reflection dropped from 172 to 88 draw calls on High and 172 to 90 on Ultra. Triangle counts went from 504,476 to 162,126 and 476,186 to 144,830. These are sample counts, not FPS measurements. Cart cosmetics vary. In the four staged views on each tier, no shadow matrix update ran while replacement wheels were visible. See .diag-captures/pool.log and batch.log.

High and Ultra each completed a 150-second Night Shift Solo round and started a four-cart rematch with one mirror and no reported errors. See local batch-rematch-high.log and batch-rematch-ultra.log in .diag-captures.

## High ambient occlusion

GFX-4B adds soft shading to nearby recesses. WebGL High enables it by default with Post FX on in all six arenas. Use `ao=0` to disable it. Ultra keeps its existing effect. src/highAmbientOcclusion.js reuses scene depth in both composer buffers. Three.js GTAOPass runs at half width and height before bloom. The blend protects neon and sky and fades from 18 to 42 world units. src/main.js and src/scene.js synchronize quality and Post FX. src/utils/debugParams.js handles the override.

Self-review included driving views and a same-frame comparison. The instrumented High run covered all six arenas with no invalid samples or WebGL errors. A 1237 × 721 resize gave a 619 × 361 buffer. See .diag-captures/ao-confirm.log. Tests cover debug flags and pass lifetime. Wyatt approved the default. Midrange timing is still open. Independent review remains open.
Build, type checks, project checks and replay regression passed. The suite passed 3914 of 3915 tests in one run. One server test timed out. All 14 tests in beacons.test.js passed on a separate run.

### High buffer optimization

Wyatt approved the look. GFX-4B changes src/highAmbientOcclusion.js and tests/misc/highAmbientOcclusion.test.js. The raw and filtered shading buffers use R16F instead of RGBA16F. The noise filter reads the red channel as luminance. The shader still uses eight samples per stage. All six arenas share this path. Shadow settings and the Ultra path stay unchanged.

At 1920 × 1080 internal resolution, two 960 × 540 buffers require 2,073,600 bytes instead of 8,294,400 bytes before driver allocation overhead. This saves 75% of these two color attachments. It excludes scene depth and other targets. Batch timings varied. No frame rate gain is claimed.

Self-review on WebGL High in Chrome used one frozen driving view per arena. Render fresh scene depth before comparing both formats. The earlier post-frame test had cleared depth and was discarded. In .diag-captures/ao-fresh.log, five filtered 800 × 450 maps matched exactly. One sample in The Storerooms differed by 0.0004883. All six produced shading and resized to 619 × 361 without WebGL errors. Build, type checks and 39 focused tests passed. Independent review and midrange hardware checks remain open.

## Night Shift color grading

Use `nightGrade=0` to compare the original look. src/config.js sets a cool shadow tint, a small magenta highlight tint and a gentle lift in dark areas. src/scene.js selects this curve only for rooftop. Both renderers use the existing final shader. Exposure, bloom, reflections and UI stay unchanged. src/utils/debugParams.js holds the preview switch. Tests in tests/misc/colorGrade.test.js and tests/diagnostics/debugParams.test.js check defaults and switching arenas on both backends.

Self-review compared the same driving frame with the curve off and on at 1600 × 900 on WebGL High and WebGPU Ultra. The roof has more blue separation. The boost arrows and cart colors remain visible. See local .diag-captures/grade-rooftop-{high,ultra}-{0,1}.jpg. Wyatt approved the look. Independent review is open.

## Sundial Station color grading

Use sundialGrade=0 to compare the original colors. src/config.js adds amber highlights and cooler deck shadows on Sundial. src/utils/debugParams.js and src/scene.js select the preview. Tests cover both renderers and arena changes.

The shared WebGL and WebGPU shaders in src/scene.js and src/webgpu/webgpuBackend.js skip exponential highlight compression when all three components are at or below 0.86. The original function returns the input in this range. No frame rate gain is established.

Self-review compared the original and optimized curves on frozen Night Shift driving views at 1600 × 900. Ultra matched exactly. On High, 18,531 pixels differed by at most one step per 8-bit channel. Sundial Station retained strong glare facing the sun. The yellow platform markings stayed visible in the sampled views. See local .diag-captures/sun.log and sun-links.log. High and Ultra reached gameplay in the release build. Build, full QA, 3,915 tests and replay checks passed. Wyatt approved Sundial. Independent review and midrange timing remain open.

## Red Rock Rim color grading

The approved Red Rock Rim profile uses the warmer sandstone, cooler shaded rock and softer contrast. src/config.js holds the alternate profile. src/utils/debugParams.js and src/scene.js select it only on slickrockDivide.

For Sundial and the other graded arenas, src/scene.js computes the slope and offset once per arena change. The WebGL shader and src/webgpu/webgpuBackend.js use the same packed values. This moves a multiply and subtraction out of the pixel calculation. The source change does not establish a frame rate gain. tests/misc/colorGrade.test.js checks the original equation at five brightness levels on both backends. tests/diagnostics/debugParams.test.js covers the switch.

Self-review used 1600 × 900 frozen driving views. Sundial matched on Ultra. On High, 15,658 pixels differed by at most one step per 8-bit channel. Both Red Rock Rim views retained tire tracks and visible canyon detail. Both tiers reached Solo gameplay in the local production build. See .diag-captures/rim.log and rim-links.log. Build, full QA, 3,915 tests and replay checks passed. Wyatt approved Red Rock Rim. Independent review and midrange timing remain open.

## The Last Checkout color grading

The approved grade has brighter midtones, cooler belt shadows and less yellow in the highlights. src/config.js holds the preview. src/utils/debugParams.js and src/scene.js select it only for lastCheckout.

For Red Rock Rim and all other graded arenas, src/scene.js computes the difference between highlight and shadow tints once on arena change. WebGL and src/webgpu/webgpuBackend.js use the same difference to interpolate colors. No frame rate improvement is established. tests/misc/colorGrade.test.js checks both renderers at four blend weights and tests/diagnostics/debugParams.test.js checks the preview switch.

Self-review compared frozen Red Rock Rim driving views at 1600 × 900. High differed at 42,933 pixels and Ultra at two pixels. The maximum change was one step per 8-bit channel. The Last Checkout passed High and Ultra Solo startup and a High drive to the edge. See .diag-captures/co.log, co-links.log and co-edges.jpg. Build, full QA, 3,915 tests and replay checks passed. Wyatt approved The Last Checkout. Independent review and midrange timing remain open.

## The Storerooms color grading

The approved Storerooms grade keeps the original lighting and VHS tint. Both added tints are zero. The curve, shadow lift and saturation stay unchanged from the first preview. src/config.js defines the profile. src/utils/debugParams.js and src/scene.js restrict it to backrooms.

The WebGL shader in src/scene.js and the WebGPU shader in src/webgpu/webgpuBackend.js now share one scalar brightness correction across the three saturated channels. The equation is equivalent for every graded arena. No frame rate gain is established. tests/misc/colorGrade.test.js covers the profile on both renderers. tests/diagnostics/debugParams.test.js checks the preview switch.

Self-review compared frozen Last Checkout driving views at 1600 × 900. High differed at 29,778 pixels and Ultra at six pixels. The maximum change was one step per 8-bit channel. In The Storerooms, both tiers ran with VHS at 0.3. Eight moving samples per tier showed visible cart colors and floor openings. This short check excludes a full tracking cycle. See .diag-captures/store.log, store-links.log and store-grid-{high,ultra}.jpg. Build, full QA, 3,915 tests and replay checks passed. Wyatt approved the original tint with the revised curve. Independent review and midrange timing remain open.

Tint revision self-review compared matching High and Ultra frames. Both showed zero added tint, curve slope 0.5 and VHS amount 0.3. See .diag-captures/neutral.log. Build and 39 focused tests passed. Wyatt approved the original tint with the revised curve.

## Cart Rave color grading

The approved Cart Rave grade has a stronger contrast curve and darker blacks. src/config.js defines the preview. src/utils/debugParams.js and src/scene.js restrict it to classicRecord.

The Storerooms keeps its approved curve and original tint with storeroomsGrade=1. On arena changes, src/scene.js tells WebGL and src/webgpu/webgpuBackend.js whether either tint has a nonzero component. With both tints at zero, the shaders skip the tint blend and its three smoothstep calculations. tests/misc/colorGrade.test.js covers switching from the neutral tint to Cart Rave on both renderers. tests/diagnostics/debugParams.test.js checks the preview flag.

Self-review compared frozen Storerooms driving frames with the zero tint blend enabled and bypassed at 1600 × 900. Ultra matched exactly. High differed at 33,875 pixels by at most one step per 8-bit channel. VHS stayed at 0.3. No frame rate gain is established. Cart Rave passed both tiers in Solo with visible rings and center opening. See .diag-captures/rave.log, rave-links.log and rave-grid-{high,ultra}.jpg. Build, full QA, 3,915 tests and replay checks passed. Wyatt approved the Cart Rave preview. Independent review and midrange timing remain open.

## Six-arena color checks

High and Ultra use the approved grades with Post FX on. Low, Medium and High-Lite retain their previous behavior. For comparisons set nightGrade, sundialGrade, redRockGrade, checkoutGrade, storeroomsGrade or raveGrade to 0 for the original profile or 1 for the approved profile. Each arena selects only its own profile.

In src/scene.js and src/webgpu/webgpuBackend.js, the shadow and tint masks each finish rising before they start fading. Subtracting the fade from the rise gives the same result as multiplying the rise by one minus the fade. Keep the ranges separate. This removes one scalar and one RGB multiplication for Cart Rave. No FPS gain is established.

Self-review checked both formulas at 65,536 brightness levels each. All matched. Frozen Cart Rave comparisons at 1600 × 900 matched exactly on Ultra. High differed at 8,487 pixels by at most one step per 8-bit channel. See local .diag-captures/check-six.cjs and six-classicRecord captures. Production build, full QA, 3,915 tests and replay checks passed.

All 12 Solo driving checks passed in Chrome with all six preview flags set. Each arena used its expected profile on WebGL High and WebGPU Ultra. No page or console errors or HTTP failures were recorded. The Storerooms retained zero tint and 0.3 VHS strength. Self-review covered all driving captures in .diag-captures/six-grid.jpg (High left and Ultra right). See six.log and grid-six.cjs. Cart Rave also passed separate production build driving checks on both tiers (six-links.log). These short checks exclude full matches, multiplayer and midrange hardware. Independent review and the default decision remain open.

## Integrated graphics testing

GFX-5 enables the approved grades on High and Ultra. src/utils/debugParams.js distinguishes missing overrides from an explicit 0. src/scene.js selects the profile for the effective tier. src/orchestration/levelOrchestration.js reapplies it when quality changes, including the two arenas that share the Test Drive preview slot. The Post FX toggle still gates the effect. tests/misc/colorGrade.test.js covers each arena across five tiers on both backends. tests/diagnostics/debugParams.test.js covers the URL switches.

GFX-6 measures the combined settings. This first pass uses four-cart Solo on the local Ryzen 9 9900X system. Each fresh Chrome page loads a game at 1920 × 1080 without color overrides. High uses WebGL and Ultra uses WebGPU. Low uses WebGL at 1440 × 810 internal resolution. The scripted input holds forward, uses nitro, steers right and releases. The inputs repeat, but the carts and impacts vary. This is a smoke test, not a deterministic comparison.

The clock starts at navigation. First running time includes loading and countdown. Frame intervals use performance.now() at the same point in frameVisuals.js during gameplay. Each sample skips 24 running frames and covers about six seconds. The 1% low is 1000 divided by the mean duration of the slowest 1% of frames. These intervals include CPU scheduling and GPU backpressure. They do not measure GPU time or monitor presentation directly.

| Arena | Tier | First running (s) | Frames | p50 ms | p95 ms | p99 ms | 1% low FPS | Worst ms | Over 50 ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Night Shift | high | 9.90 | 1478 | 3.6 | 6.2 | 8.3 | 34 | 177.7 | 3 |
| Night Shift | ultra | 14.49 | 1431 | 3.7 | 7 | 9.6 | 48 | 67.2 | 2 |
| Night Shift | low | 12.25 | 1683 | 3.6 | 4.2 | 5.2 | 156 | 8.9 | 0 |
| The Storerooms | high | 12.12 | 1258 | 4.3 | 8.4 | 10.6 | 88 | 12.8 | 0 |
| The Storerooms | ultra | 18.95 | 1243 | 4.2 | 8.2 | 15 | 42 | 106 | 1 |
| The Storerooms | low | 12.78 | 1680 | 3.6 | 4.1 | 5.1 | 148 | 9 | 0 |
| Cart Rave | high | 15.86 | 1367 | 3.8 | 8 | 12.1 | 74 | 21.5 | 0 |
| Cart Rave | ultra | 22.95 | 1307 | 4.3 | 7 | 14.5 | 54 | 27.7 | 0 |
| Cart Rave | low | 12.02 | 1661 | 3.6 | 4.4 | 5.6 | 126 | 15.9 | 0 |
| Sundial Station | high | 10.05 | 1625 | 3.6 | 4.9 | 6.4 | 119 | 16.7 | 0 |
| Sundial Station | ultra | 13.30 | 1491 | 3.7 | 6.1 | 10 | 59 | 37.6 | 0 |
| Sundial Station | low | 11.71 | 1668 | 3.6 | 4.3 | 5.5 | 133 | 13.9 | 0 |
| Red Rock Rim | high | 10.40 | 1642 | 3.6 | 4.7 | 6.2 | 127 | 10.9 | 0 |
| Red Rock Rim | ultra | 11.69 | 1623 | 3.6 | 4.8 | 7.6 | 104 | 19.7 | 0 |
| Red Rock Rim | low | 12.47 | 1669 | 3.6 | 4.3 | 5.4 | 158 | 8.3 | 0 |
| The Last Checkout | high | 8.74 | 1283 | 4.2 | 7.8 | 8.9 | 101 | 13.2 | 0 |
| The Last Checkout | ultra | 13.56 | 1243 | 4.3 | 7.6 | 12.1 | 59 | 32.8 | 0 |
| The Last Checkout | low | 10.73 | 1685 | 3.6 | 4.1 | 5 | 151 | 9.5 | 0 |

All 18 runs used the expected profile, resolution and backend. The four carts and first nitro registered in every run. No page or console errors were logged. Chrome 159.0.8154.110 reported NVIDIA GeForce RTX 4090 via ANGLE in the companion hardware check. These results cannot certify the midrange 60 FPS target.

- Night Shift High had two early gaps of 70 and 178 ms. The repeat had 61 and 144 ms gaps. With nightGrade=0, the same input schedule still produced 56 and 115 ms gaps. The larger gap ended 0.64 to 0.72 seconds after the first running frame, before the first observed boost. Investigate early driving and rendering work. The grade is not required to reproduce this stall.
- The Storerooms Ultra recorded 106 and 135 ms gaps at 5.70 and 5.89 seconds in two runs. Capture a timeline around the fall and impact before assigning a cause. No other arena exceeded 50 ms in this matrix.
- The live High black-frame monitor in The Storerooms read 4,809 samples with four right-side events and zero full-black events. A separate capture run read 1,979 samples and showed one right-side event while falling beside shelving. The first four alerts lack matching images. Keep intermittent flicker review open.
- Live High to Medium to High-Lite to High restored the approved Storerooms grade and AO only on High. With navigator.gpu unavailable, requested Ultra recovered to WebGL High with both effects.

Local evidence is under .diag-captures in the graphics worktree. The production bundle is gameBoot-DCJrU3vp.js. The timed build gameBoot-D2DlKWJ6.js adds local frame observation. See ig-results.csv, ig-<arena>-<tier>.json, ig-repeat2.log, ig-original.log, ig-live.log and ig-black-review.jpg. Full QA passed with 3,915 tests and replay regression. Independent review, long matches, repeated KO and rematch stress, arena rotation, two-PC host and guest checks and midrange timing remain open.

A reload after saving Medium returned to the menu. The original wait for running play timed out. An isolated reload confirmed both the saved setting and active tier were Medium with the original Storerooms colors. See ig-reload.log. Automatic Solo re-entry was not verified.

## GFX-6 driving stalls

Local Solo, four carts at 1920 × 1080 on the same desktop. The timed minified build gameBoot-D6XaKxlX.js records running frames, actual backend and pipeline creation. The production build is gameBoot-D7FZdsHJ.js. Each test uses a fresh Chrome process. The standard drive holds W, charges and releases Shift, then turns right. The longer drive adds time for respawn. The fall test holds W and D for 4.5 seconds then releases both for 4.5 seconds. Spawn and knockout timing vary.

- Night Shift High. Chrome spent 72 and 139 ms rasterizing the overlay. Isolating the name tags removed the first spike. Delaying Shift moved the second spike with the meter. In src/ui/styles/versusHud.css the moving labels now use separate layers. A rotating solid fill replaces the changing gradient under the original mask. This applies to the shared HUD. Self-review covered both driving cameras and meter captures at 45, 135 and 180 degrees.
- The Storerooms Ultra. The mirror switched from a batch to individual wheels when the cart origin passed below the tiles. The new pipeline for tripo_part_2 coincided with a 195 ms frame. Forcing offscreen wheels into the loading render still produced 169 ms. That experiment was removed. src/levels/storeCasters.js now keeps the batch until storeMirrorPass hides the fully submerged cart. tests/levels/storeCasters.test.js checks the transition, restoration and exclusion. Both forced and normal falls completed without a new reflected wheel pipeline.
- The original drive protocol skips the first 24 running frames. The table reports those frames separately. Each row lists the longest frame in milliseconds. No errors were logged. The production changes leave simulation, quality tiers and color profiles unchanged.

| Arena and actual backend | Drive after 24 frames | First 24 frames |
| --- | --- | --- |
| Night Shift High WebGL, standard / longer | 30.4 / 46.7 | 61.3 / 81.1 |
| Night Shift Ultra WebGPU | 46.1 | 51.1 |
| The Storerooms Ultra WebGPU, standard / longer / fall | 31.7 / 40.1 / 35.2 | 19.2 / 50.0 / 55.7 |
| The Storerooms High WebGL | 39.0 | 65.9 |

Night Shift High peaked at 8.0 and 10.9 ms between the 24-frame mark and 1.5 seconds, covering both original spikes. A separate countdown trace still shows 47 ms in Chrome raster work at GO. The exact paint is unresolved. Check that transition, midrange hardware, Friends and independent visual review next. These runs do not establish a full-round frame budget.

Local evidence in .diag-captures includes trace0.log, isolate7.log, drive2-info2-backrooms-ultra.json, check6.log, the gfx6, drive2-gfx6 and fall-gfx6 JSON and JPEG captures, and go6.log. The rooftop and backrooms Classic recordings from 8a2a8de0 passed replay verification with AI before and after the edits. Both ran all 480 steps with no first difference. These Low WebGL replays check simulation only.
Production build and npm run qa passed with 3,915 tests in 376 files and replay regression. See gfx6-build.log and gfx6-qa.log.

## GFX-6 countdown and foil follow-up

The 3975f112 baseline still paused at GO. A countdown trace found 47 ms of Chrome raster work. Hiding only the labels or only the desktop HUD left a delay. Preparing both while the arena intro is active removed the spike. In src/ui/styles/versusHud.css the labels, timer, boost and scores use opacity 0.001 during the intro, below one 8-bit alpha step. The countdown remains visible. The existing label fade, gameplay start and simulation clock are unchanged.

Wyatt approved foil for standard NPCs. src/orchestration/cartOrchestration.js now selects foil by pattern for every slot and retains eligibility across respawn. Classic, Stripes and Checker stay dry. The shared configuration and pattern comments document that rule. WebGPU in src/webgpu/cartRaveTsl.js previously interpreted the three full-color prints as accent weights, ignored the UV offset and used the Diamond glint. It now samples the original artwork and matches the WebGL highlight and emission for Hot Rod, Heart Rush and The Last Apple. The accessibility settings still control the moving sweep. Self-review compared the same Hot Rod print at two fixed phases and with foil off. Tests cover the spawn path and the WebGPU offset after a material update.

Each run used a fresh Chrome process, 1920 × 1080, four-cart Solo and the standard drive. GO includes the last countdown frame to the first running frame and the next 23 intervals. The drive column covers the rest of the roughly six-second sample. All times are worst frame intervals in ms. High used WebGL and Ultra used WebGPU.

| Arena | Player pattern | GO High | GO Ultra | Drive High | Drive Ultra |
| --- | --- | ---: | ---: | ---: | ---: |
| Night Shift | Hot Rod | 14.9 | 25.0 | 36.1 | 70.6 |
| Sundial Station | Cubes | 14.9 | 13.9 | 15.9 | 18.3 |
| Red Rock Rim | Diamond Weave | 11.1 | 18.9 | 51.1 | 52.4 |
| The Last Checkout | Orbit | 22.2 | 23.8 | 30.5 | 48.3 |
| The Storerooms | Heart Rush | 15.9 | 18.7 | 12.6 | 29.0 |
| Cart Rave | The Last Apple | 20.0 | 17.2 | 33.8 | 81.8 |

All 12 runs had the expected backend and four carts with no logged errors. At running frame 10 all 12 player carts and 19 eligible NPCs had foil strength 1. The 17 other NPCs had strength 0. The Night Shift High countdown capture shows the number 2 without early labels or gauge. The last 100 countdown frames stayed at or below 14.0 ms across all runs.

Separate issues remain. Intro frames about 3.4 seconds before GO reached 111–187 ms. Night Shift High had a similar early delay before the fix (136 ms) and after (137 ms). Later driving spikes occurred around 3.8–4.0 s on Night Shift and Cart Rave Ultra, and near knockouts on Red Rock Rim and Night Shift. Trace these separately. Retest on midrange hardware and in Friends. Independent review is open.

Local evidence in .diag-captures includes go6.log, goprobe4.log, goprobe5.log, go7-rooftop-high.json, the go8 JSON and JPEG captures from instrumented gameBoot-Bj0EpbLy.js, verify7.mjs, intro7.png, gfx6-foil-* and foil7-foil-*. The production build is gameBoot-C3-ZDHhU.js. A longer Night Shift Ultra retry with the default player finish peaked at 34.1 ms during driving. A Night Shift High screenshot run reached 57.9 ms during knockout. Both Classic recordings from 8a2a8de0 (rooftop and backrooms, Low WebGL, 480 steps each) again passed with AI and no first difference.
The build, 43 focused tests and npm run qa passed, including all 3,915 tests in 376 files and replay regression. See go8-build.log, go8-test.log and go8-qa.log.

## GFX-6 intro and in-round investigation

Baseline a232f9b6. Chrome spent 176 ms in a raster flush at the start of the first countdown number. On Night Shift High, hiding the arena title still left 119 ms. Hiding the bar under the number brought that to 33 ms. src/hud.js and src/ui/styles/versusHud.css replace the moving skewed gradient with three solid segments. Self-review checked the 3, 2, 1 and GO captures. The previous intro test measured the countdown phase, which starts after the Solo opening camera starts. Keep the countdown, GO and driving windows separate.

On Red Rock Rim, two raster tasks of 23 and 16 ms coincided with a 42 ms knockout frame. The score cards now have separate compositor layers. The feed and scoreboard icons draw their one-pixel shadow with a second copy of their SVG in src/hud.js and src/ui/styles/hud.css. The existing animation and slot colors remain. tests/ui/hudCountdownTeardown.test.js checks the decorative bar and teardown.

In WebGPU traces, new transparent materials created by beginCartSilhouettes appeared on both Cart Rave and Night Shift during the first close pass. A later hitch on Night Shift coincided with a basket base appearing after respawn. src/effects/cameraView.js and src/orchestration/levelOrchestration.js now submit one cart’s distinct geometry with the silhouette finish in the existing hidden WebGPU render, and include hidden fill slots and basket bases. The temporary group shares geometry and is detached in the cleanup path. tests/effects/cameraView.test.js covers cleanup and isolation from live paint. The simulation clock, round start, camera behavior and quality defaults are unchanged.

The first timed build gameBoot-CUd9x1CA.js uses the same Solo inputs, patterns and desktop as the previous pass. Each run starts a fresh Chrome process at 1920 × 1080. After the initial drive, the controls are released while the game continues to 20 seconds. The observer records frame intervals, roster, knockout events, HUD changes and new WebGPU pipelines. The tables report worst observed intervals in ms. Runs differ in NPC activity and timing.

Two issues remained after the first 12 runs.

- The Storerooms Ultra still had an 88.7 ms frame 0.4 s into the countdown. A diagnostic build caught a 128 × 128 upload and the first main and mirror pipelines for buildUncannyDetails immediately before a 113 ms frame. The same three floor arrows in src/levels/backroomsSupermarket.js now participate in the existing hidden WebGPU render. Later culling is restored.
- The first combo coincided with 59.7 ms on Sundial Station High and 64.5 ms on The Last Checkout Ultra. In two 80-second Night Shift checks, it coincided with 80.7 ms on High and 64.5 ms on Ultra. A stationary test set only the local combo display state. It reproduced 58.5 ms on High. Hiding the badge gave 9.2 ms. Keeping the badge but moving the rounded edge from a clipping parent to the shrinking fill gave 10.1 ms. The bar still caps at the track width. Its moving end is square even at full charge.

Local evidence in .diag-captures includes tr9.log, probe10.log, traceko9.log, bars10-digit-*.png, mat11-*.json, run12-*.json, long12-*.json, intro12-backrooms-ultra.json and combo*-zanzibar-high.json. Tests with visibility changes are diagnostic only. The second timed build gameBoot-BIyNh4Q-.js shows the complete HUD, uses the original inputs and logs the same frame windows.

In the second set of 12 runs, Sundial Station Ultra was the only case above 50 ms. A new baguette material from the breakfast basket appeared just before a 79.3 ms frame. A hidden slot skips rendering even with frustum culling disabled. WebGPU now reveals hidden basket parts only during the loading draw. The finally block restores their visibility. High uses WebGL and does not enter this path.

Night Shift Ultra also ran for 80 seconds on this second build before the basket change. The worst frame was 31.9 ms across seven knockouts. Local captures are final13-*.json and repeat13-rooftop-ultra.json. The client build with the basket change is gameBoot-DM65WLrI.js. Both Classic Low WebGL replays from 8a2a8de0 (Night Shift and The Storerooms, 480 steps each with --ai) completed with no first difference before and after the changes.

The first WebGPU retest (gameBoot-9HSI9gGW.js, final14) confirmed that baguette_2 in Slot2 reached the loading render. Sundial Station peaked at 34.6 ms in play. Two early tests overlapped other checks. Sundial Station had a 51.8 ms countdown frame and The Storerooms had an isolated 53.7 ms frame without a matching upload. Repeating the first three arenas separately (solo14) gave 8.9 ms for that countdown and 32.1 ms for that drive. Sundial Station had a separate 65 ms frame at GO on that repeat.

Cart Rave Ultra had a 169.2 ms frame at 12.6 s. The trace showed an instanced basket base just before the gap. A controlled repeat (base15) with groceries, Sweet Tooth, Night Shift and Breakfast of Champions showed the same base materials prepared during loading and again at 7.5 and 14.8 s. In src/entities.js, rebuilding the model destroyed the mounted basket and its instance buffers. The rebuild now keeps a matching basket. src/effects/basketVisuals.js moves it from the detached model to the new one and updates visibility and fill. Changed designs and final teardown retain normal disposal. tests/basketIntegration.test.js checks identity, parent, visibility and fill after model replacement.

The last six Ultra tests use that controlled lineup. High uses the normal NPC basket selection. Each test checks the selected arena, renderer, tier, four carts and foil eligibility. The captures include basket counts at the end. These tests use a desktop RTX 4090. They do not measure an integrated GPU.

Final16, 20 seconds per drive. High gameBoot-aWlC_JaE.js and Ultra gameBoot-BgwqQ4a1.js. Each cell gives High / Ultra peak frame interval in ms. GO covers the first 24 frames. Later play starts 6.2 seconds after control.

| Arena | Countdown | GO | First drive | Later play |
| --- | ---: | ---: | ---: | ---: |
| Night Shift | 34.4 / 16.1 | 12.1 / 8.9 | 36.1 / 48.7 | 30.4 / 69.1 |
| Sundial Station | 39.8 / 54.5 | 9.9 / 15.5 | 10.6 / 15.7 | 8.3 / 27.8 |
| Red Rock Rim | 8.2 / 5.8 | 18.6 / 15.2 | 34 / 26.6 | 22.2 / 9 |
| The Last Checkout | 13.9 / 20.8 | 22.1 / 24.4 | 33.1 / 45 | 26.2 / 89.4 |
| The Storerooms | 8.9 / 22.8 | 24.2 / 35.5 | 30.7 / 49.3 | 11.8 / 24.5 |
| Cart Rave | 9.3 / 11.2 | 21.8 / 11.3 | 24.7 / 25.3 | 13.1 / 23.4 |

No duplicate baskets, browser errors or new in-play silhouette or basket-base pipelines appeared in these 12 runs. Foil uniforms matched 12 players, 24 eligible NPCs and 12 plain carts. On Ultra, Sundial Station had a long frame 0.9 seconds before GO. Night Shift and The Last Checkout slowed around 14 seconds. There was a reflector pipeline near 13 seconds on The Last Checkout. The largest gaps on both maps had no matching new pipeline.

Ultra repeats (again16) peaked at 32.1 ms on Night Shift, 32.7 ms on The Last Checkout and 42.7 ms on Sundial Station across all windows. The first two repeats overlapped QA. The spikes did not repeat and their cause remains open. Codex self-review checked restoration of visibility and culling, basket teardown, the HUD and the final diff. Client build gameBoot-Bzbq40-1.js and npm run qa passed (3,917 tests). Both 480-step Classic replays from 8a2a8de0 passed again with --ai and no difference. Sustained midrange play, Friends and independent review remain open.

## GFX-7 Night Shift deck lightmap

Use nightGI=1 on a fresh High or Ultra Solo entry. Omit it or use nightGI=0 for the original. src/utils/debugParams.js reads the flag. src/levels/rooftop.js waits for the decoded lightmap before building the scene. A failed load falls back to the original. The deck and the ramp tops use their existing plan coordinates. No new draw pass, moving light, physics, cart or default setting changes.

Run node scripts/bake-night-shift.mjs to regenerate src/levels/nightShiftGI.png (144 × 144, 5,287 bytes). The offline approximation samples the inward EQ panels and launch strips, adds sky illumination to the first reflection, then integrates diffuse transfer from pavement to steel and back. The material scales the linear map by 40 for this preview. This limited model assumes a flat receiver and simplified stationary surfaces. Coping is below the roof and excluded. Ramp heights, fine trim occlusion and moving objects are not in the solve. No cart probes yet. Check for light leaks near the banks and visual balance before expansion.

Codex self-review compared frozen driving, stage and corner views in Chrome at 1600 × 900 with the map at zero and full strength (gameBoot-BexumQbC.js, .diag-captures/compare-high.jpg and compare-ultra.jpg). Advance the WebGPU frame before rendering each paused view. The original asynchronous texture test broke WebGPU startup. Waiting for the decoded map fixed it. Fresh browser profiles on gameBoot-CpHEipnI.js reached live Solo with no errors. High WebGL and Ultra WebGPU fetched the preview map successfully. High off and Medium opt-in skipped it. The bake reproduced byte for byte. Client build and QA passed, 3,918 tests including the debug parameter and default rooftop checks. Visual approval, independent review and performance measurements remain open.

### Night Shift storage optimization

Wyatt approved the 144 × 144 preview. The baker now verifies every RGB row against its mirror before storing only the +Z half. The renderer mirrors the sampler across the middle of the deck. Same intensity, UV channel and opt-in gate. The PNG fell from 5,287 to 2,961 bytes. Base RGBA8 storage fell from 81 to 40.5 KiB before mipmaps.

Codex self-review compared full and folded maps within each paused scene on WebGL High and WebGPU Ultra. Stage and corner captures differed by less than 0.001 mean absolute channel levels out of 255. Driving captures differed by at most 0.12. Local evidence includes fold-test-rooftop-*.jpg, gi-before.log and fold.log. Six-second 1600 × 900 Solo samples with the same inputs gave p95 frame intervals of 6.8 to 6.1 ms on High and 7.3 to 7.5 ms on Ultra. NPC paths and camera positions varied. No consistent frame rate gain established.

### Sundial Station deck lightmap

Use sundialGI=1 on a fresh Solo entry on High or Ultra. The original lighting remains the default. src/utils/debugParams.js keeps this independent of nightGI. Run node scripts/bake-sundial.mjs to regenerate src/levels/sundialGI.png (160 × 160, 8,398 bytes). The bake uses average hologram and mast emission, sunset illumination and diffuse exchange between the deck and the eight bollards. It approximates the ramp height and does not trace visibility through small hardware or follow animated lights. It leaves the water, sky and carts alone.

src/levels/zanzibarPlatform.js projects the deck, podium and dial onto the same map using a second UV channel. The original finish and tiled normals remain. Bind the lightmap after finishStation replaces WebGPU materials. The first Ultra test showed almost no difference when binding before conversion. The level owns the texture and disposes it on teardown.

Codex self-review on WebGL High and WebGPU Ultra compared the paused driving view, dial and a mast at 1600 × 900 with zero and full intensity. Local evidence includes sundial-bake-high.jpg, sundial-bake-ultra.jpg and sun-fixed.log in .diag-captures. Build gameBoot-DcG-648g.js and QA passed (3,919 tests). Both bakes reproduced byte for byte. Visual approval, Sundial timing and independent review remain open.
Fresh Chrome Solo checks at 1280 × 720 reached play without errors. High and Ultra loaded the map only with the flag enabled. Medium skipped it with the flag enabled. See sundialgilive.log.

### Sundial storage optimization

Wyatt approved the preview. Compression level 9 reduces the PNG from 8,398 to 7,629 bytes with identical decoded pixels. Normalized 16-bit UV coordinates halve the second UV buffer size and retain about 1 mm precision. Six-second 1600 × 900 Solo trials on High WebGL and Ultra WebGPU had p95 intervals of 4.2 / 4.3 ms before and 4.1 / 4.7 ms after. NPC activity differed. No consistent speed gain. Codex self-review checked the dial and the captures in .diag-captures/ss-before.log, ss-after.log and ss-opt-ss-*.jpg.

### Four arena deck lighting

Wyatt approved Sundial Station and requested the remaining four previews. Use bakedGI=1 on fresh High or Ultra Solo loads. Omit the flag or set it to 0 for original lighting. Night Shift and Sundial Station retain their own nightGI and sundialGI switches. No quality defaults, physics, timing rules, cart traversal or network changes.

Run node scripts/bake-arena-lightmaps.mjs to rebuild the four 128 × 128 linear PNGs. src/utils/debugParams.js and src/levels/index.js gate the optional src/levels/deckGI.js loader. It projects the final materials onto a second set of packed coordinates after the WebGPU finish pass. A single texture per arena serves the receivers. The level releases the texture on disposal. Enter a supported tier before loading to opt in.

| Arena | Receiver and bake | Visual check |
| --- | --- | --- |
| Red Rock Rim | redRockGI.png integrates the asymmetric sandstone slopes and a second diffuse bounce. | Look across the warm banks from the flat center. |
| The Last Checkout | checkoutGI.png uses the conveyor lamps, sign and reflected color from the drawer, brass and rails. | Check the porcelain edges near the register. Moving treads and signals are unchanged. |
| The Storerooms | storeGI.png follows dim and dead fluorescent panels and diffuse wallpaper reflection. | Verify that the pits and dark corner remain clear. |
| Cart Rave | raveGI.png uses the inner and outer neon rims and the lower stand. Radial averaging keeps it stationary as the vinyl turns. | Check the outer grooves and center lip. The printed label is unchanged. |

These are static approximations. They omit small occluders and changing lights. No cart probes. Checkout and Cart Rave have the most localized response. Codex self-review used matched 1600 × 900 WebGL High and WebGPU Ultra driving and alternate views. Local evidence includes four.log, fourb.log and the four- and fourb- comparison images. The later captures replace the first Checkout and Cart Rave trials. Tests in tests/levels/deckGI.test.js and tests/diagnostics/debugParams.test.js cover rotated tile projection, UV preservation, opt-in flags, quality changes and cleanup.

Final local build index-DjyBJWqx.js / gameBoot-CE3RBKJH.js passed npm run build and npm run qa (3,921 tests). npm run review:drive used a diagnostic copy with the preview query flags added in the HTML and the same built JS. High Solo six-second checks passed on Red Rock Rim run-0rR6Sd, The Last Checkout run-ll7Qb7, The Storerooms run-EAuXr0, Cart Rave run-0YPdFP and Sundial Station run-eLpPaH. Review images include falls and respawns. The unmodified local build loaded the expected Ultra texture for each arena without browser errors (gi-six-live.log). Long-session and midrange performance remain unmeasured.

Wyatt reserved material improvements, temporal anti-aliasing and advanced particles for Codex. Coordinate file ownership before any overlapping graphics work.

### Default deck lighting

Wyatt approved the last four arenas. The opt-in notes above describe earlier previews. High and Ultra now enable baked lighting on all six arenas by default. Use bakedGI=0 to disable all six. The older nightGI and sundialGI controls still override that setting for their respective arenas. Menus, cinematics and lower tiers skip the texture. A live switch to High from Medium requests it once. Repeated switches reuse the map until disposal. A failed image load leaves the original surface in place.

The shared loader is src/levels/deckGI.js. src/levels/index.js installs it after arena setup. src/orchestration/levelOrchestration.js awaits tier changes before warmup. Rooftop and Sundial supply their own material lists. Tests cover concurrent requests, dropping a late result after disposal, restoring High and the debug switches.

| Map | Dimensions | PNG before / after in bytes | Ultra p95 before / after in ms |
| --- | --- | ---: | ---: |
| Red Rock Rim | 64 × 64 | 10,553 / 4,261 | 4.4 / 4.8 |
| The Last Checkout | 64 × 128 | 5,470 / 3,027 | 5.2 / 7.1 |
| The Storerooms | 64 × 64 | 13,462 / 5,635 | 5.6 / 6.2 |
| Cart Rave | 64 × 64 | 4,746 / 1,875 | 6.8 / 6.5 |

Checkout folds one axis and Cart Rave folds both. The baker verifies symmetry for every channel. The broad sandstone and fluorescent fields use linear 2 × 2 averages. Together these four maps use 80 KiB of base RGBA8 storage instead of 256 KiB. The 1600 × 900 Solo measurements are short samples with different NPC and camera paths. They show no consistent frame-rate improvement. See gi4baseline.log and opt-ultra.log. The 16 paused driving and alternate comparisons across both renderers had mean absolute differences below 0.44 channel levels out of 255 (opt-*.jpg). These comparisons used the original 128 × 128 images in the same paused scene.
Codex self-review passed. Build and QA passed (3,921 tests). All 12 final High WebGL and Ultra WebGPU Solo starts loaded the correct map without browser errors. The earlier 18-start sweep also checked Medium skipped the maps. Independent review and long midrange runs remain open.

### Night Shift roof materials

GFX-31. Start Night Shift on High or Ultra with `?nightMaterials=1`. Omit the switch or use 0 for the original. The preview uses the tier at arena creation. Reload to compare tiers. Menu previews stay unchanged.

The rooftop builder passes the debug flag to nightShiftMaterials.js. The existing roof texture bake adds wet runoff, polished strips, worn seams and paired tire arcs. No extra texture or render pass. Cart materials and gameplay are unchanged.

Codex self-review checked matched High and Ultra images (materials-high.jpg and materials-ultra.jpg under .diag-captures). Build gameBoot-DdQoWLFB passed QA including 3,923 tests. High driving review run-QTc2vT passed for six seconds. Four fresh Solo drives with preview on and off across High WebGL and Ultra WebGPU loaded the default map with no browser errors. Independent review, Wyatt's visual check and material generation timing remain open.

### Sundial Station materials

Wyatt approved Night Shift. The roof sampler now skips distance calculations outside the wheel arcs. The three 1024-square production texture buffers matched the previous SHA-256 hashes. Four alternating Node runs per version took 353/310/310/298 ms before and 337/294/290/300 ms after (median 310 to 297 ms). This measures only roof texture creation. Night Shift remains available with `?nightMaterials=1`.

Sundial Station uses `?sundialMaterials=1` at gameplay arena creation on High and Ultra. The default remains off. zanzibarPlatform.js draws aligned wear into the existing color and roughness canvases before runoff and route markings. It increases the existing normal scale from 0.55 to 0.72. No added texture or render pass. Debug parameters and their tests keep the two previews independent.

Codex self-review checked matched High WebGL and Ultra WebGPU views. The active WebGPU deck uses a MeshPhysicalNodeMaterial with a 160-pixel lightmap. Build index-Cfn-vfyo passed QA (3,924 tests). Six-second High driving checks passed on Sundial (run-4ulN4Q) and Night Shift (run-D5wzra). Wyatt's visual review, independent review and Sundial load timing remain open.

### Four deck previews

Wyatt approved Sundial. The deck painter reuses four edge gradients per canvas across eight sectors. It now creates 8 gradients instead of 64 and sets brush color once per plate. Chrome byte comparisons passed on both wear layers (1024 and 512) at the configured radius. Repeated 101-sample CPU canvas runs including readback had medians of 4.1 and 4.0 ms before, 4.0 and 4.6 ms after. This reduces setup work without a demonstrated time saving.

For GFX-31 the level loader passes detailedDeck on fresh gameplay starts with `?deckMaterials=1` on High or Ultra. Lower tiers, menu scenes and default starts keep the existing materials. Night Shift and Sundial retain separate switches. No new texture sample, geometry, simulation or cart changes.

- Red Rock Rim uses the existing tire mask and sandstone grain for roughness contrast and stronger normal relief in slickrockArt and redRockSundialTsl.
- The Last Checkout adds porcelain joints, chipped edges and smoother glaze to the four tile panels in lastCheckoutArt.
- The Storerooms adds wax wear and paired rubber scuffs to storeEffects with the existing floor UVs.
- Cart Rave adds lead-out bands and scuffs to the vinyl color and roughness canvases in arena.js.

Codex self-review of build index-DbbedI2-.js. QA passed 3,926 tests. Diagnostic starts confirmed all four flags active on High WebGL and Ultra WebGPU and inactive on Medium. High six-second driving reviews passed (Red Rock run-pxTPIU, Checkout run-euHuw0, Storerooms run-f8a3F8, Rave run-sBUB8s). These short routes include falls and do not establish full-round performance. Independent review and Wyatt's visual approval remain open.
The release build also passed 15 Solo starts across these four arenas and Sundial (High original, High preview and Ultra preview). The comparison images use different rounds and camera positions.

### Material defaults

GFX-31. The loader selects the approved finishes at arena creation for High and Ultra gameplay. Reload after changing quality to compare surfaces. Use `deckMaterials=0` for the original or override individual roofs with nightMaterials or sundialMaterials. The six-arena diagnostic sweep confirmed all 12 High WebGL and Ultra WebGPU selections and six Medium exclusions.

Red Rock reuses camera distance in both shader paths. Checkout sets chip color per joint. Storerooms translates a single wax gradient across all tiles. Cart Rave batches separate vinyl subpaths into four strokes. No frame-rate gain measured.

### Temporal AA

GFX-32. Explicit Night Shift Ultra WebGPU launches with nightTAA=1 enable Three.js temporal reprojection at pipeline creation. Scene velocity and depth guide history sampling before ambient occlusion, bloom and arcade effects. FXAA stays out of the temporal graph. History targets belong to the composer. Reload between trials. WebGL and ordinary launches retain existing AA.

Codex self-review of index-BUjGsfVq. Chrome GPU instrumentation observed TRAANode.history and TRAANode.resolve in the trial. Both on/off Solo starts loaded the roof lightmap without browser errors. Ultra drive run-bQWdup covered seven seconds including a fall and respawn. Sampled images were readable. Fast motion ghosting, camera cuts, sustained cost and independent review remain open.
Client build and QA passed with 3,925 tests.

### Six-arena temporal AA

Use explicit `preset=ultra&renderer=webgpu&taa=1` at launch. Omit taa for normal rendering. The old nightTAA switch stays scoped to Night Shift. Explicit taa overrides it. The pipeline selects the effect at creation, so reload for comparisons.

The WebGPU backend now stores the two signed velocity components read by TRAANode in RG16F. This saves four bytes per render pixel compared with RGBA16F. Chrome reported rg16float for velocity. The color and history buffers retain their original precision. No change to the default renderer path.

Night Shift at 1280 by 720, Solo Ultra WebGPU, 3.3 seconds of forward and left input. The observed median animation interval was 3.6 ms before and after. The 95th percentile moved from 7.1 to 7.3 ms. Single runs with background activity cannot establish a frame rate improvement.
Codex self-review of index-DD4nCXhB. QA passed 3,926 tests. All six motion runs allocated RG16F velocity with no browser errors. Several routes ended in falls. Night Shift seven-second driving review run-SiMOxH covered respawn. Independent review and sustained ghosting checks remain open.

### Ultra temporal defaults

GFX-32. Ultra WebGPU now enables temporal reprojection at pipeline creation without a URL preset. Use `taa=0` to disable it. WebGL retains its existing AA. Reload after changing renderer or tier for comparison. The shared resolve now favors the current frame sooner during quick movement (96-pixel velocity threshold, previously 128). Skip redundant FXAA output selection while temporal AA owns the pipeline. All arenas retain the approved RG16F motion buffer. A rejected overlay blending experiment caused invalid GPU pipelines and was removed. These changes target motion quality and setup cost. No sustained FPS gain established.

### Night Shift particles

GFX-33. Try `nightParticles=1` on High or Ultra in Night Shift. The existing steam systems curl, expand and fade downwind. Three gusts animate the existing fleck buffer. No new draw calls or emitters. Reduced motion skips the preview. The unit test covers buffer reuse, particle count and switching back to Medium. Sparks and impact debris remain future work.

Codex self-review of index-CdT4QRlU. Build and QA passed (3,926 tests). Seven-second preview drives on High run-YfW7kB and Ultra run-1pTS8C passed. A fixed vent camera on High confirmed the visible difference (vents.jpg, original above trial, different rounds). Independent review, long-match timing and Wyatt's particle review remain open.
All six Ultra Solo turns without renderer or TAA overrides allocated RG16F velocity and TRAA history and resolve targets with no browser errors (na-live.log).

### Night Shift contact preview

GFX-33. The approved air trial still uses nightParticles=1. Packed dynamic fleck positions now update at most 60 times per second, independent of the vent simulation. Across 24,000 synthetic 240 Hz ticks the previous and new loops marked the buffer dirty 24,000 and 6,000 times respectively. This is a CPU loop check, not a GPU or FPS benchmark.

On Night Shift High or Ultra, impactParticles=1 adds smoke and tumbling metal chips while stretching and cooling collision sparks. It includes the air trial unless nightParticles=0. The original effects remain the default. contactFx gates the preview and contactPool warms four additional pairs of emitters, sharing the existing textures and batches. A maximum contact emits 18 sparks, 5 puffs and 6 chips instead of 29 sparks, excluding the separate heavy ram and KO effects. Reduced motion and flash settings still gate contact effects.

Codex self-review of index-BRIqCQLI. Seven-second drives passed on High WebGL run-Yjxgb4 and Ultra WebGPU run-4EhxXD. Separate controlled strikes in a diagnostic build verified smoke and chips at 150 ms on both renderers, with no browser errors. The diagnostic capture uses a fixed camera offset and separate rounds. Tests cover pool reuse, expiry and the fleck update cap. Wyatt's visual review, independent review and sustained performance checks remain open.
Build and QA passed with 3,927 tests on rerun after a hook test timeout during concurrent graphics checks.

### All-arena contact preview

GFX-33. Use impactParticles=1 for High or Ultra gameplay. Without the switch the original effects remain active. Only Night Shift has vent turbulence and water spray. All six share the contact material batches and existing surface-height lookup. No physics, scoring, input or network changes.

The pool calculates the spark direction basis once per hit. Smoke drag and spark cooling reuse their factors until the actual particle time step changes. A seeded Node comparison with the previous Night Shift pool (4c24eccf) processed 12 overlapping contacts over 48 ticks at mixed 60 and 90 Hz. All three batches produced matching attribute hashes (ef25bc29af68c4bdf571fb77 prefix). Math.exp calls fell from 3,041 to 62. This checks repeatability and operation count, not sustained frame rate.

Build index-C2sJulAo passed QA (3,928 tests). The pool test covers rooftop and non-rooftop layouts with six contacts competing for four slots, particle expiry and reduced-motion reset.
Codex self-review confirmed 12 controlled contacts across six arenas on High WebGL and Ultra WebGPU. Each full hit showed 18 sparks, 5 smoke puffs and 6 chips at 150 ms with no browser errors. Diagnostic captures trigger strike beside a cart with a fixed camera, independent of physics. Seven-second High Solo drives passed on Last Checkout (run-V2XyPs) and Cart Rave (run-JljNbM). Independent review, Wyatt approval and long-match performance remain open.

### Default contact particles

GFX-33. The six approved collision effects use the current High or Ultra tier at impact. Lower tiers retain their previous visuals. Use impactParticles=0 to compare. The existing Night Shift air trial remains optional. No simulation or scoring changes.

The three contact emitters share one world transform per impact. Smoke texture generation restricts 64 gradient fills to their 56 by 56 bounds instead of the full 128 by 128 canvas. Chrome readback differed by one RGB level at one pixel with unchanged alpha. The same seeded 12-hit test as above matched all three particle attribute buffers over 48 steps against 369669fb. No sustained FPS gain measured.
Codex self-review of index-D59G10nR. Build and QA passed with 3,929 tests. Controlled strikes without particle switches passed in all six arenas on High WebGL and Ultra WebGPU (dh.log). Medium and explicit off retained the basic spray on Sundial. Seven-second High Storerooms drive run-b5anEH passed. Independent review and sustained full-room checks remain open.

### Atmospheric defaults

GFX-33. Night Shift now selects the approved steam and airborne dust on High and Ultra without a URL switch. Use nightParticles=0 for the original air. Reduced motion and lower tiers retain previous behavior. Collision effects have an independent switch.

The local merge retains the ramp cutouts and edge fades in both reflection shaders, music-driven rooftop lighting, arena event particles, campaign silhouette warmup and reflected cart warmup. The roof bounds test measures the cutout geometry.

Codex self-review of client build index-CnRFkisP. Fresh launches without particle switches measured fleck size 0.095 on High WebGL and Ultra WebGPU and 0.069 on Medium. Close vent captures and Ultra driving review run-Mb2BB2 covered gameplay, a fall and a respawn with no browser errors. Independent review and long-match performance remain open.
Merged suite passed 4,108 tests. Health passed after generating ignored worktree mirrors. Replay regression passed separately.

### Arena air

GFX-34. High and Ultra use gusts on the existing Sundial dust and paper. The same wind clock drives WebGL and WebGPU. In levels/arenaAir.js the loader adds one instanced batch per other arena except Night Shift. Red Rock Rim has 192 grains, The Last Checkout has 72 paper scraps, The Storerooms has 180 lint flecks and Cart Rave has 128 foil pieces. Updates are capped at 30 Hz. Reduced motion hides the new batch. Use arenaAir=0 for comparison. Night Shift keeps nightParticles.

Codex self-review in .diag-captures/air34/.diag-captures. Initial Solo drive.log and views.jpg covered all six on High WebGL and Ultra WebGPU without browser errors. After tightening High-Lite exclusion and initializing the batch before warmup, build index-DmKWgbUt.js passed the seven-second Sundial Ultra driving review run-Zz6Hvw including a fall and respawn. QA passed 4,118 tests and replay regression on rerun after a Git hook timeout. Tests cover tier changes, reduced motion and disposal. Independent review, sustained GPU cost and full-room rematches remain open.

### Full room rounds

GFX-35. Codex self-review. Wyatt limited this run to 20 rounds. Chrome on RTX 4090 at 1920 × 1080. Solo Classic with one scripted player and three Hard bots. High used WebGL and Ultra used WebGPU. Each pair ran to the podium and through Play Again. Local evidence in .diag-captures/air34/.diag-captures/combined-Ur7biH from 89a9807e, index-BorDYqp0.js. The diagnostic build combined lighting and particle effects before the shared-depth and final polish changes. The earlier particle-only trials are excluded.

FPS low is 1000 divided by the mean duration in ms of the slowest 1% of frames. Timings measure frame intervals. GPU execution time was not isolated. Heap is peak sampled JS memory in decimal MB. Start is seconds from browser time origin to first running sample, so only the opening round shows it.

| Arena and round | Start | FPS | FPS low | p99 ms | Peak ms | Over 100 ms | Heap MB |
|---|---:|---:|---:|---:|---:|---:|---:|
| backrooms-high-1 | 11.1 | 250.6 | 106.8 | 7.2 | 28.6 | 0 | 108 |
| backrooms-high-2 | — | 216.8 | 90.5 | 9.9 | 25.8 | 0 | 98 |
| backrooms-ultra-1 | 26.0 | 119.5 | 11.6 | 50.3 | 369.9 | 56 | 127 |
| backrooms-ultra-2 | — | 230.3 | 102.4 | 8.3 | 17.1 | 0 | 137 |
| classicRecord-high-1 | 16.2 | 255.2 | 111.4 | 7.0 | 27.9 | 0 | 90 |
| classicRecord-high-2 | — | 228.3 | 93.7 | 9.4 | 22.3 | 0 | 93 |
| classicRecord-ultra-1 | 36.1 | 206.8 | 56.2 | 13.0 | 59.7 | 0 | 155 |
| classicRecord-ultra-2 | — | 240.4 | 78.6 | 8.2 | 49.1 | 0 | 176 |
| rooftop-high-1 | 10.4 | 161.7 | 16.8 | 28.5 | 308.8 | 30 | 115 |
| rooftop-high-2 | — | 155.1 | 16.0 | 36.2 | 312.1 | 15 | 108 |
| rooftop-ultra-1 | 14.7 | 186.2 | 66.8 | 12.6 | 77.1 | 0 | 139 |
| rooftop-ultra-2 | — | 190.7 | 64.1 | 12.5 | 50.6 | 0 | 151 |
| slickrockDivide-high-1 | 10.1 | 278.0 | 152.5 | 4.8 | 55.4 | 0 | 89 |
| slickrockDivide-high-2 | — | 278.3 | 165.6 | 4.8 | 10.7 | 0 | 91 |
| slickrockDivide-ultra-1 | 13.3 | 247.6 | 83.8 | 8.9 | 72.0 | 0 | 124 |
| slickrockDivide-ultra-2 | — | 243.0 | 93.3 | 8.2 | 159.7 | 1 | 118 |
| zanzibar-high-1 | 9.8 | 232.9 | 100.2 | 8.2 | 31.2 | 0 | 88 |
| zanzibar-high-2 | — | 243.0 | 113.2 | 7.7 | 21.8 | 0 | 94 |
| zanzibar-ultra-1 | 13.9 | 240.0 | 90.3 | 8.5 | 34.3 | 0 | 124 |
| zanzibar-ultra-2 | — | 168.5 | 55.7 | 13.3 | 235.9 | 1 | 127 |

15 of 20 rounds had no gaps over 100 ms. Of 103 gaps, 101 occurred during both Night Shift High rounds and the first Storerooms Ultra round. Other work overlapped this period. Cause unresolved. Red Rock and Sundial Ultra each had one rematch gap. No reported browser errors. All 443 local returns showed one stocked grocery group. These tests do not cover live network play or midrange hardware.

Polish on the newer shared-depth build index-DmFlqhld.js folds the foil and receipt geometry in arenaAir.js without another draw call. Particles shrink near the driving camera in those four arenas and Sundial via sundialFinish.js and zanzibarPlatform.js. Night Shift unchanged. Checkout Ultra drive run-D4W6Ep passed seven seconds. Build, 4,148 tests and replay regression passed. Health passed separately after updating generated skill mirrors. Full performance tests after polish and independent review remain open.

### Night Shift windows

GFX-36. Fixed-view isolation on Night Shift at cam=28,4,-30,25,17,-132 and t=7000 showed a second grid crossing the physical facade. Disabling the additive room boxes removed the offset pattern. Retain the physical windows, architectural strips and tower glass. Removed the duplicate boxes and both shader paths from nightShiftEffects.js and storeroomsNightShiftTsl.js. High and Ultra detailed stage hardware and AC rotors reuse the mast metal normal and roughness maps through rooftop.js and nightShiftVisuals.js. The material bundle retains texture ownership.

Codex self-review of index-BVQuzjCY.js. Two regression failures before removal. QA passed 4,158 tests and replay checks. See .diag-captures/night36/.diag-captures/windows.jpg for High before, High after and Ultra after. Ultra drive run-UFbZDT showed a fall and return with no browser errors. Independent review and sustained performance open.

### Night Shift window geometry

GFX-37. In nightShiftVisuals.js only the window batch omits its inward face. High and Ultra submit 11,520 instead of 13,824 pane triangles. Direct writes avoid 4,096 temporary RGBA arrays. A Node test of the pane loop, five runs of 500 builds each, measured median 131 to 35 microseconds with identical bytes. No frame rate claim. Codex self-review of index-CbR_dlCJ.js, fixed High and Ultra views, 38 tests and seven-second Ultra drive run-Q7aJ78.

### Sundial Station hardware

GFX-37. The detailed deck setting now gives the service assemblies, booth supports and trim matching wear, roughness and relief in zanzibarPlatform.js. Fittings share the slab normal map. Lower tiers retain earlier materials. No geometry or simulation changes on Sundial. Codex self-review of index-1vHVhUHK.js on High and Ultra, including .diag-captures/night36/.diag-captures/sundetail.jpg and Ultra drive run-tZ25DE. Build and QA passed with 4,158 tests and replay regression. Visual approval, independent review and sustained timing open.

### Sundial material optimization

GFX-39. zanzibarPlatform.js now draws 850 wear marks and 48 scratches into both service maps in one seeded loop. Coast and gates share one texture, removing one 128 × 128 texture and 850 paint operations. Chrome canvas outputs matched 2cf8c7b2 exactly for weathering, steel and roughness. Codex self-review of index-B5AyUe4R.js with a High driving check run-rufCfR and Ultra booth view. No FPS claim.

### Red Rock Rim prop materials

GFX-39. The detailed deck setting enables staggered cactus spine clusters and normal relief in slickrockCacti.js via slickrockDivide.js. Existing vertex colors carry basal dust and vehicle weathering in slickrockArt.js. No new draws or collision changes. The first vehicle preview used the wrong options variable. The corrected build index-DcFVFc6G.js reached gameplay on High and Ultra. Codex self-review of .diag-captures/night36/.diag-captures/rock-final.jpg and High run-YgReNO included a fall and respawn. QA passed 4,158 tests and replay checks. Independent review and sustained performance open.

### GFX-40 Red Rock and Checkout

Red Rock keeps the approved materials and pad shapes. Only the small raised dots use fewer facets. Three cacti drop from 9,576 to 5,880 triangles. The 15-second samples (old40.json and new40.json) compare index-DcFVFc6G.js to index-D03tXkvx.js. High WebGL2 averaged 265.5 then 259.5 FPS. Ultra WebGPU averaged 222.8 then 233.1 FPS. One run each cannot establish a speed increase.

Checkout index-BpMNbDA9.js shares a linear roughness texture on detailed register parts. Labels and collision shapes stay unchanged. Self-review covered both tiers and the Ultra driving camera. Wyatt reviews the new finish next.

### GFX-41 Checkout and Storerooms

lastCheckoutArt.js uses 128 × 64 instead of 256 × 128 for register roughness. Base RGBA storage drops from 128 to 32 KiB. The comparison used the same camera and brush layout on High and Ultra. The automated 15-second Solo drives averaged 185.4 → 123.7 FPS on High WebGL2 and 122.3 → 86.6 on Ultra WebGPU. The camera paths and visible triangle counts varied. The local benchmark copy adds lastCheckout to the arena list. With the camera fixed on the register for eight seconds, index-BpMNbDA9.js → index-Bbd64r6b.js averaged 220.9 → 232.1 FPS High and 141 → 189.4 Ultra. Opposite results across runs make the frame-rate effect inconclusive.

Storerooms uses storeStaging.js and backroomsSupermarket.js to share one 128² roughness texture between spawn crates and pallets and one 64² texture between all three wall carton colors. High and Ultra only. No new meshes or collision changes. Self-review covered High and Ultra close-ups, plus Ultra driving runs run-jztxk7 (index-Bbd64r6b.js) and run-8g5z8j (index-BTH18zU_.js) with zero reported errors. QA passed with 4,159 tests. Wyatt reviews the Storerooms preview.

### GFX-42 Storerooms and Cart Rave

Storerooms storeStaging.js uses RG8 for the two roughness maps. Direct comparison with 2bcffe35 found all 20,480 green samples identical. Base storage dropped from 80 to 40 KiB. Nine-second Solo runs on index-BTH18zU_.js → index-CsYl6qN0.js averaged 82.1 → 102.6 FPS on High WebGL2 and 113.1 → 105.8 on Ultra WebGPU. Visible triangle counts differed and the runs do not establish a speed increase. High and Ultra close-ups preserved the tape and cardboard contrast. Ultra driving run-wWXSnA reported no errors.

Cart Rave arena.js reuses existing maps for the speaker cabinet relief, turntable wear and mixer finish. The speaker grilles have shaded openings. Cool fill makes the drivers visible under the roof. Only High and Ultra with detailed materials use the changes. No lights, geometry or gameplay changes. Compare store41highrave.jpg and booth42highrave.jpg at camera 1,6,29.4,1,4.9,32.3. Wyatt reviews the booth finishes next.

### GFX-43 Cart Rave optimization and six-arena checks

Cart Rave arena.js now uses one shared mixer face material for four booths. Detailed grille textures use 128² instead of 256² texels, with twice the repeat count on both axes and unchanged speck density. The base RGBA texture drops from 256 to 64 KiB. Geometry and game rules are unchanged. Self-review of matched High and Ultra close-ups preserved hole spacing and contrast. Fixed-camera ten-second averages on index-BfLWG3Ws.js → index-D6qh0aO2.js were 273.2 → 270 FPS High and 210.1 → 269 Ultra. Short runs vary. The old Ultra and new High browser sessions overlapped during startup.

Local all43.json covers 15 seconds of automated Solo driving per combination after warm-up, 1920 × 1080 viewport. A local copy of arena-perf-baseline adds lastCheckout, screenshots and renderer logs. High used WebGL2 and Ultra used WebGPU. All twelve reported the intended arena, no page exceptions, no missing /assets/ files and no context losses. The build stayed unchanged.

| Arena | Tier | Average FPS | p99 ms | Worst frame ms |
| --- | --- | ---: | ---: | ---: |
| The Last Checkout | high | 192.1 | 10.8 | 53.5 |
| Cart Rave | high | 214.8 | 10.8 | 35.7 |
| Storerooms | high | 210.4 | 10.7 | 28.6 |
| Sundial Station | high | 244.8 | 7.2 | 32.1 |
| Night Shift | high | 251.2 | 7.2 | 39.3 |
| Red Rock Rim | high | 275.7 | 7.1 | 25 |
| The Last Checkout | ultra | 173.5 | 10.8 | 32.1 |
| Cart Rave | ultra | 161.4 | 14.3 | 160.7 |
| Storerooms | ultra | 175.7 | 10.8 | 64.3 |
| Sundial Station | ultra | 193.3 | 10.7 | 32.1 |
| Night Shift | ultra | 215.9 | 10.7 | 60.7 |
| Red Rock Rim | ultra | 262.1 | 7.2 | 53.6 |

Cart Rave Ultra repeated at 182.4 FPS with a 146.5 ms worst frame. The previous build also averaged 182.4 FPS with a 139.2 ms worst frame. The pause predates this optimization. Cause remains open. The separate ten-second Ultra drive run-Why68K reported no errors. QA passed all 4,159 tests. Local console messages included missing player-count and analytics endpoints and blocked Cloudflare telemetry. A menu audio request failed during loading but the preview directly served the full 2,140,802-byte file. No live multiplayer or full-round test in this pass.

### GFX-44 Cart Rave Ultra pause

Fixed on claude/project-thread-9i8gne, based on 1db5d437. Three first-use gaps, each fixed in the hidden play-entry render. No change to materials, geometry, lights or rules. Self-review on an RTX 4090.

1. **Stage speaker grille.** The merged speaker grille mesh in stage.js (stageGrilleMat, under classicMainStageGroup) was drawn in warmup only by the floor mirror and the arena light probe. Both loading cameras face away from the stage. Its main-pass pipeline has three color targets and was built when the player first turned toward the stage. The pause and this pipeline coincided in all 12 original-build runs on the normal route. levelOrchestration.js now includes the stage in warmMeshes.
2. **Drift sparks.** driftFeedback.js created four small pipelines on the first slide. Pauses of 57 to 75 ms coincided in some runs on Cart Rave, Storerooms and The Last Checkout. prepareDriftSparks now draws them in warmup.
3. **Groceries after a respawn.** WebGPU drops a pipeline with its last user. The bots' hidden warmup bays kept the grocery pipelines loaded until each bot's first knockout. After all three, every player respawn rebuilt three pipelines. Releasing those bays at the start of a run reproduced it on 4 of 4 respawns in the original build (54 to 64 ms) and 0 of 4 with the fix. prepareSpareBay in groceryPool.js now holds one spare bay off the scene until the pool is replaced.

| Cart Rave Ultra, fresh browser per run | Runs | Before, worst frame | After, worst frame |
| --- | ---: | --- | --- |
| Normal route, 15 s | 4 + 4 | 143 to 207 ms | 32 to 47 ms |
| Repeated falls, 30 s, 7 to 8 player falls per run | 3 + 3 | 29 to 39 ms | 32 to 39 ms |
| Falls with bot bays released, 18 s | 1 + 1 | 64 ms | 43 ms |

The fall route seldom turns toward the stage, so it did not show the first pause in the original build. The first repeated-fall comparison was discarded because it lacked the grocery fix.

| Arena, 15 s, worst frame ms | High before | High after | Ultra before | Ultra after |
| --- | ---: | ---: | ---: | ---: |
| The Last Checkout | 35.6 | 32.1 | 67.9 | 32.2 |
| Cart Rave | 32.2 | 24.9 | 164.2 | 35.7 |
| Storerooms | 35.7 | 35.7 | 57.2 | 39.4 |
| Sundial Station | 39.2 | 207.2 | 32.2 | 28.6 |
| Night Shift | 35.7 | 39.3 | 42.8 | 35.8 |
| Red Rock Rim | 42.9 | 35.6 | 39.3 | 53.5 |

High used WebGL2 and Ultra used WebGPU at 1920 x 1080. No page errors, missing assets or context losses. The Ultra before column is from an earlier session than the after column.

**Open.** Sundial Station High paused for 207 ms in the final run. Repeats paused for 118 ms in one of two runs on both the original and fixed builds, while another capture was running. The time was in script, not pipelines. Red Rock Rim Ultra had one 53.5 ms frame with no pipeline created near it. Neither cause is known. Live multiplayer, a full round and midrange hardware were not tested.

**Loading.** Cart Rave Ultra spends 18 to 29 s compiling shaders in a fresh browser on the RTX 4090. The original build averaged 21.6 s over 20 runs. The final build averaged 25.1 s over 5 and its near-identical predecessor 22.5 s over 5. The ranges overlap, so a small added load cost is possible but not shown. waitForGpuIdle stops waiting after 25 s, so slower computers could start a round with shaders still queued. The other arenas took 4 to 13 s on Ultra. See GFX-LOAD in TASKS.md.

Local evidence is in .diag-captures/gfx44/.diag-captures. trace44c.mjs and probe44.js name the object, material and pass for each pipeline. See z-*.json, h-*.json, drop-*.json, sun-*.json and six-*.json. Builds index-DSGWrt9x.js before and index-Cty2ygBj.js after.

### GFX-LOAD Ultra shader load

On claude/project-thread-7m7tog, based on 655bdae7. Self-review on an RTX 4090 with 24 logical processors.

**Cause.** The WebGPU warm-up asked for about 320 pipelines through createRenderPipeline. Chrome compiles those one at a time.

**Change.** composer.compilePipelines in webgpuBackend.js runs each warm-up view once with its new pipelines requested through createRenderPipelineAsync, then waits for all of them. Three skips a draw until its pipeline is ready, so the warm-up draws again afterwards. The reflection probe compiles and captures first. A capture after the arena compiles rebuilds its materials on the first frame. Shadow maps are redrawn. The wait stops after 60 s. High and Low use WebGL and are unchanged.

Each warm-up view now draws in its own three.js frame. Before this, a second draw in the same frame skipped the scene pass, so the countdown view and the later menu views were not warmed on Ultra. Seven large shaders used to compile after the loading screen closed. None do now.

| Ultra load, fresh browser, play to ready | Before | After |
| --- | ---: | ---: |
| Cart Rave direct to Solo, 4 alternating pairs | 21.7 to 25.4 s | 4.8 to 6.0 s |
| Menu arena ready from page open, 2 pairs | 14.0 to 14.2 s | 6.2 to 6.3 s |
| Solo from that menu, 2 pairs | 10.2 to 10.4 s | 3.7 to 6.0 s |
| The Last Checkout, 1 pair | 8.7 s | 2.7 s |
| Cart Rave, 1 pair | 23.5 s | 5.5 s |
| Storerooms, 1 pair | 13.8 s | 4.3 s |
| Sundial Station, 1 pair | 6.3 s | 2.4 s |
| Night Shift, 1 pair | 10.1 s | 2.6 s |
| Red Rock Rim, 1 pair | 5.9 s | 2.8 s |
| Cart Rave, browser limited to 4 cores, 2 pairs | 20.3 s | 8.2 s |

**Stutter.** Three alternating pairs each, 1920 x 1080 Ultra. No new large shader is created during play.

| Worst frame, ms | Before | After |
| --- | --- | --- |
| Cart Rave, 15 s | 32 to 36 | 29 to 43 |
| Cart Rave repeated falls, 30 s | 32 to 39 | 39 to 43 |
| Night Shift, 15 s | 29 to 39 | 36 to 39 |
| Red Rock Rim, 15 s | 39 to 57 | 32 to 57 |

Each run had 0 to 2 frames over 33 ms. The GFX-44 pause was 143 to 207 ms. Motion blur draws during a boost, and the standing views match. One pair each on the code merged with 0d0aad79 loaded Cart Rave in 6.3 s instead of 20.2 and Storerooms in 4.2 instead of 14.1.

**Behavior change.** The Quick Play arena rotation warms up without a loading screen. It used to freeze while shaders compiled. Parts of the new arena may now appear late. Not tested.

Local evidence is in .diag-captures/ultra-load/.diag-captures. measure.mjs and measure-menu.mjs time the load. See ab-*.json, menu-*.json, six-*.json, rep-*.json, slow-*.json and merged-*.json.
