import * as THREE from "three";
import * as Shadows from "../contactShadows.js";
import { CONTACT_FRAME, REPLAY_FRAMES } from "../../shared/podiumReplay.js";
import { mountCart } from "./podiumStage.js";
import { createImpactTrails } from "./impactTrails.js";
import { replayGroceries } from "./groceryPool.js";
import { isLowQualityMode } from "../utils/qualityMode.js";

const { sin, cos, PI, exp } = Math;
const { smoothstep: arc, lerp: mix, clamp } = THREE.MathUtils;
const V = (...args) => new THREE.Vector3(...args);

function makeBanana() {
  const geom = new THREE.BufferGeometry(),
    verts = [],
    index = [],
    colors = [],
    n = 28,
    m = 10;
  for (let i = 0; i <= n; i++) {
    const x = i / n,
      arc = (x - 0.5) * 2.54,
      lift = Math.max(0, x - 0.82);
    const radius =
      (0.082 + 0.032 * sin(x * PI)) * (x > 0.84 ? 0.42 : Math.min(1, 0.23 + x * 9, 1.56 - (x - 0.77) * 10));
    for (let j = 0; j < m; j++) {
      const theta = (j * 2 * PI) / m,
        k = radius * (1 - 0.085 * (j % 2));
      const h = 0.535 + k * cos(theta);
      verts.push(h * sin(arc), 0.38 - h * cos(arc) + lift * 0.36, k * sin(theta));
      const shade = new THREE.Color(i < 1 || i >= 27 ? 0x4f2912 : i > 24 ? 0xaca52f : j % 2 ? 0xffc42e : 0xffed54);
      colors.push(shade.r, shade.g, shade.b);
      if (i < n) {
        let a = i * m + j,
          b = i * m + ((j + 1) % m);
        index.push(a, b, a + m, b, b + m, a + m);
      }
    }
  }
  geom.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(index);
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geom,
    new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.47,
      emissive: 0xffae00,
      emissiveIntensity: 0.25,
    }),
  );
  mesh.scale.setScalar(1.27);
  return mesh;
}

// The live spill uses instancing. The individual replay props and the banana
// need different programs. Compile them during the existing hidden render
// and keep the materials alive between matches, including mirror variants.
export function installReplayProgramWarmup(scene) {
  let group = scene.getObjectByName("replayProgramWarmup");
  if (!group) {
    group = new THREE.Group();
    group.name = "replayProgramWarmup";
    group.visible = false;
    group.position.y = -500;
    group.add(makeBanana());
    scene.add(group);
  }
  // A replacement physics world can load a new set of shared assets.
  const banana = group.children[0];
  group.clear();
  group.add(banana, ...replayGroceries());
}

// Build a separate display rig. Only the copies' pivots are animated. Keep
// rolls unwrapped even when the tire makes several turns between samples.
function actor(root, cart, track) {
  const column = new THREE.Group();
  const rig = { column, instances: [] };
  const copies = new Map();
  mountCart(rig, cart, copies);
  const visual = cart?.mesh?.userData.cartVisual;
  const joints = [];
  function bind(source, axis, channel) {
    const pivot = copies.get(source);
    if (!pivot) return;
    pivot.matrix.decompose(pivot.position, pivot.quaternion, pivot.scale);
    pivot.matrixAutoUpdate = true;
    joints.push({ pivot, axis, channel });
  }
  for (let i = 0; i < 4; i++) {
    const wheel = visual?.wheelPivots?.[i] ?? visual?.wheelPitchObjects?.[i];
    bind(wheel, wheel?.userData.wheelRollAxis ?? "x", 7 + i);
    bind(visual?.forkPivots?.[i] ?? visual?.casterYawGroups?.[i], "y", 11 + i);
  }
  const shadow = Shadows.createCartContactShadow();
  root.add(column);
  if (shadow) root.add(shadow);
  const p = column.position,
    q = column.quaternion;
  const next = V(),
    rotation = new THREE.Quaternion();
  function pose(frame) {
    const index =
      frame < 0
        ? CONTACT_FRAME * (1 + frame / 37)
        : CONTACT_FRAME + (frame / 42) * (REPLAY_FRAMES - 1 - CONTACT_FRAME);
    const u = clamp(index, 0, REPLAY_FRAMES - 1),
      i = Math.min(Math.floor(u), REPLAY_FRAMES - 2);
    const a = track[i],
      b = track[i + 1],
      t = u - i;
    p.fromArray(a).lerp(next.fromArray(b), t);
    q.fromArray(a, 3).slerp(rotation.fromArray(b, 3), t);
    for (const { pivot, axis, channel } of joints) {
      pivot.rotation[axis] = mix(a[channel], b[channel], t);
    }
    const crush = arc(frame, -1.2, 0) * (1 - arc(frame, 0, 2.1));
    column.scale.set(1 + 0.086 * crush, 1 - 0.08 * crush, 1 - 0.14 * crush);
    Shadows.updateCartContactShadow(shadow, {
      x: p.x,
      z: p.z,
      yaw: Shadows.yawFromQuaternion(q),
      heightAboveFloor: p.y - Shadows.getFloorY(),
    });
  }
  return {
    column,
    face: rig.face,
    p,
    q,
    pose,
    shadow,
    dispose() {
      Shadows.disposeContactShadow(shadow);
      for (const instance of rig.instances) instance.dispose();
    },
  };
}

