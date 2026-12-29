# Cart Clash audio evidence

**Before sharing a build**, match the three original samples below to purchase or download records. Check their use inside mixed effects too. Resolve the remaining source gaps and the temporary voices with Wyatt. Keep receipts and account details private.

## Current local build

[Cold Chain pass 12](cine-finish-sound.md) adds seven generated room, pressure and release files from [campaign-air.mjs](../../scripts/cine/campaign-air.mjs) and five tension, steel and alarm files from [threat-audio.mjs](../../scripts/cine/threat-audio.mjs). The [media inventory](store-media.md#current-media-inventory) covers the new sources. The earlier package below predates these files and the retirement of `drift-caster.wav`. Eight [temporary Chapter 2 lines](unauthorized-break-screenplay.md#audio-status) remain.

## Windows package

Codex checked local build `f69c3eb6 / Cq7G6VAP` on December 27. The archive contains **262 standalone audio files**. All 260 Opus files under `public/sounds/` and both drift WAVs shipped. Both orientation MP4s have video only. The [notice check](../../scripts/check-desktop-notices.mjs) matched the ZIP and 393 media files against the [source hashes](store-media.sha256). This establishes file identity. It cannot verify permissions or identify every sample inside a mix.

## Three samples with source leads

Original WAVs in `6335f5c8:public/sounds/` retain information lost in the Opus conversions at `480edb8a`. The old and current recordings have matching lengths and strongly correlated waveforms. The last column gives normalized correlation at zero time shift after decoding both to mono at 8 kHz.

| Current file | Original metadata to search | Match |
|---|---|---|
| `Boost.opus` | Epic Stock Media, Anime Game, “Explosion Small Blast Enemy Death Crunchy Boom Cartoon Noisy Crash Impact Delay 03” | 0.979 |
| `Death.opus` | Epic Stock Media, Tower Defense Game, “Tower Deploy Hitech Robot Motor Dark Thump Servo Whine 04” | 0.989 |
| `Charge_up.opus` | Frederick Benjamin / BaDoink, “Jumper”, Traxis Media Group, 2021 | 0.985 |

The names come from embedded WAV metadata. No purchase or download records were checked. If replacing sounds, also inspect `power-surge.opus` for Boost and crash layers and `gameplay/scrapHeap.opus` for the death mix. See the [sound edits](camera-feel.md#cine-07--power-surge) and [audio credits](../reference/CREDITS.md#audio-publicsounds).

## Voices and scores

The [shot table](../../src/ui/cupShots.js) contains 76 voice IDs. Every ID has a matching `cup/*.opus` file in the package.

| Files | Count | Evidence and action |
|---|---:|---|
| `announcer/en/*` | 61 | Wyatt confirms he recorded every English take, including replacements. These are separate from the root countdown effects. |
| `cup/VHS_*`, `BR_*`, `PP*_*`, `GARY_*`, `KAREN_007`, `KEVIN_008/013`, `WAYNE_006/007` | 34 | OpenAI Sound narration and character lines. Keep the [recording notes](produce-problems-audio.md) and check final credits against the [Steam disclosure](steam-ai-disclosure.md). |
| `cup/KAREN_001`, `KEVIN_001` | 2 | Windows prototypes. No shot requests either line. Both are still in the subtitle dictionary and package. Candidates for retirement. |
| `cup/KAREN_003`, `KAREN_014`, `WAYNE_001` | 3 | Windows prototypes. Keep until the generic travel fallback changes. On a ranked first trip, Cart Rave selects Karen 003. The Storerooms selects Karen 014 with complaints and Wayne 001 without. |
| `cup/UB01_*` and `UB02_*` through `UB11_*` | 37 | Five Windows timing takes and 32 more temporary synthetic takes. The [Chapter 2 script](unauthorized-break-screenplay.md#audio-status) calls for human recordings. Budget 19 lines for Earl, seven for Greg, four each for Karen and Gary, and three for Kevin. |
| `cup/*-effects`, `orientation-hall`, `orientation-score` | 12 | Chapter 1 opening, nine further effects tracks and the hallway edit. The [recording sheet](produce-problems-audio.md) documents Sound sources and edits. |
| `cup/PP03-fanfare`, `PP06-ascent`, `UB01-patrol`, `UB02-brown/code/night` | 6 | Project synthesis. See the [score scripts](../../scripts/cine/), including [Night Shift](../../scripts/cine/night-shift-score.mjs). |

## Menu and arena music

Wyatt reports that he made all 14 tracks on Suno Pro. Eight shipped files have generation IDs and timestamps in their comment tags. Use those IDs privately to locate originals and match the dates to plan records. Check the source exports for the other six.

| Files | Record to look up |
|---|---|
| `menu`, `menu2` | April 24 and August 12, 2026 UTC |
| `music`, `song2`, `song3`, `song4` | April 17 for music, April 26 for the other three, 2026 UTC |
| `nightshift`, `nightshift2` | December 7 and 8, 2026 UTC |
| `storerooms`, `storerooms2` | Mixcraft exports “storerooms 1” and “storerooms 2”, `3df86b8e` |
| `red-rock-rim`, `red-rock-rim-2` | Slickrock (4) and (1), `6e21b83a` |
| `last-checkout-1`, `last-checkout-2` | Checkout and Checkout (1), `96db0a7d` |

## Effects and ambience

Paths below are relative to `public/sounds/` unless specified. Bare names have an `.opus` extension. The following 90 files plus the three WAV-derived samples above account for all remaining standalone audio.

| Files | Count | Evidence and next action |
|---|---:|---|
| `clang` | 1 | `ae0a3474` and [game boot](../../src/orchestration/gameBoot.js) identify `56254__qk__metal_04.wav`. [Q.K.’s Metal_04.wav](https://freesound.org/people/Q.K./sounds/56254/) lists CC0. The edit is 48 kHz mono, about 0.14 s. |
| `cactus-bounce`, `ambience/slickrock_bed` | 2 | [vrodge](https://freesound.org/people/vrodge/sounds/119518/) and [kyles](https://freesound.org/people/kyles/sounds/454361/) are recorded as CC0 in the credits. |
| `cart-crash`, `Floor`, `Hop` | 3 | WAVs at `6335f5c8` match the sounds. Find the underlying sources. `victory-hop` reuses Hop and Floor. |
| `cart-crash-2`, `cart-crash-3`, `kill-confirm`, `water-splash` | 4 | Look for Mixcraft “cart hit 1” and “cart hit 2” (`1f3f0904`), the FL Studio 20 render (`06b86a3f`) and “Můj film 3” (`25891a7c`). Export tags alone do not identify sample rights. |
| `countdown_1/2/3`, `countdown_go` | 4 | OGG originals at `ed22ccf8`. Trace the fallback stings separately from [Wyatt’s announcements](../reference/announcer.md). |
| `explosion-add`, `vent-whoosh`, `ambience/rooftop_bed` | 3 | Trace the explosion layer (`688cad5d`) and Mixcraft “air woosh” and “ambiance roof” (`fa9c8e87`). |
| `src/effects/drift-caster.wav`, `drift-ready.wav` | 2 | `f1cecc29` records integration. Find source takes or synthesis project. |
| `ambience/classic_crowd_bed`, `classic_crowd_hype`, `backrooms_bed`, `zanzibar_bed`, `sd_tension` | 5 | Wyatt’s crowd recordings at `5eb3c23f` and three [generated layers](../../scripts/ambience/generate.mjs). |
| `gameplay/*`, `menu/*`, `ambience/checkout_bed` | 50 | 34 gameplay, 15 menu and one loop. The [mix credits](../reference/CREDITS.md#audio-publicsounds) identify Sound, synthesis and earlier game effects. Audit reused layers with the source masters. |
| `stamp-best/chapter/ready/receipt`, `unlock` | 5 | Rendered project cues, `56fbf6dc` and `7689966c`. |
| `power-surge`, `victory-hop`, `replay-a/b/c/ko`, `canyon-fall`, `final-ten`, `podium-receipt`, `close-finish`, `sudden-break` | 11 | [Cinematic cue notes](camera-feel.md) describe layers and synthesized scores. Trace any borrowed effects in the replay and result mixes before sign-off. |
