import { arenaShadows } from "./arenaShadows.js";
import * as THREE from "three";
import { dressCanyon } from "./slickrockArt.js";
import { createSlickrockCacti } from "./slickrockCacti.js";
import { SLICKROCK_FOG_COLOR, SLICKROCK_FOG_DENSITY, SLICKROCK_SUN_DIR } from "./slickrockPreview.js";
import { createContactShadowBuilder } from "../contactShadows.js";
import { RAPIER } from "../physics/rapierInstance.js";

export { SLICKROCK_SUN_DIR } from "./slickrockPreview.js";

export const SLICKROCK_BASIN_Y = -140; // ~460 ft below arena rim (0 m)
export const SLICKROCK_FALL_Y = -60.96; // 200 ft below arena floor

const ARENA_RX = 33;
const ARENA_RZ = 29;
const SHOULDER_PEAK_Y = 3.2;
const CONTOUR_INNER = 0.34;
const CONTOUR_EASE = 0.2;
const SLICKROCK_ROUTE_END_Z = 650;

/**
 * Closed-form height & membership on the approved Red Rock Rim cap surface.
 * Matches buildSlickrockCap() exactly without per-frame raycasts.
 *
 * @param {number} x
 * @param {number} z
 * @returns {{ y: number, onCap: boolean, fraction: number, angle: number }}
 */
export function sampleSlickrockCapSurface(x, z) {
  if (Math.abs(x) < 1e-6 && Math.abs(z) < 1e-6) {
    return { y: 0, onCap: true, fraction: 0, angle: 0 };
  }
  const angle = Math.atan2(z / ARENA_RZ, x / ARENA_RX);
  const width = 1 + 0.035 * Math.cos(4 * angle + 0.35) + 0.024 * Math.sin(3 * angle);
  const fraction = Math.hypot(x / ARENA_RX, z / ARENA_RZ) / width;
  const onCap = fraction <= 1.005;
  if (fraction <= CONTOUR_INNER) {
    return { y: 0, onCap, fraction, angle };
  }
  const t = Math.min(1, (fraction - CONTOUR_INNER) / (1 - CONTOUR_INNER));
  const toe = Math.min(t, CONTOUR_EASE);
  const crest = Math.max(0, t - (1 - CONTOUR_EASE));
  const rise = (toe * toe) / (2 * CONTOUR_EASE) + Math.max(0, t - CONTOUR_EASE) - (crest * crest) / (2 * CONTOUR_EASE);
  const shoulderHeight = (SHOULDER_PEAK_Y * rise) / (1 - CONTOUR_EASE);
  const y = shoulderHeight * (Math.cos(angle) ** 4);
  return { y, onCap, fraction, angle };
}

/**
 * Winding centerline of the canyon river East of Red Rock Rim (meters).
 * @param {number} z
 * @returns {number}
 */
export function slickrockRiverX(z) {
  return 88 + 22 * Math.sin(z / 62) + 8 * Math.cos(z / 31) + 2.5 * Math.sin(z / 19);
}

/**
 * Winding centerline of the narrow two-lane canyon river road along the East bank.
 * @param {number} z
 * @returns {number}
 */
export function slickrockRoadX(z) {
  return slickrockRiverX(z) + 17 + 3.5 * Math.sin(z / 44);
}

// Concentric contours share vertices. The two lateral shoulders rise
// gradually outside the central fighting surface and level out at the lip.
export function buildSlickrockCap() {
  const positions = [0, 0, 0];
  const indices = [];
  const rim = [];
  const count = 48;
  const contours = [0.34, 0.39, 0.44, 0.50, 0.60, 0.70, 0.80, 0.86, 0.90, 0.95, 1];
  for (const [band, fraction] of contours.entries()) {
    const t = (fraction - contours[0]) / (1 - contours[0]);
    // Ease into and out of a steady grade across the middle of the climb.
    const ease = 0.2;
    const toe = Math.min(t, ease);
    const crest = Math.max(0, t - (1 - ease));
    const rise = toe * toe / (2 * ease) + Math.max(0, t - ease) - crest * crest / (2 * ease);
    const shoulderHeight = 3.2 * rise / (1 - ease);
    for (let i = 0; i < count; i++) {
      const angle = (i + 0.5) * Math.PI * 2 / count;
      const width = 1 + 0.035 * Math.cos(4 * angle + 0.35) + 0.024 * Math.sin(3 * angle);
      const x = 33 * width * Math.cos(angle) * fraction;
      const z = 29 * width * Math.sin(angle) * fraction;
      const y = shoulderHeight * Math.cos(angle) ** 4;
      positions.push(x, y, z);
      const a = 1 + band * count + i;
      const b = 1 + band * count + (i + 1) % count;
      if (band === 0) indices.push(0, b, a);
      else indices.push(a - count, b, a, a - count, b - count, b);
      if (fraction === 1) rim.push(new THREE.Vector3(x, y, z));
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), rim };
}

