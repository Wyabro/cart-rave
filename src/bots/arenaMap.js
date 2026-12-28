/**
 * Arena maps for the bots.
 *
 * A map is a floor outline, the holes in it and the solid things standing on it. It is
 * built from the numbers an arena already publishes, and it answers the same questions on
 * every arena: how much floor is left, is the straight way clear, which corner to go
 * around, and how soon a cart falls at its current speed.
 *
 * Distances are meters on the XZ plane. Nothing here changes physics.
 */
import { getActiveAiDifficulty } from "../aiDifficulty.js";
import { FAN_PULL_RADIUS, getFanPhase } from "../physics/nightShiftFan.js";
import { _stepRoundNowMs } from "../physics/stepState.js";
import { gameStore } from "../stores/gameStore.js";
import { CONFIG } from "../config.js";
import { arenaSource } from "../physics/arenaHazards.js";

/**
 * @typedef {{ kind: "disc", x: number, z: number, radius: number }} Disc
 * @typedef {{ kind: "box", x: number, z: number, hx: number, hz: number }} Box
 * @typedef {(Disc | Box) & { maxY?: number }} Solid `maxY`: a cart above this height clears it.
 * @typedef {{ kind: "square", half: number, corner: number }
 *   | { kind: "octagon", half: number }
 *   | { kind: "rim", radii: Float64Array, left: Float32Array }} Floor
 *   `corner`: radius of the corners. `radii`: center to rim, all the way around. `left`: floor
 *   left at every whole meter, see `rimFloor`.
 * @typedef {{ x: number, z: number }} Point
 * @typedef {{ dist: number, x: number, z: number }} Drop `x`/`z` point from the cart toward the drop.
 */

/** A cart this close to a spot has reached it. */
export const ARRIVE_M = 1.6;

const RIM_SAMPLES = 180;
const RIM_TRUST = 0.95; // share of a rim distance to believe
const RIM_GRID_M = 40; // half the width of the square that covers an uneven rim
const RIM_GRID_SIDE = 2 * RIM_GRID_M + 1;
const CIRCLE_CORNERS = 8;
const SUNDIAL_BLADE_RADIUS = 0.3;
const SUNDIAL_BOLLARD_RING = 0.97; // share of the corner radius
const SUNDIAL_BOLLARD_RADIUS = 0.55;
const SUNDIAL_BOLLARD_HEIGHT = 1.6;

/** @param {Disc | Box} shape Distance to its outline, negative inside. */
function distanceTo(shape, x, z) {
  // The driver asks this thousands of times a second, and Math.hypot is slow.
  if (shape.kind === "disc") return Math.sqrt((x - shape.x) ** 2 + (z - shape.z) ** 2) - shape.radius;
  const dx = Math.abs(x - shape.x) - shape.hx;
  const dz = Math.abs(z - shape.z) - shape.hz;
  return dx > 0 && dz > 0 ? Math.sqrt(dx * dx + dz * dz) : Math.max(dx, dz);
}

/** The largest margin at which `crosses` still counts this point as outside. A box grows with square corners. */
function roomAt(shape, { x, z }) {
  if (shape.kind === "disc") return distanceTo(shape, x, z);
  return Math.max(Math.abs(x - shape.x) - shape.hx, Math.abs(z - shape.z) - shape.hz);
}

/** @param {Disc | Box} shape True when the segment passes closer than `margin`. */
function crosses(shape, ax, az, bx, bz, margin) {
  const dx = bx - ax;
  const dz = bz - az;
  if (shape.kind === "disc") {
    const radius = shape.radius + margin;
    if (radius <= 0) return false;
    const lengthSq = dx * dx + dz * dz;
    const along = lengthSq > 1e-9
      ? Math.max(0, Math.min(1, ((shape.x - ax) * dx + (shape.z - az) * dz) / lengthSq)) : 0;
    return Math.hypot(ax + dx * along - shape.x, az + dz * along - shape.z) < radius;
  }
  const hx = shape.hx + margin;
  const hz = shape.hz + margin;
  if (hx <= 0 || hz <= 0) return false;
  let enter = 0;
  let leave = 1;
  if (Math.abs(dx) < 1e-9) {
    if (Math.abs(ax - shape.x) >= hx) return false;
  } else {
    const a = (shape.x - hx - ax) / dx;
    const b = (shape.x + hx - ax) / dx;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter >= leave) return false;
  }
  if (Math.abs(dz) < 1e-9) {
    if (Math.abs(az - shape.z) >= hz) return false;
  } else {
    const a = (shape.z - hz - az) / dz;
    const b = (shape.z + hz - az) / dz;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter >= leave) return false;
  }
  return true;
}

