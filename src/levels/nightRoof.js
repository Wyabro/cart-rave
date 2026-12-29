// The Night Shift rooftop set shared by every Chapter 2 scene.
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "../ui/cartPreviewGltf.js";
import { buildCupFreightElevator } from "./cupFreightElevator.js";
import { createNightShiftRoofMaterial } from "./nightShiftMaterials.js";
import { concreteWallMap, plaque } from "./zeroToleranceProps.js";
import { createCupActor } from "../carts/cupCast.js";
import { createCartContact, satinMouth } from "./expressionCast.js";
import { produceHardware } from "./dennisProps.js";
import { makeRng } from "./nightShiftCityPlan.js";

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
  const contact = createCartContact(actor.base, wheels);
  const mouth = /** @type {T.Mesh | undefined} */ (mesh.getObjectByName("tripo_part_7"));
  const restoreMouth = satinMouth(mesh);
  // The stage supplies the officers' antenna, lamp and detachable disguise.
  // Fit just the campaign aviators to avoid duplicating those mechanisms.
  const frames = createCupActor("player", { isRave: true, uniform: "aviators", tag: false });
  mesh.add(frames.group);
  const visor = frames.group.getObjectByName("CupEyewear");
  const rest = visor?.position.clone();
  const restAngle = visor?.quaternion.clone();
  const forward = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);
  const lateral = new T.Vector3(1, 0, 0);
  if (visor) {
    mesh.updateWorldMatrix(true, true);
    const local = new T.Matrix4().copy(visor.parent.matrixWorld).invert().multiply(mesh.matrixWorld);
    const origin = new T.Vector3().setFromMatrixPosition(local);
    lateral.applyMatrix4(local).sub(origin);
    up.applyMatrix4(local).sub(origin);
    forward.crossVectors(lateral, up).normalize();
  }
  const axis = new T.Vector3(0, 1, 0);
  actor.apply = (s, face, cant = 0) => {
    contact.update();
    const travel = s.travel ?? 0;
    const steer = s.steer ?? 0;
    for (const { c, home } of wheels) {
      c.swivelPivot.quaternion.copy(home);
      if (c.axle === "front") c.swivelPivot.rotateOnWorldAxis(axis, steer);
      const distance = travel + (s.turn ?? 0)*c.swivelPivot.position.x;
      if (c.rollPivot) c.rollPivot.rotation[c.wheelRollAxis] = -distance / 0.316;
    }
    const weights = mouth?.morphTargetInfluences;
    const indices = mouth?.morphTargetDictionary;
    if (weights && indices) {
      const tension = .82 * (face.hop ?? 0);
      for (const key in face) if (indices[key] != null) {
        weights[indices[key]] = key === "hop" ? .18 * face.hop
          : key === "fall" ? Math.min(1, face.fall + tension) : face[key];
      }
    }
    if (visor && rest) {
      const glance = s.glance ?? 0;
      visor.position.copy(rest).addScaledVector(
        up,
        (s.adjust ?? 0) + 0.034 * (face.hop ?? 0) + 0.014 * (face.boost ?? 0) - 0.018 * (face.charge ?? 0) - 0.022 * (face.fall ?? 0),
      );
      visor.position.addScaledVector(lateral, glance * 0.055);
      visor.quaternion.copy(restAngle);
      if (cant) visor.rotateOnWorldAxis(forward, T.MathUtils.clamp(cant, -.044, .044));
    }
  };
  actor.dispose = () => {
    frames.dispose();
    restoreMouth();
    contact.dispose();
    for (const { c } of wheels) mesh.attach(c.swivelPivot);
    disposePreviewCartGltf(mesh);
  };
}

// The inspection lane ends at the barrier. Draw worn paint into one map so
// the rubber-rut detail on the arena deck can show through both stripes.
function lanePaint({ own, world }) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext("2d");
  const random = makeRng(8201);
  g.fillStyle = "#efd8a2";
  for (const x of [91, 922]) {
    g.fillRect(x, 90, 11, 858);
    for (let y = 90; y < 864; y += 110) g.fillRect(x < 512 ? x+20 : x-14, y, 5, 63);
  }
  g.fillRect(91, 948, 842, 22);
  g.fillStyle = "#161e2d";
  g.fillRect(293, 0, 438, 42);
  g.fillStyle = "#ffbb41";
  for (let x = 293; x < 715; x += 48) {
    g.beginPath();
    g.moveTo(x, 0); g.lineTo(x+22, 0);
    g.lineTo(x+46, 42); g.lineTo(x+24, 42);
    g.fill();
  }
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 10000; i++) {
    g.globalAlpha = random();
    g.fillRect(random()*1024, random()*1024, 1 + random()*7, 1 + random()*17);
  }
  const map = own(new T.CanvasTexture(canvas));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const paint = new T.Mesh(own(new T.PlaneGeometry(8, 7.2)), own(new T.MeshStandardMaterial({
    map, roughness: .78, transparent: true, opacity: .52, depthWrite: false,
  })));
  paint.position.set(0, .002, -1.55);
  paint.rotation.x = -Math.PI/2;
  paint.receiveShadow = true;
  paint.renderOrder = -1;
  world.add(paint);
}

