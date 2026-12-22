import * as T from "three";
import { getQualityTier } from "../utils/qualityMode.js";

const profiles = {
  slickrockDivide: { count: 192, colors: [0xffbc77, 0xf09455, 0xffda96], width: .095, height: .026, seconds: 10, opacity: .44 },
  lastCheckout: { count: 72, colors: [0xfff7df, 0xffedbb, 0xe2ceac], width: .17, height: .079, seconds: 14, opacity: .68 },
  backrooms: { count: 180, colors: [0xf8edbb, 0xfff4d8, 0xffffff], width: .036, height: .027, seconds: 24, opacity: .42 },
  classicRecord: { count: 128, colors: [0xff69cd, 0x67ecff, 0xc397ff], width: .092, height: .042, seconds: 12, opacity: .72 },
};

// A shallow fold keeps thin paper and foil visible as they turn edge-on.
// Baked shading avoids adding lights or a texture lookup to the batch.
function airGeometry(id, width, height) {
  if (id !== "lastCheckout" && id !== "classicRecord") return new T.PlaneGeometry(width, height);
  const paper = id === "lastCheckout";
  const geometry = new T.PlaneGeometry(width, height, 2);
  const colors = [];
  for (let i = 0; i < 6; i++) {
    const column = i % 3;
    if (column === 1) geometry.attributes.position.setZ(i, height * .22);
    const light = column === 0 ? .68 : column === 1 ? (paper ? 1 : 1.45) : .9;
    colors.push(light, light, light);
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return geometry;
}

/** One batch of airborne grit, paper, lint or foil. No shared simulation RNG. */
export function installArenaAir(id, scene, level, radius) {
  const profile = profiles[id];
  if (!profile) return;
  const { count, colors, width, height, seconds, opacity } = profile;
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const geometry = airGeometry(id, width, height);
  const material = new T.MeshBasicMaterial({
    vertexColors: geometry.hasAttribute("color"),
    side: T.DoubleSide, transparent: true, opacity, depthWrite: false,
    blending: id === "classicRecord" ? T.AdditiveBlending : T.NormalBlending,
  });
  material.forceSinglePass = true;
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.name = "arena-air-" + id;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.visible = false;
  const pose = new T.Object3D();
  const color = new T.Color();
  const starts = Array.from({ length: count }, (_, i) => {
    mesh.setColorAt(i, color.setHex(colors[i % colors.length]));
    const a = i * 2.399963;
    const r = 6 + (radius - 6) * Math.sqrt((i + .5) / count);
    return { x: r * Math.cos(a), z: r * Math.sin(a), phase: (i * .754877666) % 1 };
  });
  // Use the driving camera, never the mirror or shadow camera.
  let eye;
  const visibility = level.updateCameraVisibility;
  level.updateCameraVisibility = camera => {
    visibility?.call(level, camera);
    eye = camera.position;
  };
  let last = -Infinity;
  function animate(ms) {
    const tier = getQualityTier();
    mesh.visible = !motion?.matches && (tier === "high" || tier === "ultra");
    if (!mesh.visible || Math.abs(ms - last) < 1000 / 30) return;
    last = ms;
    const t = ms * .001;
    const gust = Math.sin(.71 * t);
    for (let i = 0; i < count; i++) {
      const { x, z, phase } = starts[i];
      const age = (phase + t / seconds) % 1;
      const wave = Math.sin(i + t * 1.7);
      const life = Math.min(1, age * 8, (1 - age) * 8);
      // Fade at both ends of each trajectory before wrapping.
      if (id === "slickrockDivide") {
        pose.position.set(x + 17 * (age - .5) + gust, .16 + phase * (.9 + .6 * gust) + .09 * wave, z - 3 * age);
        pose.rotation.set(i + t, .18, wave * .22);
      } else if (id === "classicRecord") {
        const a = age * .85;
        pose.position.set(x * Math.cos(a) - z * Math.sin(a), .3 + 7 * (1 - age) + .3 * wave, z * Math.cos(a) + x * Math.sin(a));
        pose.rotation.set(i + t * 2, i + t, wave);
      } else if (id === "lastCheckout") {
        pose.position.set(x + age * 8 + gust, .16 + phase * (.9 + .78 * wave), z + wave);
        pose.rotation.set(i + t * 3, wave, t + i);
      } else {
        pose.position.set(x + wave * .42, .3 + 5 * (1 - age), z + gust * .55);
        pose.rotation.set(i + t * .5, i, wave);
      }
      // Shrink near the lens so a passing scrap cannot fill the driving view.
      const near = eye ? T.MathUtils.smoothstep(pose.position.distanceToSquared(eye), .64, 6.25) : 1;
      pose.scale.setScalar(life * (.55 + phase) * near);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  animate(0);
  scene.add(mesh);
  const { update, dispose } = level;
  level.update = (ms, carts) => {
    update?.call(level, ms, carts);
    animate(ms);
  };
  level.dispose = () => {
    mesh.removeFromParent();
    mesh.dispose();
    mesh.geometry.dispose();
    material.dispose();
    dispose.call(level);
  };
}