/** @param {Disc | Box} shape Points to steer for when going around it. */
function cornersOf(shape, margin) {
  if (shape.kind === "box") {
    const x = shape.hx + margin;
    const z = shape.hz + margin;
    return [[x, z], [-x, z], [x, -z], [-x, -z]].map(([dx, dz]) => ({ x: shape.x + dx, z: shape.z + dz }));
  }
  // The straight line between two neighbors must still clear the circle.
  const reach = (shape.radius + margin) / Math.cos(Math.PI / CIRCLE_CORNERS);
  return Array.from({ length: CIRCLE_CORNERS }, (_, i) => ({
    x: shape.x + Math.cos((i * 2 * Math.PI) / CIRCLE_CORNERS) * reach,
    z: shape.z + Math.sin((i * 2 * Math.PI) / CIRCLE_CORNERS) * reach,
  }));
}

class ArenaMap {
  /**
   * @param {{ floor: Floor, holes?: (Disc | Box)[], solids?: Solid[], fan?: Disc | null, pull?: number,
   *   floorY?: (x: number, z: number, y: number) => number, banked?: boolean,
   *   floorVelocity?: ((x: number, z: number, roundNowMs: number) => Point | null) | null }} shape
   *   `pull`: width of the band around each hole that drags a cart in. Margins start outside it.
   *   fan: the active grille. It costs time to cross, but it is not a wall.
   *   `floorY`: height of the floor under a cart at height `y`, for arenas that are not flat.
   *   banked: follow the terrain through climbs and crests when predicting a drive.
   *   `floorVelocity`: how fast the floor itself moves, for belts.
   */
  constructor({ floor, holes = [], solids = [], fan = null, pull = 0, floorY = () => 0, banked = false,
    floorVelocity = null }) {
    this.floor = floor;
    this.holes = holes;
    this.solids = solids;
    this.fan = fan;
    this.fanPhase = fan ? "pull" : "idle";
    /** @type {Solid[]} */
    this.obstacles = fan ? [...solids, fan] : solids;
    this.pull = pull;
    this.floorY = floorY;
    this.banked = banked;
    this.floorVelocity = floorVelocity;
    /** @type {Map<number, { points: Point[], legs: number[][] }>} */
    this.routes = new Map();
  }

  /** Meters of floor left before the outer edge. Negative past it. */
  outerFloorLeft(x, z) {
    const { floor } = this;
    if (floor.kind === "square") {
      const straight = floor.half - floor.corner;
      const dx = Math.abs(x) - straight;
      const dz = Math.abs(z) - straight;
      return floor.corner - (dx > 0 && dz > 0 ? Math.sqrt(dx * dx + dz * dz) : Math.max(dx, dz));
    }
    if (floor.kind === "octagon") {
      const ax = Math.abs(x);
      const az = Math.abs(z);
      return floor.half - Math.max(ax, az, (ax + az) * Math.SQRT1_2);
    }
    const gx = x + RIM_GRID_M;
    const gz = z + RIM_GRID_M;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    if (ix < 0 || iz < 0 || ix >= 2 * RIM_GRID_M || iz >= 2 * RIM_GRID_M) return rimLeft(floor.radii, x, z);
    const { left } = floor;
    const at = iz * RIM_GRID_SIDE + ix;
    const near = left[at] + (left[at + 1] - left[at]) * (gx - ix);
    const far = left[at + RIM_GRID_SIDE] + (left[at + RIM_GRID_SIDE + 1] - left[at + RIM_GRID_SIDE]) * (gx - ix);
    return near + (far - near) * (gz - iz);
  }

  /** Meters to the nearest hole. Negative inside one. */
  holeLeft(x, z) {
    let left = Infinity;
    for (const hole of this.holes) left = Math.min(left, distanceTo(hole, x, z));
    return left;
  }

  /** Meters of floor left before the nearest drop, a hole included. Negative past it. */
  floorLeft(x, z) {
    return Math.min(this.outerFloorLeft(x, z), this.holeLeft(x, z));
  }

  /** @param {Disc | Box} shape Distance to one hole or solid. */
  distanceTo(shape, x, z) {
    return distanceTo(shape, x, z);
  }