/** Roof deck, elevator penthouse and its doors. */
export function buildNightRoof(kit, threat = false) {
  const { world, own, group, box, pass } = kit;
  // Rooftop floor deck (reuses authored Night Shift weathered roof material in Pass 4+).
  const roofSurface = pass >= 4 ? createNightShiftRoofMaterial(false) : null;
  const floorMat = roofSurface ? roofSurface.material : own(new T.MeshStandardMaterial({ color: 0x3b4456, roughness: 0.78 }));
  const floor = new T.Mesh(own(new T.BoxGeometry(22, 0.2, 22)), floorMat);
  floor.position.set(0, -0.1, 1.2);
  floor.receiveShadow = true;
  world.add(floor);
  if (pass >= 4) lanePaint(kit);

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
  const concrete = threat ? 0x6e7e94 : 0xbacde7;
  for (const side of [-1, 1]) {
    wallBox(side * 5.8, 2.35, 0, 8.2, 4.7, 0.28, concrete);
  }
  wallBox(0, 4.02, 0, 3.6, 1.36, 0.28, concrete);
  // Lit interior cab behind the doors so Karen, Player, and Kevin stand completely behind closed doors.
  wallBox(0, -.022, -2.8, 4.6, .04, 5.6, 0x8998ac);
  box(shaft, 0, 3.65, -2.8, 4.6, 0.12, 5.6, 0x202b3d);
  const cabTube = box(shaft, 0, 3.55, -2.8, 2.2, 0.06, 0.65, 0xfff5db).material;
  cabTube.emissive.setHex(0xffdfa6);
  const fluorescents = [cabTube];

  // Recess the cage rails behind the concrete face as the doors slide apart.
  const doors = [-1, 1].map(() => group(shaft, 0, 0, -.01));
  const { pad, pin, steel, ink } = produceHardware(kit);
  for (const d of doors) box(d, 0, 1.65, 0, 1.72, 3.3, 0.12, 0x263956);
  const lift = pass === 1 ? null : buildCupFreightElevator();
  if (lift) {
    // Greg's reverse in Code Brown looks into the open cab. Keep the steel
    // skin and controls from Freight Elevator, sized to the checkpoint shaft.
    const steelWall = own(lift.backWall.material.clone());
    fluorescents.push(steelWall);
    steelWall.emissiveMap = steelWall.map;
    steelWall.emissive.setHex(0xffda9a).multiplyScalar(.58);
    for (const side of [-1, 1]) {
      const wall = new T.Mesh(own(new T.BoxGeometry(.12, 3.7, 5.6)), steelWall);
      wall.position.set(side*2.25, 1.85, -2.8);
      shaft.add(wall);
      pad(shaft, side*2.13, .76, -2.84, .12, .15, 5.12, .024, steel);
      const tube = pad(shaft, side*1.9, 1.76, -5.42, .084, 2.77, .08, .02, 0xf1e7c8);
      fluorescents.push(tube.material);
      tube.material.emissive.setHex(0xffd7a5).multiplyScalar(.81);
    }
    const rear = new T.Mesh(own(new T.BoxGeometry(4.6, 3.7, .12)), steelWall);
    rear.position.set(0, 1.85, -5.55);
    shaft.add(rear);
    const panel = lift.panel.group.clone();
    panel.position.set(2.14, 1.54, -1.27);
    panel.rotation.y = -Math.PI/2;
    shaft.add(panel);
    for (const [i, leaf] of [lift.doors.left, lift.doors.right].entries()) {
      leaf.position.set(0, 0, 0.08);
      leaf.scale.set(1.06, 1.05, 1);
      doors[i].add(leaf);
    }
  } else {
    for (const side of [-1, 1]) wallBox(side * 2.25, 1.85, -2.8, .12, 3.7, 5.6, 0xadbace);
    wallBox(0, 1.85, -5.55, 4.6, 3.7, .12, 0x9199ab);
  }
  // Paint the fluorescent spill on the wall instead of adding four lights.
  const glow = document.createElement("canvas");
  glow.width = glow.height = 128;
  const g = glow.getContext("2d");
  const halo = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  halo.addColorStop(0, "#7be9ff");
  halo.addColorStop(.44, "#5ddcff5a");
  halo.addColorStop(1, "#56bfff00");
  g.fillStyle = halo;
  g.fillRect(0, 0, 128, 128);
  const spill = own(new T.CanvasTexture(glow));
  spill.colorSpace = T.SRGBColorSpace;
  const wash = own(new T.MeshBasicMaterial({
    map: spill, blending: T.AdditiveBlending, opacity: threat ? .24 : .35, transparent: true, depthWrite: false,
  }));
  fluorescents.push(wash);
  const wallPlane = own(new T.PlaneGeometry(2.84, 2.22));
  for (const side of [-1, 1]) {
    const x = side * 1.79;
    pad(shaft, x, 1.68, .23, .24, 3.36, .22, .035, ink);
    pad(shaft, x, 1.68, .35, .15, 3.31, .09, .018, 0xe4a72c);
    for (const y of [.2, 1.2, 2.2, 3.12]) pin(shaft, x, y, .395, .032, .016, steel);
    for (const y of [.36, 3.94]) pad(shaft, side*5.88, y, .18, 8, .09, .12, .022, 0x485677);
    for (const i of [3.2, 7.6]) {
      const at = side * i;
      pad(shaft, at, 3.56, .23, 1.79, .2, .33, .045, ink);
      const tube = pad(shaft, at, 3.51, .37, 1.54, .092, .12, .032, 0xd1f4ff);
      fluorescents.push(tube.material);
      tube.material.emissive.setHex(0x84d8ff).multiplyScalar(1.9);
      if (pass >= 4) {
        const pool = new T.Mesh(wallPlane, wash);
        pool.position.set(at, 3.45, .144);
        shaft.add(pool);
      }
    }
  }
  pad(shaft, 0, 4.7, 0, 20.1, .16, .62, .036, 0x354863);
  pad(shaft, 0, 3.35, .27, 3.86, .15, .3, .028, 0x324566);
  pad(shaft, 0, 3.66, .17, 1.21, .56, .16, .038, ink);
  // Floor indicator "PH" above the elevator doors.
  plaque(kit, shaft, 0, 3.66, .253, 1.05, 0.44, ["PH"], "#0c1322", "#ffd04d", 0, 0.65);

  function disposeRoof() {
    if (lift) {
      lift.doors.group.add(lift.doors.left, lift.doors.right);
      lift.dispose();
    }
    roofSurface?.dispose();
  }
  return { floor, doors, fluorescents, disposeRoof };
}

