# GFX-3 Night Shift preview

Based on 6a70f769 and the earlier 48061a58 experiment. Codex self-review on RTX 4090. Build gameBoot-D3mHW2Ka.js. Use ?room=solo&level=rooftop&preset=high&renderer=webgl&shadows=1&diag=1 or Ultra with renderer=webgpu. Remove shadows=1 for the baseline.

The rooftop uses nightShadows.js, debugParams and qualityTiers for a live 2048 map. The local cart contributed one body, four wheels and six cargo meshes instead of the earlier 24 meshes. No cart material changes. contactShadows.js samples only the six raised surfaces in this preview. The circle stays centered and aligns with the surface. No simulation changes.

High and Ultra fixed driving views on the deck and ramp put the contact center at 3.445 and about 2.184 m respectively. Both were 0.045 m before. Both crest drives passed on both tiers. Captures under .diag-captures include pairhigh.jpg and pairultra.jpg (off left, on right). Dynamic lights, NPCs and particles vary.

| Four-cart Solo Classic, 1080p, 5.5 s | Off p95 / max ms | On p95 / max ms |
| --- | --- | --- |
| High WebGL | 7.6 / 72.4 | 13.3 / 91.8 |
| Ultra WebGPU | 7.6 / 199.7 | 7.6 / 208.8 |

See .diag-captures/frame-gaps-c1xqss and frame-gaps-yAkfNl. Both Ultra gaps started near 2.525 s after similar pipeline requests. No script long task was recorded. This does not establish cause. A separate 1600 × 900 stationary start peaked at 67.2 ms on and 14.4 off for Ultra. High on peaked at 21.4. These short frame intervals do not isolate GPU shadow cost.

Build, typecheck, 3,885 tests and code checks passed. Regenerated the stale architecture manifest and passed architecture, health and replay checks separately (Classic 200, host 600, Blue Light 9,000). Keep disabled by default. Codex to profile GPU cost, repeat Ultra motion, check edge and airborne transitions, rematch, midrange and Friends. Independent review and Wyatt visual decision open.
