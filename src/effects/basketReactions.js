/**
 * How a themed basket reacts to a hit and how its toys fly in a spill.
 * Visual only: nothing here reads or changes cart physics, scoring or cargo.
 *
 * Every toy leans and hops when the cart is hit. The rest builds with rarity: in Rare the
 * star does a stunt, in Epic the hit sets off the showpiece, and in Legendary the machine
 * pays out. Spills loft higher and throw more flecks up the same ladder.
 */
import * as THREE from "three";

/**
 * @typedef {object} ToyFeel How one toy flies in a spill.
 * @property {number} [gravity] 1 falls normally. 0 hovers.
 * @property {number} [bounce]
 * @property {number} [damping] Air drag. Stops hovering toys drifting off.
 * @property {number} [rise] Fixed launch speed.
 * @property {number} [spread] Scales the sideways throw.
 * @property {number} [spin] Scales the tumble.
 * @property {string} [light] A light that stays on through the spill.
 */

/** @type {ToyFeel} */
const NORMAL = Object.freeze({});
/** @type {ToyFeel} */
const SQUISHY = Object.freeze({ bounce: .74 });
/** @type {ToyFeel} */
const HEAVY = Object.freeze({ bounce: .12, spread: .6, spin: .45 });
/** @type {ToyFeel} */
const BUBBLE = Object.freeze({ gravity: .06, damping: .7, spread: .7, spin: .25, bounce: .6 });
/** @type {ToyFeel} */
const DRIFTS = Object.freeze({ gravity: .22, damping: .25, bounce: .6 });

/**
 * @typedef {object} BasketReaction
 * @property {number} loft Scales the upward throw in a spill.
 * @property {number} flecks Flecks in a full spill. Hits throw a third as many.
 * @property {number[]} [colors]
 * @property {boolean} [coins] Flat flecks that flip like coins.
 * @property {{ slot: number, hop: number, spin?: number, flip?: number }} [stunt] The Rare star's move.
 * @property {[number, number]} [show] The part of the loop a hit jumps to, as fractions.
 * @property {boolean} [together] Everyone jumps on the same beat.
 * @property {number[]} [steady] Slots too big to lean far.
 * @property {Record<string, ToyFeel>} [toys] By toy name.
 * @property {string[]} [bursts] The machine in slot 0 blows apart. These moving parts fly off with its chunks.
 */

