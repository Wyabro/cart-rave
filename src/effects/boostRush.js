import * as THREE from "three";

// One transparent draw for the driver's peripheral streaks and star sparks.
// Use the camera's vertical half-frame as the unit so stars keep their shape.
const { smoothstep } = THREE.MathUtils;
const ice = new THREE.Color(0xd7fbff).multiplyScalar(1.5);
const cyan = new THREE.Color(0x19eaff);
const gold = new THREE.Color(0xffbc14);
const neon = new THREE.Color();
const hub = new THREE.Vector3();
const depth = 1;
// Per side, 17 edge strokes, 9 spark strokes and 3 four-point stars.
const capacity = 2 * (26 * 6 + 3 * 12);
let rush, positions, colors, count;
let driver, start;

function makeRush() {
  const geometry = new THREE.BufferGeometry();
  positions = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  colors = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colors);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthTest: false, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false,
  }));
  mesh.name = "boostRush";
  mesh.frustumCulled = false;
  mesh.renderOrder = 980;
  mesh.visible = false;
  return mesh;
}

export function prepareBoostRush(scene) {
  rush ??= makeRush();
  if (rush.parent !== scene) scene.add(rush);
  rush.visible = false;
  driver = null;
}

function vertex(x, y, tint, alpha) {
  positions.setXYZ(count, x, y, 0);
  colors.setXYZW(count++, tint.r, tint.g, tint.b, alpha);
}

// A tapered stroke travels away from the vanishing point. Offset its
// second, thinner stroke to leave a strip of the arena between them.
function stroke(x, y, dx, dy, w, tint, alpha) {
  const midX = x + dx * .78, midY = y + dy * .78;
  vertex(x, y, tint, 0);
  vertex(midX, midY - w, tint, alpha);
  vertex(midX, midY + w, tint, alpha);
  vertex(midX, midY - w, tint, alpha);
  vertex(midX, midY + w, tint, alpha);
  vertex(x + dx, y + dy, ice, alpha);
}

function star(x, y, size, angle, tint, alpha) {
  let dx = Math.cos(angle) * size, dy = Math.sin(angle) * size;
  for (let i = 0; i < 4; i++) {
    vertex(x + dx, y + dy, tint, alpha);
    vertex(x - dy * .24, y + dx * .24, ice, alpha);
    vertex(x + dy * .24, y - dx * .24, ice, alpha);
    const tmp = dx;
    dx = -dy;
    dy = tmp;
  }
}

function edges(side, age, aspect, burst, accent) {
  for (let i = 0; i < 11; i++) {
    // Stagger the two sides. Vary each pass so the gaps keep moving.
    const cycle = age * (2.1 + i % 4 * .21) + i * .618 + side * .18;
    const pass = Math.floor(cycle);
    const t = cycle - pass;
    const lane = (i * 7 + pass * 3 + 11) % 11;
    const slope = (lane - 5) * .125 - .06;
    const r = .64 + .46 * t * t;
    const reach = (.16 + .065 * (i % 3) + .12 * burst) * t;
    const x = side * r * aspect, y = .14 + r * slope;
    const dx = side * reach * aspect, dy = reach * slope;
    const w = (.003 + .002 * (i % 3)) * (1 + burst);
    const alpha = smoothstep(t, 0, .36) * (.58 + .35 * burst);
    const tint = i % 3 === 0 ? neon : i % 3 === 1 ? ice : accent;
    stroke(x, y, dx, dy, w, tint, alpha);
    if (i % 2 === 0) stroke(x + dx * .25, y + dy * .25 + w * 3, dx, dy, w * .42, ice, alpha);
  }
}

function sparks(side, age, aspect, burst, accent, mesh, camera) {
  // Project the wheel first. A hard turn or camera obstruction moves the
  // emitter with the cart instead of leaving a fixed patch on the screen.
  hub.set(side * .64, -.59, 1.16).applyQuaternion(mesh.quaternion).add(mesh.position).project(camera);
  if (!(hub.z >= 0 && hub.z <= 1)) return;
  for (let i = 0; i < 12; i++) {
    const cycle = age * (2.35 + .32 * (i % 5)) + i * .618 + side * .21;
    const t = cycle - Math.floor(cycle);
    const dx = side * (.17 + (i * 7 % 11) * .038) * (1 + burst * .64);
    const dy = .09 + (i * 5 % 7) * .068;
    const x = hub.x * aspect + t * dx;
    const y = hub.y + t * (dy - t * .65);
    const gain = Math.sin(t * Math.PI) * smoothstep(y, -.75, -.60);
    const tint = i % 3 ? accent : neon;
    if (i % 4 === 0) {
      star(x, y, (.018 + .012 * (i % 3)) * gain * (1 + burst * .65), side * (t - .5), tint, gain);
    } else {
      stroke(x, y, dx * .24, (dy - t * 1.30) * .24, .006 * gain, tint, gain);
    }
  }
}

export function updateBoostRush(scene, camera, cart, now, quiet) {
  const view = camera.userData;
  if (quiet || view?.followState?.falling || view?.deathState || !cart?.mesh?.visible
    || !(cart.ramBoostActiveUntilMs > now)) {
    if (rush) rush.visible = false;
    driver = null;
    return;
  }
  if (!rush || rush.parent !== scene) prepareBoostRush(scene);
  if (cart !== driver) {
    start = now;
    driver = cart;
  }
  const age = Math.max(0, now - start) * .001;
  const burst = 1 - smoothstep(age, .12, .46);
  const charged = cart.nitroStreakCharged || cart.boostPoweredExit;
  const accent = charged ? gold : cyan;
  neon.setHex(cart.cartColor ?? 0xff2bd6);
  rush.visible = true;
  rush.material.opacity = smoothstep(age, 0, .095) * smoothstep(cart.ramBoostActiveUntilMs - now, 0, 150);
  rush.position.set(0, 0, -depth).applyQuaternion(camera.quaternion).add(camera.position);
  rush.quaternion.copy(camera.quaternion);
  rush.scale.setScalar(depth / camera.projectionMatrix.elements[5]);
  camera.updateMatrixWorld();
  count = 0;
  for (let side = -1; side <= 1; side += 2) {
    edges(side, age, camera.aspect, burst, accent);
    sparks(side, age, camera.aspect, burst, accent, cart.mesh, camera);
  }
  rush.geometry.setDrawRange(0, count);
  positions.needsUpdate = colors.needsUpdate = true;
}