  /** Meters to the nearest solid at this height. Negative inside one. */
  solidLeft(x, z, y = 0) {
    let left = Infinity;
    for (const solid of this.solids) {
      if (y < (solid.maxY ?? Infinity)) left = Math.min(left, distanceTo(solid, x, z));
    }
    return left;
  }

  inFan(x, z) {
    return this.fan !== null && distanceTo(this.fan, x, z) <= 0;
  }

  /**
   * Where is the nearest drop?
   * @returns {Drop}
   */
  nearestDrop(x, z) {
    const safer = steepest((px, pz) => this.floorLeft(px, pz), x, z);
    return { dist: this.floorLeft(x, z), x: -safer.x, z: -safer.z };
  }

  /** Is the straight way clear? Every hole and solid stays at least `margin` away. */
  pathClear(from, to, margin = 0, y = 0) {
    // Every floor outline is convex, so two safe ends keep the outer edge clear between them.
    if (Math.min(this.outerFloorLeft(from.x, from.z), this.outerFloorLeft(to.x, to.z)) < 0) return false;
    for (const hole of this.holes) if (this.blocks(hole, from, to, margin)) return false;
    for (const solid of this.obstacles) {
      if (y < (solid.maxY ?? Infinity) && this.blocks(solid, from, to, margin)) return false;
    }
    return true;
  }

  /** Meters to keep from a shape for this margin. A hole's danger starts where it pulls. */
  clearance(shape, margin) {
    if (shape === this.fan) return Math.max(margin, FAN_PULL_RADIUS - shape.radius);
    return this.pull && this.holes.includes(shape) ? margin + this.pull : margin;
  }

  /** When an end of the way already lies closer than the margin, the rest may not get closer still. */
  blocks(shape, from, to, margin) {
    const fromRoom = roomAt(shape, from);
    const toRoom = roomAt(shape, to);
    if (toRoom <= 0 && fromRoom > 0) return true;
    const room = Math.min(fromRoom, toRoom);
    return crosses(shape, from.x, from.z, to.x, to.z, Math.min(this.clearance(shape, margin), room - 0.05));
  }

  /**
   * Which corner do I go around? The first turn on the shortest safe way, or `null` when
   * the straight way is clear or no way exists.
   * @returns {Point | null}
   */
  nextCorner(from, to, margin, y = 0) {
    if (this.pathClear(from, to, margin, y)) return null;
    const { points, legs } = this.routeGraph(margin);
    const last = points.map((p) => (this.pathClear(p, to, margin, y) ? Math.hypot(to.x - p.x, to.z - p.z) : Infinity));
    let best = Infinity;
    let pick = null;
    for (const [i, p] of points.entries()) {
      const near = Math.hypot(p.x - from.x, p.z - from.z);
      // Standing on a corner already. Its neighbors carry on from here.
      if (near < ARRIVE_M) continue;
      let onward = Infinity;
      for (let j = 0; j < points.length; j += 1) onward = Math.min(onward, legs[i][j] + last[j]);
      if (near + onward < best && this.pathClear(from, p, margin, y)) {
        best = near + onward;
        pick = p;
      }
    }
    return pick;
  }

  /** Shortest distances between every pair of corners. Built once per margin. */
  routeGraph(margin) {
    let graph = this.routes.get(margin);
    if (graph) return graph;
    const shapes = [...this.holes, ...this.obstacles];
    // Stand a little outside the margin so a corner never blocks its own way.
    const points = shapes.flatMap((shape) => cornersOf(shape, this.clearance(shape, margin) + 0.1))
      .filter((p) => this.outerFloorLeft(p.x, p.z) >= Math.min(margin, 1)
        && shapes.every((shape) => distanceTo(shape, p.x, p.z) >= this.clearance(shape, margin)));
    const legs = points.map((a) => points.map((b) => (this.pathClear(a, b, margin)
      ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity)));
    for (let k = 0; k < points.length; k += 1) {
      for (let i = 0; i < points.length; i += 1) {
        for (let j = 0; j < points.length; j += 1) legs[i][j] = Math.min(legs[i][j], legs[i][k] + legs[k][j]);
      }
    }
    graph = { points, legs };
    this.routes.set(margin, graph);
    return graph;
  }

