# Cart pattern texture coordinates

Use `art/models/cartrave4.glb` as the master for the rebuilt cart. The older
`art/cartrave4.blend` predates this model. The game loads
`public/models/cartrave4-draco.glb`.

## Basket and handle supports

1. Keep the first texture channel (`TEXCOORD_0`) for the baked color and
   glow mask. The wheels also use the grayscale ramp to separate the plastic
   tread from the metal hub. Keep the mouth shapes and face palette intact.
2. Keep a second channel (`TEXCOORD_1`, called `uv1` in Three.js) on
   `tripo_part_0` (CartFrame), `tripo_part_15` and `tripo_part_16` (handle
   supports). All three parts share one basket material in each cart.
   Preserve the mesh names, transforms and caster pivots.
3. Align the side panels and supports in the same projection. Use the
   height of the basket for the vertical coordinate. Wrap the design around
   the narrow back of each support. Check the result with Circuit.
4. Keep the floor inside the tapered outer walls. Overlap the walls within
   their thickness to seal the base. Project the floor from above. Switching
   projection inside a triangle stretches the pattern into a stripe.
5. If you use Blender, export the master as glTF Binary with both UV maps,
   normals, morph targets and +Y up. Leave compression off in the exporter.

## Compression

Run the project compressor from the repository root.

```bash
npm run compress:rave-gltf
```

The script runs resize, WebP and Draco separately. Keep these passes
separate. A general optimization pass can join named meshes, change geometry
or remove the second UV channel. The game applies the pattern at runtime,
so the glTF material has no direct reference to that channel.

## Verification

1. Run `npx vitest run tests/carts/patternSeam.test.js`. It checks all three
   meshes in the master and the compressed game asset.
2. Rotate a blue Classic cart in Customize. Look for a smooth lower edge and
   a sealed floor. Check the bottom of Circuit from both sides.
3. Check all nine patterns and the handle supports on High and Ultra.
   Verify that Diamond and Cubes stop moving with reduced motion enabled.
   Check the supports again after a respawn.
