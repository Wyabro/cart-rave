import {bananaGeometry} from "../levels/displayBananas.js";
import {sleevePrint} from "../levels/refreshmentPrint.js";
// Local break room only. The shelf displays copies of completed rounds.
// Neither a collision nor disposal writes to the Cup save.
import { CONFIG } from "../config.js";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Keep these spaces fixed between visits. The art and collision share the same centers.
const breakRoomStaff = [{ id:"kevin", x:-3.54, z:-.94, yaw:-2.64 }];
const nightStaff = [...breakRoomStaff, { id:"gary", x:2.84, z:.1, yaw:2.9 }];
export function staffParking(chapter) {
  return chapter === 2 ? nightStaff : breakRoomStaff;
}

const DT = 1 / 120;
const RADIUS = 0.6;
const WALL_X = 6.6 - RADIUS;
const SHELF = 1.12;
const MAX_CUPS = 32;
const METALS = [0xffbf32, 0xc7e4fa, 0xe3864a, 0x89d6b5];
const clamp = THREE.MathUtils.clamp;

// One draw per loose procedural prop. Cast the wear into vertex colors so the little
// chipped rims also read in a room without an environment texture.
function propGeometry(place) {
  const pieces = [];
  function piece(geometry, tint, x = 0, y = 0, z = 0) {
    geometry.translate(x, y, z);
    const color = new THREE.Color(tint);
    const colors = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) {
      const wear = i % 53 === 19 ? 0.52 : 0.95 + 0.05 * Math.cos(i * 31);
      colors.setXYZ(i, color.r * wear, color.g * wear, color.b * wear);
    }
    geometry.setAttribute("color", colors);
    pieces.push(geometry);
  }
  if (place === "gary") {
    // A gold banana on Gary’s green plinth. Keep the cup's resting height.
    piece(new THREE.CylinderGeometry(.18, .21, .14, 12), 0x00634b, 0, -.29);
    piece(new THREE.CylinderGeometry(.19, .19, .03, 12), 0xffcd48, 0, -.21);
    const fruit=bananaGeometry(0xffc428,true).scale(.69,.81,.81).rotateZ(.49);
    fruit.computeBoundingBox();
    fruit.translate(0,-.199-fruit.boundingBox.min.y,0);
    pieces.push(fruit);
  } else if (place === "lunch") {
    // A foil-wrapped burrito lying on its side, filling showing at the open end.
    // Unshared corners give the foil hard creases.
    const flat = shape => {
      const open = shape.toNonIndexed();
      shape.dispose();
      open.computeVertexNormals();
      return open;
    };
    const roll = (radius, length, tint, x) =>
      piece(flat(new THREE.CylinderGeometry(radius, radius, length, 12).rotateZ(Math.PI / 2)), tint, x);
    // Push the foil's points in and out by where they sit, so shared edges stay closed.
    const crinkle = shape => {
      const at = shape.getAttribute("position");
      for (let i = 0; i < at.count; i++) {
        const x = at.getX(i), y = at.getY(i), z = at.getZ(i);
        const bump = 1 + .16 * Math.sin(x * 190 + y * 130 + z * 240);
        at.setXYZ(i, x + .008 * Math.sin(y * 210 + z * 160), y * bump, z * bump);
      }
      return flat(shape);
    };
    roll(.078, .2, 0xeec27c, .045);
    piece(crinkle(new THREE.CylinderGeometry(.087, .087, .15, 11, 3).rotateZ(Math.PI / 2)), 0xe3ebf4, -.095);
    piece(crinkle(new THREE.SphereGeometry(.082, 11, 6).scale(.6, 1, 1)), 0xc9d4e0, -.172);
    roll(.066, .02, 0x6e3b2a, .15);
    [0x7fbf4d, 0xe0503f, 0xffc428, 0x7fbf4d, 0xe0503f].forEach((tint, i) => {
      const a = i * 1.26;
      piece(flat(new THREE.SphereGeometry(.024, 6, 5)), tint, .164, Math.sin(a) * .038, Math.cos(a) * .038);
    });
    for (const x of [0, .07]) roll(.0795, .012, 0xa9743c, x);
  } else if (place) {
    const metal = METALS[place - 1];
    piece(new THREE.CylinderGeometry(0.137, 0.166, 0.11, 8), 0x27213c, 0, -0.305);
    piece(new THREE.CylinderGeometry(0.136, 0.15, 0.025, 8), metal, 0, -0.254);
    // A fluted stem, rolled lip and hollow bowl, closed underneath for falls.
    const profile = [
      [0, -0.25], [0.108, -0.25], [0.108, -0.22], [0.05, -0.19],
      [0.039, -0.09], [0.065, -0.08], [0.065, -0.05], [0.12, -0.02],
      [0.165, 0.05], [0.194, 0.18], [0.194, 0.308], [0.211, 0.325],
      [0.211, 0.36], [0.18, 0.36], [0.17, 0.159], [0.115, 0.045], [0, 0.02],
    ];
    piece(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 20), metal);
    for (const side of [-1, 1]) {
      const handle = new THREE.TorusGeometry(0.101, 0.022, 6, 16).scale(1, 1.23, 1);
      piece(handle, metal, side * 0.19, 0.17);
    }
    piece(new THREE.CylinderGeometry(0.075, 0.075, 0.022, 12).rotateX(Math.PI / 2), 0x29213e, 0, 0.18, 0.193);
    piece(new THREE.CylinderGeometry(0.049, 0.054, 0.015, 4).rotateX(Math.PI / 2).scale(0.8, 1, 1), metal, 0, 0.18, 0.209);
  } else {
    // Takeaway espresso cups with ridged lids, paper sleeves and a coffee seal.
    piece(new THREE.CylinderGeometry(0.102, 0.071, 0.237, 12), 0xfff1d4, 0, -0.02);
    piece(new THREE.CylinderGeometry(0.097, 0.088, 0.107, 12), 0xd9404f, 0, -0.012);
    piece(new THREE.CylinderGeometry(0.105, 0.117, 0.042, 12), 0x302445, 0, 0.119);
    piece(new THREE.CylinderGeometry(0.032, 0.032, 0.011, 10).rotateX(Math.PI / 2), 0xffce4b, 0, -0.013, 0.093);
  }
  const geometry = mergeGeometries(pieces);
  for (const part of pieces) part.dispose();
  return geometry;
}