  /** How soon will I fall at this speed? Seconds, or `Infinity` within the horizon. */
  secondsToDrop(x, z, vx, vz, horizon = 2) {
    const speed = Math.hypot(vx, vz);
    if (speed < 1e-3) return this.floorLeft(x, z) < 0 ? 0 : Infinity;
    let t = 0;
    while (t < horizon) {
      const left = this.floorLeft(x + vx * t, z + vz * t);
      if (left < 0.02) return t;
      t += Math.max(left, 0.02) / speed;
    }
    return Infinity;
  }

  /** A nearby spot that keeps `margin` from every hole and solid, and `edge` from the outer edge. */
  keepInside(x, z, margin, y = 0, edge = margin) {
    const p = { x, z };
    const push = (gap, away) => {
      if (gap <= 0.01) return false;
      p.x += away.x * gap;
      p.z += away.z * gap;
      return true;
    };
    for (let pass = 0; pass < 6; pass += 1) {
      const outer = (px, pz) => this.outerFloorLeft(px, pz);
      let moved = push(edge - outer(p.x, p.z), steepest(outer, p.x, p.z));
      for (const shape of [...this.holes, ...this.obstacles]) {
        if (y >= (/** @type {Solid} */ (shape).maxY ?? Infinity)) continue;
        const room = (px, pz) => distanceTo(shape, px, pz);
        moved = push(this.clearance(shape, margin) - room(p.x, p.z), steepest(room, p.x, p.z)) || moved;
      }
      if (!moved) break;
    }
    return p;
  }
}

/** Unit direction in which a distance grows fastest. */
function steepest(distance, x, z) {
  const step = 0.05;
  const dx = distance(x + step, z) - distance(x - step, z);
  const dz = distance(x, z + step) - distance(x, z - step);
  const length = Math.hypot(dx, dz);
  return length > 1e-6 ? { x: dx / length, z: dz / length } : { x: 1, z: 0 };
}

/** Walks out from the center until the arena says the floor has ended. */
function measureRim(isFloor, angle, limit) {
  let inside = 0;
  let outside = limit;
  for (let i = 0; i < 24; i += 1) {
    const r = (inside + outside) / 2;
    if (isFloor(Math.cos(angle) * r, Math.sin(angle) * r)) inside = r;
    else outside = r;
  }
  return inside;
}

/** Meters of floor left inside an uneven rim. */
function rimLeft(radii, x, z) {
  const turn = (Math.atan2(z, x) / (2 * Math.PI) + 1) * RIM_SAMPLES;
  const at = Math.floor(turn);
  const from = radii[at % RIM_SAMPLES];
  const to = radii[(at + 1) % RIM_SAMPLES];
  const rim = from + (to - from) * (turn - at);
  // Measure square to the rim, not along the radius.
  const slope = ((to - from) * RIM_SAMPLES) / (2 * Math.PI * rim);
  // From deep inside, an uneven rim can be nearer to one side than straight ahead.
  return ((rim - Math.hypot(x, z)) / Math.hypot(1, slope)) * RIM_TRUST;
}

/** An uneven rim, with the answer worked out ahead for every whole meter. Finding the angle is slow. */
function rimFloor(isFloor) {
  const radii = Float64Array.from({ length: RIM_SAMPLES }, (_, i) => (
    measureRim(isFloor, (i * 2 * Math.PI) / RIM_SAMPLES, 80)));
  const left = Float32Array.from({ length: RIM_GRID_SIDE ** 2 }, (_, i) => (
    rimLeft(radii, (i % RIM_GRID_SIDE) - RIM_GRID_M, Math.floor(i / RIM_GRID_SIDE) - RIM_GRID_M)));
  return /** @type {Floor} */ ({ kind: "rim", radii, left });
}

/**
 * Builds the map for a loaded arena.
 * @param {any} hazards The descriptor the arena published, or `null` for Cart Rave.
 * @param {typeof CONFIG.record} record Live record settings. Cart Rave's floor is the record.
 * @param {boolean} fanActive Whether the grille is pulling or launching carts.
 * @returns {ArenaMap}
 */