/** @type {Record<string, BasketReaction>} */
export const BASKET_REACTIONS = {
  "breakfast-of-champions": { loft: 1, flecks: 0, toys: { Pancakes: SQUISHY, Orange: SQUISHY } },
  "night-shift": { loft: 1, flecks: 0, toys: { Toolbox: HEAVY, Barricade: HEAVY, Cone: SQUISHY, MiniCone: SQUISHY } },
  "clean-up": {
    loft: 1, flecks: 0,
    toys: { BubbleBig: BUBBLE, BubbleMid: BUBBLE, BubbleSmall: BUBBLE, Duck: SQUISHY, Duckling: SQUISHY, Sponge: SQUISHY },
  },
  "desert-loot": {
    loft: 1.08, flecks: 10, colors: [0xffd45e, 0xf2b84b, 0xff8f5a], coins: true,
    stunt: { slot: 0, hop: .1, spin: 2 }, steady: [1, 11],
    toys: { Tumbleweed: { gravity: .4, bounce: .8, spin: 1.6 }, Mesa: HEAVY, Chest: HEAVY },
  },
  "sweet-tooth": {
    loft: 1.08, flecks: 10, colors: [0xff7fc4, 0x7ee8d0, 0xffe27a, 0x9fd4ff],
    stunt: { slot: 0, hop: .2, flip: 1 },
    toys: { Dolly: SQUISHY, ChocDonut: SQUISHY, Gummy: SQUISHY, Macarons: SQUISHY },
  },
  "splash-pack": {
    loft: 1.08, flecks: 12, colors: [0xffffff, 0xfff4e2, 0xd8f0ff],
    stunt: { slot: 0, hop: .2, spin: 1 },
    toys: { Moo: SQUISHY, Bottle: { spin: 1.5 } },
  },
  "rocket-fuel": {
    loft: 1.2, flecks: 18, colors: [0xff9a3c, 0xffd45e, 0xff5a4e], show: [.38, .8], steady: [0],
    toys: {
      Rocket: { rise: 13, gravity: .55, spread: .35, spin: .12, light: "FxFlame" },
      Satellite: DRIFTS, Moon: DRIFTS, Saturn: DRIFTS, Comet: { rise: 9, gravity: .6 }, Cadet: DRIFTS,
    },
  },
  "rave-crew": {
    loft: 1.2, flecks: 22, colors: [0xff3dbb, 0x26d9ff, 0xffd833, 0xa65aff, 0x6cff8a], together: true, steady: [0],
  },
  "triple-scoop": {
    loft: 1.2, flecks: 18, colors: [0x8dff5a, 0xc8ff8f, 0x5affc8], show: [.24, .8], steady: [0, 2, 6],
    toys: {
      Saucer: { rise: 5, gravity: 0, damping: .9, spread: .35, spin: .1, light: "FxBeam" },
      Daisy: { rise: 7, gravity: .3, spin: .5, bounce: .6 }, Barn: HEAVY, Tower: HEAVY, Tractor: HEAVY,
    },
  },
  "claw-machine": {
    loft: 1.3, flecks: 48, colors: [0xff5a8a, 0xffd833, 0x3ddcff, 0x8d6bff, 0x6fe07a], show: [.15, .72], steady: [0], bursts: ["Bridge"],
    toys: {
      CapsuleA: SQUISHY, CapsuleB: SQUISHY, Bunny: SQUISHY,
      Bear: SQUISHY, Frog: SQUISHY, Cat: SQUISHY, Octo: SQUISHY, Penguin: SQUISHY, Unicorn: SQUISHY, Shark: SQUISHY, Star: SQUISHY,
    },
  },
  jackpot: {
    loft: 1.3, flecks: 64, colors: [0xffc83d, 0xffde73, 0xffb01f], coins: true, show: [.54, .93], steady: [0],
    bursts: ["Reel0", "Reel1", "Reel2", "Lever", "FxCoin0", "FxCoin1", "FxCoin2", "FxCoin3", "FxCoin4", "FxCoin5"],
    toys: { Bars: HEAVY, RedDie: SQUISHY, WhiteDie: SQUISHY, CoinBig: { spin: 1.6 } },
  },
};

const HIT_SECONDS = .85;
/** How long the loop takes to rush to the showpiece. */
const RUSH_SECONDS = .16;
/** Contacts softer than this are only rubbing. */
const MIN_HIT = .16;
const LEAN = .42;
const HOP = .055;
const FLIP_MIDDLE = .13;

/**
 * @typedef {object} BasketHit
 * @property {number} age
 * @property {boolean} posed Toys are off their rest pose.
 * @property {number} power
 * @property {boolean} soft A landing: toys bounce, but no stunt, showpiece or flecks.
 * @property {number} dx Direction the toys lean, in the basket's own frame.
 * @property {number} dz
 * @property {number} rush Seconds of the loop still to skip.
 * @property {number} rushRate
 */

const _dir = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _pos = new THREE.Vector3();
const _box = new THREE.Box3();
/** Poses to put back before the loop writes the next frame. @type {WeakMap<THREE.Object3D, { p: THREE.Vector3, q: THREE.Quaternion }>} */
const _rest = new WeakMap();
const _reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");

/** @param {THREE.Object3D} root */
function getToys(root) {
  return root.children.length === 1 && root.children[0].children.length > 0 ? root.children[0].children : root.children;
}

/** @param {THREE.Object3D} toy */
function restore(toy) {
  const rest = _rest.get(toy);
  if (!rest) return;
  toy.position.copy(rest.p);
  toy.quaternion.copy(rest.q);
}

/** @param {THREE.Object3D} toy */
function remember(toy) {
  const rest = _rest.get(toy);
  if (rest) {
    rest.p.copy(toy.position);
    rest.q.copy(toy.quaternion);
  } else {
    _rest.set(toy, { p: toy.position.clone(), q: toy.quaternion.clone() });
  }
}

/**
 * Leans, lifts and turns one toy at `t` seconds after the hit.
 * @param {THREE.Object3D} toy
 * @param {BasketHit} hit
 * @param {number} t
 * @param {number} lean
 * @param {number} hop
 */
function jolt(toy, hit, t, lean, hop) {
  if (t <= 0) return;
  const fade = Math.exp(-5.2 * t) * Math.max(0, 1 - t / HIT_SECONDS) * hit.power;
  _axis.set(hit.dz, 0, -hit.dx);
  if (_axis.lengthSq() > .01) {
    toy.quaternion.premultiply(_quat.setFromAxisAngle(_axis.normalize(), lean * fade * Math.sin(t * 17)));
  }
  toy.position.y += hop * fade * 2 * Math.abs(Math.sin(t * 9));
}

