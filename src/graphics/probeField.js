/**
 * Light probes for anything that moves through an arena.
 *
 * A baked grid stores how the bounced light in each part of the arena differs
 * from its centre (scripts/bake-light-probes.mjs). Moving lights are added on
 * the CPU: spotlight pools, cart neon and knockout flashes. Carts, groceries
 * and debris read the grid by position, so nothing has to be tagged or cloned.
 */
import * as THREE from "three";

/** Probe counts along X, Y and Z. */
export const PROBE_COUNT = new THREE.Vector3(12, 5, 12);
/** Four numbers per colour: light per unit of normal X, Y and Z, then flat light. */
export const PROBE_VALUES = 12;

const [NX, NY, NZ] = PROBE_COUNT.toArray();
const CELLS = NX * NY * NZ;
const SLAB = NZ + 2;

/** The same bounds are used when a suspended grid is reactivated.
 * @param {number} half @param {number} neon
 * @returns {{ min: [number, number, number], max: [number, number, number], gain: number, neon: number, pool: number }}
 */
function volume(half, neon, pool = 0, bottom = -0.7, top = 6.3) {
  return { min: [-half, bottom, -half], max: [half, top, half], gain: 1, neon, pool };
}

/**
 * World-space volumes. The lowest layer sits on the deck and stays neutral, so
 * the approved floors keep their light.
 * @type {Record<string, { min: [number, number, number], max: [number, number, number], gain: number, neon: number, pool: number }>}
 */
export const PROBE_VOLUMES = {
  classicRecord: volume(31, 0.5, 1.2),
  backrooms: volume(40, 0.35),
  zanzibar: volume(34, 0.35),
  rooftop: volume(38, 0.5),
  slickrockDivide: volume(37, 0.2, 0, -1, 9),
  lastCheckout: volume(30, 0.2),
};

/** Three's renderers read this as a light probe grid. */
export class ArenaProbeLight extends THREE.Light {
  constructor() {
    super(0xffffff, 1);
    this.name = "arena-light-probes";
    this.isLightProbeGrid = true;
    this.priority = 0;
    this.boundingBox = new THREE.Box3();
    this.resolution = PROBE_COUNT.clone();
    this.texture = new THREE.Data3DTexture(new Uint16Array(NX * NY * SLAB * 3 * 4), NX, NY, SLAB * 3);
    this.texture.type = THREE.HalfFloatType;
    this.texture.format = THREE.RGBAFormat;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
    super.dispose();
  }
}

/** @typedef {{ x: number, y: number, z: number, r: number, g: number, b: number, radius: number }} Emitter */

/**
 * The first layer and the outer ring stay neutral. Light fades in between.
 * @param {number} x @param {number} y @param {number} z
 */
function blend(x, y, z) {
  if (y === 0) return 0;
  return x === 0 || z === 0 || x === NX - 1 || z === NZ - 1 ? 0 : 1;
}

export class ProbeField {
  /**
   * @param {{ min: number[], max: number[], gain: number }} volume
   * @param {Float32Array | null} baked Incoming light for each probe, X first, then Y, then Z.
   */
  constructor(volume, baked) {
    this.light = new ArenaProbeLight();
    this.light.boundingBox.min.fromArray(volume.min);
    this.light.boundingBox.max.fromArray(volume.max);
    this.min = volume.min;
    this.step = volume.max.map((v, i) => (v - volume.min[i]) / PROBE_COUNT.getComponent(i));
    this.base = new Float32Array(CELLS * PROBE_VALUES);
    this.live = new Float32Array(CELLS * PROBE_VALUES);
    this.lit = new Uint8Array(CELLS);
    if (baked) this.setBaked(baked, volume.gain);
  }

