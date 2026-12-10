import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { Scene } from "three";

import { initRapier } from "../../src/physics/rapierInstance.js";
import { buildSlickrockCap, initSlickrockDivide } from "../../src/levels/slickrockDivide.js";

{
  registerHooks({ resolve(id, context, next) {
    return next(id === "@dimforge/rapier3d" ? "@dimforge/rapier3d/rapier.js" : id, context);
  } });
  const R = await initRapier();
  const world = new R.World({ x: 0, y: -24, z: 0 });
  const scene = new Scene();
  const config = { fall: { yThreshold: -10 }, record: { friction: 0.8, centerHole: { enabled: true } }, cart: { spawnRingRadius: 30 } };
  const arena = initSlickrockDivide(scene, world, config);
  world.step();
  const hit = (x, z) => world.castRay(new R.Ray({ x, y: 5, z }, { x: 0, y: -1, z: 0 }), 7, true);
  for (let slot = 0; slot < 4; slot++) {
    const angle = slot * Math.PI / 2;
    for (let distance = 0; distance <= config.cart.spawnRingRadius; distance++) {
      assert.ok(hit(Math.cos(angle) * distance, Math.sin(angle) * distance), "slot "+slot+" distance "+distance);
    }
  }
  const { rim } = buildSlickrockCap();
  rim.forEach((a, i) => {
    const mid = a.clone().lerp(rim[(i + 1) % rim.length], 0.5);
    assert.ok(hit(mid.x * 0.995, mid.z * 0.995));
    assert.equal(hit(mid.x * 1.005, mid.z * 1.005), null);
  });
  for (const depth of [5, 20, 43, 60]) {
    const ray = new R.Ray({ x: 46, y: -depth, z: 0 }, { x: -1, y: 0, z: 0 });
    const contact = world.castRayAndGetNormal(ray, 23, true);
    assert.ok(contact, `missing spire impact at depth ${depth}`);
    assert.notEqual(contact.collider.handle, arena.recordCollider.handle);
    assert.ok(contact.normal.x > 0, `cliff normal points out into the canyon at depth ${depth}: ${contact.normal.x}`);
  }
  function dropCart(position, velocity, yaw) {
    const cart = world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setLinvel(velocity.x, velocity.y, velocity.z).setCcdEnabled(true));
    const collider = world.createCollider(R.ColliderDesc.roundCuboid(0.655, 0.53, 1.13, 0.08)
      .setFriction(1.1).setRestitution(0.3)
      .setRestitutionCombineRule(R.CoefficientCombineRule.Min), cart);
    return { body: cart, collider };
  }
  const falling = dropCart({ x: 39, y: -10, z: 2 }, { x: -17, y: -19, z: 0 }, 0.25);
  let peakOutwardSpeed = 0;
  let peakSpin = 0;
  for (let i = 0; i < 38; i++) {
    world.step();
    arena.aiHazards.resolveCliffContact(falling);
    peakOutwardSpeed = Math.max(peakOutwardSpeed, falling.body.linvel().x);
    const spin = falling.body.angvel();
    peakSpin = Math.max(peakSpin, Math.hypot(spin.x, spin.y, spin.z));
  }
  assert.ok(falling.body.translation().x > 29, "body stays outside spire");
  assert.ok(peakOutwardSpeed > 8, `wall strike should kick back hard, got ${peakOutwardSpeed} m/s`);
  assert.ok(peakSpin > 0.2, "wall strike induces tumble");
  world.removeRigidBody(falling.body);

  // Drop onto protruding shelves from varied headings. These are the cases
  // a straight horizontal shot at the wall misses.
  let shelfDrops = 0;
  for (const [startY, maxDistance] of [[-16, 16], [-49, 11]]) {
    for (let i = 0; i < 12; i++) {
      const direction = rim[i * 4];
      const x = direction.x * 1.018;
      const z = direction.z * 1.018;
      const ray = new R.Ray({ x, y: startY, z }, { x: 0, y: -1, z: 0 });
      const ledge = world.castRay(ray, maxDistance, true);
      if (!ledge || ledge.timeOfImpact < 1) continue;
      shelfDrops++;
            const dropY = i % 2 ? startY : startY - ledge.timeOfImpact + 0.95;
      const approachSpeed = i % 2 ? -19 : -2;
      const cart = dropCart({ x, y: dropY, z }, { x: 0, y: approachSpeed, z: 0 }, i * 0.37);
      for (let frame = 0; frame < 210 && cart.body.translation().y > config.fall.yThreshold; frame++) {
        world.step();
        arena.aiHazards.resolveCliffContact(cart);
      }
      assert.ok(cart.body.translation().y <= config.fall.yThreshold,
        `cart stuck above KO after shelf strike at x=${x}, z=${z}, pos=${JSON.stringify(cart.body.translation())}, velocity=${JSON.stringify(cart.body.linvel())}`);
      world.removeRigidBody(cart.body);
    }
  }
  assert.ok(shelfDrops >= 10, "sweep must hit both sets of cliff ledges");  assert.equal(config.fall.yThreshold, -60.96);
  arena.dispose();
  assert.equal(config.fall.yThreshold, -10);
  assert.equal(world.colliders.len(), 0);
  assert.equal(scene.children.length, 0);
  assert.equal(config.cart.spawnRingRadius, 30);
  world.free();
  console.log(`Four spawn lanes, 48 rims, ${shelfDrops} shelf drops and disposal passed. Peak wall rebound: ${peakOutwardSpeed.toFixed(1)} m/s.`);
}