// patternSeam.test.js — PATTERNS-UI-1: guard the two traps that would silently kill patterns.
//
// 1. TEXCOORD_1 (the clean pattern channel) must SURVIVE the draco compression pipeline.
//    The pattern mask is injected at runtime (src/cartPatterns.js samples three's `uv1`), so no
//    *material* references the channel — which is exactly why `gltf-transform optimize`'s prune
//    pass would strip it and why scripts/compress-rave-gltf.mjs uses discrete passes instead.
//    This test re-checks both GLBs (uncompressed master + shipped draco) on the CartFrame body
//    (`tripo_part_0` → `Mesh_0`) so a future recompression that drops the channel goes hard red.
//
// 2. The pattern id registry must stay coherent. A pattern id missing from `PATTERN_UNLOCKS`
//    silently becomes free (isPatternUnlocked treats a missing def as free), and a label missing
//    from `CART_PATTERNS` renders an empty chip. So `CART_PATTERN_IDS`, `CART_PATTERNS` keys, and
//    `PATTERN_UNLOCKS` keys must agree exactly.
//
// Deliberately NOT asserted: SVG tile / chip scale and the shader mask geometry — the visual pass
// may legitimately tune those numbers without this seam failing.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CART_PATTERN_IDS,
  CART_PATTERNS,
  FOIL_GROOVES,
  FOIL_MOTION,
  FOIL_PATTERN_IDS,
  FOIL_SIGMA,
  getFoilGroove,
  getPatternAccentHexes,
  isFoilPattern,
  isMulticolorPattern,
  sampleFoilLobe,
} from "../../src/carts/cartPatternConfig.js";
import { PATTERN_UNLOCKS, rarityOf } from "../../src/unlockConfig.js";
import { CART_COLORS } from "../../src/config.js";
import {
  FOIL_EMISSIVE_GLSL,
  FOIL_VERTEX_GLSL,
  PATTERN_MASK_LAYOUTS,
  PATTERN_MASK_SIZE,
} from "../../src/carts/cartPatterns.js";

const MASTER_GLB = new URL("../../art/models/cartrave4.glb", import.meta.url);
const DRACO_GLB = new URL("../../public/models/cartrave4-draco.glb", import.meta.url);

/**
 * Extracts the JSON chunk of a glTF Binary (GLB) file.
 * Header: magic(4) + version(4) + totalLength(4). Then chunks of
 * chunkLength(4) + chunkType(4) + data. 0x4E4F534A is "JSON".
 * @param {Buffer} buffer
 * @returns {any} Parsed glTF JSON.
 */
function parseGlbJson(buffer) {
  let offset = 12;
  const length = buffer.readUInt32LE(8);
  while (offset < length) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    if (chunkType === 0x4e4f534a) return JSON.parse(buffer.toString("utf8", dataStart, dataStart + chunkLength));
    offset = dataStart + chunkLength;
  }
  throw new Error("GLB has no JSON chunk");
}

describe("pattern seam — the shell and handle uprights share a texture layout", () => {
  for (const glb of [MASTER_GLB, DRACO_GLB]) {
    it(`keeps both UV sets on the basket and both posts in ${glb.pathname.split("/").pop()}`, () => {
      const gltf = parseGlbJson(readFileSync(glb));
      for (const name of ["tripo_part_0", "tripo_part_15", "tripo_part_16"]) {
        const node = gltf.nodes.find((n) => n.name === name);
        const primitive = gltf.meshes[node.mesh].primitives[0];
        const attrs = primitive.attributes;
        const count = gltf.accessors[attrs.POSITION].count;
        for (const key of ["TEXCOORD_0", "TEXCOORD_1"]) {
          expect(gltf.accessors[attrs[key]], name).toMatchObject({ count, type: "VEC2" });
          if (glb === DRACO_GLB) {
            expect(primitive.extensions.KHR_draco_mesh_compression.attributes[key], name).toBeDefined();
          }
        }
      }
    });
  }
});

