# STEAM-STORE Windows notices and media

## Chapter 1 inventory

The Windows playtest uses 187 standalone media files. The updated cart and visor replace two earlier models. The 38 additions are [27 temporary voice clips](produce-problems-audio.md) and 11 [cinematic sound cues](camera-feel.md). Kevin’s scene now runs in the game, so his film left the package. The inventory records file contents. It does not clear rights for release.

Run `npm run desktop:pack -- --freeze` to build a new folder and ZIP. Run `node scripts/check-desktop-notices.mjs` before handing off the portable copy. The manifest at `release/FROZEN_COMPARISON.json` identifies the current revision, executable and ZIP.

## Earlier Codex self-review

Local Windows x64 build `index-l-hyjXuU` from 37da83ea with the packaging changes. Electron 45.7.0. The portable ZIP SHA-256 is `8feaa304341408ed50ae72ad5c0268e88fa6e73dd87644560b4d798809d34d25`. This records the tested copy. Build timestamps change the hash on a rebuild.

1. Run `node scripts/check-credits.mjs` and `npm run desktop:pack` from the repository root on Windows.
2. Run `node scripts/check-desktop-notices.mjs`. Use the default dist and release manifest from the same build. The test checks the ZIP hash, the packaged application archive, Electron LICENSE, LICENSES.chromium.html and THIRD-PARTY-NOTICES.txt in both outputs. It compares the Draco files with Three.js, allowing JS line endings to differ.
3. Review changes to [the media inventory](store-media.sha256) against the source evidence below. Only after review, run `node scripts/check-desktop-notices.mjs --record`, inspect the diff and repeat step 2. Recording the hashes does not run verification.

The test matched all 149 source files by content, including repeated files and renamed tutorial images. Separate test inputs with an unknown scoped package and an unreviewed sound both failed as expected. The inventory covers standalone media in public and src/assets. It does not inspect material embedded in code, samples inside recordings or individual textures inside models. Independent review remains open.

## Library sources

The packager reads Vite's .chunk-manifest.json. Keep that file with frozen builds. It rejects unknown npm modules. This build listed animejs, Howler, partysocket, Rapier, nipplejs, Zustand and Three.js. The notices also cover the SIMD variant, Tweakpane, three.quarks, quarks.core and event-target-polyfill. The [direct credits](../reference/CREDITS.md) include development and server packages separately.

The packager reads installed license files where available. The [stored texts](../notices/) use these sources. Refresh them when the component or font changes.

- [nipplejs 1.0.4](https://github.com/yoannmoinet/nipplejs/blob/ea425b3e81deaed14e384a2edcfbbd6a9a50f45b/LICENSE) matched the npm revision. [Tweakpane 4.0.5](https://github.com/cocopon/tweakpane/blob/4.0.5/LICENSE.txt) uses the release tag.
- [Google Draco](https://github.com/google/draco/blob/main/LICENSE) includes additional third-party text. The packaged decoder matches Three.js r187.
- [Google Fonts OFL directory](https://github.com/google/fonts/tree/main/ofl) supplies OFL.txt for bungee, goldman, roadrage, russoone and spacemono. The six files include two Goldman weights.

## Media evidence and open records

Keep private receipts and agreements outside the repository. A source tag or a project master alone cannot establish commercial rights.

| Files | Evidence | Open record |
|---|---|---|
| 6 menu and Cart Rave tracks | Existing credits identify Suno. Artist tags include wyabroe and wyabroa. | Match each track to a creation date, account and commercial license record. |
| 6 other music tracks | Storerooms exports 3df86b8e and completed-work.md, Night Shift 2dab6ac1 with wyabro tags, Red Rock Rim 6e21b83a with Slickrock source filenames in credits. | Confirm composition, samples and any generator or stock licenses for each pair. |
| 61 English voice clips | 4a5dca6c identifies Wyatt as the speaker. 009e6149 and 7c725a92 cover retakes and edits. See scripts/announcer. | Confirm the same speaker for all retakes. |
| 2 Freesound edits | [Cactus bounce](https://freesound.org/people/vrodge/sounds/119518/) and [desert bed](https://freesound.org/people/kyles/sounds/454361/) list commercial reuse and modification. Credits record CC0 and edits. | Source pages checked. |
| 6 other ambient layers | scripts/ambience/generate.mjs and 85533750 cover Storerooms, Sundial and sudden death. 5eb3c23f identifies Wyatt's two crowd recordings. Rooftop bed appeared in fa9c8e87. | Trace rooftop bed to original recording or license. |
| 17 other effects | 14 project effects grouped in credits. Clang supplied in ae0a3474, explosion layer 688cad5d, vent fa9c8e87. | Match the originals or sample licenses, including countdown voices. |
| 19 GLBs | art/models contains two cart sources, seven basket counterparts, nine grocery masters and the visor. Basket exports use Three.js. The GLB asset fields identify tools only. | Confirm origins of imported props and textures. Cart bodies are documented as project assets. |
| 26 images | Seven PNGs, one icon, nine brand WebPs and nine tutorial WebPs. BASKET-13, MENU-LOGO-2, SITE-TRUST-1 and ONBOARD-WEBP-1 document integration. | Confirm rights for any external artwork or source layers before store reuse. |
| 6 fonts | Five family notices included. | Recheck notices if fonts change. |

Wyatt owns missing private source records. Codex can update the inventory when evidence changes. No public release or store claims approved.
