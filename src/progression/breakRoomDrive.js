// Local break room only. The shelf displays copies of completed rounds.
// Neither a collision nor disposal writes to the Cup save.
import { CONFIG } from "../config.js";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Keep these spaces fixed between visits. The art and collision share the same centers.
export const staffParking = [
  { id:"kevin", x:-3.54, z:-.94, yaw:-2.64 },
  { id:"karen", x:4.62, z:-2.04, yaw:2.55 },
  { id:"wayne", x:2.84, z:.1, yaw:2.9 },
];

const DT = 1 / 120;
const RADIUS = 0.6;
const WALL_X = 6.6 - RADIUS;
const SHELF = 1.12;
const MAX_CUPS = 32;
const METALS = [0xffbf32, 0xc7e4fa, 0xe3864a, 0x89d6b5];
const clamp = THREE.MathUtils.clamp;

// One draw per loose prop. Cast the wear into vertex colors so the little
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
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-.22, -.09, 0), new THREE.Vector3(0, -.1, 0),
      new THREE.Vector3(.17, .06, 0), new THREE.Vector3(.22, .29, 0),
    ]);
    piece(new THREE.TubeGeometry(curve, 16, .085, 8), 0xffcf25);
    for (const end of [0, 1]) {
      const tip = curve.getPoint(end);
      piece(new THREE.SphereGeometry(.085, 10, 6), 0xe99619, tip.x, tip.y, tip.z);
    }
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

/**
 * @param {THREE.Scene} scene
 * @param {{ completed: number, wins: number, reducedMotion: boolean, places?: number[], garyDefeated?: boolean }} progress
 */
export function createBreakRoomDrive(scene, progress, toys = []) {
  const state = { x: 0, z: 1.9, yaw: 0, speed: 0, notice: "", miniGary: false };
  const props = new THREE.Group();
  props.name = "BreakRoomProps";
  scene.add(props);
  const trophies = [];
  const cups = [];
  const geometry = new Map();
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.31, metalness: 0.44 });
  const paper = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 });
  const gentle = progress.reducedMotion;
  let accumulator = 0, noticeTime = 0, coffeeOrders = 0;
  let vx = 0, vz = 0, hitSide = 0;

  function addProp(place) {
    if (!geometry.has(place)) geometry.set(place, propGeometry(place));
    const mesh = new THREE.Mesh(geometry.get(place), place ? metal : paper);
    mesh.name = place ? "RoundTrophy" : "CoffeeCup";
    mesh.rotation.order = "YXZ";
    mesh.castShadow = true;
    props.add(mesh);
    return { mesh, h: place ? 0.36 : 0.14, r: place ? 0.211 : 0.117,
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
    if (dropped) announce(dropped > 1 ? "CLEANUP IN THE HALL OF FAME" : "TROPHY DOWN · STILL YOURS");
  }

  function orderCoffee() {
    const batch = [1, 4, 12, 23][Math.min(coffeeOrders++, 3)];
    for (let i = 0; i < batch; i++) {
      const n = i + 23 * (coffeeOrders - 1);
      const c = cups.length < MAX_CUPS ? addProp(0) : cups.shift();
      cups.push(c);
      c.loose = true;
      c.mesh.position.set(-6.43, 1.18, 3.3);
      c.mesh.rotation.set(0, n * 2.4, 0);
      c.vx = 2.5 + (n * 7 % 11) * 0.45;
      c.vy = gentle ? 0.4 : 1 + (n * 3 % 8) * 0.43;
      c.vz = Math.cos(n * 2.4) * 3 - 1.6;
      c.spin = gentle ? 2 : 6 + (n % 5);
    }
    announce(coffeeOrders === 1 ? "ONE SMALL COFFEE" : coffeeOrders === 2 ? "FREE REFILLS" : "PLEASE REMOVE YOUR CUP");
  }

  let fridgeOpen = false;
  function hitWall(side, force) {
    if (side === hitSide || force < 1.25) return;
    hitSide = side;
    if (side === -1 && Math.abs(state.z + 2.35) < 1.1) {
      fridgeOpen = !fridgeOpen;
      announce(fridgeOpen ? "STAFF REFRESHMENTS" : "KEEP REFRIGERATED");
    } else if (side === 1 && Math.abs(state.z - 0.6) <= 2.05) {
      rattleShelf(force);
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
    for (const space of staffParking) {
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
      announce(space.id==="karen" ? "COMPLAINT FILED" : space.id==="wayne" ? "CLEANUP ON AISLE THREE" : "KEVIN · RESERVED");
      for (const [i,toy] of toys.entries()) {
        if (toy.owner !== space.id || toy.loose) continue;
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
    if (state.miniGary) moveGary();
  }

  return {
    mini,
    get fridgeOpen() { return fridgeOpen; },
    get lift() {
      const t = clamp((.5-hopTime)/.42,0,1);
      return (gentle ? .22 : .64)*4*t*(1-t);
    },
    /** @param {number} dt @param {{throttle?: number, steer?: number, boost?: boolean, hop?: boolean}} input */
    step(dt, { throttle = 0, steer = 0, boost = false, hop = false } = {}) {
      accumulator += clamp(dt, 0, 0.1);
      while (accumulator >= DT) {
        tick(clamp(throttle, -1, 1), clamp(steer, -1, 1), boost, hop);
        accumulator -= DT;
      }
      return state;
    },
    dispose() {
      props.removeFromParent();
      for (const g of geometry.values()) g.dispose();
      metal.dispose();
      paper.dispose();
    },
  };
}
