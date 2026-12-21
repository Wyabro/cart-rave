import * as THREE from "three";
import { bindStageFace } from "../carts/cartFace.js";

// Borrow the player's meshes only for the shot. Avoid cloning live userData,
// which can contain references to the scene, gameplay objects and audio.
function copyParts(source, target, instances, copies, mounts) {
  copies?.set(source, target);
  for (const child of source.children) {
    if (!child.visible || child.isCamera) continue;
    // Respawns can leave old empty pivots with the same names as the new
    // wheels. Only keep empty mounts awaiting a detached part from this KO.
    if (!child.isMesh && !child.children.length && !mounts?.has(child)) continue;
    let part;
    if (child.isInstancedMesh) {
      if (!child.count) continue;
      part = new THREE.InstancedMesh(child.geometry, child.material, child.count);
      part.instanceMatrix.copy(child.instanceMatrix);
      part.instanceColor = child.instanceColor?.clone() ?? null;
      instances.push(part);
    } else {
      part = child.isMesh ? new THREE.Mesh(child.geometry, child.material) : new THREE.Group();
    }
    part.name = child.name;
    part.renderOrder = child.renderOrder;
    part.matrixAutoUpdate = false;
    if (child.matrixAutoUpdate) part.matrix.compose(child.position, child.quaternion, child.scale);
    else part.matrix.copy(child.matrix);
    copyParts(child, part, instances, copies, mounts);
    if (part.isMesh || part.children.length || mounts?.has(child)) target.add(part);
  }
}

export function mountCart(tower, cart, copies = null) {
  const root = cart?.mesh;
  if (tower.root === root && tower.cache === cart?._materialCache) return;
  tower.model?.removeFromParent();
  for (const mesh of tower.instances) mesh.dispose();
  tower.instances.length = 0;
  tower.root = root;
  tower.cache = cart?._materialCache;
  tower.model = null;
  tower.face = null;
  if (!root?.isObject3D) return;
  const model = new THREE.Group();
  model.scale.setScalar(root.userData.baseScale ?? root.scale.x);
  const parts = cart._shatterState?.parts ?? [];
  const mounts = copies && parts.length ? new Set(parts.map(part => part.mount)) : null;
  copyParts(root, model, tower.instances, copies, mounts);
  // A KO moves the frame and wheels out of the cart hierarchy. The basket
  // stays attached, so only the detached pieces need to be put back.
  for (const part of parts) {
    if (!part.cartMatrix) continue;
    const mesh = new THREE.Mesh(part.mesh.geometry, part.mesh.material);
    mesh.name = part.mesh.name;
    mesh.matrixAutoUpdate = false;
    const mount = copies?.get(part.mount);
    mesh.matrix.copy(mount ? part.localMatrix : part.cartMatrix);
    (mount ?? model).add(mesh);
  }
  tower.model = model;
  tower.face = bindStageFace(model);
  tower.restScale = model.scale.y;
  tower.column.add(model);
}

// Absolute shot time keeps skips, late arrivals and different frame rates in sync.
function victoryHop(tower, t, yaw) {
  const { model, restScale, face } = tower;
  const pulse = (a, b, c, d) => THREE.MathUtils.smoothstep(t, a, b) * (1 - THREE.MathUtils.smoothstep(t, c, d));
  const wind = pulse(.43, .78, .8, 1.04);
  const jump = pulse(.83, 1, 1.26, 1.49);
  const u = THREE.MathUtils.clamp((t - .815) / .56, 0, 1);
  const arc = 4 * u * (1 - u);
  const bounce = pulse(1.36, 1.44, 1.45, 1.61);
  const sway = pulse(1.47, 1.7, 1.77, 2.18);
  const nod = pulse(1.76, 1.89, 1.94, 2.09);
  model.position.y += .76 * arc - .115 * wind - .12 * bounce + .06 * sway;
  model.rotation.set(
    .095 * wind - .245 * arc + .12 * bounce + .13 * nod,
    yaw - .49 * wind - .82 * jump + .21 * sway,
    .066 * wind - .21 * arc + .067 * sway, "YXZ",
  );
  model.scale.y = restScale * (1 - .065 * wind + .038 * arc - .061 * bounce);
  face?.({ charge: wind, hop: jump * .32, boost: jump * .86 }, sway);
}

// Anchor each installation on an open patch of floor. Scale the camera and
// stage together to fit the indoor aisles without changing the composition.
const MARKS = {
  rooftop: [15, 15, 1],
  classicRecord: [10, 12, .85],
  zanzibar: [8, 12, .85],
  slickrockDivide: [0, 6, .85],
  backrooms: [0, 8, .55],
  lastCheckout: [0, 8, .7],
};
const HEIGHTS = [2.64, 1.86, 1.55, 1.3];
const GOLD = "#ffdc51";