// Fragment paths are a function of film time. Scrubbing or dropping frames
// must not change their trajectories or consume the simulation's random stream.
function scatter(root, actor, rand) {
  const group = new THREE.Group();
  root.add(group);
  const bits = [];
  actor.column.updateMatrixWorld(true);
  actor.column.traverse((c) => {
    if (!c.isMesh || c.isInstancedMesh || !c.visible) return;
    const mesh = new THREE.Mesh(c.geometry, c.material);
    c.matrixWorld.decompose(mesh.position, mesh.quaternion, mesh.scale);
    const p = mesh.position.clone(),
      q = mesh.quaternion.clone();
    const velocity = p
      .clone()
      .sub(actor.p)
      .normalize()
      .add(V(rand() - 0.5, rand() - 0.5, rand() - 0.5))
      .normalize();
    velocity.multiplyScalar(1 + rand() * 8).add(V(0, -6 + rand() * 8, -1));
    bits.push({
      mesh,
      p,
      q,
      velocity,
      axis: V(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
      rate: rand() * 12 - 6,
    });
    group.add(mesh);
  });
  return (age) => {
    group.visible = age >= 0;
    actor.column.visible = !group.visible;
    if (!group.visible) return;
    if (actor.shadow) actor.shadow.visible = false;
    for (const { mesh, p, q, velocity, axis, rate } of bits) {
      mesh.position.copy(p).addScaledVector(velocity, age);
      mesh.position.y -= 10 * age ** 2;
      mesh.quaternion.setFromAxisAngle(axis, age * rate).multiply(q);
    }
  };
}

export function buildReplayStage(scene, carts, film) {
  const root = new THREE.Group();
  root.name = "matchReplay";
  scene.add(root);
  const low = isLowQualityMode();
  const [ar, br] = film.slots.map((slot, i) => actor(root, carts?.[slot], film.tracks[i]));
  const [pa, pb] = [ar.p, br.p];
  const at = (i, frame) => V().fromArray(film.tracks[i][frame]);
  const a = at(0, CONTACT_FRAME),
    b = at(1, CONTACT_FRAME);
  const origin = a.clone().lerp(b, 0.5);
  origin.y += 0.07;
  const air = at(1, REPLAY_FRAMES - 1),
    crash = at(0, REPLAY_FRAMES - 1);
  // The approved camera paths are local to the direction of approach.
  const back = at(0, CONTACT_FRAME - 5)
    .sub(a)
    .setY(0);
  if (back.lengthSq() < 0.04) back.subVectors(a, b).setY(0);
  if (back.lengthSq() < 0.001) back.set(0, 0, 1);
  back.normalize();
  const right = V(back.z, 0, -back.x);
  const plus = (p, x, y, z) =>
    p
      .clone()
      .addScaledVector(right, x)
      .addScaledVector(back, z)
      .setY(p.y + y);
  // For a fall, place the lens on the far side of the lip. A line from
  // the deck to the falling cart would pass through the arena floor.
  const out = air.clone().sub(origin).setY(0);
  if (out.lengthSq() < 1) out.copy(back).negate();
  out.normalize();
  const across = V(-out.z, 0, out.x);
  const outside = (p, x, y, z) =>
    p
      .clone()
      .addScaledVector(across, x)
      .addScaledVector(out, z)
      .setY(p.y + y);
  const state = { ar, br, pa, pb, mid: V(), outside, ko: film.ko, flashes: true };
  let seed = 381;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const templates = scene.getObjectByName("replayProgramWarmup")?.children;
  const bins = templates?.length > 1 ? templates.slice(1) : replayGroceries();
  const banana = templates?.[0]?.clone() ?? makeBanana();
  const goods = Array.from({ length: bins.length ? (low ? 12 : 31) : 1 }, (_, i) => {
    const mesh = i ? bins[i % bins.length].clone() : banana;
    const angle = i * 2.4,
      speed = 5 + rand() * 14.6;
    const p = plus(b, rand() - 0.5, 0.62 + rand() * 0.86, (rand() - 0.5) * 0.8);
    const velocity = plus(V(), sin(angle) * speed + 2, rand() * 9 + 2, cos(angle) * speed - 6);
    if (!i) {
      p.copy(plus(origin, 0.2, 1.08, -0.65));
      velocity.copy(plus(V(), 13.4, 5.4, -6.3));
    } else mesh.scale.setScalar(0.77 + rand() * 0.5);
    root.add(mesh);
    return { mesh, velocity, p, w: V(rand() * 14 - 7, rand() * 12 - 6, rand() * 16 - 8), j: rand() * 6.28 };
  });
  function spill(age, t, orbit) {
    for (const { mesh, p, velocity, w, j } of goods) {
      mesh.visible = age >= 0 && age < 1.45;
      if (!mesh.visible) continue;
      mesh.position.copy(p).addScaledVector(velocity, (1 - exp(-1.06 * age)) / 1.06);
      mesh.position.y -= 11 * age * age;
      mesh.rotation.set(w.x * age + j, w.y * age, w.z * age + j);
      if (mesh.position.y < Shadows.getFloorY() + 0.12) mesh.visible = false;
    }
    if (orbit) {
      // Cross the gap between the time-slice lens and the collision.
      const u = Math.max(0, t - 1.72);
      banana.position.copy(plus(origin, 0.26 + 4.78 * u, 0.44 + 0.43 * u - 0.85 * u * u, -0.5 + 1.39 * u ** 3));
      banana.rotation.set(0.19 + 0.36 * sin(u * 4), 1.28 - u * 0.78, -0.74 - 3.78 * u);
      banana.scale.setScalar(1.22);
    }
  }
  const trails = createImpactTrails();
  root.add(trails.mesh);
  // The Low tier draws fewer groceries. Reset the seed so the knockout
  // fragments still fly in the same directions on different machines.
  seed = 913;
  const bursts = [];
  function burst(point, frame, neon, seed) {
    const ko = frame > 0;
    bursts.push({
      frame,
      origin: point,
      ko,
      kind: ko ? "single" : "heavy",
      strength: ko ? 1 : 0.86,
      seed,
      neon,
      right: plus(V(), 0.28, 0, 0.96),
      back: plus(V(), -0.96, 0, 0.28),
    });
  }
  burst(origin, 0, film.cut === 1, 72);
  let wreckA, wreckB;
  if (film.fall) {
    ar.pose(film.fall);
    wreckA = scatter(root, ar, rand);
    burst(crash, film.fall, true, 95);
  }
  if (film.ko) {
    br.pose(42);
    wreckB = scatter(root, br, rand);
    burst(air, 42, false, 84);
  }
  function pose(frame, t, flashes, still = false) {
    ar.pose(frame);
    br.pose(frame);
    if (still) {
      ar.face?.();
      br.face?.();
    } else {
      // Time each reaction from the contact in this cut. Ignore a cart's
      // present-day expression, which can differ between host and guest.
      const time = t + 1.55 - [1.6, 1.55, 1.72][film.cut];
      const pulse = (a, b, c, d) => arc(time, a, b) * (1 - arc(time, c, d));
      ar.face?.({
        charge: pulse(.05, .46, 1.01, 1.29),
        boost: pulse(1, 1.32, 1.59, 1.78),
        hit: pulse(1.58, 1.72, 2.08, 2.38),
        fall: film.fall ? arc(frame, film.fall - 8, film.fall - 1) : 0,
      });
      br.face?.({
        hit: pulse(1.51, 1.67, 2.53, 2.76),
        hop: pulse(2.53, 2.8, 3.11, 3.35),
        fall: film.ko ? arc(time, 3.1, 3.37) : 0,
      }, -.38 * pulse(2.6, 2.74, 2.94, 3.33));
    }
    wreckA?.((frame - film.fall) / 30);
    wreckB?.((frame - 42) / 30);
    const orbit = film.cut === 2;
    spill(frame / 30 + (orbit ? arc(t, 1.72, 3.49) * 0.2 : 0), t, orbit);
    state.mid.lerpVectors(pa, pb, 0.5);
    state.flashes = flashes;
    return state;
  }
  function draw(camera, frame, flashes) {
    if (flashes) {
      for (const burst of bursts) {
        const age = (frame - burst.frame) / 30;
        if (age >= 0 && age < 0.91) trails.draw(camera, burst, age, low);
      }
    }
    trails.flush();
  }
  function dispose() {
    root.removeFromParent();
    for (const mesh of templates?.length ? [trails.mesh] : [trails.mesh, banana]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    ar.dispose();
    br.dispose();
  }
  return { pose, draw, dispose, plus, origin, air, crash };
}
