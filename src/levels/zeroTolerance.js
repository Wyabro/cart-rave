import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createLens } from "./cinematicLens.js";
import { voiceCenter, shotAspect } from "./shotTiming.js";
import { bakeWeight, faceAt, loudness } from "../ui/cupActing.js";
import { looks } from "../ui/cupLooks.js";
import { dress } from "./expressionCast.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "../ui/cartPreviewGltf.js";
import { buildCupFreightElevator } from "./cupFreightElevator.js";
import { createNightShiftMaterialBundle } from "./nightShiftMaterials.js";
import { footprint } from "../ui/cupOpeningShots.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { directZeroTolerance, zeroToleranceBeats } from "../ui/zeroToleranceShots.js";
import { buildTrafficCone, buildGregRig, buildEarlRig, buildCheckpointProps, concreteWallMap, plaque } from "./zeroToleranceProps.js";

/** Dress a Chapter 2 character cart directly on the rave GLTF hull with detached wheel pivots & visor/mouth acting. */
async function dressChapter2Actor(actor, hex, pattern, sunglassesStyle, signal) {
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

export function createZeroTolerance(canvas, context = {}, pass = 8) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: pass < 8 });
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(38, 1, 0.05, 140);
  const abort = new AbortController();
  const resources = new Set();
  function own(item) {
    resources.add(item);
    return item;
  }
  const cube = own(new T.BoxGeometry());
  const steady = !!(context.steady || context.reducedMotion);
  const flashes = !steady && context.flashes !== false;
  const lens = pass >= 5 ? own(createLens(renderer, "zeroTolerance")) : null;
  const motion = directZeroTolerance(steady, flashes);

  function group(parent, x = 0, y = 0, z = 0) {
    const node = new T.Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }
  function box(parent, x, y, z, w, h, d, color, geo = cube) {
    const mesh = new T.Mesh(geo, own(new T.MeshStandardMaterial({ color })));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }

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
  const kit = { world, own, group, box, pass };
  // Floor indicator "PH" above the elevator doors.
  plaque(kit, shaft, 0, 3.66, 0.18, 1.05, 0.44, ["PH"], "#0c1322", "#ffd04d", 0, 0.65);

  // Checkpoint props, booth, barrier arm, and distant Night Shift skyline.
  const checkpoint = buildCheckpointProps(kit, pass);
  const cone = buildTrafficCone(kit, world);

  // Actors: Greg, Officer Earl, Karen, Kevin, Player.
  const outfits = looks(context.imitation ?? 5);
  const cast = {};
  const blockoutColors = {
    greg: 0x242a34,
    earl: 0x1a386b,
    karen: 0xb53151,
    kevin: outfits.kevin.hex,
    player: outfits.player.hex,
  };
  for (const [id, color] of Object.entries(blockoutColors)) {
    const base = group(world);
    const body = group(base, 0, 1, 0);
    cast[id] = { base, body };
    if (pass === 1) {
      box(body, 0, -0.02, 0.04, footprint.width, 1.0, 2.02, color);
      box(body, 0, 0.72, 0.88, footprint.width * 0.88, 0.48, 0.24, color);
      for (const x of [-0.733, 0.733]) {
        for (const z of [-0.568, 0.53]) box(base, x, 0.316, z, 0.23, 0.632, 0.632, 0x222633);
      }
      const gaze = own(new T.ArrowHelper(new T.Vector3(0, 0, -1), new T.Vector3(0, 0.68, 0), 1.8, 0xffff00, 0.36, 0.28));
      body.add(gaze);
      cast[id].gaze = gaze;
    }
  }

  // Attach Greg & Earl's custom Chapter 2 hero rigs + Player's rear menu-name tag.
  const gregRig = buildGregRig(kit, cast.greg, pass);
  const earlRig = buildEarlRig(kit, cast.earl, pass);
  if (pass > 1) {
    box(cast.player.body, 0, 0.23, 0.96, 1.21, 0.27, 0.058, 0x162945);
    plaque(kit, cast.player.body, 0, 0.23, 0.994, 1.16, 0.23, [cupPlayerName()], "#162945", "#ffedb7", 0, 0.15);
  }

  // Lighting & atmosphere per pass.
  world.background = new T.Color(pass <= 2 ? 0x202634 : 0x0b1630);
  if (pass === 2 || pass === 3) world.overrideMaterial = own(new T.MeshStandardMaterial({ color: 0x8a8a8a }));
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

  const ready = pass === 1 ? Promise.resolve() : Promise.all([
    dress("karen", cast.karen, outfits.karen, context, abort.signal),
    dress("kevin", cast.kevin, outfits.kevin, context, abort.signal),
    dress("player", cast.player, outfits.player, context, abort.signal),
    dressChapter2Actor(cast.greg, 0x20242e, "classic", "goldMirror", abort.signal),
    dressChapter2Actor(cast.earl, 0x162b54, "stripes", "silverMirror", abort.signal),
  ]).then(() => {
    if (abort.signal.aborted) return;
    world.traverse(o => {
      if (o instanceof T.Mesh && o !== floor) o.castShadow = true;
    });
  });

  /** Pure world poses [x, z, yaw, pitch] at state `s`. */
  function posesAt(s) {
    const gregX = s.peek - 5.15 * s.retreat + 0.36 * s.bgPeek;
    const gregZ = -2.35 + 0.45 * s.retreat;
    const gregYaw = Math.PI + 0.22 * s.panic + 0.24 * s.retreat - 0.18 * s.bgPeek;

    const karenX = 0.72 + 0.63 * s.crewOut;
    const karenZ = -7.35 + 2.55 * s.karenIn + 1.55 * s.crewOut;

    const playerX = -0.92 - 0.72 * s.crewOut;
    const playerZ = -7.55 + 2.35 * s.karenIn + 3.15 * s.crewOut;
    const playerYaw = Math.PI - 0.32 * s.crewOut + 0.46 * s.playerTurn;

    const kevinX = -0.12 + 0.28 * s.crewOut - 0.92 * s.kevinHide;
    const kevinZ = -9.05 + 2.15 * s.karenIn + 4.25 * s.crewOut - 0.7 * s.kevinHide;
    const kevinYaw = Math.PI - 0.34 * s.earlRoll + 0.28 * s.kevinHide;

    const earlX = 6.35 - 3.3 * s.earlRoll - 0.6 * s.earlClose;
    const earlZ = -0.85 + 1.3 * s.earlRoll - 0.6 * s.earlClose;
    const earlYaw = Math.PI / 2 - 0.58 * s.earlRoll;

    return {
      greg: [gregX, gregZ, gregYaw, 0.04 * Math.abs(s.panic)],
      earl: [earlX, earlZ, earlYaw, 0.03 * s.earlClose],
      karen: [karenX, karenZ, Math.PI - 0.12 * s.crewOut, 0],
      kevin: [kevinX, kevinZ, kevinYaw, 0],
      player: [playerX, playerZ, playerYaw, 0],
    };
  }

  const weight = context.reducedMotion || pass < 2 ? null : bakeWeight(t => posesAt(motion.renderAt(t)), 24);

  function renderAt(t, shot = null, elapsed = 0) {
    const s = motion.renderAt(t);
    const poses = posesAt(s);
    const samples = shot?.voice?.getChannelData(0);
    const center = samples ? voiceCenter(shot, elapsed) : null;
    const speaker = shot?.line?.split("_")[1]?.toLowerCase();

    Object.keys(poses).forEach((id, i) => {
      const [x, z, yaw, pitch] = poses[id];
      const actor = cast[id];
      const heard = center !== null && speaker === id;
      const [tip, roll] = weight ? weight(id, s.t) : [0, 0];
      const breath = weight ? Math.sin(s.t * 1.9 + i * 1.6) : 0;
      const nod = heard && weight ? Math.min(0.034, 0.17 * loudness(samples, center, 7200, 24)) : 0;
      actor.base.position.set(x, 0, z);
      actor.base.rotation.y = yaw;
      actor.body.rotation.x = -pitch - tip - nod - 0.0035 * breath;
      actor.body.rotation.z = roll;
      actor.body.position.y = 1 + 0.005 * breath;

      const travel = id === "greg" ? -5.15 * s.retreat
        : id === "earl" ? 3.85 * s.earlRoll + 0.65 * s.earlClose
          : id === "karen" ? 1.65 * s.karenIn + 2.55 * s.crewOut
            : id === "kevin" ? 1.15 * s.karenIn + 3.85 * s.crewOut
              : 1.45 * s.karenIn + 2.95 * s.crewOut;
      const steer = id === "greg" ? 0.55 * s.panic : 0;
      const glance = id === "player" && s.t >= 6.8 && s.t < 9.4 ? 0.28
        : id === "kevin" && s.t >= 13.1 ? -0.38
          : 0;
      const adjust = id === "karen" && s.t >= 6.5 && s.t < 9.4 ? -0.055 : 0;
      const talk = heard ? Math.min(1, 9 * loudness(samples, center, 2400, 6)) : 0;
      actor.apply?.({ travel, steer, glance, adjust }, faceAt("zeroTolerance", id, s.t, talk));
      if (actor.gaze) {
        actor.gaze.setDirection(new T.Vector3(Math.sin(glance), 0, -1).normalize());
      }
    });

    // Elevator doors slide open symmetrically behind Greg.
    doors.forEach((door, i) => {
      door.position.x = (i ? 1 : -1) * (0.86 + 1.68 * s.door);
    });

    // Traffic cone sits right in front of Greg — and gets dragged sideways when he retreats!
    cone.position.set(-5.15 * s.retreat, 0, -1.08 + 0.45 * s.retreat);
    cone.rotation.z = steady ? 0 : 0.055 * Math.sin(s.retreat * Math.PI * 3) * (s.retreat > 0 && s.retreat < 1 ? 1 : 0);

    // Searchlight sweeps the deck in Beat 1, then locks dead onto Kevin from Beat 5 onward.
    if (pass >= 3) {
      const [kx, kz] = poses.kevin;
      const sweepX = -3.8 + 7.6 * Math.sin(s.sweep * Math.PI);
      const sweepZ = -3.4 + 2.1 * Math.cos(s.sweep * Math.PI);
      const tx = s.spotLock > 0 ? sweepX + (kx - sweepX) * s.spotLock : sweepX;
      const tz = s.spotLock > 0 ? sweepZ + (kz - sweepZ) * s.spotLock : sweepZ;
      spotlight.target.position.set(tx, 0.9, tz);
      spotlight.intensity = s.t < 3.2 ? 52 : s.t >= 13.0 ? 84 * s.spotLock : 18;
      strobeLight.intensity = s.t >= 20.8 ? 28 * s.alarm : 0;
    }

    gregRig.pose(s);
    earlRig.pose(s);
    checkpoint.pose(s);

    const [x, y, z, a, b, d, fov] = s.camera;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    camera.aspect = shotAspect(w, h, camera.aspect);
    camera.fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.max(1, 1.47 / camera.aspect)) * 180 / Math.PI;
    camera.position.set(x, y, z);
    camera.lookAt(a, b, d);
    camera.updateProjectionMatrix();

    if (lens) lens.draw(world, camera, s);
    else renderer.render(world, camera);

    let clearance = Infinity;
    if (pass === 6) {
      const bounds = new T.Box3();
      world.traverseVisible(o => {
        if (!(o instanceof T.Mesh)) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        bounds.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
        clearance = Math.min(clearance, bounds.distanceToPoint(camera.position));
      });
    }
    return { ...s, poses, clearance, aspect: camera.aspect, fov: camera.fov };
  }

  async function warm(shots, signal, deadline = Infinity) {
    const until = Math.min(deadline, performance.now() + 6000);
    for (const shot of shots) {
      for (const part of [0, 0.5, 0.98]) {
        if (signal?.aborted || performance.now() >= until) return;
        renderAt(shot.startSec + (shot.pictureDuration ?? shot.duration) * part);
        await new Promise(done => setTimeout(done));
      }
    }
  }

  return {
    ready,
    warm,
    renderAt,
    render(shot, t) {
      const duration = shot.pictureDuration ?? zeroToleranceBeats.find(b => b.id === shot.id).duration;
      renderAt(shot.startSec + Math.min(t, duration - 0.00001), shot, t);
    },
    dispose() {
      abort.abort();
      motion.dispose();
      if (lift) {
        lift.doors.group.add(lift.doors.left, lift.doors.right);
        lift.dispose();
      }
      if (roofBundle) {
        for (const m of Object.values(roofBundle.materials)) m.dispose?.();
        for (const tex of roofBundle.textures ?? []) tex.dispose?.();
      }
      for (const a of Object.values(cast)) a.dispose?.();
      for (const r of resources) r.dispose();
      renderer.resetState();
      renderer.dispose();
    },
  };
}