export function createArenaMap(hazards, record = CONFIG.record, fanActive = false) {
  /** @type {Solid[]} */
  const solids = [];
  for (const ring of hazards?.circularKeepOuts ?? []) {
    // Sundial's center podium is a climb, not a wall.
    if (ring.wall) solids.push({ kind: "disc", x: ring.x, z: ring.z, radius: ring.radius });
  }
  for (const box of hazards?.boxKeepOuts ?? []) {
    solids.push({ kind: "box", x: box.x, z: box.z, hx: box.hx, hz: box.hz, maxY: box.maxY });
  }

  if (hazards?.squareHoles?.length) {
    const holes = hazards.squareHoles.map(({ x, z }) => (
      /** @type {Box} */ ({ kind: "box", x, z, hx: hazards.half, hz: hazards.half })));
    return new ArenaMap({
      floor: { kind: "square", half: hazards.arenaHalf, corner: 0 }, holes, solids, pull: hazards.suctionBand ?? 0,
    });
  }
  if (hazards?.isOctagon) {
    // The arena does not publish the blade on its podium or the bollard inside each corner.
    solids.push({ kind: "disc", x: 0, z: 0, radius: SUNDIAL_BLADE_RADIUS });
    const reach = (hazards.circumRadius ?? hazards.arenaHalf / Math.cos(Math.PI / 8)) * SUNDIAL_BOLLARD_RING;
    for (let i = 0; i < 8; i += 1) {
      const angle = Math.PI / 8 + (i * Math.PI) / 4;
      solids.push({
        kind: "disc", x: Math.cos(angle) * reach, z: Math.sin(angle) * reach,
        radius: SUNDIAL_BOLLARD_RADIUS, maxY: SUNDIAL_BOLLARD_HEIGHT,
      });
    }
    return new ArenaMap({
      floor: { kind: "octagon", half: hazards.arenaHalf }, solids, floorY: hazards.podiumFloorY,
    });
  }
  if (hazards?.isSquareArena) {
    const half = hazards.arenaHalf;
    // A rounded corner cuts the diagonal short by its radius times (√2 − 1).
    const diagonal = hazards.isOnSurface ? measureRim(hazards.isOnSurface, Math.PI / 4, half * 2) : half * Math.SQRT2;
    const corner = Math.max(0, (half * Math.SQRT2 - diagonal) / (Math.SQRT2 - 1));
    const grille = fanActive && hazards.acLaunchers?.find((item) => item.kind === "fan");
    return new ArenaMap({
      floor: { kind: "square", half, corner }, solids,
      fan: grille ? { kind: "disc", x: grille.x, z: grille.z, radius: grille.halfWidth } : null,
      banked: Boolean(hazards.sampleDriveSurface),
      floorY: hazards.sampleFloorY, floorVelocity: hazards.floorVelocity,
    });
  }
  if (hazards?.isOnSurface) {
    return new ArenaMap({ floor: rimFloor(hazards.isOnSurface), solids, floorY: hazards.sampleFloorY });
  }
  /** @type {Disc[]} */
  const holes = !hazards && record.centerHole?.enabled !== false
    ? [{ kind: "disc", x: 0, z: 0, radius: record.innerRadius + (record.physics?.holeClearance ?? 0) }] : [];
  // A round floor is a square one that is all corner. Test Drive fills in the hole and squares off the record.
  const half = hazards?.arenaHalf ?? record.radius;
  const corner = hazards || holes.length ? half : 0;
  return new ArenaMap({ floor: { kind: "square", half, corner }, holes, solids });
}

let mapFor;
/** @type {ArenaMap | null} */
let map = null;
/** @type {ArenaMap | null} */
let fanMap = null;

/** The map of the loaded arena. */
export function getArenaMap() {
  if (!map || mapFor !== arenaSource) {
    mapFor = arenaSource;
    const { hazards } = arenaSource;
    map = createArenaMap(hazards);
    // Cache both route graphs. Difficulty changes only when to take the detour.
    fanMap = hazards?.acLaunchers?.some((item) => item.kind === "fan")
      ? createArenaMap(hazards, CONFIG.record, true) : null;
  }
  if (fanMap && Number.isFinite(_stepRoundNowMs)) {
    const start = gameStore.getState().roundStartedAtMs;
    if (start > 0 && _stepRoundNowMs >= start) {
      const elapsed = _stepRoundNowMs - start;
      const phase = getFanPhase(elapsed);
      const difficulty = getActiveAiDifficulty();
      // Hard checks one steering horizon ahead. Easy reacts a little late,
      // but never misses the red warning or keeps detouring after the blast.
      if (phase === "idle") {
        if (difficulty !== "hard" || getFanPhase(elapsed + 850) !== "pull") return map;
      } else if (difficulty === "easy" && phase === "pull" && getFanPhase(elapsed - 400) === "idle") {
        return map;
      }
      fanMap.fanPhase = phase;
      return fanMap;
    }
  }
  return map;
}
