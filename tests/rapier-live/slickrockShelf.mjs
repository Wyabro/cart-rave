import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { Matrix4, Scene } from "three";

import { initRapier } from "../../src/physics/rapierInstance.js";

{
  registerHooks({ resolve(id, context, next) {
    // The headless physics test has no renderer or Vite lighting assets.
    if (id === "../scene.js" && context.parentURL.endsWith("/slickrockArt.js")) {
      return { shortCircuit: true, url: "data:text/javascript,export const getWebGpuTsl=()=>null" };
    }
    return next(id === "@dimforge/rapier3d" ? "@dimforge/rapier3d/rapier.js" : id, context);
  } });
  const { buildSlickrockCap, initSlickrockDivide } = await import("../../src/levels/slickrockDivide.js");
  const R = await initRapier();
  const world = new R.World({ x: 0, y: -24, z: 0 });
  const scene = new Scene();
  const config = { fall: { yThreshold: -10 }, record: { friction: 0.8, centerHole: { enabled: true } }, cart: { spawnRingRadius: 30 } };
  const cactusHits = [];
  const arena = initSlickrockDivide(scene, world, config, { onCactusImpact: (index) => cactusHits.push(index) });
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
  // Two overnight carts stopped near (31.23, -19.44, 5.14). A passive
  // bounce can pass the shelf sweep even if the escape impulse never runs.
  const wedged = dropCart({ x: 31.23, y: -18, z: 5.14 }, { x: 0, y: -5, z: 0 }, 0);
  world.step();
  const before = wedged.body.linvel();
  arena.aiHazards.resolveCliffContact(wedged);
  const after = wedged.body.linvel();
  const p = wedged.body.translation();
  const outward = (v) => (p.x * v.x + p.z * v.z) / Math.hypot(p.x, p.z);
  assert.ok(outward(before) < 1, "fixture must start without an outward bounce");
  assert.ok(outward(after) >= 9.99 && after.y <= -5, "push a trapped cart clear of the upper ledge");
  world.removeRigidBody(wedged.body);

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

  const cactusMesh = scene.getObjectByName("slickrock-arena-cacti");
  const cactusQueue = new R.EventQueue(true);
  const plant = arena.aiHazards.circularKeepOuts[0];
  const baseY = arena.aiHazards.sampleFloorY(plant.x, plant.z);
  const staticPose = new Matrix4();
  cactusMesh.getMatrixAt(0, staticPose);
  const stepCactus = (cart, nowMs) => {
    cart._preStepLinvel = cart.body.linvel();
    world.step(cactusQueue);
    cactusQueue.drainCollisionEvents((a, b, started) => {
      if (!started) return;
      if (a === cart.collider.handle) arena.aiHazards.handleEnvironmentContact(b, cart, nowMs);
      if (b === cart.collider.handle) arena.aiHazards.handleEnvironmentContact(a, cart, nowMs);
    });
  };
  for (const [index, speed, offset] of [[0, 9, 0], [1, 23, 0], [2, 11, 0.88]]) {
    const cart = dropCart({ x: plant.x + offset, y: baseY + 0.62, z: plant.z - 2.3 }, { x: 0, y: 0, z: speed }, 0);
    cart.collider.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
    const hitsBefore = cactusHits.length;
    let peakRebound = 0;
    let peakRise = 0;
    let contactMs = 0;
    for (let frame = 0; frame < 34; frame++) {
      stepCactus(cart, index * 2000 + frame * 16.7);
      const velocity = cart.body.linvel();
      peakRebound = Math.max(peakRebound, -velocity.z);
      peakRise = Math.max(peakRise, velocity.y);
      if (!contactMs && cactusHits.length > hitsBefore) contactMs = index * 2000 + frame * 16.7;
      if (contactMs && offset === 0) cart.body.applyImpulse({ x: 0, y: 0, z: cart.body.mass() * 0.18 }, true);
    }
    assert.equal(cactusHits.length, hitsBefore + 1, `one boing at ${speed} m/s, offset ${offset}`);
    assert.ok(peakRebound > (offset ? 0 : 1.3), `cactus should rebound at ${speed} m/s, got ${peakRebound}`);
    assert.ok(peakRise < 3.8, `cactus should not launch a grounded cart, got ${peakRise}`);
    const movedPose = new Matrix4();
    arena.update(contactMs); // The first render consumes the pending impact.
    arena.update(contactMs + 52);
    cactusMesh.getMatrixAt(0, movedPose);
    assert.ok(!movedPose.equals(staticPose), "plant jiggles on impact");
    arena.update(contactMs + 800);
    cactusMesh.getMatrixAt(0, movedPose);
    assert.ok(movedPose.equals(staticPose), "plant settles at its original pose");
    world.removeRigidBody(cart.body);
  }
  cactusQueue.free();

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
