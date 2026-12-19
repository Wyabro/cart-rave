import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { bindCartFace, prepareCartFaceGeometry, updateCartFace } from "../../src/carts/cartFace.js";

// Deliberately change the order. Cloned meshes must use the authored names.
const names = ["hit", "charge", "fall", "hop", "boost"];
function makeGeometry() {
  const geometry = new THREE.BoxGeometry();
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = names.map(() => geometry.attributes.position.clone());
  const source = new THREE.Mesh(geometry);
  source.name = "tripo_part_7";
  source.morphTargetDictionary = Object.fromEntries(names.map((name, i) => [name, i]));
  prepareCartFaceGeometry(source);
  prepareCartFaceGeometry(source);
  return geometry;
}

function makeCart(geometry = makeGeometry()) {
  const mesh = new THREE.Group();
  const mouth = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ map: new THREE.Texture() }));
  mouth.name = "tripo_part_7";
  const visor = new THREE.Group();
  visor.name = "SunglassesVisor";
  visor.position.y = 2;
  visor.rotation.y = 0.4;
  mesh.add(mouth, visor);
  bindCartFace(mesh);
  return { cart: { mesh }, visor, mouth, weights: mouth.morphTargetInfluences };
}

describe("Cart reactions", () => {
  it.each(["art/models/cartrave4.glb", "public/models/cartrave4-draco.glb"])(
    "keeps the closed smile and named poses in %s", path => {
      const bytes = readFileSync(new URL("../../" + path, import.meta.url));
      const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
      const mouth = gltf.meshes[gltf.nodes.find(node => node.name === "tripo_part_7").mesh];
      expect(mouth.extras.targetNames.toSorted()).toEqual(names.toSorted());
      expect(mouth.primitives[0].targets).toHaveLength(names.length);
      expect(mouth.weights?.every(w => w === 0) ?? true).toBe(true);
    },
  );

  it("fits shared geometry once and keeps poses and visor transforms local to each cart", () => {
    const geometry = makeGeometry();
    expect(geometry.boundingBox.max.x).toBe(1);
    const a = makeCart(geometry), b = makeCart(geometry);
    expect(a.mouth.material.emissiveMap).toBe(a.mouth.material.map);
    a.cart.isChargingBoost = true;
    updateCartFace(a.cart, 1000, true);
    updateCartFace(a.cart, 1200, true);
    expect(a.weights).toEqual([0, 1, 0, 0, 0]);
    expect(a.visor.position.y).toBeLessThan(2);
    expect(b.weights).toEqual([0, 0, 0, 0, 0]);
    expect(b.visor.position.y).toBe(2);
  });

  it("blends interrupted reactions and resets on respawn and round end", () => {
    const { cart, weights, visor } = makeCart();
    const rest = visor.quaternion.clone();
    cart.isChargingBoost = true;
    cart.lastRamBoostTimeMs = 1000;
    updateCartFace(cart, 1000, true);
    updateCartFace(cart, 1110, true);
    expect(weights[4]).toBe(1);
    cart.lastHopAtMs = 1120;
    updateCartFace(cart, 1120, true);
    updateCartFace(cart, 1180, true);
    expect(weights[3]).toBeGreaterThan(0);
    expect(weights[3] + weights[4]).toBeCloseTo(1);
    cart.lastRamTimeMs = 1180;
    updateCartFace(cart, 1180, true);
    updateCartFace(cart, 1260, true);
    expect(weights[0]).toBe(1);
    cart.fallEntryTimeMs = 1270;
    updateCartFace(cart, 1270, true);
    updateCartFace(cart, 1420, true);
    expect(weights[2]).toBe(1);
    cart.respawnAtMs = 1480;
    updateCartFace(cart, 1430, true);
    expect(weights).toEqual([0, 0, 0, 0, 0]);
    expect(visor.quaternion.equals(rest)).toBe(true);
    expect(visor.position.y).toBe(2);
    cart.respawnAtMs = cart.fallEntryTimeMs = null;
    updateCartFace(cart, 1490, true);
    updateCartFace(cart, 1690, true);
    expect(weights[1]).toBe(1);
    updateCartFace(cart, 1691, false);
    expect(weights).toEqual([0, 0, 0, 0, 0]);
  });

  it("ignores absent carts and the legacy static mouth", () => {
    const { cart, mouth } = makeCart(new THREE.BoxGeometry());
    updateCartFace(null, 500, true);
    updateCartFace(cart, 500, true);
    expect(mouth.material.emissiveMap).toBeNull();
  });

  it("rebinds to newly transferred morph mesh and visor when rebind is true", () => {
    const geometry = makeGeometry();
    const { cart, mouth: oldMouth, visor: oldVisor } = makeCart(geometry);
    cart.mesh.remove(oldMouth, oldVisor);
    const newMouth = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ map: new THREE.Texture() }));
    newMouth.name = "tripo_part_7";
    const newVisor = new THREE.Group();
    newVisor.name = "SunglassesVisor";
    newVisor.position.y = 3;
    cart.mesh.add(newMouth, newVisor);

    // Without rebind, old references remain bound.
    bindCartFace(cart.mesh);
    cart.isChargingBoost = true;
    updateCartFace(cart, 1000, true);
    updateCartFace(cart, 1200, true);
    expect(newMouth.morphTargetInfluences[1]).toBe(0);

    // With rebind, the new mouth and visor drive the reaction.
    bindCartFace(cart.mesh, { rebind: true });
    updateCartFace(cart, 1300, true);
    updateCartFace(cart, 1500, true);
    expect(newMouth.morphTargetInfluences[1]).toBe(1);
    expect(newVisor.position.y).toBeLessThan(3);
  });
});
