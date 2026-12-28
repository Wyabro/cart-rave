/**
 * Broad upward podium lighting wash.
 *
 * Replaces the four narrow corner cones with a unified, parallel upward wash
 * across each platform that fades organically into the air without hard edges,
 * visible cones, or neighbor intersections. Uses MeshBasicMaterial + procedural
 * CanvasTextures so WebGL2 High and WebGPU Ultra render identically with zero
 * added scene lights and zero custom shader stalls.
 */
import * as THREE from "three";

const SOCKETS = [[-1.52, 1.31], [1.52, 1.31], [-1.52, -1.31], [1.52, -1.31]];
const LENS_Y = 0.112;

// Restraint constants for synchronized parallel motion.
const MAX_SWAY_RAD = 0.042;
const SWAY_SPEED = 0.78;
const BREATH_SPEED = 1.18;
const SHIMMER_SPEED = 1.55;

const { clamp, smoothstep } = THREE.MathUtils;

/**
 * Creates an RGBA CanvasTexture from a normalized pixel evaluator `(u, v) => [r, g, b, a]`
 * where `u` runs 0..1 left-to-right and `v` runs 0..1 bottom-to-top (matching Three.js UVs).
 * Falls back cleanly to a minimal solid-free texture when 2D canvas ImageData is mocked.
 *
 * @param {number} width
 * @param {number} height
 * @param {(u: number, v: number) => [number, number, number, number]} sample
 * @returns {THREE.CanvasTexture}
 */
