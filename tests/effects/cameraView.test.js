// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as THREE from "three";
import { CameraMode } from "../../src/camera.js";
import { prepareCartSilhouettes, beginCartSilhouettes, endCartSilhouettes, silhouetteWarmup, updateRespawnView } from "../../src/effects/cameraView.js";

let camera, scene, carts, canvas, drawImage, paint, geometry;
const overlay = () => document.querySelector("canvas[data-respawn-view]");
const slots = [0xaa11aa, 0x11cc44, 0xff8911];
const begin = () => beginCartSilhouettes(camera, scene, carts, slots, color => color);
const frame = (now, running = true, reduced = false) => updateRespawnView(camera, canvas, now, running, reduced);

beforeEach(() => {
  camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 0, 8);
  camera.userData = { cameraMode: CameraMode.FOLLOW, followState: { slot: 0 } };
  scene = new THREE.Scene();
  paint = new THREE.MeshBasicMaterial({ color: 0x777777 });
  geometry = new THREE.BoxGeometry();
  carts = [0, 4, 6].map((z, index) => {
    const mesh = new THREE.Group();
    mesh.position.set(index === 2 ? 4 : 0, 0, z);
    const basket = new THREE.Mesh(geometry, paint);
    const cargo = new THREE.Mesh(geometry, paint);
    cargo.visible = false;
    mesh.add(basket, cargo);
    scene.add(mesh);
    return { mesh };
  });
  scene.updateMatrixWorld();
  canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 1080;
  document.body.append(canvas);
  drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage });
});

afterEach(() => {
  endCartSilhouettes();
  frame(2000, false);
  canvas.remove();
  paint.dispose();
  geometry.dispose();
  vi.restoreAllMocks();
});

it("prepares one hidden silhouette per geometry without changing the cart", () => {
  expect(prepareCartSilhouettes(scene)).toBeUndefined();
  const root = carts[0].mesh;
  root.userData.isRaveGltf = true;
  const stock = new THREE.InstancedMesh(geometry, paint, 2);
  const extra = new THREE.Mesh(geometry, paint);
  root.add(stock, extra);
  const dispose = vi.spyOn(geometry, "dispose");
  const finish = prepareCartSilhouettes(scene);
  const group = scene.children.at(-1);
  expect(group.scale.length()).toBe(0);
  expect(group.children).toHaveLength(1);
  expect(group.children[0].geometry).toBe(geometry);
  expect(group.children[0].frustumCulled).toBe(false);
  expect(group.children[0].material.transparent).toBe(true);
  finish();
  expect(group.parent).toBeNull();
  expect(root.visible).toBe(true);
  expect(extra.material).toBe(paint);
  expect(dispose).not.toHaveBeenCalled();
  stock.dispose();
});

it("draws the animated rival in its slot color without changing shared paint or hidden cargo", () => {
  const rival = carts[1].mesh;
  const stock = new THREE.InstancedMesh(geometry, paint, 3);
  const themed = new THREE.Mesh(geometry, paint);
  themed.userData.isThemedBasket = true;
  rival.add(stock, themed);
  rival.children[0].rotation.y = .8;
  begin();
  const parts = scene.children.at(-1).children;
  expect(parts).toHaveLength(1);
  const proxy = parts[0];
  expect(proxy.geometry).toBe(geometry);
  expect(proxy.matrix.equals(rival.children[0].matrixWorld)).toBe(true);
  expect(proxy.material).not.toBe(paint);
  expect(proxy.material.color.getHex()).toBe(slots[1]);
  expect(proxy.material.transparent).toBe(true);
  expect(proxy.material.depthWrite).toBe(false);
  expect(proxy.material.opacity).toBeGreaterThan(0);
  expect(proxy.material.opacity).toBeLessThan(.3);
  expect(paint.opacity).toBe(1);
  expect(paint.transparent).toBe(false);
  expect(carts[0].mesh.visible).toBe(true);
  expect(carts[2].mesh.visible).toBe(true);
  endCartSilhouettes();
  expect(rival.visible).toBe(true);
  expect(rival.children[0].material).toBe(paint);
  expect(stock.count).toBe(3);
  expect(themed.visible).toBe(true);
  stock.dispose();
  expect(scene.children).toHaveLength(3);
});

it("reduces opacity near the lens and at overlaps, then restores both carts", () => {
  begin();
  const part = scene.children.at(-1).children[0];
  const middle = part.material.opacity;
  endCartSilhouettes();
  carts[1].mesh.position.z = 7;
  scene.updateMatrixWorld();
  begin();
  expect(scene.children.at(-1).children[0]).toBe(part);
  const near = part.material.opacity;
  expect(near).toBeLessThan(middle);
  endCartSilhouettes();
  carts[2].mesh.position.x = 0;
  scene.updateMatrixWorld();
  begin();
  expect(part.material.opacity).toBeLessThan(near);
  expect(scene.children.at(-1).children[1].material.color.getHex()).toBe(slots[2]);
  endCartSilhouettes();
  for (const c of carts) expect(c.mesh.visible).toBe(true);
  for (const c of carts) c.mesh.position.x = c === carts[0] ? 0 : 4;
  scene.updateMatrixWorld();
  begin();
  expect(scene.children).toHaveLength(3);
});

function death() {
  camera.userData.cameraMode = CameraMode.DEATH;
  camera.userData.deathState = { start: 0, elapsed: 0 };
}

it.each([[false, 260], [true, 140]])("blends one settled frame over live respawn, reduced motion %s", (reduced, duration) => {
  death();
  frame(200);
  expect(drawImage).not.toHaveBeenCalled();
  frame(810);
  frame(970);
  expect(drawImage).toHaveBeenCalledExactlyOnceWith(canvas, 0, 0, 1280, 720);
  expect(overlay()).toBeNull();
  camera.userData.cameraMode = CameraMode.FOLLOW;
  frame(1000, true, reduced);
  expect(overlay().style.pointerEvents).toBe("none");
  expect(overlay().style.opacity).toBe("1");
  frame(1000 + duration / 2, true, reduced);
  expect(Number(overlay().style.opacity)).toBeCloseTo(.25);
  frame(1000 + duration, true, reduced);
  expect(overlay()).toBeNull();
  expect(camera.position.toArray()).toEqual([0, 0, 8]);
});

it("refreshes the same image only in the last 40 ms before a scheduled respawn", () => {
  death();
  for (const ms of [810, 840, 950, 970, 990]) updateRespawnView(camera, canvas, ms, true, false, 1000);
  expect(drawImage).toHaveBeenCalledTimes(3);
  expect(overlay()).toBeNull();
});

it("drops a pending frame on podium and clears an active blend on exit", () => {
  death();
  frame(820);
  camera.userData.cameraMode = CameraMode.CINEMATIC_PODIUM;
  frame(900);
  camera.userData.cameraMode = CameraMode.FOLLOW;
  frame(1000);
  expect(overlay()).toBeNull();
  death();
  frame(1010);
  camera.userData.cameraMode = CameraMode.FOLLOW;
  frame(1100);
  expect(overlay()).not.toBeNull();
  frame(1110, false);
  expect(overlay()).toBeNull();
});

it("warms one see-through part per kind of geometry and cleans up", () => {
  const face = geometry.clone();
  face.morphAttributes.position = [face.attributes.position.clone()];
  carts[1].mesh.add(new THREE.Mesh(face, paint));
  const warm = silhouetteWarmup(carts[1].mesh);
  scene.add(warm.group);
  expect(warm.group.children.map(part => part.geometry)).toEqual([geometry, face]);
  warm.dispose();
  expect(warm.group.parent).toBeNull();
  face.dispose();
});