function paint(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function placard(rank, height, text, accent, winner, draw) {
  return paint(900, height * 250, (ctx, h) => {
    ctx.fillStyle = "#090910";
    ctx.fillRect(0, 0, 900, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, h - 22, 900, 16);
    const y = h * .53 + 5;
    ctx.textAlign = "center";
    if (winner) {
      ctx.beginPath();
      for (const [x, dy] of [[400, 101], [429, 121], [450, 88], [472, 121], [500, 101], [487, 138], [413, 138]]) {
        ctx.lineTo(x, dy);
      }
      ctx.fill();
      ctx.fillRect(414, 143, 72, 7);
      ctx.font = '245px "Russo One", sans-serif';
      ctx.fillText("1", 450, y + 72);
      ctx.font = '95px "Russo One", sans-serif';
      ctx.fillStyle = "white";
      ctx.fillText(text.name, 450, y + 201, 755);
    } else {
      if (!draw) {
        ctx.font = '178px "Russo One", sans-serif';
        ctx.fillText(String(rank + 1), 148, y + 52);
        ctx.textAlign = "left";
      }
      const x = draw ? 450 : 265;
      ctx.font = '82px "Russo One", sans-serif';
      ctx.fillStyle = "white";
      ctx.fillText(text.name, x, y + 2, 548);
      ctx.fillStyle = accent;
      ctx.font = '60px "Russo One", sans-serif';
      ctx.fillText(text.score + " PTS", x, y + 84, 505);
    }
  });
}

export const CANNON_POP = 1.68;
export const VICTORY_BURST = 1.48;

const CANNON_SCALE = .76;
const MUZZLE = 1.08;
const LOAD_ANGLE = .41;
const LOADED_SCALE = 1.14;

function buildCannon(surface, owned) {
  const mount = new THREE.Group();
  const barrel = new THREE.Group();
  barrel.name = "party-cannon";
  barrel.position.y = .27;
  mount.add(barrel);

  // Bake enamel shading and two narrow reflections into the turned surfaces.
  // The same paint stays legible under every arena's lighting and bloom.
  const paint = surface("white", { vertexColors: true });
  const ink = "#171432", steel = "#575588", gold = "#ffac19", ivory = "#fff3a4";
  const pink = "#fa1475", aqua = "#24faff";
  function turn(parent, profile) {
    const geometry = new THREE.LatheGeometry(profile.map(([r,y]) => new THREE.Vector2(r,y)), 48);
    const colors = [];
    const color = new THREE.Color(), white = new THREE.Color(1, 1, 1);
    for (let i = 0; i <= 48; i++) {
      const angle = i * Math.PI / 24;
      const x = Math.sin(angle);
      const shine = .56 * Math.exp(-260 * (x + .48) ** 2) + .2 * Math.exp(-180 * (x - .78) ** 2);
      for (const [, , tint] of profile) {
        color.set(tint).multiplyScalar(.34 + .66 * Math.max(0, Math.cos(angle + .36)));
        color.lerp(white, shine);
        colors.push(color.r, color.g, color.b);
      }
    }
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    owned.add(geometry);
    const mesh = new THREE.Mesh(geometry, paint);
    parent.add(mesh);
    return mesh;
  }
  turn(mount, [
    [0,0,ink],[.35,0,ink],[.35,.06,steel],[.32,.085,aqua],[.32,.115,aqua],
    [.3,.12,ink],[.23,.21,steel],[.2,.24,ink],[0,.24,ink],
  ]);
  turn(barrel, [
    [0,-.21,ink],[.17,-.19,steel],[.235,-.1,ink],[.24,.09,ink],
    [.26,.12,gold],[.26,.16,ivory],[.24,.18,ink],[.23,.21,ink],
    [.237,.22,pink],[.237,.55,pink],[.22,.58,ink],[.21,.61,steel],
    [.215,.63,aqua],[.215,.68,aqua],[.21,.69,ink],[.22,.74,ink],
    [.25,.81,steel],[.31,.89,pink],[.34,.92,ink],[.36,.94,gold],
    [.36,1.035,gold],[.34,MUZZLE,ivory],[.268,MUZZLE,ivory],
    [.25,1.05,gold],[.24,1.01,ink],[.18,.83,"#070416"],[0,.82,"#070416"],
  ]);
  const axle = turn(mount, [
    [0,0,ink],[.15,0,ink],[.15,.255,steel],[.125,.285,ink],
    [.1,.29,gold],[.09,.304,ivory],[.054,.305,gold],[.05,.31,ink],[0,.31,ink],
  ]);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = barrel.position.y;
  const badge = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? .075 : .154;
    const a = i * Math.PI / 5;
    if (!i) badge.moveTo(0, r);
    else badge.lineTo(Math.sin(a) * r, Math.cos(a) * r);
  }
  const star = new THREE.ShapeGeometry(badge);
  owned.add(star);
  const emblem = new THREE.Mesh(star, surface(ivory, { side: THREE.DoubleSide }));
  emblem.position.set(0, .39, .24);
  barrel.add(emblem);

  return mount;
}