/**
 * Starts a basket's reaction to a hit.
 * @param {THREE.Object3D | null | undefined} mesh The cart root.
 * @param {number} intensity
 * @param {number} [x] World direction the toys are thrown.
 * @param {number} [z]
 * @param {boolean} [soft] A landing. Keeps the big reactions for real crashes.
 */
export function hitBasket(mesh, intensity, x = 0, z = 0, soft = false) {
  if (!mesh || !(intensity >= MIN_HIT) || _reducedMotion?.matches) return;
  const state = mesh.userData?.themedBasketState;
  const target = state ? state.wrapper : mesh.getObjectByName?.("cargoBay");
  if (!target?.visible) return;
  const power = Math.min(1, .35 + intensity * .65) * (soft ? .5 : 1);
  const store = state ?? target.userData;
  /** @type {BasketHit | null} */
  const last = store.hit;
  // A pile-up keeps refreshing contacts. Let the stronger or older one win.
  // A landing never cuts a crash short, and a crash always beats a landing.
  if (last && (soft ? !last.soft || last.age < .3 : !last.soft && last.age < .3 && last.power >= power)) return;

  _dir.set(Number.isFinite(x) ? x : 0, 0, Number.isFinite(z) ? z : 0);
  if (_dir.lengthSq() > 1e-8) {
    _dir.normalize().applyQuaternion((state ? target : mesh).getWorldQuaternion(_quat).invert());
  }
  const hit = { age: 0, posed: Boolean(last?.posed), power, soft, dx: _dir.x, dz: _dir.z, rush: 0, rushRate: 0 };
  store.hit = hit;
  if (!state) {
    if (!last) remember(target);
    return;
  }

  const reaction = BASKET_REACTIONS[state.basketId];
  if (!reaction || soft) return;
  const clip = state.loopAction?.getClip();
  if (reaction.show && clip && clip.duration > 0) {
    const at = state.loopAction.time / clip.duration;
    // Leave a show that is already running alone.
    if (at < reaction.show[0] || at > reaction.show[1]) {
      hit.rush = ((reaction.show[0] - at + 1) % 1) * clip.duration;
      hit.rushRate = hit.rush / RUSH_SECONDS;
    }
  }
  if (reaction.flecks && power > .55 && state.appliedFillLevel > 0) {
    // Start at the top of the toys, not the cart's feet.
    _box.makeEmpty();
    for (const toy of getToys(state.root)) if (toy.visible) _box.expandByPoint(toy.getWorldPosition(_pos));
    if (_box.isEmpty()) return;
    _box.getCenter(_pos);
    throwFlecks(reaction, _pos.x, _box.max.y + .45, _pos.z, Math.round(reaction.flecks * power / 2), .85, 1.5);
  }
}

/**
 * Advances a mounted basket's loop with any reaction on top.
 * @param {any} state themedBasketState
 * @param {readonly THREE.Object3D[]} toys
 * @param {number} dt
 */
export function stepBasket(state, toys, dt) {
  /** @type {BasketHit | null} */
  const hit = state.hit;
  if (!hit) {
    state.mixer.update(dt);
    return;
  }
  if (hit.posed) for (const toy of toys) restore(toy);
  hit.posed = true;
  const skip = Math.min(hit.rush, hit.rushRate * dt);
  hit.rush -= skip;
  state.mixer.update(dt + skip);
  hit.age += dt;
  if (hit.age >= HIT_SECONDS) {
    state.hit = null;
    return;
  }
  const reaction = BASKET_REACTIONS[state.basketId];
  const stunt = hit.soft ? null : reaction?.stunt;
  for (let i = 0; i < toys.length; i += 1) {
    const toy = toys[i];
    remember(toy);
    if (!toy.visible) continue;
    const steady = reaction?.steady?.includes(i);
    if (stunt?.slot === i) {
      // One clean arc that lands upright.
      const u = Math.min(1, hit.age / .62);
      const turn = u * u * (3 - 2 * u) * Math.PI * 2;
      toy.position.y += 4 * u * (1 - u) * stunt.hop * hit.power;
      if (stunt.spin) toy.rotateY(turn * stunt.spin);
      if (stunt.flip) {
        // Tumble around the middle, not the feet.
        toy.position.add(_axis.set(0, FLIP_MIDDLE, 0).applyQuaternion(toy.quaternion));
        toy.rotateX(turn * stunt.flip);
        toy.position.sub(_axis.set(0, FLIP_MIDDLE, 0).applyQuaternion(toy.quaternion));
      }
    } else if (reaction?.together && !steady && !hit.soft) {
      // The whole crowd jumps on the drop, twice.
      const u = Math.min(1, hit.age / .7);
      toy.position.y += .13 * hit.power * Math.abs(Math.sin(u * Math.PI * 2)) * (1 - u * .4);
    } else {
      jolt(toy, hit, hit.age - i * .012, steady ? LEAN * .22 : LEAN, steady ? HOP * .3 : HOP);
    }
  }
}

