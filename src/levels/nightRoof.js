// The Night Shift rooftop set shared by every Chapter 2 scene.
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "../ui/cartPreviewGltf.js";
import { buildCupFreightElevator } from "./cupFreightElevator.js";
import { createNightShiftMaterialBundle } from "./nightShiftMaterials.js";
import { concreteWallMap, plaque } from "./zeroToleranceProps.js";

/** Dress a Chapter 2 character cart directly on the rave GLTF hull with detached wheel pivots & visor/mouth acting. */
export async function dressChapter2Actor(actor, hex, pattern, sunglassesStyle, signal) {
  const mesh = await loadPreviewCartGltf("rave", sunglassesStyle);
  if (signal.aborted) return disposePreviewCartGltf(mesh);
  preparePreviewCartGltf(mesh, "rave", hex, pattern);
  mesh.scale.setScalar(0.79);
  mesh.position.y = 1.26 * 0.79 - 1;
  actor.body.add(mesh);
  const wheels = mesh.userData.cartVisual.casters.map(c => {
    actor.base.attach(c.swivelPivot);
    return { c, home: c.swivelPivot.quaternion.clone() };
  });
  const mouth = /** @type {T.Mesh | undefined} */ (mesh.getObjectByName("tripo_part_7"));
  const visor = mesh.getObjectByName("SunglassesVisor");
  const rest = visor?.position.clone();
  const up = new T.Vector3(0, 1, 0);
  const lateral = new T.Vector3(1, 0, 0);
  if (visor) {
    mesh.updateWorldMatrix(true, true);
    const local = new T.Matrix4().copy(visor.parent.matrixWorld).invert().multiply(mesh.matrixWorld);
    const origin = new T.Vector3().setFromMatrixPosition(local);
    lateral.applyMatrix4(local).sub(origin);
    up.applyMatrix4(local).sub(origin);
  }
  const axis = new T.Vector3(0, 1, 0);
  actor.apply = (s, face) => {
    const travel = s.travel ?? 0;
    const steer = s.steer ?? 0;
    for (const { c, home } of wheels) {
      c.swivelPivot.quaternion.copy(home);
      if (c.axle === "front") c.swivelPivot.rotateOnWorldAxis(axis, steer);
      if (c.rollPivot) c.rollPivot.rotation[c.wheelRollAxis] = -travel / 0.316;
    }
    const weights = mouth?.morphTargetInfluences;
    const indices = mouth?.morphTargetDictionary;
    if (weights && indices) {
      for (const key in face) if (indices[key] != null) weights[indices[key]] = face[key];
    }
    if (visor && rest) {
      const glance = s.glance ?? 0;
      visor.position.copy(rest).addScaledVector(
        up,
        (s.adjust ?? 0) + 0.034 * (face.hop ?? 0) + 0.014 * (face.boost ?? 0) - 0.018 * (face.charge ?? 0) - 0.022 * (face.fall ?? 0),
      );
      visor.position.addScaledVector(lateral, glance * 0.24);
    }
  };
  actor.dispose = () => {
    for (const { c } of wheels) mesh.attach(c.swivelPivot);
    disposePreviewCartGltf(mesh);
  };
}

