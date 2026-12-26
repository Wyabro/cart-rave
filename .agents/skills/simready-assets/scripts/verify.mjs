import * as T from "three";
import RAPIER from "@dimforge/rapier3d";
import { placeScene } from "./place.mjs";

import { bay } from './bay.mjs';
const assert = (ok, text) => { if (!ok) throw Error(text); };
const vector = v => new T.Vector3(v.x, v.y, v.z);

function checkItem({ spec, object, size, collider }) {
  let meshes = 0;
  const materials = new Set(), maps = new Set();
  object.traverse(node => {
    if (!node.isMesh) return;
    meshes++;
    for (const m of [].concat(node.material)) {
      materials.add(m);
      for (const t of Object.values(m)) if (t?.isTexture && t.image?.width > 0) maps.add(t);
    }
  });
  const b = new T.Box3().setFromObject(object, true);
  assert(meshes && maps.size, spec.name + " is missing textured meshes");
  assert(!!collider === (spec.collider === "box"), spec.name + " missing or unexpected collider");
  assert(b.min.y > -.001 && Math.abs(b.min.y - spec.position[1]) < .001, spec.name + " floor mismatch");
  if (collider) {
    const expected = new T.Vector3(...spec.position);
    expected.y += size[1] / 2;
    const rotation = new T.Quaternion().copy(collider.rotation());
    assert(vector(collider.translation()).distanceTo(expected) < .001 &&
      vector(collider.halfExtents()).multiplyScalar(2).distanceTo(new T.Vector3(...size)) < .001 &&
      Math.abs(rotation.dot(object.quaternion)) > .99999, spec.name + " collider alignment mismatch");
  }
  return { name: spec.name, file: spec.file, size, bottom: b.min.y, collider: !!collider,
    meshes, materials: materials.size, textures: maps.size };
}

function drop(world, items) {
  const top = i => i.object.position.y + i.size[1];
  const support = items.filter(i => i.collider).sort((a, b) => top(b) - top(a))[0];
  assert(support, "The drop test requires a box collider");
  const { x, z } = support.object.position, radius = .04, expected = top(support) + radius;
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, expected + .4, z));
  const sphere = world.createCollider(RAPIER.ColliderDesc.ball(radius), body);
  let contact = false;
  for (let i = 0; i < 180; i++) {
    world.step();
    world.contactPair(sphere, support.collider, m => { if (m.numContacts()) contact = true; });
  }
  const measured = body.translation().y;
  assert(contact && Math.abs(measured - expected) < .005 && Math.abs(body.linvel().y) < .01, "Failed Rapier drop");
  return { support: support.spec.name, contact, measured, expected };
}

export async function verify(manifest) {
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = T.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  document.body.append(renderer.domElement);
  const scene = new T.Scene(), world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  let placed;
  try {
    placed = await placeScene({ scene, world, RAPIER, manifest, baseURL: location.href });
    const { items } = placed;
    const models = items.map(checkItem);
    const physics = drop(world, items);
    const camera = bay(scene, items, new T.Box3().setFromObject(scene, true));
    const gl = renderer.getContext();
    function frame() {
      renderer.render(scene, camera);
      const pixels = new Uint8Array(innerWidth * innerHeight * 4);
      gl.readPixels(0, 0, innerWidth, innerHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      assert(gl.getError() === gl.NO_ERROR, "WebGL readback failed");
      return pixels;
    }
    const baseline = frame();
    renderer.shadowMap.autoUpdate = false; // count the prop's pixels, not its cast shadow
    for (const [index, { object }] of items.entries()) {
      object.visible = false;
      const other = frame();
      object.visible = true;
      let changed = 0;
      for (let i = 0; i < other.length; i += 4) {
        if (Math.abs(baseline[i] - other[i]) + Math.abs(baseline[i+1] - other[i+1]) +
            Math.abs(baseline[i+2] - other[i+2]) > 18) changed++;
      }
      assert(changed > 128, object.name + " is hidden or too small");
      models[index].visiblePixels = changed;
    }
    renderer.render(scene, camera);
    placed.dispose();
    placed = null;
    assert(world.colliders.len() === 1, "Imported colliders survived disposal");
    return { three: T.REVISION, models, physics };
  } finally {
    placed?.dispose();
    scene.traverse(node => {
      node.geometry?.dispose();
      node.material?.map?.dispose();
      node.material?.dispose();
      node.shadow?.dispose();
    });
    world.free();
    renderer.dispose();
  }
}