  /** @param {Float32Array} baked @param {number} gain */
  setBaked(baked, gain) {
    if (baked.length !== this.base.length) throw new Error("Light probe file has the wrong size");
    // The arena's normal fill light already describes its centre.
    const centre = new Float32Array(PROBE_VALUES);
    for (const z of [NZ / 2 - 1, NZ / 2]) for (const x of [NX / 2 - 1, NX / 2]) {
      const cell = x + NX * (2 + NY * z);
      for (let i = 0; i < PROBE_VALUES; i += 1) centre[i] += baked[cell * PROBE_VALUES + i] / 4;
    }
    for (let z = 0; z < NZ; z += 1) for (let y = 0; y < NY; y += 1) for (let x = 0; x < NX; x += 1) {
      const cell = x + NX * (y + NY * z);
      const amount = blend(x, y, z) * gain;
      for (let i = 0; i < PROBE_VALUES; i += 1) {
        this.base[cell * PROBE_VALUES + i] = (baked[cell * PROBE_VALUES + i] - centre[i]) * amount;
      }
      this.write(cell);
    }
    this.light.texture.needsUpdate = true;
  }

  /** Packs one probe into the texture, repeating the end slices as padding. @param {number} cell */
  write(cell) {
    const z = Math.floor(cell / (NX * NY));
    const row = cell % (NX * NY);
    const { data } = this.light.texture.image;
    for (let colour = 0; colour < 3; colour += 1) {
      for (const slice of z === 0 ? [0, 1] : z === NZ - 1 ? [NZ, NZ + 1] : [z + 1]) {
        const at = (row + NX * NY * (slice + SLAB * colour)) * 4;
        for (let i = 0; i < 4; i += 1) {
          const k = cell * PROBE_VALUES + colour * 4 + i;
          data[at + i] = THREE.DataUtils.toHalfFloat(this.base[k] + this.live[k]);
        }
      }
    }
  }

  /**
   * Replaces last frame's moving light. Only touched probes are rewritten.
   * @param {Emitter[]} emitters
   */
  setMovingLights(emitters) {
    const { min, step, live, lit } = this;
    let changed = false;
    for (let cell = 0; cell < CELLS; cell += 1) {
      if (!lit[cell]) continue;
      live.fill(0, cell * PROBE_VALUES, (cell + 1) * PROBE_VALUES);
      lit[cell] = 2;
      changed = true;
    }
    for (const e of emitters) {
      const at = [e.x, e.y, e.z], low = [0, 0, 0], high = [0, 0, 0];
      for (let i = 0; i < 3; i += 1) {
        low[i] = Math.max(0, Math.ceil((at[i] - e.radius - min[i]) / step[i] - 0.5));
        high[i] = Math.min(PROBE_COUNT.getComponent(i) - 1, Math.floor((at[i] + e.radius - min[i]) / step[i] - 0.5));
      }
      for (let z = low[2]; z <= high[2]; z += 1) for (let y = Math.max(1, low[1]); y <= high[1]; y += 1) {
        for (let x = low[0]; x <= high[0]; x += 1) {
          const dx = e.x - (min[0] + (x + 0.5) * step[0]);
          const dy = e.y - (min[1] + (y + 0.5) * step[1]);
          const dz = e.z - (min[2] + (z + 0.5) * step[2]);
          const d = Math.hypot(dx, dy, dz);
          if (d >= e.radius) continue;
          const reach = 1 - (d / e.radius) ** 2;
          // Half arrives from every side, half from the light's own direction.
          const flat = reach * reach * 0.5, side = flat / Math.max(d, 1);
          const cell = x + NX * (y + NY * z);
          const k = cell * PROBE_VALUES;
          [e.r, e.g, e.b].forEach((power, colour) => {
            live[k + colour * 4] += power * side * dx;
            live[k + colour * 4 + 1] += power * side * dy;
            live[k + colour * 4 + 2] += power * side * dz;
            live[k + colour * 4 + 3] += power * flat;
          });
          lit[cell] = 1;
          changed = true;
        }
      }
    }
    if (!changed) return;
    for (let cell = 0; cell < CELLS; cell += 1) {
      if (!lit[cell]) continue;
      this.write(cell);
      if (lit[cell] === 2) lit[cell] = 0;
    }
    this.light.texture.needsUpdate = true;
  }
}