/** Roof deck, elevator penthouse and its doors. */
export function buildNightRoof(kit) {
  const { world, own, group, box, pass } = kit;
  // Rooftop floor deck (reuses authored Night Shift weathered roof material in Pass 4+).
  const roofBundle = pass >= 4 ? createNightShiftMaterialBundle(true, false) : null;
  const floorMat = roofBundle ? roofBundle.materials.roof : own(new T.MeshStandardMaterial({ color: 0x3b4456, roughness: 0.78 }));
  const floor = new T.Mesh(own(new T.BoxGeometry(22, 0.2, 22)), floorMat);
  floor.position.set(0, -0.1, 1.2);
  floor.receiveShadow = true;
  world.add(floor);

  // Hazard threshold stripes outside the freight elevator doors.
  for (let i = -4; i <= 4; i++) {
    box(world, i * 0.42, 0.008, -4.95, 0.24, 0.016, 0.48, i % 2 ? 0x161a24 : 0xf4b622);
  }

  // Freight elevator penthouse wall + sliding doors (reusing cupFreightElevator!).
  const shaft = group(world, 0, 0, -5.6);
  const wallTex = pass >= 4 ? concreteWallMap(own) : null;
  if (wallTex) {
    wallTex.wrapS = wallTex.wrapT = T.RepeatWrapping;
    wallTex.repeat.set(4, 2);
  }
  const wallBox = (x, y, z, w, h, d, color) => {
    const m = box(shaft, x, y, z, w, h, d, color);
    if (wallTex) { m.material.map = wallTex; m.material.roughness = 0.84; }
    return m;
  };
  for (const side of [-1, 1]) {
    wallBox(side * 5.8, 2.35, 0, 8.2, 4.7, 0.28, 0x3a4a64);
    box(shaft, side * 1.76, 1.65, 0.16, 0.18, 3.3, 0.16, 0xf0ad28);
  }
  wallBox(0, 4.02, 0, 3.6, 1.36, 0.28, 0x3a4a64);
  // Lit interior cab behind the doors so Karen, Player, and Kevin stand completely behind closed doors.
  wallBox(0, 0.01, -2.8, 4.6, 0.04, 5.6, 0x3f4a5e);
  for (const side of [-1, 1]) wallBox(side * 2.25, 1.85, -2.8, 0.12, 3.7, 5.6, 0x42546f);
  wallBox(0, 1.85, -5.55, 4.6, 3.7, 0.12, 0x35465e);
  box(shaft, 0, 3.65, -2.8, 4.6, 0.12, 5.6, 0x202b3d);
  box(shaft, 0, 3.55, -2.8, 2.2, 0.06, 0.65, 0xfff5db).material.emissive.setHex(0xffdfa6);

  const doors = [-1, 1].map(() => group(shaft, 0, 0, 0.02));
  for (const d of doors) box(d, 0, 1.65, 0, 1.72, 3.3, 0.12, 0x4b5a70);
  const lift = pass === 1 ? null : buildCupFreightElevator();
  if (lift) {
    for (const [i, leaf] of [lift.doors.left, lift.doors.right].entries()) {
      leaf.position.set(0, 0, 0.08);
      leaf.scale.set(1.06, 1.05, 1);
      doors[i].add(leaf);
    }
  }
  // Floor indicator "PH" above the elevator doors.
  plaque(kit, shaft, 0, 3.66, 0.18, 1.05, 0.44, ["PH"], "#0c1322", "#ffd04d", 0, 0.65);

  function disposeRoof() {
    if (lift) {
      lift.doors.group.add(lift.doors.left, lift.doors.right);
      lift.dispose();
    }
    if (roofBundle) {
      for (const m of Object.values(roofBundle.materials)) m.dispose?.();
      for (const tex of roofBundle.textures ?? []) tex.dispose?.();
    }
  }
  return { floor, doors, disposeRoof };
}

/** Moonlight, neon and the two lights that react to security. */
export function lightNightRoof(kit, renderer) {
  const { world, own, pass } = kit;
  const hemi = new T.HemisphereLight(pass === 2 ? 0xffffff : 0x9ec4ff, pass === 2 ? 0x333333 : 0x1e1d34, pass === 2 ? 4.4 : 1.15);
  world.add(hemi);

  const key = new T.DirectionalLight(0xd9e8ff, pass >= 3 ? 2.15 : 0);
  key.position.set(-5.5, 9.5, 6.5);
  world.add(key);

  const backNeon = new T.DirectionalLight(0x4fd6ff, pass >= 3 ? 1.15 : 0);
  backNeon.position.set(5, 4.5, -7);
  world.add(backNeon);

  const cabLight = new T.PointLight(0xffe0a8, pass >= 3 ? 14 : 0, 10);
  cabLight.position.set(0, 3.1, -6.8);
  world.add(cabLight);

  const neonFill = new T.PointLight(0xb25cff, pass >= 3 ? 12 : 0, 14);
  neonFill.position.set(-5.5, 3.4, 3.5);
  world.add(neonFill);

  const strobeLight = new T.PointLight(0xff8e1c, 0, 13);
  strobeLight.position.set(4.5, 3.2, -1.5);
  world.add(strobeLight);

  // Sweeping rooftop security searchlight (SpotLight that locks onto Kevin at Beat 5!).
  const spotlight = new T.SpotLight(0xeef8ff, 0, 26, 0.34, 0.58, 1.1);
  spotlight.position.set(5.4, 5.2, 2.2);
  spotlight.target.position.set(0, 0.8, -2.5);
  world.add(spotlight, spotlight.target);

  if (pass >= 3) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.5, far: 30 });
    key.shadow.normalBias = 0.012;
    own(key.shadow);
  }
  if (pass >= 5) {
    const envScene = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(renderer);
    world.environment = own(pmrem.fromScene(envScene, 0.05)).texture;
    pmrem.dispose();
    envScene.dispose();
    world.environmentIntensity = 0.24;
    world.fog = new T.Fog(0x0d1b38, 13, 56);
  }
  return { spotlight, strobeLight };
}
