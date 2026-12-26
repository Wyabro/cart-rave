---
name: simready-assets
description: Search NVIDIA SimReady Assets in plain English, cache verified USD packages, inspect materials, textures, dimensions and physics, and build attributed GLB or Blender scenes. Use for sourcing and placing static props, Three.js and Rapier import, or testing an asset scene.
---

# SimReady Assets

Work from the target project's root. Use the directory containing this file as `$skill`. Keep the cache and generated scenes in an ignored output directory. The source is [NVIDIA SimReady Assets](https://huggingface.co/datasets/nvidia/simready-assets). The index uses its top-level package names, with package metadata verified on selection.

## Resolve the scene

1. Inspect the target scene builder, units, existing props, clearances, material conventions and physics ownership. Translate the request into a small JSON brief like [storerooms.json](assets/storerooms.json). Use one role per distinct prop and reference it from as many instances as needed. For a search-only request, stop after search.
2. Use Python 3.11+ with the standard library. Run `index` once or to refresh. Add `--revision <40-hex-commit>` after `index` to reproduce a build. Use `--cache <path>` before any command to share a cache between projects. The default is `.diag-captures/simready/cache`. Keep it read-only between runs because duplicate files can be hard links.
3. Search with a noun phrase or a sentence. Ranking uses name tokens, aliases, category and term frequency. Check `matched` and `unmatched`. A filename cannot establish dimensions or physical behavior. Use `--category`, `--group`, repeatable `--exclude` or a trailing “without …” to narrow results. Inspect the top result for meaning and refine when needed.

```powershell
$skill = ".agents/skills/simready-assets"
$cli = "$skill/scripts/simready.py"
$brief = "$skill/assets/storerooms.json"
$out = ".diag-captures/simready/out"
python -B $cli index
python -B $cli search "I need wooden shipping pallets without drums" --limit 4
python -B $cli plan $brief
python -B $cli build $brief --blend --out $out
python -B $cli fetch $brief --offline
node "$skill/scripts/accept.mjs" $out --html
```

## Brief and import rules

- `assets` maps role names to a `query`, optional exact `category`, `group`, list of excluded words `exclude`, or a pinned package `id`. Search allows partial matches. Automatic planning requires all significant terms unless pinned. Use short affirmative queries in briefs. Unused roles are skipped.
- `fit` gives a bounding envelope in meters as [width, height, depth]. Omit it to keep physical size. Scaling is uniform and can enlarge props. `textured` defaults to true and requires a base color map. `requirePhysics` requires an authored collision schema. These two checks run after import. Inspect reports and refine a failed choice before retrying.
- `instances` is an ordered list with unique `name`, role `asset`, bottom-center `at` [x, y, z] and `yaw` in radians about +Y. The default is the origin and zero yaw. With `on`, the offset and yaw are relative to an earlier instance's top center. Choose offsets for actual support, sightlines and traffic space. The script checks support centers. Check overhangs and intersections in the preview.
- `collider` is `box` by default or `none` for decoration, set per role or instance. These are static approximations. Original physics remain in the cached USD and inspection reports. Use the original USD for articulated or solver-specific work. Preserve any existing player colliders and authority rules when integrating.
- `maxMiB` caps unique payload bytes, default 128 MiB excluding metadata. `textureLimit` sets the longest imported texture edge, default 1024 px. `fetch` downloads only selected packages, skips thumbnails and verifies the bill of materials and each payload hash. `build` includes fetch. Use `--offline` on either command to forbid downloads. A corrupt cache fails offline. Run normally to restore it.

## Build and prove

Use a dedicated output folder per scene. Blender runs in a new background process. Set `BLENDER` or pass `--blender <executable>` if needed. Tested with Blender 5.3 and its bundled OpenUSD Python bindings. The converter reads the active USD variants and Preview Surface materials, preserves PBR maps and reports source units, mass, collision, friction, UV or texture problems and exported channels in per-model JSON. Check warnings and maps before integrating.

- **Three.js** uses the individual GLBs and `scene.json`. Import [placeScene](scripts/place.mjs) into the target bundler. Call `await placeScene({ scene, world, RAPIER, manifest, baseURL })` with an untransformed root, parsed scene manifest, absolute directory URL ending in a slash, and initialized Rapier for colliders. Call the returned `dispose()` before freeing the world. Repeated props share mesh resources.
- **Blender** gets a packed `scene.blend` with passive proxies via `--blend`. This also emits an assembled `scene.glb` for [Godot](https://docs.godotengine.org/en/stable/tutorials/assets_pipeline/importing_3d_scenes/available_formats.html) or [Unity glTFast](https://docs.unity3d.com/Packages/com.unity.cloud.gltfast@6.12/manual/ImportEditor.html). Centered nodes carry `collider` and `sizeYUp` extras. Native colliders in those two engines require an engine adapter. Do not apply the placement manifest a second time to the assembled GLB.
- **Acceptance** uses the current project's Node, Vite, vite-plugin-wasm, three, @dimforge/rapier3d, Playwright and Chrome. The isolated receiving bay needs visible textured placements and at least one box. It checks hashes, per-instance visibility, floor and collider alignment, a simulated drop, single loads and disposal. Read `acceptance.json` and inspect `preview.png`. Add `--html` after a `--blend` build for an interactive offline `preview.html` and `colliders.png`. For other scenes use the host's own camera and applicable physics checks. Run `python -B "$skill/scripts/test_simready.py"` for offline checks of the catalog, placement, budgets and cache recovery.
- **Credits are part of every model use.** Give each scene a distinct `title`. Add a role's `changes` string for manual edits such as repainting or mesh repair. Every build adds one line per model and scene to `docs/reference/CREDITS.md` if present, otherwise `CREDITS.md` in the project root. Pass `--credits <file>` to target another Markdown credits file. The line records the model name, pinned source, NVIDIA, license and actual changes. Exact repeats reuse their line. New uses and changed adaptations add lines. For direct reuse outside the builder, add the same details to the project credits before finishing, even for an unchanged model. Record “unchanged” when appropriate.
- Preserve `licenses/`, `ATTRIBUTION.txt`, source URLs, revision and changes under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Check the new lines and keep notices with distributed assets. Stop for review if license data differs or is missing. Report which engines actually ran and distinguish the isolated scene from production integration.