// The pair shares geometry and paint. Each barrel pivots independently.
function podiumPaper(column, winner, surface, box, owned) {
  const rig = new THREE.Group();
  rig.name = winner ? "basket-confetti" : "failed-cannon";
  column.add(rig);
  const template = buildCannon(surface, owned);
  const foil = [surface(GOLD), surface("#ff2bd6"), surface("#22e6ff")];
  const { clamp, smoothstep } = THREE.MathUtils;
  const kick = t => smoothstep(t, 0, .07) - smoothstep(t, .07, .28);
  const pair = [-1, 1].map(side => {
    const mount = side < 0 ? template : template.clone();
    const barrel = mount.getObjectByName("party-cannon");
    mount.position.set(side * 6.05, 0, 4.32);
    mount.rotation.y = side * .24;
    rig.add(mount);
    return { side, mount, barrel };
  });
  const tips = pair.map(() => new THREE.Vector3());
  function project(camera) {
    camera.updateMatrixWorld();
    pair.forEach(({ barrel }, i) => {
      const tip = barrel.localToWorld(tips[i].set(0, MUZZLE, 0)).project(camera);
      tip.set((1 + tip.x) * 800, (1 - tip.y) * 450, 0);
    });
    return tips;
  }

  const chips = Array.from({ length: winner ? 7 : 6 }, (_, i) => {
    const chip = new THREE.Mesh(box, foil[i % 3]);
    chip.scale.set(.18, .018, .11);
    rig.add(chip);
    // Sample the muzzle at each chip's launch time, independent of frame rate.
    const delay = winner ? .046 * i : 0;
    const { side, mount, barrel } = pair[i % 2];
    const length = MUZZLE * (LOADED_SCALE - .28 * kick(delay));
    const start = new THREE.Vector3(
      -side * length * Math.sin(LOAD_ANGLE), barrel.position.y + length * Math.cos(LOAD_ANGLE), 0,
    ).applyQuaternion(mount.quaternion).multiplyScalar(CANNON_SCALE).add(mount.position);
    return { chip, start, side, delay };
  });
  function pose(t, model, rave) {
    const age = t - (winner ? VICTORY_BURST : CANNON_POP);
    rig.visible = !!model && age > -.5;
    if (!rig.visible) return;
    rig.position.copy(column.position).negate();
    model.updateMatrix();
    const load = smoothstep(age, -.5, -.06);
    const recoil = kick(age);
    const slump = winner ? 0 : smoothstep(age, .18, .7);
    for (const { side, mount, barrel } of pair) {
      barrel.rotation.z = side * (.12 + (LOAD_ANGLE - .12) * load + .68 * slump);
      mount.scale.setScalar(CANNON_SCALE * smoothstep(age, -.5, -.3));
      barrel.scale.y = .86 + (LOADED_SCALE - .86) * load - .28 * recoil - .18 * slump;
    }
    chips.forEach(({ chip, start, side, delay }, i) => {
      const time = age - delay;
      chip.visible = time >= 0;
      if (!chip.visible) return;
      const u = clamp(time / (winner ? .67 : .79), 0, 1);
      const arc = 4 * u * (1 - u);
      if (winner) {
        chip.position.set(.52 * Math.sin(i * 4), rave ? .04 : -.16, .57 * Math.cos(i * 2));
        chip.position.applyMatrix4(model.matrix).add(column.position).lerp(start, 1 - u);
        const rebound = clamp((time - .67) / .37, 0, 1);
        chip.position.y += (3.2 + i * .18) * arc
          + (rave ? 1.12 : .85) * 4 * rebound * (1 - rebound);
      } else if (i === (column.position.x < 0 ? 0 : 1)) {
        chip.position.set(0, rave ? .74 : .54, rave ? -1.17 : -1.06).applyMatrix4(model.matrix);
        chip.position.add(column.position).lerp(start, 1 - u);
        chip.position.y += 1.69 * arc;
        chip.position.z += 1.12 * arc;
      } else {
        chip.position.copy(start);
        chip.position.x -= side * (.18 + .18 * i) * u;
        chip.position.y += (.42 + .09 * i) * arc - 2.7 * u * u;
        chip.position.z += .7 * u;
        chip.visible = chip.position.y > 0;
      }
      chip.rotation.set((1 - u) * 12 + .16, i * 2 + model.rotation.y, (1 - u) * 7);
    });
  }
  return { pose, project };
}