/**
 * Rocks the free groceries as one pile.
 * @param {THREE.Object3D | null | undefined} bay
 * @param {number} dt
 */
export function stepGroceryBay(bay, dt) {
  const hit = bay?.userData.hit;
  if (!bay || !hit) return;
  restore(bay);
  hit.age += dt;
  if (hit.age >= HIT_SECONDS || !bay.visible) {
    bay.userData.hit = null;
    return;
  }
  jolt(bay, hit, hit.age, LEAN * .3, HOP * 1.6);
}

/**
 * Puts a grocery bay back to its rest pose and clears any active hit.
 * @param {THREE.Object3D | null | undefined} bay
 */
export function settleGroceryBay(bay) {
  if (!bay?.userData?.hit) return;
  restore(bay);
  bay.userData.hit = null;
}

/**
 * Puts a hidden basket's toys back so it returns settled.
 * @param {any} state
 * @param {readonly THREE.Object3D[]} toys
 */
export function settleBasket(state, toys) {
  if (!state?.hit) return;
  if (state.hit.posed) for (const toy of toys) restore(toy);
  state.hit = null;
}

/**
 * @param {string} basketId
 * @param {THREE.Object3D} slot
 * @returns {ToyFeel}
 */
export function toyFeel(basketId, slot) {
  return BASKET_REACTIONS[basketId]?.toys?.[slot.children[0]?.name] ?? NORMAL;
}

/** Chunks bounce like broken plastic and clear off sooner than toys. @type {ToyFeel} */
export const CHUNK_FEEL = Object.freeze({ bounce: .42 });

/**
 * Swaps a machine for its broken chunks inside a detached basket.
 * @param {string} basketId
 * @param {readonly THREE.Object3D[]} toys
 * @returns {THREE.Object3D[]} The loose chunks. Empty when this basket has no machine loaded.
 */
export function burstMachine(basketId, toys) {
  const parts = BASKET_REACTIONS[basketId]?.bursts;
  const machine = toys[0]?.children[0];
  const chunks = toys.find((toy) => toy.name === "Break");
  if (!parts || !toys[0].visible || !machine || !chunks) return [];
  const loose = [];
  for (const name of parts) {
    const part = machine.getObjectByName(name);
    if (!part) continue;
    // Coins may be mid-flight or waiting at no size. Start them all in the machine.
    if (name.startsWith("Fx")) {
      part.position.set((Math.random() - .5) * .2, .1 + Math.random() * .15, 0);
      part.scale.setScalar(1.3);
    }
    loose.push(part);
  }
  for (const chunk of [...chunks.children]) {
    machine.add(chunk);
    loose.push(chunk);
  }
  return loose;
}

// ---------------------------------------------------------------------------
// Flecks: one shared pool, one draw call, nothing drawn while idle.
// ---------------------------------------------------------------------------

const FLECKS = 160;
const FLECK_SECONDS = 1.5;
/** @type {THREE.InstancedMesh | null} */
let _flecks = null;
let _live = 0;
let _next = 0;
const _fleck = Array.from({ length: FLECKS }, () => ({
  age: Infinity, size: 0, flat: 1, spin: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3(),
}));
const _color = new THREE.Color();
const _matrix = new THREE.Matrix4();
const _scale = new THREE.Vector3();
/** Where the last frame was seen from: the game camera and any mirrors. */
const _eyes = Array.from({ length: 4 }, () => new THREE.Vector3());
let _eyeCount = 0;

/**
 * Shrinks a fleck to nothing as it nears a camera, so none covers the screen.
 * @param {THREE.Vector3} at
 */