describe("pattern seam — registry coherence", () => {
  it("3. CART_PATTERN_IDS, CART_PATTERNS keys, and PATTERN_UNLOCKS keys agree exactly", () => {
    // A pattern missing from PATTERN_UNLOCKS silently becomes free (isPatternUnlocked defaults a
    // missing def to free); a missing CART_PATTERNS label renders an empty chip.
    expect(new Set(Object.keys(CART_PATTERNS))).toEqual(new Set(CART_PATTERN_IDS));
    expect(new Set(Object.keys(PATTERN_UNLOCKS))).toEqual(new Set(CART_PATTERN_IDS));
  });

  it("4. keeps the twelve player-facing patterns in their approved order", () => {
    expect(CART_PATTERN_IDS).toEqual([
      "classic", "stripes", "checker", "dots", "waves", "bolt", "honeycomb", "diamond", "cubes", "chevron", "starburst", "barcode",
    ]);
    expect(CART_PATTERNS.dots.label).toBe("Circuit");
    expect(CART_PATTERNS.bolt.label).toBe("Storm");
    expect(CART_PATTERNS.honeycomb.label).toBe("Orbit");
    expect(CART_PATTERNS.diamond.label).toBe("Diamond");
    expect(CART_PATTERNS.cubes.label).toBe("Cubes");
  });

  it("5. grants the first three patterns and preserves the six earned goals", () => {
    expect(CART_PATTERN_IDS.filter((id) => PATTERN_UNLOCKS[id].free)).toEqual([
      "classic", "stripes", "checker",
    ]);
    expect(PATTERN_UNLOCKS.dots.price).toBe(200);
    expect(PATTERN_UNLOCKS.waves.price).toBe(200);
    expect(PATTERN_UNLOCKS.bolt).toMatchObject({ event: "sd_win", goal: 3, alternate: { event: "round_win", goal: 12 } });
    expect(PATTERN_UNLOCKS.honeycomb.price).toBe(500);
    expect(PATTERN_UNLOCKS.diamond.price).toBe(500);
    expect(PATTERN_UNLOCKS.cubes).toMatchObject({ event: "ko_void", goal: 150 });
  });

  it("6. derives distinct brand-aligned accents only for multicolor patterns", () => {
    const [base, accentA, accentB] = getPatternAccentHexes("cubes", CART_COLORS.pink.hex);
    expect(base).toBe(CART_COLORS.pink.hex);
    expect(new Set([base, accentA, accentB]).size).toBe(3);
    expect(isMulticolorPattern("honeycomb")).toBe(true);
    expect(isMulticolorPattern("diamond")).toBe(true);
    expect(isMulticolorPattern("cubes")).toBe(true);
    expect(isMulticolorPattern("dots")).toBe(true);
    expect(isMulticolorPattern("classic")).toBe(false);
  });

  it("6b. keeps Cubes faces in the custom-red family (not orange/yellow hops)", () => {
    // * CART-HUE-RED-1 residual: cubes used to nearest-snap 0xff2233 onto neonOrange,
    // * then hop 90% toward yellow/green. Filled faces made the cart read orange.
    const CUSTOM_RED = 0xff2233;
    const accents = getPatternAccentHexes("cubes", CUSTOM_RED);
    expect(accents[0]).toBe(CUSTOM_RED);
    expect(new Set(accents).size).toBe(3);

    const hueOf = (hex) => {
      const r = ((hex >> 16) & 255) / 255;
      const g = ((hex >> 8) & 255) / 255;
      const b = (hex & 255) / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const d = max - min;
      if (d < 1e-6) return 0;
      let h = 0;
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
      return h;
    };
    const hueDist = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
    const baseHue = hueOf(CUSTOM_RED);
    for (const hex of accents) {
      expect(hueDist(hueOf(hex), baseHue)).toBeLessThan(30);
      expect(hueDist(hueOf(hex), hueOf(CART_COLORS.neonOrange.hex))).toBeGreaterThan(20);
      expect(hueDist(hueOf(hex), hueOf(CART_COLORS.yellow.hex))).toBeGreaterThan(20);
      const r = (hex >> 16) & 255;
      const g = (hex >> 8) & 255;
      const b = hex & 255;
      expect(r).toBeGreaterThan(g);
      expect(b).toBeGreaterThan(0);
    }
  });

  it("7. keeps multicolor patterns in the existing one-material shader path", () => {
    const source = readFileSync(new URL("../../src/carts/cartPatterns.js", import.meta.url), "utf8");
    expect(source).toContain("uPatternMulticolor");
    expect(source).toContain("getPatternAccentHexes");
    expect(source).toContain('const PATTERN_CACHE_KEY_ON = "cartPattern:1";');
  });

  it("8. keeps the art tiles at the intended scale and phase-aligned at every texture edge", () => {
    expect(PATTERN_MASK_LAYOUTS.dots.repeat).toBe(2);
    expect(PATTERN_MASK_LAYOUTS.honeycomb).toMatchObject({
      repeat: 1.5, periodX: 64, periodY: PATTERN_MASK_SIZE,
    });
    expect(PATTERN_MASK_LAYOUTS.diamond.repeat).toBe(2.1);
    expect(PATTERN_MASK_LAYOUTS.cubes.repeat).toBe(1.75);

    for (const layout of Object.values(PATTERN_MASK_LAYOUTS)) {
      expect(PATTERN_MASK_SIZE % layout.periodX).toBe(0);
      expect(PATTERN_MASK_SIZE % layout.periodY).toBe(0);
      expect(layout.cell).toBeGreaterThanOrEqual(32);
    }
  });

  it("9. separates the Cubes faces and the Diamond facets even without foil", () => {
    const brightness = (hex) => Math.max(hex >> 16, (hex >> 8) & 255, hex & 255);
    for (const { hex } of Object.values(CART_COLORS)) {
      const [top, side, shadow] = getPatternAccentHexes("cubes", hex);
      expect(top).toBe(hex);
      expect(side).not.toBe(top);
      expect(brightness(shadow)).toBeLessThan(brightness(top) / 2);
      const [base, dark, light] = getPatternAccentHexes("diamond", hex);
      expect(base).toBe(hex);
      expect(brightness(light)).toBeGreaterThan(brightness(dark));
    }
  });

  it("10. grants foil only to the nine earned patterns with unique groove fields", () => {
    expect(FOIL_PATTERN_IDS).toEqual(["dots", "waves", "bolt", "honeycomb", "diamond", "cubes", "chevron", "starburst", "barcode"]);
    expect(isFoilPattern("classic")).toBe(false);
    expect(isFoilPattern("stripes")).toBe(false);
    expect(isFoilPattern("checker")).toBe(false);
    expect(getFoilGroove("classic")).toBeNull();
    const keys = FOIL_PATTERN_IDS.map((id) => {
      expect(isFoilPattern(id)).toBe(true);
      const groove = getFoilGroove(id);
      expect(groove).toEqual(FOIL_GROOVES[id]);
      expect(groove.angles).toHaveLength(3);
      return `${groove.angles.map((angle) => angle.toFixed(4)).join(",")}:${groove.pitchNm}`;
    });
    expect(new Set(keys).size).toBe(FOIL_PATTERN_IDS.length);
    expect(FOIL_GROOVES.cubes.angles.join(",")).not.toBe(FOIL_GROOVES.honeycomb.angles.join(","));
    expect(FOIL_GROOVES.cubes.angles.join(",")).not.toBe(FOIL_GROOVES.diamond.angles.join(","));
    // Every foil pattern must define 3 distinct grating axes modulo PI (no antiparallel channel collapse).
    for (const id of FOIL_PATTERN_IDS) {
      const normalized = FOIL_GROOVES[id].angles.map((a) => (((a % Math.PI) + Math.PI) % Math.PI));
      for (let i = 0; i < normalized.length; i += 1) {
        for (let j = i + 1; j < normalized.length; j += 1) {
          const diff = Math.abs(normalized[i] - normalized[j]);
          const circularDiff = Math.min(diff, Math.PI - diff);
          expect(circularDiff, `${id} axes ${i}/${j}`).toBeGreaterThan(0.1);
        }
      }
    }
  });

  it("10b. steps the foil up with rarity", () => {
    // Nothing, still foil, white sweep, rainbow rims, rainbow rims with a white flash.
    const steps = { "": 0, Common: 1, Rare: 2, Epic: 3, Legendary: 4 };
    const motion = { undefined: 1, 2: 2, 3: 3, 1: 4 };
    for (const id of CART_PATTERN_IDS) {
      const step = isFoilPattern(id) ? motion[FOIL_MOTION[id]] : 0;
      expect(step, id).toBe(steps[rarityOf(PATTERN_UNLOCKS[id])]);
    }
  });

  it("11. keeps the L1 foil contract in the injected chunks and shared player and NPC apply path", () => {
    expect(FOIL_VERTEX_GLSL).toContain("modelMatrix * vec4( transformed, 1.0 )");
    expect(FOIL_VERTEX_GLSL).toContain("uFoilGroove0.x, 0.0, uFoilGroove0.y");
    expect(FOIL_VERTEX_GLSL).toContain("uFoilGroove1.x, 0.0, uFoilGroove1.y");
    expect(FOIL_VERTEX_GLSL).toContain("uFoilGroove2.x, 0.0, uFoilGroove2.y");
    expect(FOIL_VERTEX_GLSL).not.toContain("dFdx");
    expect(FOIL_EMISSIVE_GLSL).toContain("foilMaskN.r * vFoilT0");
    expect(FOIL_EMISSIVE_GLSL).toContain("foilMaskSum < 0.0001");
    expect(FOIL_EMISSIVE_GLSL).toContain("normalize( vFoilT0 )");
    expect(FOIL_EMISSIVE_GLSL).toContain("uFoilStrength");
    expect(FOIL_EMISSIVE_GLSL).toContain("fract( foilQAcross * ( uFoilPitch / 1000.0 ) )");
    expect(FOIL_EMISSIVE_GLSL).toContain(` / ${FOIL_SIGMA.toFixed(2)}`);
    expect(FOIL_EMISSIVE_GLSL).toContain("380.0");
    expect(FOIL_EMISSIVE_GLSL).toContain("720.0");
    expect(FOIL_EMISSIVE_GLSL).toContain("foilHue * foilEmissiveLum");
    expect(FOIL_EMISSIVE_GLSL).toContain("mix( totalEmissiveRadiance");
    expect(FOIL_EMISSIVE_GLSL).toContain("mix( diffuseColor.rgb");
    expect(FOIL_EMISSIVE_GLSL).not.toContain("1.0 - foilWire");
    expect(FOIL_EMISSIVE_GLSL).not.toContain("totalEmissiveRadiance +=");
    expect(FOIL_EMISSIVE_GLSL).not.toContain("for (");

    const patterns = readFileSync(new URL("../../src/carts/cartPatterns.js", import.meta.url), "utf8");
    expect(patterns).toContain("FOIL_EMISSIVE_GLSL");
    expect(patterns).toContain("allowFoil && isFoilPattern(id)");
    expect(patterns).toContain('const PATTERN_CACHE_KEY_ON = "cartPattern:1";');

    const orchestration = readFileSync(
      new URL("../../src/orchestration/cartOrchestration.js", import.meta.url),
      "utf8",
    );
    expect(orchestration).toContain("const allowFoil = isFoilPattern(patternId)");
    expect(orchestration).toContain("cart.cartFoilAllowed = allowFoil");

    const entities = readFileSync(new URL("../../src/entities.js", import.meta.url), "utf8");
    expect(entities).toContain("allowFoil: cart.cartFoilAllowed === true");

    const preview = readFileSync(new URL("../../src/ui/cartPreview.js", import.meta.url), "utf8");
    expect(preview).toContain("allowFoil: true");
  });

  it("12. keeps the calibrated L1 lobe visible under the customize preview key light", () => {
    const norm = (v) => {
      const length = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / length, v[1] / length, v[2] / length];
    };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const rotY = (v, yaw) => {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
    };

    const wi = norm([0.35, 0.85, 0.4]);
    const elev = 0.2;
    const azimuth = 0.85;
    const cam = [
      Math.sin(azimuth) * Math.cos(elev),
      Math.sin(elev),
      Math.cos(azimuth) * Math.cos(elev),
    ];
    const groove = FOIL_GROOVES.cubes;
    const axis0 = [Math.cos(groove.angles[0]), 0, Math.sin(groove.angles[0])];
    const faces = [
      [0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0],
      [0.7, 0.2, 0.68], [0.4, 0.5, 0.77],
    ];

    let hits = 0;
    let samples = 0;
    for (let yaw = 0; yaw < Math.PI * 2; yaw += 0.05) {
      const axis = rotY(axis0, yaw);
      for (const face of faces) {
        const normal = norm(rotY(face, yaw));
        const wo = norm([
          cam[0] * 8 - normal[0] * 0.6,
          cam[1] * 8 - normal[1] * 0.6,
          cam[2] * 8 - normal[2] * 0.6,
        ]);
        const q = [wi[0] + wo[0], wi[1] + wo[1], wi[2] + wo[2]];
        let tangent = cross(normal, axis);
        const tangentLen = Math.hypot(tangent[0], tangent[1], tangent[2]);
        tangent = tangentLen > 1e-4
          ? [tangent[0] / tangentLen, tangent[1] / tangentLen, tangent[2] / tangentLen]
          : [0, 0, 1];
        const grooveDir = norm(cross(normal, tangent));
        const { weight } = sampleFoilLobe({
          qAcross: dot(q, tangent),
          qAlong: dot(q, grooveDir),
          front: dot(normal, wi) > 0 && dot(normal, wo) > 0,
          pitchNm: groove.pitchNm,
        });
        samples += 1;
        if (weight > 0.05) hits += 1;
      }
    }

    expect(samples).toBeGreaterThan(0);
    expect(hits / samples).toBeGreaterThan(0.1);
  });
});
