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
      if (child.userData.isThemedBasketBase) part.userData.isThemedBasketBase = true;
      instances.push(part);
    } else {
      part = child.isMesh ? new THREE.Mesh(child.geometry, child.material) : new THREE.Group();
    }
    part.name = child.name;
    part.renderOrder = child.renderOrder;
    part.matrixAutoUpdate = false;
    if (child.matrixAutoUpdate) part.matrix.compose(child.position, child.quaternion, child.scale);
    else part.matrix.copy(child.matrix);
    // The record mirror reads the axle offset, even for a frozen shot copy.
    if (child.userData.wheelRollAxis === "z" && source.userData.forkGroupId != null) {
      part.userData.wheelRollAxis = "z";
      part.position.setFromMatrixPosition(part.matrix);
    }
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

// Animate only the stage copies. The live actor and its borrowed eyewear
// must be unchanged when the player skips the shot or starts a retry.
function kevinReaction(model, place) {
  if (place === 2) return (t, face) => {
    const bounce = start => {
      const u = THREE.MathUtils.clamp((t-start)/.46, 0, 1);
      return 4*u*(1-u);
    };
    const left = bounce(1.42), right = bounce(1.94);
    model.position.y += .47*(left+right);
    model.rotation.z += .23*(left-right);
    face?.({hop:left+right});
  };
  if (place !== 4) return null;
  const frames = [];
  model.updateWorldMatrix(true,true);
  const collect = part => {
    if (!part?.parent) return;
    const inverse = part.parent.matrixWorld.clone().invert();
    const offset = new THREE.Vector3(-.65,-.73,-.55).applyMatrix4(inverse)
      .sub(new THREE.Vector3().applyMatrix4(inverse));
    part.matrixAutoUpdate = false;
    frames.push({part, offset, rest:part.matrix.clone()});
  };
  for (const name of ["CupEyewear","SunglassesVisor","tripo_part_8","tripo_part_9","tripo_part_11"]) {
    collect(model.getObjectByName(name));
  }
  for (const part of model.getObjectByName("BasketFace")?.children ?? []) {
    if (part.geometry?.type === "PlaneGeometry") collect(part);
  }
  return (t, face) => {
    const lower = THREE.MathUtils.smoothstep(t,1.48,2.36);
    model.rotation.x -= .19*lower;
    face?.({fall:lower});
    for (const {part, offset, rest} of frames) {
      part.matrix.copy(rest);
      for (let i=0;i<3;i++) part.matrix.elements[12+i] += offset.getComponent(i)*lower;
      part.matrixWorldNeedsUpdate = true;
    }
  };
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
    const lacquer = ctx.createLinearGradient(0, 0, 0, h);
    lacquer.addColorStop(0, "#111121");
    lacquer.addColorStop(.09, "#282843");
    lacquer.addColorStop(.46, "#141428");
    lacquer.addColorStop(1, "#080913");
    ctx.fillStyle = lacquer;
    ctx.fillRect(0, 0, 900, h);
    // Recessed display with a tinted edge, brushed paint and corner fasteners.
    ctx.save();
    ctx.fillStyle = accent;
    ctx.globalAlpha = .18;
    ctx.fillRect(0, 0, 900, 9);
    ctx.globalAlpha = .055;
    for (let x = -h; x < 900; x += 35) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h * .56, 0);
      ctx.lineTo(x + h * .56 + 9, 0);
      ctx.lineTo(x + 9, h);
      ctx.fill();
    }
    ctx.restore();
    for (const x of [0, 900]) {
      const dir = x ? -1 : 1;
      ctx.fillStyle = accent;
      ctx.fillRect(x, 0, dir * 10, h);
      for (const y of [28, h - 28]) {
        ctx.fillStyle = "#090918";
        ctx.fillRect(x + dir * 22, y - 7, dir * 15, 16);
        ctx.fillStyle = "#979ab2";
        ctx.fillRect(x + dir * 24, y - 6, dir * 11, 9);
      }
      ctx.save();
      ctx.translate(x + dir * 31, h * .5);
      ctx.transform(dir, 0, -.4 * dir, 1, 0, 0);
      ctx.fillStyle = accent;
      for (let j = -1; j <= 1; j++) ctx.fillRect(-7, j * 24 - 7, 15, 14);
      ctx.restore();
    }
    ctx.fillStyle = accent;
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
      ctx.font = '104px "Russo One", sans-serif';
      ctx.fillStyle = "white";
      ctx.fillText(text.name, 450, y + 201, 755);
    } else {
      if (!draw) {
        ctx.font = '194px "Russo One", sans-serif';
        ctx.fillText(String(rank + 1), 148, y + 52);
        ctx.textAlign = "left";
      }
      const x = draw ? 450 : 265;
      ctx.font = '93px "Russo One", sans-serif';
      ctx.fillStyle = "white";
      ctx.fillText(text.name, x, y + 2, 548);
      ctx.fillStyle = accent;
      ctx.font = '72px "Russo One", sans-serif';
      ctx.fillText(text.score + " PTS", x, y + 88, 505);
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
  const worldTips = pair.map(() => new THREE.Vector3());
  function project(camera, launch) {
    camera.updateMatrixWorld();
    pair.forEach(({ barrel }, i) => {
      barrel.localToWorld(worldTips[i].set(0, MUZZLE, 0));
      const tip = tips[i].copy(worldTips[i]).project(camera);
      tip.set((1 + tip.x) * 800, (1 - tip.y) * 450, 0);
    });
    launch?.(worldTips);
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

// Four fixed sockets per deck. Both the metalwork and the light geometry
// use these positions so a rising platform never slides under its beams.
const SOCKETS = [[-1.52, 1.31], [1.52, 1.31], [-1.52, -1.31], [1.52, -1.31]];
const LENS_Y = .112;

function deckGeometry(height, accent) {
  // Join chamfered rings in a single mesh. Paint each bevel separately so
  // the lip, bumper and inset reveal stay distinct in dark arenas.
  const positions = [], colors = [], indices = [];
  function shell(cx, cz, layers) {
    let previous;
    for (const [y, w, d, cut, tint] of layers) {
      const start = positions.length / 3;
      const color = new THREE.Color(tint);
      const ring = [[-w+cut,d],[w-cut,d],[w,d-cut],[w,-d+cut],
        [w-cut,-d],[-w+cut,-d],[-w,-d+cut],[-w,d-cut]];
      for (let j = 0; j < 8; j++) {
        const [x,z] = ring[j];
        positions.push(cx+x, y, cz+z);
        const shade = [1,.85,.55,.42,.52,.75,.74,1][j];
        colors.push(color.r * shade, color.g * shade, color.b * shade);
        if (previous !== undefined) {
          const k = (j + 1) % 8;
          indices.push(previous+j, previous+k, start+j, start+j, previous+k, start+k);
        }
      }
      previous = start;
    }
    for (let j = 1; j < 7; j++) indices.push(previous, previous+j, previous+j+1);
  }
  const ink = "#090a17", steel = "#525671", silver = "#acb6d2";
  shell(0, 0, [
    [-height,1.69,1.49,.17,ink], [.045-height,1.79,1.59,.2,steel],
    [.055-height,1.8,1.6,.2,accent], [.105-height,1.8,1.6,.2,accent],
    [.135-height,1.78,1.58,.19,ink], [.19-height,1.73,1.54,.14,steel],
    [.21-height,1.71,1.52,.14,ink], [-.25,1.71,1.52,.14,"#343454"],
    [-.225,1.74,1.55,.16,silver], [-.195,1.78,1.58,.18,ink],
    [-.16,1.79,1.59,.18,ink], [-.155,1.8,1.6,.19,accent],
    [-.084,1.8,1.6,.19,accent], [-.071,1.8,1.6,.19,"#fff5d9"],
    [-.059,1.8,1.6,.19,ink], [-.025,1.8,1.6,.19,steel],
    [.012,1.76,1.56,.17,silver], [.035,1.7,1.5,.15,"#272741"],
  ]);
  for (const [x,z] of SOCKETS) {
    shell(x, z, [
      [.034,.214,.214,.1,ink], [.063,.214,.214,.1,steel],
      [.095,.18,.18,.09,silver], [.098,.15,.15,.08,ink],
      [.103,.125,.125,.065,accent], [LENS_Y,.095,.095,.05,"#ffffff"],
    ]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

function cornerBeams() {
  // The podium camera stays in front. A soft tapered strip per lens avoids
  // adding sixteen dynamic lights or lighting the rest of the arena.
  const positions = [], uv = [], indices = [];
  for (const [x,z] of SOCKETS) {
    const i = positions.length / 3;
    // Diffuse upright cones. Leave more headroom behind the carts than in front.
    const endY = z > 0 ? 3.8 : 5.4;
    positions.push(x-.25,LENS_Y,z, x+.25,LENS_Y,z, x-1.15,endY,z, x+1.15,endY,z);
    uv.push(0,0, 1,0, 0,1, 1,1);
    indices.push(i,i+1,i+2, i+2,i+1,i+3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

export function buildPodiumStage(scene, arena, entries, draw, focusSlot) {
  const stage = new THREE.Group();
  stage.name = "victoryPodium";
  // The record's point light reflects directly into the podium camera.
  // Keep the light count stable so the renderer can reuse its programs.
  const spindle = arena === "classicRecord"
    ? scene.children.find(node => node.name === "classicSpindleLight") : null;
  const priorIntensity = spindle?.intensity;
  const [x, z, scale] = MARKS[arena] ?? [0, 0, 1];
  stage.position.set(x, .018, z);
  stage.scale.setScalar(scale);
  scene.add(stage);
  const box = new THREE.BoxGeometry();
  const plane = new THREE.PlaneGeometry();
  const beam = cornerBeams();
  /** @type {Set<{ dispose(): void }>} */
  const owned = new Set([box, plane, beam]);
  function surface(color, options = {}) {
    const material = new THREE.MeshBasicMaterial({ color, toneMapped: false, ...options });
    owned.add(material);
    if (material.map) owned.add(material.map);
    return material;
  }
  const metal = surface("white", { vertexColors: true });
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
  const shaft = paint(128, 256, ctx => {
    const fade = ctx.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, "#ffffff00");
    fade.addColorStop(.45, "#ffffff12");
    fade.addColorStop(.82, "#ffffff48");
    fade.addColorStop(.97, "#ffffff91");
    fade.addColorStop(1, "#ffffffcf");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 256);
    const edge = ctx.createLinearGradient(0, 0, 128, 0);
    edge.addColorStop(0, "#ffffff00");
    edge.addColorStop(.17, "#ffffff18");
    edge.addColorStop(.35, "#ffffffa8");
    edge.addColorStop(.5, "#ffffffff");
    edge.addColorStop(.65, "#ffffffa8");
    edge.addColorStop(.83, "#ffffff18");
    edge.addColorStop(1, "#ffffff00");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 128, 256);
  });
  owned.add(shaft);

  const towers = entries.map((entry, i) => {
    const winner = !draw && i === 0;
    const height = draw ? 1.65 : HEIGHTS[i];
    const accent = winner ? GOLD : entry.color;
    const deck = deckGeometry(height, accent);
    owned.add(deck);
    const column = new THREE.Group();
    column.name = "podium-slot-" + entry.slot;
    column.position.set([-1.85, -5.55, 1.85, 5.55][i], 0, [.68, 0, 0, -.15][i]);
    stage.add(column);
    const body = new THREE.Mesh(deck, metal);
    body.name = "podium-deck";
    column.add(body);
    const front = new THREE.Mesh(plane, surface("white", {
      map: placard(i, height, entry, accent, winner, draw),
    }));
    front.scale.set(3.14, height - .44, 1);
    front.position.set(0, -height / 2 - .02, 1.526);
    const foot = new THREE.Mesh(plane, shadow);
    foot.scale.set(3.59, 3.05, 1);
    foot.position.y = .04;
    foot.rotation.x = -Math.PI / 2;
    const glow = new THREE.Mesh(beam, surface(accent, {
      transparent: true, depthWrite: false, map: shaft, blending: THREE.AdditiveBlending,
    }));
    glow.name = "corner-beams";
    column.add(front, foot, glow);
    const paper = !draw && entry.slot === focusSlot
      ? podiumPaper(column, winner, surface, box, owned) : null;
    return { column, glow, height, winner, paper, slot: entry.slot, model: null, instances: [] };
  });

  function checklist(column) {
    const board = new THREE.Group();
    board.name = "KarenChecklist";
    column.add(board);
    const add = (w,h,x,y,z,color) => {
      const part = new THREE.Mesh(box,surface(color));
      part.scale.set(w,h,.036);
      part.position.set(x,y,z);
      board.add(part);
      return part;
    };
    add(.92,1.14,0,0,0,"#751735");
    add(.8,1,0,0,.04,"#fff1ca");
    add(.42,.16,0,.48,.08,"#ecb445");
    for (let i=0;i<4;i++) add(.56,.04,0,.26-i*.17,.08,"#332341");
    const strike = add(.68,.09,0,.26,.13,"#dc164d");
    strike.rotation.z=.14;
    return t => {
      const lift = THREE.MathUtils.smoothstep(t,1.53,1.9);
      const ink = THREE.MathUtils.smoothstep(t,1.95,2.2);
      board.visible = lift>0;
      board.position.set(1.45,1.42+lift,1.23);
      board.rotation.z = -.35+.21*lift;
      strike.scale.x = .68*ink;
      strike.position.x = .34*(ink-1);
    };
  }

  function pose(seconds, carts, shotTime = 0, still = false) {
    // The arena refreshes the light before each visual update.
    if (spindle) spindle.intensity = 0;
    // Reapply the resting pose even if motion was switched off mid-hop.
    if (still) shotTime = 0;
    for (const [i, tower] of towers.entries()) {
      const { column, glow, height, winner, slot } = tower;
      const prior = tower.model;
      const cart = carts?.[slot];
      mountCart(tower, cart);
      if (!draw && tower.model && prior !== tower.model) {
        tower.kevin = cart?.cupRival === "Kevin" ? kevinReaction(tower.model,i+1) : null;
        if (winner && cart?.cupRival === "Karen") tower.checklist ??= checklist(column);
      }
      const model = tower.model;
      const delay = draw ? 0 : [0, .34, .46, .58][i];
      const rise = still ? 1 : 1 - (1 - THREE.MathUtils.clamp((seconds - delay) / .95, 0, 1)) ** 3;
      const turn = still ? 0 : .12 * Math.sin(seconds * 1.5 + i);
      column.position.y = height * (.14 + .86 * rise);
      glow.material.opacity = (winner ? 1 : .87) * rise;
      if (model) {
        model.position.y = 1.217;
        const yaw = Math.PI + [.4, .48, -.25, -.46][i] + turn;
        if (winner) victoryHop(tower, shotTime, yaw);
        else {
          const nod = tower.paper ? THREE.MathUtils.smoothstep(shotTime, 2.21, 2.54) : 0;
          model.rotation.set(-.12 * nod, yaw, 0, "YXZ");
        }
      }
      if (model) {
        tower.kevin?.(still ? 0 : shotTime || seconds, tower.face);
        tower.checklist?.(shotTime || seconds);
      }
      tower.paper?.pose(shotTime, model, tower.root?.userData.cartVisual?.isRaveGltf);
    }
    return towers[0].column.position.y;
  }

  function dispose() {
    if (spindle) spindle.intensity = priorIntensity;
    stage.removeFromParent();
    for (const tower of towers) mountCart(tower, null);
    for (const resource of owned) resource.dispose();
  }
  return { stage, pose, dispose, projectCannons: towers.find(tower => tower.paper)?.paper.project };
}