function clearOfCameras(at) {
  let room = 1;
  for (let i = 0; i < _eyeCount; i += 1) room = Math.min(room, (at.distanceTo(_eyes[i]) - 1.5) / 2.5);
  return Math.max(0, room);
}

/**
 * Adds the empty pool to the scene so the loading screen compiles its material.
 * @param {THREE.Scene} scene
 */
export function prepareBasketFlecks(scene) {
  if (!_flecks) {
    _flecks = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshBasicMaterial(),
      FLECKS,
    );
    _flecks.name = "basketFlecks";
    _flecks.frustumCulled = false;
    _flecks.userData.warmupInstance = true;
    _flecks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < FLECKS; i += 1) {
      _flecks.setMatrixAt(i, _matrix.makeScale(0, 0, 0));
      _flecks.setColorAt(i, _color.set(0xffffff));
    }
    _flecks.count = 0;
    _flecks.onBeforeRender = (_renderer, _scene, camera) => {
      if (_eyeCount < _eyes.length) _eyes[_eyeCount++].setFromMatrixPosition(camera.matrixWorld);
    };
  }
  if (_flecks.parent !== scene) scene.add(_flecks);
}

/**
 * @param {BasketReaction} reaction
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} count
 * @param {number} force
 * @param {number} [size]
 */
function throwFlecks(reaction, x, y, z, count, force, size = 1) {
  if (!_flecks || !reaction.colors) return;
  for (let i = 0; i < count; i += 1) {
    const f = _fleck[_next];
    const angle = Math.random() * Math.PI * 2;
    const out = (1.2 + Math.random() * 3) * force;
    f.age = 0;
    f.size = size * (reaction.coins ? .1 + Math.random() * .04 : .05 + Math.random() * .05);
    f.flat = reaction.coins ? .22 : 1;
    f.spin = 8 + Math.random() * 12;
    f.p.set(x + Math.cos(angle) * .3, y, z + Math.sin(angle) * .3);
    f.v.set(Math.cos(angle) * out, (4.5 + Math.random() * 3.5) * force, Math.sin(angle) * out);
    f.axis.set(Math.random() - .5, .2, Math.random() - .5).normalize();
    _flecks.setColorAt(_next, _color.set(reaction.colors[i % reaction.colors.length]));
    _next = (_next + 1) % FLECKS;
  }
  if (_flecks.instanceColor) _flecks.instanceColor.needsUpdate = true;
  _live = FLECK_SECONDS;
}

/**
 * Throws a basket's flecks when it spills.
 * @param {string} basketId
 * @param {{ x: number, y: number, z: number }} pos
 * @param {number} share How full the basket was, 0 to 1.
 */
export function spillFlecks(basketId, pos, share) {
  const reaction = BASKET_REACTIONS[basketId];
  if (!reaction?.flecks || _reducedMotion?.matches) return;
  throwFlecks(reaction, pos.x, pos.y + .5, pos.z, Math.round(reaction.flecks * share), 1);
}

/**
 * Immediately clears all live basket flecks (level swap / rematch / teardown).
 */
export function resetBasketFlecks() {
  _live = 0;
  _next = 0;
  _eyeCount = 0;
  for (const f of _fleck) f.age = Infinity;
  if (_flecks) _flecks.count = 0;
}

/** @param {number} dt */
export function stepFlecks(dt) {
  if (!_flecks || _live <= 0) {
    _eyeCount = 0;
    return;
  }
  _live -= dt;
  _flecks.count = _live > 0 ? FLECKS : 0;
  if (_live <= 0) {
    for (const f of _fleck) f.age = Infinity;
    return;
  }
  for (let i = 0; i < FLECKS; i += 1) {
    const f = _fleck[i];
    f.age += dt;
    const left = 1 - f.age / FLECK_SECONDS;
    if (left <= 0) {
      _matrix.makeScale(0, 0, 0);
    } else {
      f.v.y -= 13 * dt;
      f.p.addScaledVector(f.v, dt);
      const s = f.size * Math.min(1, left * 3) * clearOfCameras(f.p);
      _matrix.compose(f.p, _quat.setFromAxisAngle(f.axis, f.age * f.spin), _scale.set(s, s * f.flat, s));
    }
    _flecks.setMatrixAt(i, _matrix);
  }
  _eyeCount = 0;
  _flecks.instanceMatrix.needsUpdate = true;
}