function proceduralTexture(width, height, sample) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const image = ctx && typeof ctx.createImageData === "function" && typeof ctx.putImageData === "function"
    ? ctx.createImageData(width, height)
    : null;
  if (image?.data) {
    const data = image.data;
    for (let y = 0; y < height; y += 1) {
      // Canvas row 0 is the top of the texture (v = 1 in Three.js with flipY = true).
      const v = 1 - (y + 0.5) / height;
      for (let x = 0; x < width; x += 1) {
        const u = (x + 0.5) / width;
        const [r, g, b, a] = sample(u, v);
        const idx = (y * width + x) * 4;
        data[idx] = Math.round(clamp(r, 0, 1) * 255);
        data[idx + 1] = Math.round(clamp(g, 0, 1) * 255);
        data[idx + 2] = Math.round(clamp(b, 0, 1) * 255);
        data[idx + 3] = Math.round(clamp(a, 0, 1) * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/**
 * Primary broad upward wash texture: full-width atmospheric glow that softens
 * smoothly to zero at left, right, bottom, and top edges.
 */
function createBroadWashTexture() {
  return proceduralTexture(128, 192, (u, v) => {
    // Full-platform width plateau with ultra-soft side feathering reaching
    // true zero before u=0 and u=1 (zero hard edges or neighbor overlap).
    const edgeFeather = smoothstep(u, 0.0, 0.24) * (1 - smoothstep(u, 0.76, 1.0));
    const horiz = Math.pow(Math.sin(Math.PI * u), 0.78) * edgeFeather;
    const bottomFade = smoothstep(v, 0.0, 0.06);
    const topFade = Math.pow(1 - v, 1.85);
    const airFalloff = Math.exp(-1.45 * v);
    // Gentle broad luminance continuity across the entire platform surface.
    const fullness = 0.90 + 0.10 * Math.cos((u - 0.5) * Math.PI * 1.6);
    const alpha = horiz * bottomFade * topFade * airFalloff * fullness;
    // Soft warm-white lift right near the deck; pure accent color rising into air.
    const core = Math.exp(-6.0 * v) * Math.pow(Math.sin(Math.PI * u), 1.8) * 0.22;
    const rgb = 0.88 + core;
    return [rgb, rgb, rgb, alpha];
  });
}

/**
 * Secondary soft atmospheric veil texture: subtle broad vertical curtains
 * that drift and breathe behind the primary wash without forming hard cones.
 */
function createAirVeilTexture() {
  return proceduralTexture(128, 192, (u, v) => {
    const edgeFeather = smoothstep(u, 0.0, 0.26) * (1 - smoothstep(u, 0.74, 1.0));
    const horiz = Math.pow(Math.sin(Math.PI * u), 1.25) * edgeFeather;
    const bottomFade = smoothstep(v, 0.0, 0.12);
    const topFade = Math.pow(1 - v, 1.95);
    const airFalloff = Math.exp(-1.25 * v);
    // Broad, low-contrast vertical atmospheric undulations (never hard cones).
    const curtain = 0.76 + 0.14 * Math.sin(u * Math.PI * 4.0 + 0.5) + 0.10 * Math.cos(u * Math.PI * 2.0);
    const alpha = horiz * bottomFade * topFade * airFalloff * curtain;
    return [1, 1, 1, alpha];
  });
}

/**
 * Soft full-surface platform glow hugging the deck top so the upward wash
 * visibly originates across the whole stand surface rather than four pinpoint cones.
 */
function createDeckSurfaceTexture() {
  return proceduralTexture(128, 128, (u, v) => {
    const dx = Math.abs(u - 0.5) * 2;
    const dy = Math.abs(v - 0.5) * 2;
    // Rounded-rectangle distance so the glow respects the chamfered deck shape.
    const rx = Math.max(0, dx - 0.42) / 0.58;
    const ry = Math.max(0, dy - 0.42) / 0.58;
    const edgeDist = Math.hypot(rx, ry);
    const boxFade = 1 - smoothstep(edgeDist, 0.18, 1.0);
    // Soft peripheral rim lift around the deck perimeter where the lamps sit.
    const rim = 0.74 + 0.26 * smoothstep(Math.max(dx, dy), 0.35, 0.82);
    const alpha = boxFade * boxFade * rim;
    return [1, 1, 1, alpha];
  });
}

/**
 * Legacy corner-beam geometry retained strictly for `?podiumLighting=legacy`
 * side-by-side baseline comparisons.
 */
function createLegacyCornerBeamsGeometry() {
  const positions = [];
  const uv = [];
  const indices = [];
  for (const [x, z] of SOCKETS) {
    const i = positions.length / 3;
    const endY = z > 0 ? 3.8 : 5.4;
    positions.push(x - 0.25, LENS_Y, z, x + 0.25, LENS_Y, z, x - 1.15, endY, z, x + 1.15, endY, z);
    uv.push(0, 0, 1, 0, 0, 1, 1, 1);
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

function createLegacyShaftTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const fade = ctx.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, "#ffffff00");
    fade.addColorStop(0.45, "#ffffff12");
    fade.addColorStop(0.82, "#ffffff48");
    fade.addColorStop(0.97, "#ffffff91");
    fade.addColorStop(1, "#ffffffcf");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 256);
    const edge = ctx.createLinearGradient(0, 0, 128, 0);
    edge.addColorStop(0, "#ffffff00");
    edge.addColorStop(0.17, "#ffffff18");
    edge.addColorStop(0.35, "#ffffffa8");
    edge.addColorStop(0.5, "#ffffffff");
    edge.addColorStop(0.65, "#ffffffa8");
    edge.addColorStop(0.83, "#ffffff18");
    edge.addColorStop(1, "#ffffff00");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 128, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Builds a single broad upward wash quad anchored at the deck plane (`y = 0` in local rig space)
 * so pivoting gently around `y = 0` keeps the base locked to the platform surface.
 *
 * @param {number} baseHalfWidth
 * @param {number} topHalfWidth
 * @param {number} height
 */
function createWashPlaneGeometry(baseHalfWidth, topHalfWidth, height) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    -baseHalfWidth, 0, 0,
    baseHalfWidth, 0, 0,
    -topHalfWidth, height, 0,
    topHalfWidth, height, 0,
  ], 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([
    0, 0,
    1, 0,
    0, 1,
    1, 1,
  ], 2));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  return geometry;
}

/**
 * Shared resource pool for all four podium stands in a single podium build.
 * Owned resources are registered into `owned` so `stage.dispose()` frees everything.
 *
 * @param {import("./podiumOptions.js").PodiumLightingMode} mode
 * @param {Set<{ dispose(): void }>} owned
 * @param {(color: string, options?: Record<string, any>) => THREE.MeshBasicMaterial} surface
 */
export function createPodiumLightingKit(mode, owned, surface) {
  if (mode === "legacy") {
    const beam = createLegacyCornerBeamsGeometry();
    const shaft = createLegacyShaftTexture();
    owned.add(beam);
    owned.add(shaft);
    return {
      mode,
      attach(column, accent, winner) {
        const glow = new THREE.Mesh(beam, surface(accent, {
          transparent: true,
          depthWrite: false,
          map: shaft,
          blending: THREE.AdditiveBlending,
        }));
        glow.name = "corner-beams";
        column.add(glow);
        return {
          mode,
          root: glow,
          update(_seconds, _still, rise) {
            glow.material.opacity = (winner ? 1 : 0.87) * rise;
          },
        };
      },
    };
  }

  // Broad upward wash resources — shared across all four stands.
  const washTex = createBroadWashTexture();
  const veilTex = createAirVeilTexture();
  const deckTex = createDeckSurfaceTexture();
  // Width stays strictly within the 3.70 stand pitch (half-pitch = 1.85) so
  // adjacent platforms never overlap or form bright X-intersections.
  const winnerWashGeo = createWashPlaneGeometry(1.70, 1.83, 6.2);
  const placeWashGeo = createWashPlaneGeometry(1.68, 1.81, 5.4);
  const winnerVeilGeo = createWashPlaneGeometry(1.72, 1.84, 6.8);
  const placeVeilGeo = createWashPlaneGeometry(1.70, 1.82, 5.9);
  const deckGeo = new THREE.PlaneGeometry(3.42, 3.02);
  for (const r of [washTex, veilTex, deckTex, winnerWashGeo, placeWashGeo, winnerVeilGeo, placeVeilGeo, deckGeo]) {
    owned.add(r);
  }

  return {
    mode,
    /**
     * Attaches a broad, parallel upward wash rig to one podium column.
     *
     * @param {THREE.Group} column
     * @param {string} accent
     * @param {boolean} winner
     * @param {number} index
     */
    attach(column, accent, winner, index) {
      const rig = new THREE.Group();
      rig.name = "podium-light-wash";
      column.add(rig);

      // Soft full-surface platform glow hugging the deck top under the wheels.
      const deckGlow = new THREE.Mesh(deckGeo, surface(accent, {
        transparent: true,
        depthWrite: false,
        map: deckTex,
        blending: THREE.AdditiveBlending,
      }));
      deckGlow.name = "podium-deck-glow";
      deckGlow.position.set(0, 0.048, 0);
      deckGlow.rotation.x = -Math.PI / 2;
      rig.add(deckGlow);

      // Parallel upward wash pivot placed behind the cart so colors, faces,
      // cargo, and front placards stay completely clear and legible.
      const pivot = new THREE.Group();
      pivot.name = "podium-wash-pivot";
      pivot.position.set(0, 0.055, -0.88);
      rig.add(pivot);

      const primaryMat = surface(accent, {
        transparent: true,
        depthWrite: false,
        map: washTex,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const primary = new THREE.Mesh(winner ? winnerWashGeo : placeWashGeo, primaryMat);
      primary.name = "podium-wash-primary";
      pivot.add(primary);

      const veilMat = surface(accent, {
        transparent: true,
        depthWrite: false,
        map: veilTex,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const veil = new THREE.Mesh(winner ? winnerVeilGeo : placeVeilGeo, veilMat);
      veil.name = "podium-wash-veil";
      veil.position.set(0, 0, -0.28);
      pivot.add(veil);

      const primaryBase = winner ? 0.52 : 0.40;
      const veilBase = winner ? 0.26 : 0.19;
      const deckBase = winner ? 0.36 : 0.28;

      return {
        mode,
        root: rig,
        pivot,
        primary,
        veil,
        deckGlow,
        /**
         * Updates platform wash brightness and restrained parallel movement.
         * In reduced motion (`still = true`), all movement stops and angle resets to 0.
         *
         * @param {number} seconds
         * @param {boolean} still
         * @param {number} rise 0..1 platform lift progress
         */
        update(seconds, still, rise) {
          if (still) {
            pivot.rotation.z = 0;
            primary.scale.set(1, 1, 1);
            veil.scale.set(1, 1, 1);
            veil.position.set(0, 0, -0.28);
            primaryMat.opacity = primaryBase * rise;
            veilMat.opacity = veilBase * rise;
            deckGlow.material.opacity = deckBase * rise;
            return;
          }
          // Synchronized parallel lean across all four stands (common upward direction).
          const settle = smoothstep(seconds, 0.15, 1.3);
          const sway = Math.sin(seconds * SWAY_SPEED) * MAX_SWAY_RAD * settle;
          pivot.rotation.z = sway;

          // Restrained vertical breath and subtle upward drift along the common direction.
          const breath = 1 + 0.052 * Math.sin(seconds * BREATH_SPEED) * settle;
          primary.scale.set(1, breath, 1);
          veil.scale.set(1, 1 + 0.08 * Math.sin(seconds * BREATH_SPEED + 0.85) * settle, 1);
          veil.position.set(
            0.11 * Math.sin(seconds * SWAY_SPEED + 0.45) * settle,
            0.16 * (0.5 + 0.5 * Math.sin(seconds * BREATH_SPEED - 0.4)) * settle,
            -0.28,
          );

          // Subtle rise peak as the platform lifts, then a calm breathing hold.
          const liftBoost = 1 + 0.16 * Math.sin(clamp(rise, 0, 1) * Math.PI);
          const shimmer = 0.90 + 0.10 * Math.sin(seconds * SHIMMER_SPEED + index * 0.22);
          primaryMat.opacity = primaryBase * rise * liftBoost * shimmer;
          veilMat.opacity = veilBase * rise * (0.82 + 0.18 * Math.sin(seconds * SHIMMER_SPEED + 1.1 + index * 0.22));
          deckGlow.material.opacity = deckBase * rise * (0.92 + 0.08 * Math.sin(seconds * BREATH_SPEED));
        },
      };
    },
  };
}