/** The lunch in the microwave and the one that flies out of it. */
export function burritoGeometry() {
  return propGeometry("lunch");
}

/**
 * @param {THREE.Scene} scene
 * @param {{ completed: number, wins: number, reducedMotion: boolean, places?: number[], garyDefeated?: boolean, chapter?: number }} progress
 * @param {any[]} [toys]
 * @param {{ coffeeCup?: THREE.Mesh }} [room] Room-owned model, available after the counter loads.
 * @param {(key: "coffeeDrop" | "trophyKnock" | "fridge" | "microwave", sprite?: string) => void} [onProp]
 */
export function createBreakRoomDrive(scene, progress, toys = [], room, onProp) {
  const parking = staffParking(progress.chapter);
  const state = { x: 0, z: 1.9, yaw: 0, speed: 0, notice: "", miniGary: false };
  const props = new THREE.Group();
  props.name = "BreakRoomProps";
  scene.add(props);
  const trophies = [];
  const cups = [];
  let cupBatch;
  const geometry = new Map();
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.31, metalness: 0.44 });
  const paper = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 });
  let gentle = progress.reducedMotion;
  let accumulator = 0, noticeTime = 0, coffeeOrders = 0;
  const lunches = [];
  let airborneLunch = null;
  let served = 0, doorTime = 0;
  let vx = 0, vz = 0, hitSide = 0;

  function addProp(place) {
    const lunch = place === "lunch", award = !!place && !lunch;
    let mesh;
    if (!place && room?.coffeeCup) {
      // Only the transform is needed. The batch draws the entire pool.
      mesh = new THREE.Object3D();
    } else {
      if (!geometry.has(place)) geometry.set(place, propGeometry(place));
      mesh = new THREE.Mesh(geometry.get(place), award ? metal : paper);
      mesh.castShadow = true;
      props.add(mesh);
    }
    mesh.name = lunch ? "FlyingBurrito" : award ? "RoundTrophy" : "CoffeeCup";
    mesh.rotation.order = "YXZ";
    return { mesh, h: lunch ? 0.09 : award ? 0.36 : 0.14, r: lunch ? 0.09 : award ? 0.211 : 0.117,
      vx: 0, vy: 0, vz: 0, spin: 0, loose: false };
  }

  const rounds = clamp(progress.completed, 0, 5);
  const count = rounds + Number(!!progress.garyDefeated);
  for (let i = 0; i < count; i++) {
    const place = progress.places?.[i];
    const trophy = i === rounds ? addProp("gary") : addProp([1, 2, 3, 4].includes(place) ? place : (i < progress.wins ? 1 : 3));
    if (i === rounds) trophy.mesh.name = "GaryTrophy";
    const spacing = count === 6 ? .65 : .77;
    trophy.mesh.position.set(7.02, SHELF + trophy.h, 0.6 + (i - (count - 1) / 2) * spacing);
    trophy.mesh.rotation.y = -1.08;
    trophies.push(trophy);
  }

  function announce(text) {
    state.notice = text;
    noticeTime = 3;
  }

  function rattleShelf(force) {
    if (!trophies.length) {
      announce("EMPTY SHELF · FINISH A ROUND TO FILL IT");
      return;
    }
    const reach = force > 4.5 ? Infinity : 1.05;
    let dropped = 0;
    for (const t of trophies) {
      const dz = t.mesh.position.z - state.z;
      if (t.loose || Math.abs(dz) > reach) continue;
      t.loose = true;
      t.vx = -1.9 - force * 0.28 / (1 + Math.abs(dz));
      t.vy = gentle ? 0.55 : 1.3 + force * 0.18;
      t.vz = clamp(dz * 0.78, -2.1, 2.1);
      t.spin = gentle ? 2 : 4.8 + dz * 1.2;
      dropped++;
    }
    if (dropped) {
      onProp?.("trophyKnock");
      announce(dropped > 1 ? "CLEANUP IN THE HALL OF FAME" : "TROPHY DOWN · STILL YOURS");
    }
  }

  // Two draws even for a full spill. Keep the rolled lip and hollow shell
  // exposed above the same Cart Café sleeve as Staff Refreshments.
  function batchCoffee(template) {
    const shells = new THREE.InstancedMesh(template.geometry, template.material, MAX_CUPS);
    const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
    let print = null;
    if (canvas) {
      canvas.width = 768;
      canvas.height = 140;
      const c = canvas.getContext("2d");
      if (c) {
        c.scale(.5,.5);
        sleevePrint(c,1536,280);
        print = new THREE.CanvasTexture(canvas);
        print.colorSpace = THREE.SRGBColorSpace;
        print.anisotropy = 4;
      }
    }
    // Allow 1.6 mm for the sleeve over the normalized shell at both edges.
    const sleeves = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(.441, .377, .38, 64, 1, true),
      new THREE.MeshStandardMaterial({ color: print ? 0xffffff : 0xbd2130, map: print, roughness: .8 }), MAX_CUPS);
    shells.name = "CoffeeCup";
    sleeves.name = "CoffeeSleeve";
    shells.castShadow = true;
    shells.frustumCulled = sleeves.frustumCulled = false;
    shells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    sleeves.instanceMatrix = shells.instanceMatrix;
    props.add(shells, sleeves);
    // A customer can hit the counter before the GLB finishes loading.
    for (const { mesh } of cups) mesh.removeFromParent();
    return {
      update() {
        shells.count = sleeves.count = cups.length;
        for (let i = 0; i < cups.length; i++) {
          const { mesh, h, r } = cups[i];
          mesh.scale.set(2*r, 2*h, 2*r);
          mesh.updateMatrix();
          shells.setMatrixAt(i, mesh.matrix);
        }
        shells.instanceMatrix.needsUpdate = true;
      },
      dispose() {
        shells.dispose();
        sleeves.dispose();
        sleeves.geometry.dispose();
        sleeves.material.dispose();
        print?.dispose();
      },
    };
  }

  function orderCoffee() {
    const batch = [1, 4, 12, 23][Math.min(coffeeOrders++, 3)];
    onProp?.("coffeeDrop", "cups" + batch);
    for (let i = 0; i < batch; i++) {
      const n = i + 23 * (coffeeOrders - 1);
      const c = cups.length < MAX_CUPS ? addProp(0) : cups.shift();
      cups.push(c);
      c.loose = true;
      // Clear the brewer face and the worktop before tumbling into the aisle.
      c.mesh.position.set(-6.67, 1.39, 3.3);
      c.mesh.rotation.set(0, n * 2.4, 0);
      c.vx = 2.5 + (n * 7 % 11) * 0.45;
      c.vy = gentle ? 0.4 : 1 + (n * 3 % 8) * 0.43;
      c.vz = Math.cos(n * 2.4) * 3 - 1.6;
      c.spin = gentle ? 2 : 6 + (n % 5);
    }
    announce(coffeeOrders === 1 ? "ONE SMALL COFFEE" : coffeeOrders === 2 ? "FREE REFILLS" : "PLEASE REMOVE YOUR CUP");
  }

  // The counter under the microwave. A second ram waits for the door to shut.
  function serveLunch() {
    if (doorTime > 0) return;
    doorTime = 4;
    served++;
    const lunch = lunches.length < 6 ? addProp("lunch") : lunches.shift();
    lunches.push(lunch);
    airborneLunch = lunch;
    onProp?.("microwave", "serve");
    lunch.loose = true;
    lunch.mesh.position.set(6.6, 1.55, 3.9);
    lunch.mesh.rotation.set(0, served * 0.7, 0);
    lunch.vx = -2.3 - (served % 3) * 0.45;
    lunch.vy = gentle ? 0.4 : 1.7;
    lunch.vz = -0.9 + (served % 4) * 0.6;
    lunch.spin = gentle ? 1.5 : 6;
    announce(served === 1 ? "DING · LUNCH, AT LAST" : served === 2 ? "FOIL. IN THE MICROWAVE. AGAIN." : "INCIDENT #05 · FILED");
  }

  let fridgeOpen = false;
  function hitWall(side, force) {
    if (side === hitSide || force < 1.25) return;
    hitSide = side;
    if (side === -1 && Math.abs(state.z + 2.35) < 1.1) {
      fridgeOpen = !fridgeOpen;
      onProp?.("fridge", fridgeOpen ? "open" : "close");
      announce(fridgeOpen ? "STAFF REFRESHMENTS" : "KEEP REFRIGERATED");
    } else if (side === 1 && Math.abs(state.z - 0.6) <= 2.05) {
      rattleShelf(force);
    } else if (side === 1 && Math.abs(state.z - 4.08) < 1.05) {
      serveLunch();
    } else if (side === -1 && Math.abs(state.z - 3.3) < 1.05) {
      orderCoffee();
    } else if (side === -1 && Math.abs(state.z - 0.8) < 1.23 && force >= 2.7) {
      if (!state.miniGary) {
        mini.z = state.z;
        mini.vx = 2;
        mini.vy = gentle ? 0 : 1.6;
      }
      state.miniGary = true;
      announce("FUN SIZE GARY · FULL SIZE AUTHORITY");
    }
  }

  function moveProp(p) {
    if (!p.loose) return;
    const pos = p.mesh.position;
    const rot = p.mesh.rotation;
    pos.x += p.vx * DT;
    pos.z += p.vz * DT;
    p.vy -= 13 * DT;
    pos.y += p.vy * DT;
    rot.x += p.spin * DT;
    const floor = pos.x > 6.65 && Math.abs(pos.z - 0.6) < 2 && pos.y >= SHELF ? SHELF : 0;
    if (floor === 0) {
      // An award leaving the shelf is still travelling inward. Only
      // constrain outward motion against the furniture below it.
      if (Math.abs(pos.x) > 6.6 - p.h && pos.x * p.vx > 0) {
        pos.x = clamp(pos.x, -6.6 + p.h, 6.6 - p.h);
        p.vx *= -0.32;
      }
      if (pos.z < -4.75 + p.h || pos.z > 5.7 - p.h) p.vz *= -0.32;
      pos.z = clamp(pos.z, -4.75 + p.h, 5.7 - p.h);
    }
    const support = p.h * Math.abs(Math.cos(rot.x)) + p.r * Math.abs(Math.sin(rot.x));
    if (pos.y < floor + support) {
      if (p === airborneLunch) {
        airborneLunch = null;
        onProp?.("microwave", "land");
      }
      if (p.vy < -1 && !gentle) {
        p.vy *= -0.32;
        p.spin *= 0.6;
      } else {
        p.vy = p.spin = 0;
        const rest = p.owner === "karen" ? Math.round(rot.x/Math.PI)*Math.PI : (Math.floor(rot.x / Math.PI) + 0.5) * Math.PI;
        rot.x = THREE.MathUtils.damp(rot.x, rest, 12, DT);
      }
      pos.y = floor + support;
      p.vx *= 0.93;
      p.vz *= 0.93;
    }

    // Kick loose cups and awards along the floor on a second pass.
    const dx = pos.x - state.x, dz = pos.z - state.z;
    const distance = Math.hypot(dx, dz);
    if (pos.y < 0.63 && distance < RADIUS + p.r && distance > 0.001) {
      const impulse = ((vx - p.vx) * dx + (vz - p.vz) * dz) / distance;
      if (impulse > 0.1) {
        p.vx += impulse * 1.35 * dx / distance;
        p.vz += impulse * 1.35 * dz / distance;
        p.vy = Math.min(1.8, impulse * 0.3);
        p.spin = gentle ? 1.5 : impulse;
      }
    }
  }

  const mini = { x: -5, y: 0, z: .15, yaw: -2.35, vx: 0, vy: 0, vz: 0, spin: 0 };
  function moveGary() {
    const dx = mini.x - state.x, dz = mini.z - state.z;
    const distance = Math.hypot(dx, dz);
    if (distance < RADIUS + .35 && distance > .001) {
      const impulse = ((vx - mini.vx) * dx + (vz - mini.vz) * dz) / distance;
      if (impulse > .1) {
        mini.vx += dx / distance * impulse * 1.35;
        mini.vz += dz / distance * impulse * 1.35;
        mini.vy = gentle ? 0 : Math.min(2, impulse * .33);
        mini.spin = gentle ? 0 : impulse * Math.sign(dx || dz);
      }
    }
    mini.x += mini.vx * DT;
    mini.z += mini.vz * DT;
    mini.y = Math.max(0, mini.y + mini.vy * DT);
    mini.vy = mini.y ? mini.vy - 13 * DT : 0;
    mini.yaw += mini.spin * DT;
    if (Math.abs(mini.x) > 6.25) mini.vx *= -.45;
    if (mini.z < -4.4 || mini.z > 5.35) mini.vz *= -.45;
    mini.x = clamp(mini.x, -6.25, 6.25);
    mini.z = clamp(mini.z, -4.4, 5.35);
    const drag = mini.y ? 1 : Math.exp(-3 * DT);
    mini.vx *= drag;
    mini.vz *= drag;
    mini.spin *= drag;
  }

  let hopTime = 0, hopHeld = false;
  function bumpStaff() {
    for (const space of parking) {
      const dx = state.x-space.x, dz = state.z-space.z;
      const d = Math.hypot(dx,dz);
      if (d >= 1.34 || !d) continue;
      const nx=dx/d, nz=dz/d;
      state.x=space.x+nx*1.34;
      state.z=space.z+nz*1.34;
      const impact=-(vx*nx+vz*nz);
      if (impact <= 0) continue;
      vx += 1.3*impact*nx;
      vz += 1.3*impact*nz;
      if (impact < 1.8) continue;
      announce(space.id==="gary" ? "TEMPORARY MANAGEMENT" : "KEVIN · RESERVED");
    }
    // Hit the stack itself. Neither the papers nor the cans block the aisle.
    for (const stack of toys) {
      if (stack.loose) continue;
      const dx = stack.mesh.position.x - state.x, dz = stack.mesh.position.z - state.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= RADIUS + stack.r || vx*dx + vz*dz <= 1.8*distance) continue;
      announce(stack.owner === "karen" ? "COMPLAINT FILED" : "CLEANUP ON AISLE THREE");
      for (const [i,toy] of toys.entries()) {
        if (toy.owner !== stack.owner || toy.loose) continue;
        toy.loose=true;
        const angle = i*2.4;
        toy.vx = Math.cos(angle)*2.7;
        toy.vz = Math.sin(angle)*2.7;
        toy.vy = gentle ? 0 : 2+i%3;
        toy.spin = gentle ? 0 : 4+i%4;
      }
    }
  }

  function tick(throttle, steer, boost, hop) {
    hopTime = Math.max(0,hopTime-DT);
    if (hop && !hopHeld && !hopTime) hopTime=.5;
    hopHeld=hop;
    noticeTime -= DT;
    if (noticeTime <= 0) state.notice = "";
    doorTime = Math.max(0, doorTime - DT);
    // Keep the tight room pivot. Reduce steering at speed and damp sideways slip separately.
    const speed = Math.min(1, Math.abs(state.speed) / 9);
    const airborne = hopTime > .08;
    state.yaw -= steer * 3.45 * (1 - speed * .12) * (airborne ? CONFIG.cart.hop.turnMultiplier : 1) * DT;
    const fx = -Math.sin(state.yaw), fz = -Math.cos(state.yaw);
    const goal = throttle * (boost ? 9 : 5.9);
    const forward = vx * fx + vz * fz;
    const response = throttle === 0 ? 8 : forward * throttle < 0 ? 10 : boost ? 7 : 5;
    const drive = THREE.MathUtils.damp(forward, goal, response, DT);
    const slip = (vx * fz - vz * fx) * Math.exp(-CONFIG.driving.lateralGrip * DT);
    vx = drive * fx + slip * fz;
    vz = drive * fz - slip * fx;
    state.x += vx * DT;
    state.z += vz * DT;
    bumpStaff();
    if (Math.abs(state.x) < WALL_X - 0.32) hitSide = 0;
    if (Math.abs(state.x) >= WALL_X) {
      const side = Math.sign(state.x);
      hitWall(side, Math.abs(vx));
      state.x = side * WALL_X;
      vx = Math.abs(vx) > 1 ? -vx * 0.47 : 0;
    }
    if (state.z < -4.75 + RADIUS || state.z > 5.7 - RADIUS) {
      state.z = clamp(state.z, -4.75 + RADIUS, 5.7 - RADIUS);
      vz = Math.abs(vz) > 1 ? -vz * 0.47 : 0;
    }
    state.speed = vx * fx + vz * fz;
    for (const trophy of trophies) moveProp(trophy);
    for (const cup of cups) moveProp(cup);
    for (const toy of toys) moveProp(toy);
    for (const lunch of lunches) moveProp(lunch);
    if (state.miniGary) moveGary();
  }

  return {
    mini,
    get fridgeOpen() { return fridgeOpen; },
    /** True while the microwave door hangs open. */
    get lunchOpen() { return doorTime > 0; },
    get lunchesServed() { return served; },
    get lift() {
      const t = clamp((.5-hopTime)/.42,0,1);
      return (gentle ? .22 : .64)*4*t*(1-t);
    },
    /** @param {number} dt @param {{throttle?: number, steer?: number, boost?: boolean, hop?: boolean}} input */
    step(dt, { throttle = 0, steer = 0, boost = false, hop = false } = {}) {
      gentle = progress.reducedMotion;
      accumulator += clamp(dt, 0, 0.1);
      while (accumulator >= DT) {
        tick(clamp(throttle, -1, 1), clamp(steer, -1, 1), boost, hop);
        accumulator -= DT;
      }
      if (cups.length && room?.coffeeCup) {
        cupBatch ??= batchCoffee(room.coffeeCup);
        cupBatch.update();
      }
      return state;
    },
    dispose() {
      props.removeFromParent();
      cupBatch?.dispose();
      for (const g of geometry.values()) g.dispose();
      metal.dispose();
      paper.dispose();
    },
  };
}