export function buildPodiumStage(scene, arena, entries, draw, focusSlot) {
  const stage = new THREE.Group();
  stage.name = "victoryPodium";
  const [x, z, scale] = MARKS[arena] ?? [0, 0, 1];
  stage.position.set(x, .018, z);
  stage.scale.setScalar(scale);
  scene.add(stage);
  const box = new THREE.BoxGeometry();
  const plane = new THREE.PlaneGeometry();
  const beam = new THREE.CylinderGeometry(3.15, .92, 10, 40, 1, true);
  /** @type {Set<{ dispose(): void }>} */
  const owned = new Set([box, plane, beam]);
  function surface(color, options = {}) {
    const material = new THREE.MeshBasicMaterial({ color, toneMapped: false, ...options });
    owned.add(material);
    if (material.map) owned.add(material.map);
    return material;
  }
  const dark = surface("#100e1f"), base = surface("#141329"), light = surface("#fff6d1");
  const shadow = surface("#020109", {
    transparent: true, depthWrite: false,
    map: paint(128, 128, ctx => {
      const fade = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
      fade.addColorStop(0, "#ffffff");
      fade.addColorStop(.78, "#ffffff99");
      fade.addColorStop(1, "#ffffff00");
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 128, 128);
    }),
  });
  const shaft = paint(8, 256, ctx => {
    const fade = ctx.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, "#ffffff00");
    fade.addColorStop(.81, "#ffffff20");
    fade.addColorStop(1, "#ffffff6d");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 8, 256);
  });

  const towers = entries.map((entry, i) => {
    const winner = !draw && i === 0;
    const height = draw ? 1.65 : HEIGHTS[i];
    const accent = winner ? GOLD : entry.color;
    const edge = surface(accent);
    const column = new THREE.Group();
    column.name = "podium-slot-" + entry.slot;
    column.position.set([-1.85, -5.55, 1.85, 5.55][i], 0, [.68, 0, 0, -.15][i]);
    stage.add(column);
    function block(h, d, y, material) {
      const mesh = new THREE.Mesh(box, material);
      mesh.position.y = y;
      mesh.scale.set(3.6, h, d);
      column.add(mesh);
    }
    block(height, 3.15, -height / 2, dark);
    block(.105, 3.2, -.09, edge);
    block(.028, 3.23, -.188, light);
    block(.06, 3.2, .005, base);
    block(.07, 3.2, .05 - height, edge);
    const front = new THREE.Mesh(plane, surface("white", {
      map: placard(i, height, entry, accent, winner, draw),
    }));
    front.scale.set(3.56, height - .19, 1);
    front.position.set(0, -height / 2 - .079, 1.583);
    const foot = new THREE.Mesh(plane, shadow);
    foot.scale.set(3.59, 3.05, 1);
    foot.position.y = .04;
    foot.rotation.x = -Math.PI / 2;
    const glow = new THREE.Mesh(beam, surface(accent, {
      transparent: true, depthWrite: false, map: shaft, blending: THREE.AdditiveBlending,
    }));
    glow.position.set(0, 5, -.75);
    column.add(front, foot, glow);
    const paper = !draw && entry.slot === focusSlot
      ? podiumPaper(column, winner, surface, box, owned) : null;
    return { column, glow, height, winner, paper, slot: entry.slot, model: null, instances: [] };
  });

  function pose(seconds, carts, shotTime = 0) {
    for (const [i, tower] of towers.entries()) {
      const { column, glow, height, winner, slot } = tower;
      mountCart(tower, carts?.[slot]);
      const model = tower.model;
      const delay = draw ? 0 : [0, .34, .46, .58][i];
      const rise = 1 - (1 - THREE.MathUtils.clamp((seconds - delay) / .95, 0, 1)) ** 3;
      const turn = .12 * Math.sin(seconds * 1.5 + i);
      column.position.y = height * (.14 + .86 * rise);
      glow.material.opacity = (winner ? .72 : .45) * rise;
      glow.rotation.z = turn;
      if (model) {
        model.position.y = 1.217;
        const yaw = Math.PI + [.4, .48, -.25, -.46][i] + turn;
        if (winner) victoryHop(tower, shotTime, yaw);
        else {
          const nod = tower.paper ? THREE.MathUtils.smoothstep(shotTime, 2.21, 2.54) : 0;
          model.rotation.set(-.12 * nod, yaw, 0, "YXZ");
        }
      }
      tower.paper?.pose(shotTime, model, tower.root?.userData.cartVisual?.isRaveGltf);
    }
    return towers[0].column.position.y;
  }

  function dispose() {
    stage.removeFromParent();
    for (const tower of towers) mountCart(tower, null);
    for (const resource of owned) resource.dispose();
  }
  return { stage, pose, dispose, projectCannons: towers.find(tower => tower.paper)?.paper.project };
}