/** Moonlight, neon and the two lights that react to security. */
export function lightNightRoof(kit, renderer) {
  const { world, own, pass } = kit;
  const hemi = new T.HemisphereLight(pass === 2 ? 0xffffff : 0x9ec4ff, pass === 2 ? 0x333333 : 0x1e1d34, pass === 2 ? 4.4 : .3);
  world.add(hemi);

  const key = new T.DirectionalLight(0xffecd7, pass >= 3 ? 2.1 : 0);
  key.position.set(-5.5, 9.5, 6.5);
  world.add(key);

  const backNeon = new T.DirectionalLight(0x90ceff, pass >= 3 ? 1.7 : 0);
  backNeon.position.set(5, 4.5, -7);
  world.add(backNeon);

  const cabLight = new T.PointLight(0xffc88b, pass >= 3 ? 31 : 0, 7);
  cabLight.position.set(0, 3.28, -4.3);
  world.add(cabLight);

  const neonFill = new T.PointLight(0xa9bdff, pass >= 3 ? 16 : 0, 12);
  neonFill.position.set(-5.5, 3.4, 2.5);
  world.add(neonFill);

  const strobeLight = new T.PointLight(0xff2314, 0, 13);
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
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.bias = -.00025;
    key.shadow.radius = 2.5;
    key.shadow.normalBias = 0.012;
    own(key.shadow);
  }
  let weather;
  if (pass >= 5) {
    const envScene = new RoomEnvironment();
    const pmrem = new T.PMREMGenerator(renderer);
    world.environment = own(pmrem.fromScene(envScene, 0.05)).texture;
    pmrem.dispose();
    envScene.dispose();
    world.environmentIntensity = 0.24;
    // Reuse only the arena's weather and distant district. The sky shader
    // reads absolute scene time and has no physical footprint on this set.
    world.fog = new T.Fog(0x233864, 12, 48);
    kit.pending.push(import("./nightShiftVisuals.js").then(({ createNightShiftAtmosphere }) => {
      if (kit.signal.aborted) return;
      const sky = new T.Group();
      world.add(sky);
      const fog = world.fog;
      weather = own(createNightShiftAtmosphere(world, sky, { webgl: true }));
      world.fog = fog;
      sky.traverse(o => {
        o.userData.noShadow = true;
        o.userData.backdrop = true;
      });
    }, error => {
      if (!kit.signal.aborted) console.warn("Night Shift sky unavailable", error);
    }));
  }
  return { spotlight, strobeLight, key, cabLight, skyAt: t => weather?.update(t * 1000) };
}