/**
 * Builds the 6-tier stratified sandstone butte cliff beneath the exact rim polyline
 * (144 angular segments: 3 subdivisions per rim edge so row 0 locks flush to the
 * collider edge without overhanging). Returns exact ledge sample points for junipers
 * and talus boulders.
 *
 * @param {THREE.Vector3[]} rim
 */
function buildButteCliff(rim) {
  const subdiv = 3;
  const ringLen = rim.length * subdiv;
  /** @type {Array<{ depth: number, scale: number, hex: number, shelfAmp?: number, lowerShelfAmp?: number, fluteAmp: number }>} */
  const tiers = [
    { depth: 0.0, scale: 1.0, hex: 0xe6bf98, fluteAmp: 0 },
    { depth: 0.65, scale: 0.992, hex: 0xd89f74, fluteAmp: 0.004 },
    { depth: 1.75, scale: 0.96, hex: 0x8e4b3a, fluteAmp: 0.012 },
    { depth: 5.8, scale: 0.974, hex: 0xc47752, fluteAmp: 0.022 },
    { depth: 13.8, scale: 0.946, hex: 0xaa573e, fluteAmp: 0.028 },
    { depth: 22.8, scale: 0.922, hex: 0x964835, fluteAmp: 0.026 },
    { depth: 25.0, scale: 1.038, hex: 0xd69b6f, shelfAmp: 0.075, fluteAmp: 0.02 },
    { depth: 27.6, scale: 1.048, hex: 0xbe7751, shelfAmp: 0.075, fluteAmp: 0.022 },
    { depth: 31.0, scale: 0.935, hex: 0x844337, fluteAmp: 0.024 },
    { depth: 43.5, scale: 0.916, hex: 0xa9583e, fluteAmp: 0.03 },
    { depth: 56.0, scale: 0.896, hex: 0x924a37, fluteAmp: 0.028 },
    { depth: 59.6, scale: 1.032, hex: 0xd49569, lowerShelfAmp: 0.07, fluteAmp: 0.022 },
    { depth: 63.6, scale: 1.052, hex: 0xb76f4b, lowerShelfAmp: 0.07, fluteAmp: 0.024 },
    { depth: 68.5, scale: 0.99, hex: 0x8c4b3d, fluteAmp: 0.026 },
    { depth: 86.0, scale: 1.18, hex: 0xa8644a, fluteAmp: 0.036 },
    { depth: 108.0, scale: 1.38, hex: 0xb67253, fluteAmp: 0.044 },
    { depth: 128.0, scale: 1.56, hex: 0xc07e5b, fluteAmp: 0.048 },
    { depth: 143.5, scale: 1.74, hex: 0xc48863, fluteAmp: 0.05 },
  ];

  const xyz = [];
  const rgb = [];
  const uvs = [];
  const indices = [];
  const upperLedgeSpots = [];
  const lowerLedgeSpots = [];
  const color = new THREE.Color();

  for (let row = 0; row < tiers.length; row++) {
    const tier = tiers[row];
    for (let i = 0; i < rim.length; i++) {
      const a = rim[i];
      const b = rim[(i + 1) % rim.length];
      for (let s = 0; s < subdiv; s++) {
        const f = s / subdiv;
        const bx = a.x + (b.x - a.x) * f;
        const by = a.y + (b.y - a.y) * f;
        const bz = a.z + (b.z - a.z) * f;
        const angle = Math.atan2(bz / ARENA_RZ, bx / ARENA_RX);

        // Faceted vertical rock columns & joint flutes (stronger below rim overhang).
        const ridgeA = Math.abs(Math.sin(angle * 7 + 0.45)) - 0.5;
        const ridgeB = Math.abs(Math.cos(angle * 13 - 0.85)) - 0.5;
        const ridgeC = Math.sin(angle * 23 + tier.depth * 0.035);
        const flute = (ridgeA * 0.65 + ridgeB * 0.45 + ridgeC * 0.25) * tier.fluteAmp;

        // Asymmetric natural ledges rather than a uniform gear ring.
        const upperShelf = tier.shelfAmp
          ? tier.shelfAmp * Math.max(0, 0.55 + 0.45 * Math.cos(angle * 2 - 0.55) + 0.25 * Math.sin(angle * 3 + 1.1))
          : 0;
        const lowerShelf = tier.lowerShelfAmp
          ? tier.lowerShelfAmp * Math.max(0, 0.5 + 0.5 * Math.sin(angle * 2 + 0.35) + 0.22 * Math.cos(angle * 5 - 0.4))
          : 0;

        const rScale = tier.scale + flute + upperShelf + lowerShelf;
        const px = bx * rScale;
        const py = by - tier.depth + (row > 1 ? 0.35 * Math.sin(angle * 9 + row * 0.7) : 0);
        const pz = bz * rScale;
        xyz.push(px, py, pz);

        const shade = 0.94 + 0.08 * Math.sin(angle * 19 + row * 0.5) - (row === 2 ? 0.09 : 0);
        color.setHex(tier.hex).multiplyScalar(shade);
        rgb.push(color.r, color.g, color.b);
        uvs.push((i + f) / rim.length * 10, tier.depth * 0.06);

        if (row === 6 && upperShelf > 0.032) {
          upperLedgeSpots.push({ x: px * 0.96, y: py + 0.05, z: pz * 0.96, angle });
        }
        if (row === 11 && lowerShelf > 0.025) {
          lowerLedgeSpots.push({ x: px * 0.96, y: py + 0.05, z: pz * 0.96, angle });
        }

        if (row > 0) {
          const idx = row * ringLen + i * subdiv + s;
          const next = row * ringLen + ((i * subdiv + s + 1) % ringLen);
          indices.push(idx - ringLen, next - ringLen, idx, next - ringLen, next, idx);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, upperLedgeSpots, lowerLedgeSpots };
}

// Render a continuous rock skin over the coarse collision mesh. The first row
// sits on the exact cap edge and inherits its color and lighting normals.
function buildButteSkin(cliff, cap, rimCount, capColor) {
  const { lerp, smoothstep } = THREE.MathUtils;
  const ringSize = rimCount * 3;
  const subdivisions = 4;
  const source = cliff.getAttribute("position");
  const sourceColor = cliff.getAttribute("color");
  const sourceUv = cliff.getAttribute("uv");
  const rowCount = (source.count / ringSize - 1) * subdivisions + 1;
  const positions = [];
  const colors = [];
  const uvs = [];
  const lipWeights = [];
  const indices = [];

  for (let row = 0; row < rowCount; row++) {
    const sourceRow = Math.floor(row / subdivisions);
    const f = (row % subdivisions) / subdivisions;
    const colorBlend = smoothstep(f, 0, 1);
    for (let i = 0; i < ringSize; i++) {
      const a = sourceRow * ringSize + i;
      const b = Math.min(a + ringSize, source.count - ringSize + i);
      const x = lerp(source.getX(a), source.getX(b), f);
      const y = lerp(source.getY(a), source.getY(b), f);
      const z = lerp(source.getZ(a), source.getZ(b), f);
      const depth = source.getY(i) - y;
      // Interpolate the three columns between cap samples. Keep the
      // half-step origin so each joint follows its shelf below the lip.
      const angle = (i / 3 + 0.5) * Math.PI * 2 / rimCount;
      const radius = Math.hypot(x, z);
      const shoulder = smoothstep(depth, 0.5, 4.5) * (1 - smoothstep(depth, 18, 25));
      const flutes = 0.52 * Math.cos(19 * angle + 0.7 * Math.sin(depth * 0.15))
        + 0.26 * Math.sin(33 * angle - depth * 0.11) + 0.13 * Math.sin(9 * angle + depth * 0.19);
      const talus = smoothstep(depth, 101, 145) ** 2;
      // Meso relief: ledges and alcoves at 3-8 m, so the tower face is a stack of eroded rock
      // rather than a smooth shell carrying only 0.4 m flutes. Fades in below the lip (the
      // first ring stays welded to the cap rim, which the rim-weld test pins) and out again
      // before the talus fan takes over.
      const meso = smoothstep(depth, 1.2, 4.0) * (1 - smoothstep(depth, 34, 62));
      const mesoOffset = meso * (0.42 * (0.62 * Math.sin(11 * angle + depth * 0.42)
        + 0.34 * Math.cos(23 * angle - depth * 0.27))
        + 0.55 * Math.sin(5 * angle + 0.8) * Math.cos(depth * 0.19));
      // Erosion cuts through each shelf at different columns. Carry the
      // joints through the adjacent beds so the ledge breaks follow the rock.
      const bent = angle + 0.13 * Math.sin(angle * 3 + 0.5) + 0.043 * Math.sin(angle * 7 - 0.8);
      const upperCut = smoothstep(Math.sin(bent * 4 - 0.6) + 0.38 * Math.sin(angle * 7 + 1.2), -0.16, 0.83);
      const lowerCut = smoothstep(Math.sin(bent * 3 + 1.65) + 0.41 * Math.sin(angle * 8 - 0.4), -0.10, 0.80);
      const upperLedge = smoothstep(depth, 21, 24.7) * (1 - smoothstep(depth, 27.1, 31));
      const lowerLedge = smoothstep(depth, 55, 59.0) * (1 - smoothstep(depth, 64, 70));
      const ledgeCut = upperCut * upperLedge + lowerCut * lowerLedge;
      const joint = smoothstep(Math.cos(bent * 8 + 0.42 * Math.sin(depth * 0.115)), 0.61, 0.99);
      const jointDepth = joint * smoothstep(depth, 6, 14) * (1 - smoothstep(depth, 77, 100));
      const belowFall = 1 - smoothstep(y, SLICKROCK_FALL_Y - 9, SLICKROCK_FALL_Y);
      const shelfRecess = ledgeCut * lerp(1.23, 2.7, belowFall);
      const oldRelief = shoulder * flutes + mesoOffset + talus * (8 + 1.5 * Math.sin(7 * angle));
      // Keep the new surface inside the existing impact envelope. Below
      // the KO plane the visual shelf has room to erode farther inward.
      const availableRock = Math.max(0, oldRelief + 1.38 + 2.2 * lowerLedge * belowFall);
      // Follow the joints down into the scree below the fall plane. Leave the
      // collision shell and both landing shelves at their original radii.
      const gully = joint * smoothstep(depth, 72, 92) * (1 - smoothstep(depth, 114, 138));
      const cleft = smoothstep(Math.cos(17 * angle + 0.3 * Math.sin(depth * 0.21)), .53, .98)
        * smoothstep(depth, 2, 9) * (1 - smoothstep(depth, 60, 92));
      const recess = Math.min(shelfRecess + .94 * jointDepth + .62 * cleft, availableRock) + 3.6 * gully;
      const offset = THREE.MathUtils.clamp(oldRelief - recess, -1.38 - 4 * belowFall, 1.38 + 9 * belowFall);
      const scale = 1 + offset / radius;
      positions.push(x * scale, y - 2.5 * talus, z * scale);

      const lip = 1 - smoothstep(depth, 0, 4.5);
      // Weld the seam in cap color for the first ~0.4 m only, then drop into an eroded
      // undercut shadow band. The lip steps back ~0.25 m over it, so the dark band is
      // what separates drivable pan from empty air once the wall is seen edge-on.
      const contact = 1 - smoothstep(depth, 0, 0.4);
      const undercut = smoothstep(depth, 0.4, 1.3) * (1 - smoothstep(depth, 2.6, 5.2));
      const topR = lerp(sourceColor.getX(a), sourceColor.getX(b), colorBlend);
      const topG = lerp(sourceColor.getY(a), sourceColor.getY(b), colorBlend);
      const topB = lerp(sourceColor.getZ(a), sourceColor.getZ(b), colorBlend);
      // Dark runoff under the broken cap, bleached sandstone at the noses.
      const nose = (upperLedge + lowerLedge) * (1 - ledgeCut);
      const erosionShade = (1 + .24 * nose - .5 * ledgeCut) * (1 - .39 * jointDepth - .27 * cleft - .3 * gully);
      colors.push(
        lerp(topR, capColor.r, contact) * (1 - 0.5 * undercut) * erosionShade,
        lerp(topG, capColor.g, contact) * (1 - 0.47 * undercut) * erosionShade,
        lerp(topB, capColor.b, contact) * (1 - 0.4 * undercut) * erosionShade,
      );
      lipWeights.push(lip);
      uvs.push(sourceUv.getX(a), lerp(sourceUv.getY(a), sourceUv.getY(b), f));
      if (row > 0) {
        const here = row * ringSize + i;
        const next = row * ringSize + (i + 1) % ringSize;
        indices.push(here - ringSize, next - ringSize, here, next - ringSize, next, here);
      }
    }
  }

  const skin = new THREE.BufferGeometry();
  skin.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  skin.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  skin.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  skin.setAttribute("towerLip", new THREE.Float32BufferAttribute(lipWeights, 1));
  skin.setIndex(indices);
  skin.computeVertexNormals();

  const capNormals = cap.getAttribute("normal");
  const normals = skin.getAttribute("normal");
  const start = capNormals.count - rimCount;
  const rimNormal = new THREE.Vector3();
  const nextNormal = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let i = 0; i < normals.count; i++) {
    if (lipWeights[i] === 0) continue;
    const column = i % ringSize;
    const rimIndex = Math.floor(column / 3);
    rimNormal.fromBufferAttribute(capNormals, start + rimIndex);
    nextNormal.fromBufferAttribute(capNormals, start + (rimIndex + 1) % rimCount);
    rimNormal.lerp(nextNormal, (column % 3) / 3).normalize();
    normal.fromBufferAttribute(normals, i).lerp(rimNormal, lipWeights[i]).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return skin;
}

/**
 * Builds the sculpted canyon floor (depressed river channel, alluvial gravel bars,
 * SE wash trench, and gentle badland benches out to 490 m) plus the continuous river ribbon.
 */
function slickrockRiverHalfWidth(z) {
  return 7.25 + 1.24 * Math.sin(z * 0.037) + .58 * Math.cos(z * .168) + .36 * Math.sin(z * .32);
}

function basinHeight(x, z, channel, roadPad, beyondBank) {
  const plain = 1.15 * Math.sin(x * 0.027 + z * 0.016) * Math.cos(z * 0.033 - x * 0.014);
  const badlands = 5 * THREE.MathUtils.smoothstep(Math.hypot(x, z), 150, 440)
    * (0.35 + 0.65 * Math.sin(z * 0.02 + x * 0.013) ** 2);
  return THREE.MathUtils.lerp(SLICKROCK_BASIN_Y - 2.8 * channel + (plain + badlands) * beyondBank,
    SLICKROCK_BASIN_Y + 0.30, roadPad);
}

function sampleBasinHeight(x, z) {
  const distRiver = Math.abs(x - slickrockRiverX(z));
  const distRoad = Math.abs(x - slickrockRoadX(z));
  const halfWidth = slickrockRiverHalfWidth(z);
  const channel = 1 - THREE.MathUtils.smoothstep(distRiver, halfWidth - 1, halfWidth + 2);
  const roadPad = 1 - THREE.MathUtils.smoothstep(distRoad, 3, 7);
  return basinHeight(x, z, channel, roadPad, THREE.MathUtils.smoothstep(distRiver, 8, 37));
}

function buildCanyonBasinAndRiver() {
  const xyz = [];
  const rgb = [];
  const uvs = [];
  const idx = [];
  const color = new THREE.Color();
  const sand = new THREE.Color(0xc48962);
  const cobble = new THREE.Color(0x71604d);
  const drift = new THREE.Color(0xeebb85);
  const roadShoulder = new THREE.Color(0xb6a38a);

  // Place terrain samples relative to the meander, so the narrow channel and
  // road embankment retain their shape even near the edge of the basin.
  const offsets = [
    -660, -570, -490, -420, -355, -300, -252, -212, -176, -144,
    -116, -92, -72, -54, -40, -30, -23, -17, -13, -10, -8, -6, -3, 0,
    3, 6, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27,
    32, 40, 54, 72, 92, 116, 144, 176, 212, 252, 300, 355, 420, 490, 570,
  ];
  const steps = 264;
  for (let row = 0; row <= steps; row++) {
    const z = THREE.MathUtils.lerp(-660, 660, row / steps);
    const riverCenter = slickrockRiverX(z);
    const roadOffset = slickrockRoadX(z) - riverCenter;
    const waterHalfWidth = slickrockRiverHalfWidth(z);
    for (const [col, offset] of offsets.entries()) {
      const x = riverCenter + offset;
      const distRiver = Math.abs(offset);
      const distRoad = Math.abs(offset - roadOffset);
      const channel = 1 - THREE.MathUtils.smoothstep(distRiver, waterHalfWidth - 1, waterHalfWidth + 2);
      const roadPad = 1 - THREE.MathUtils.smoothstep(distRoad, 3, 7);
      const beyondBank = THREE.MathUtils.smoothstep(distRiver, 8, 37);
      const y = basinHeight(x, z, channel, roadPad, beyondBank);
      xyz.push(x, y, z);
      const barWidth = 4 + 2.5 * Math.sin(z * 0.049) * Math.sign(offset);
      const gravel = Math.exp(-(((distRiver - waterHalfWidth - 2) / barWidth) ** 2));
      const wash = Math.sin(x * 0.15 + z * 0.053 + 1.3 * Math.cos(z * 0.08));
      const pointBar = Math.max(0, Math.sign(offset) * Math.sin(z * .073 + 1.2));
      color.copy(sand).lerp(cobble, 0.57 * channel + 0.39 * gravel)
        .lerp(drift, gravel * pointBar)
        .lerp(roadShoulder, roadPad * 0.76)
        .multiplyScalar(0.96 + 0.08 * Math.sin(x * 0.04 + z * 0.075) + 0.10 * wash * beyondBank);
      rgb.push(color.r, color.g, color.b);
      uvs.push(x * 0.02, z * 0.02);
      if (row > 0 && col > 0) {
        const here = row * offsets.length + col;
        const previous = here - offsets.length;
        idx.push(previous - 1, here - 1, previous, previous, here - 1, here);
      }
    }
  }
  const basinGeo = new THREE.BufferGeometry();
  basinGeo.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  basinGeo.setAttribute("color", new THREE.Float32BufferAttribute(rgb, 3));
  basinGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  basinGeo.setIndex(idx);
  basinGeo.computeVertexNormals();

  // River water surface nestled cleanly inside the depressed river channel.
  const banks = [];
  const waterUvs = [];
  const channel = [];
  const waterY = SLICKROCK_BASIN_Y - 1.35;
  const waterSteps = 260;
  for (let i = 0; i <= waterSteps; i++) {
    const z = THREE.MathUtils.lerp(-SLICKROCK_ROUTE_END_Z, SLICKROCK_ROUTE_END_Z, i / waterSteps);
    const x = slickrockRiverX(z);
    // Carry the water under both sloping banks. The channel reaches the
    // waterline between samples, just outside its nominal half width.
    const halfW = slickrockRiverHalfWidth(z) + 1.45;
    banks.push(x - halfW, waterY, z, x + halfW, waterY, z);
    waterUvs.push(0, i * 0.35, 1, i * 0.35);
    const k = i * 2;
    if (i > 0) channel.push(k - 2, k, k - 1, k - 1, k, k + 1);
  }
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute("position", new THREE.Float32BufferAttribute(banks, 3));
  waterGeo.setAttribute("uv", new THREE.Float32BufferAttribute(waterUvs, 2));
  waterGeo.setIndex(channel);
  waterGeo.computeVertexNormals();

  return { basinGeo, waterGeo, waterY };
}

/** Session-owned equirectangular probe. Three generates and caches the PMREM per renderer. */
let desertEnvironment;
function getDesertEnvironment() {
  if (desertEnvironment) return desertEnvironment;
  const width = 128;
  const height = 64;
  const pixels = new Uint8Array(width * height * 4);
  const horizon = new THREE.Color().setRGB(0.49, 0.60, 0.70);
  const zenith = new THREE.Color().setRGB(0.048, 0.17, 0.52);
  const sandstone = new THREE.Color().setRGB(0.36, 0.19, 0.11);
  const sunColor = new THREE.Color().setRGB(1.0, 0.85, 0.62);
  const color = new THREE.Color();
  const direction = new THREE.Vector3();
  for (let y = 0; y < height; y++) {
    const latitude = ((y + 0.5) / height - 0.5) * Math.PI;
    for (let x = 0; x < width; x++) {
      const azimuth = ((x + 0.5) / width - 0.5) * Math.PI * 2;
      direction.set(Math.cos(latitude) * Math.cos(azimuth), Math.sin(latitude), Math.cos(latitude) * Math.sin(azimuth));
      color.copy(horizon).lerp(
        direction.y >= 0 ? zenith : sandstone,
        THREE.MathUtils.smoothstep(Math.abs(direction.y), 0, direction.y >= 0 ? 0.75 : 0.65),
      );
      color.lerp(sunColor, Math.pow(Math.max(0, direction.dot(SLICKROCK_SUN_DIR)), 28) * 0.82);
      const i = (y * width + x) * 4;
      pixels[i] = Math.round(color.r * 255);
      pixels[i + 1] = Math.round(color.g * 255);
      pixels[i + 2] = Math.round(color.b * 255);
      pixels[i + 3] = 255;
    }
  }
  desertEnvironment = new THREE.DataTexture(pixels, width, height);
  desertEnvironment.mapping = THREE.EquirectangularReflectionMapping;
  desertEnvironment.minFilter = desertEnvironment.magFilter = THREE.LinearFilter;
  desertEnvironment.needsUpdate = true;
  return desertEnvironment;
}

/** @param {{renderer?: THREE.WebGLRenderer, getCarts?: () => any[], menuPreview?: boolean, detailedDeck?: boolean, onCactusImpact?: (index: number, intensity: number, cart: any) => void}} [options] */
export function initSlickrockDivide(scene, world, config, options = {}) {
  const shadowSurface = {
    isOnSurface: (x, z) => sampleSlickrockCapSurface(x, z).onCap,
    sampleFloorY: (x, z) => sampleSlickrockCapSurface(x, z).y,
  };
  const buildShadows = createContactShadowBuilder(shadowSurface);
  const { onCactusImpact } = options;
  const root = new THREE.Group();
  root.name = "Red Rock Rim";
  const ownedGeometries = [];
  const ownedMaterials = [];
  const ownedTextures = [];

  const { positions, indices, rim } = buildSlickrockCap();
  const capUvs = new Float32Array((positions.length / 3) * 2);
  for (let i = 0; i < positions.length; i += 3) {
    const k = (i / 3) * 2;
    capUvs[k] = positions[i] * 0.045;
    capUvs[k + 1] = positions[i + 2] * 0.045;
  }

  const surface = new THREE.BufferGeometry();
  surface.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  surface.setAttribute("uv", new THREE.BufferAttribute(capUvs, 2));
  surface.setIndex(new THREE.BufferAttribute(indices, 1));
  surface.computeVertexNormals();
  ownedGeometries.push(surface);

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xe6b58f,
    roughness: 0.88,
    metalness: 0.03,
  });
  ownedMaterials.push(floorMat);
  const floor = new THREE.Mesh(surface, floorMat);
  floor.name = "slickrock-arena-cap";
  floor.castShadow = true;
  floor.receiveShadow = true;
  root.add(floor);

  // Keep the drivable rim and the coarse cliff used by Rapier.
  const cliffData = buildButteCliff(rim);
  const cliffSkin = buildButteSkin(cliffData.geometry, surface, rim.length, floorMat.color);
  ownedGeometries.push(cliffData.geometry, cliffSkin);
  const cliffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.03,
  });
  ownedMaterials.push(cliffMat);
  const butteCliff = new THREE.Mesh(cliffSkin, cliffMat);
  butteCliff.name = "slickrock-butte-cliff";
  butteCliff.castShadow = true;
  butteCliff.receiveShadow = true;
  root.add(butteCliff);

  // Sculpted canyon floor & winding Colorado-style river.
  const { basinGeo, waterGeo, waterY } = buildCanyonBasinAndRiver();
  ownedGeometries.push(basinGeo, waterGeo);
  const basinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.01,
  });
  ownedMaterials.push(basinMat);
  const basin = new THREE.Mesh(basinGeo, basinMat);
  basin.name = "slickrock-canyon-floor";
  root.add(basin);

  const riverMat = new THREE.MeshStandardMaterial({
    color: 0x4e796b,
    roughness: 0.24,
    metalness: 0.08,
  });
  ownedMaterials.push(riverMat);
  const river = new THREE.Mesh(waterGeo, riverMat);
  river.name = "slickrock-river";
  root.add(river);

  const art = dressCanyon(root, {
    detailedDeck: options.detailedDeck,
    sampleSurface: sampleSlickrockCapSurface,
    floor,
    butteCliff,
    basin,
    river,
    rim,
    waterY,
    upperLedgeSpots: cliffData.upperLedgeSpots,
    lowerLedgeSpots: cliffData.lowerLedgeSpots,
    riverX: slickrockRiverX,
    roadX: slickrockRoadX,
    sampleBasinHeight,
    routeEndZ: SLICKROCK_ROUTE_END_Z,
    sunDirection: SLICKROCK_SUN_DIR,
  });

  // Bright Moab high-desert daylight rig: strong warm sun sculpting shoulders & rims,
  // deep cool shadow fill below the canyon walls, and subtle sky rim for neon carts (Rule 5).
  const sunKey = new THREE.DirectionalLight(0xffdda0, 2.7468);
  sunKey.name = "slickrock-sun";
  sunKey.position.copy(SLICKROCK_SUN_DIR).multiplyScalar(93);
  const shadows = arenaShadows("slickrockDivide", sunKey, options);
  shadows.addSurface(floor);
  const canyonHemi = new THREE.HemisphereLight(0x9cd3ff, 0xba6c47, 0.91);
  const skyRimFill = new THREE.DirectionalLight(0x79cefc, 0.4884);
  skyRimFill.position.set(52, 22, -40);
  skyRimFill.target.position.set(0, 1.2, 0);
  const desertBounce = new THREE.AmbientLight(0x873d2e, 0.2448);
  root.add(sunKey, canyonHemi, skyRimFill, skyRimFill.target, desertBounce);

  // Give the cliff its own contact surface, separate from grounded cap contacts.
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const collider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      positions,
      indices,
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED,
    )
      .setFriction(config.record.friction)
      .setRestitution(0.03)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min),
    body,
  );

  const cliffGeometry = cliffData.geometry;
  const cliffBandIndexCount = rim.length * 3 * 6;
  const cliffCollider = world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      cliffGeometry.getAttribute("position").array,
      new Uint32Array(cliffGeometry.index.array.slice(cliffBandIndexCount)),
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.ORIENTED,
    )
      .setFriction(0.08)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitution(0.82)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max),
    body,
  );
  const cacti = createSlickrockCacti(world, body, sampleSlickrockCapSurface, onCactusImpact, options.detailedDeck);
  root.add(cacti.mesh);
  ownedGeometries.push(cacti.mesh.geometry);
  ownedMaterials.push(cacti.mesh.material);
  ownedTextures.push(...cacti.ownedTextures);

  // Level-prop contact shadows (art-direction: a level-prop affordance, carts keep their flat
  // circle). Slickrock shipped with none, so every cactus, boulder and tree in the arena sat
  // on the pan with no grounding. Placements ride the cacti keep-out circles, which are already
  // the collider footprint; the cluster drops anything off the play surface itself.
  // The blob texture is drawn on a canvas, so this only runs where there is a DOM — the level
  // is otherwise constructible headless (tests build it with a Rapier stub).
  const propShadows = typeof document === "undefined"
    ? { group: new THREE.Group(), ownedGeometries: [], ownedMaterials: [] }
    : buildShadows(
      cacti.keepOuts.map((keepOut) => ({
        x: keepOut.x,
        z: keepOut.z,
        radiusX: keepOut.radius * 0.9,
        radiusZ: keepOut.radius * 0.9,
      })),
    );
  // The cluster seats every blob at CONFIG.contactShadows.floorY, which is 0 for the ring
  // arenas. This pan is a domed cap, so re-seat each blob on the surface under it.
  for (const blob of propShadows.group.children) {
    blob.position.y = shadowSurface.sampleFloorY(blob.position.x, blob.position.z) + 0.015;
  }
  root.add(propShadows.group);
  ownedGeometries.push(...propShadows.ownedGeometries);
  ownedMaterials.push(...propShadows.ownedMaterials);

  function resolveCliffContact(cart) {
    if (!cart?.body || !cart.collider || cart.respawnAtMs != null || cart.isSuddenDeathSpectator) return;
    const p = cart.body.translation();
    if (p.y <= SLICKROCK_FALL_Y || p.y > sampleSlickrockCapSurface(p.x, p.z).y - 1.5) return;

    let touching = false;
    world.contactPair(cart.collider, cliffCollider, (manifold) => {
      // Rapier can clear solver contacts after the step while the cart is
      // still touching a triangle. Ignore cached points across a positive gap.
      for (let i = 0; !touching && i < manifold.numContacts(); i++) {
        if (manifold.contactDist(i) <= 0) touching = true;
      }
    });
    if (!touching) return;

    // The projecting ledges mainly send the cart straight back up. Keep
    // the solver's tumble, but redirect enough of that bounce into open air.
    const radius = Math.hypot(p.x, p.z);
    if (radius < 1) return;
    const outwardX = p.x / radius;
    const outwardZ = p.z / radius;
    const velocity = cart.body.linvel();
    const radialSpeed = velocity.x * outwardX + velocity.z * outwardZ;
    const kick = Math.max(0, 10 - radialSpeed);
    cart.body.setLinvel({
      x: velocity.x + outwardX * kick,
      y: Math.min(velocity.y, -5),
      z: velocity.z + outwardZ * kick,
    }, true);
  }

  const previousSky = scene.background;
  const previousFog = scene.fog;
  const previousEnvironment = scene.environment;
  const previousIntensity = scene.environmentIntensity;
  const previousHole = config.record.centerHole;
  const previousFallDepth = config.fall.yThreshold;
  const previousRing = config.cart.spawnRingRadius;

  config.fall.yThreshold = SLICKROCK_FALL_Y;
  scene.background = new THREE.Color(0x9bc4e2);
  scene.fog = new THREE.FogExp2(SLICKROCK_FOG_COLOR, SLICKROCK_FOG_DENSITY);
  scene.environment = getDesertEnvironment();
  scene.environmentIntensity = 0.44;
  config.record.centerHole = { enabled: false };
  config.cart.spawnRingRadius = 21;
  scene.add(root);

  function applyQualityTier(knobs) {
    art.applyQualityTier?.(knobs);
    shadows.applyQualityTier(knobs);
  }

  return {
    // The game rotates the returned record mesh each frame; keep a detached proxy.
    recordMesh: new THREE.Object3D(),
    recordCollider: collider,
    recordColliderHandles: [collider.handle],
    pitInnerRadius: 0,
    aiHazards: {
      // * SLICKROCK-HAZARDS-1: without this flag `setLevelHazards` classified nothing (it only
      // * recognises the square-hole, octagon and square-arena shapes), so `arenaHalf` was inert:
      // * bots never kept off the rim and nitro never aborted at the lip. 27 m is the inscribed
      // * radius of the 33 x 29 m cap minus a margin, so the circle stays inside the ellipse.
      isRoundArena: true,
      arenaHalf: 27,
      ...shadowSurface,
      sampleDriveSurface: sampleSlickrockCapSurface,
      resolveCliffContact,
      circularKeepOuts: cacti.keepOuts,
      handleEnvironmentContact: cacti.handleContact,
    },
    applyQualityTier,
    update(nowMs, carts) {
      shadows.update();
      art.update(nowMs, carts);
      cacti.update(nowMs);
    },
    dispose() {
      art.dispose();
      scene.remove(root);
      scene.background = previousSky;
      scene.fog = previousFog;
      scene.environment = previousEnvironment;
      scene.environmentIntensity = previousIntensity;
      shadows.dispose();
      config.record.centerHole = previousHole;
      config.cart.spawnRingRadius = previousRing;
      config.fall.yThreshold = previousFallDepth;
      cacti.mesh.dispose();
      for (const geo of new Set(ownedGeometries)) geo.dispose();
      for (const mat of new Set(ownedMaterials)) mat.dispose();
      for (const texture of new Set(ownedTextures)) texture.dispose();
      if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
    },
  };
}
