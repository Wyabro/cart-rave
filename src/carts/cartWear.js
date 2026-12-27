/**
 * cartWear.js — procedural use-wear on the rave GLTF cart's physical materials.
 *
 * The cart is the one hero surface with no authored maps (art-direction.md, Rule 1), and its
 * cartrave4 body UVs are fragmented, so wear cannot be painted into UV space. Instead the
 * shader derives it from each part's own model-space position (3D value noise), which sticks
 * to the cart as it moves and needs no UVs:
 *
 * - grime: darker, rougher film that settles low on each part and in noisy patches
 * - scuffs: patches where the gloss and the clear coat are worn matte
 * - scratches: thin bare-metal lines that fade out once they are smaller than a pixel
 * - chips: paint knocked off to bare steel along the part's bounding-box edges and corners
 *   (the basket is box-shaped, so "near two box faces" is its rims and corner posts)
 * - bump marks: dark horizontal rubber streaks at bumper height on the side walls
 *
 * The neon glow is only dimmed where the paint is gone (chips, bump marks) or dirty (grime),
 * so the palette colour still owns most of the basket. Sunglasses, smile and trim stay clean
 * so the face reads by contrast.
 */

import * as THREE from "three";
import { shaderTrial } from "../graphics/shaderTrial.js";

/**
 * @typedef {object} CartWearProfile
 * @property {number} grime 0..1 — strength of the dark grime film.
 * @property {number} scuff 0..1 — how far scuffed patches push roughness up.
 * @property {number} scratch 0..1 — strength of bare-metal scratches.
 * @property {number} grimeHeight 0..1 — fraction of the part's height that collects grime.
 * @property {number} chip 0..1 — strength of chipped paint on box edges and corners.
 * @property {number} bump 0..1 — strength of rubber bump marks on the side walls.
 */

/** @type {Readonly<Record<string, CartWearProfile>>} */
const CART_WEAR_PROFILES = Object.freeze({
  body: { grime: 0.16, scuff: 0.22, scratch: 0.22, grimeHeight: 0.28, chip: 0.22, bump: 0.14 },
  // * Tyre and hub share one material: bare-metal scratches read as glitter on the rubber.
  wheel: { grime: 0.25, scuff: 0.28, scratch: 0, grimeHeight: 0.7, chip: 0, bump: 0 },
  fork: { grime: 0.2, scuff: 0.22, scratch: 0.18, grimeHeight: 0.5, chip: 0, bump: 0 },
  handle: { grime: 0.12, scuff: 0.25, scratch: 0.12, grimeHeight: 0.8, chip: 0, bump: 0 },
});

// Both renderers use the same physical material inputs. Only the basket
// receives a custom coat response. No new lights, emissive tint or draw.
/** @param {THREE.MeshPhysicalMaterial} mat @param {string} role */
function applyCartFinish(mat, role) {
  if (mat.userData.raveGltfPartRole !== role || !shaderTrial("materials")) return;
  if (role === "body") {
    // Powder-coated paint over steel. The grazing lobe tightens at the lip.
    mat.setValues({ metalness: .32, roughness: .29, clearcoat: .95, clearcoatRoughness: .11 });
    mat.defines.CART_ENAMEL = 1;
  } else if (role === "wheel") {
    // The GLB packs the hub and tyre into one grayscale palette. The same
    // mask that isolates the metal keeps the tight reflection off the tread.
    mat.setValues({ roughness: .61, clearcoat: mat.metalnessMap ? .94 : .06,
      clearcoatMap: mat.metalnessMap, clearcoatRoughness: .13 });
  } else if (role === "fork") {
    // Broaden the steel reflection enough to read on the tiny swivel arms.
    mat.setValues({ roughness: .235, clearcoat: .12, clearcoatRoughness: .19 });
  } else if (role === "handle") {
    // Moulded plastic has a broad satin base and a polished grip.
    mat.setValues({ metalness: 0, roughness: .45, clearcoat: .74, clearcoatRoughness: .23 });
  }
}

/** customProgramCacheKey fragment; cartPatterns.js appends it to its own key. */
export const CART_WEAR_CACHE_KEY = "cartWear:3";

let wearSeedCounter = 0;

const WEAR_VERTEX_PARS = /* glsl */ `
#ifdef STORE_REFLECTED_CASTERS
attribute vec3 storeWearSeed;
varying vec3 vStoreWearSeed;
#endif
uniform float uWearScale;
varying vec3 vWearPos;
varying vec3 vWearNormal;
`;

const WEAR_VERTEX = /* glsl */ `
	vWearPos = transformed * uWearScale;
	vWearNormal = objectNormal;
	#ifdef STORE_REFLECTED_CASTERS
	  vStoreWearSeed = storeWearSeed;
	#endif
`;

const WEAR_FRAGMENT_PARS = /* glsl */ `
uniform float uWearScale;
uniform float uWearGrime;
uniform float uWearScuff;
uniform float uWearScratch;
uniform float uWearGrimeHeight;
uniform float uWearChip;
uniform float uWearBump;
uniform vec3 uWearBoxMin;
uniform vec3 uWearBoxMax;
#ifdef STORE_REFLECTED_CASTERS
varying vec3 vStoreWearSeed;
#define uWearSeed vStoreWearSeed
#else
uniform vec3 uWearSeed;
#endif
varying vec3 vWearPos;
varying vec3 vWearNormal;

float cartWearHash( vec3 p ) {
	p = fract( p * 0.3183099 + 0.1 );
	p *= 17.0;
	return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}

float cartWearNoise( vec3 x ) {
	vec3 i = floor( x );
	vec3 f = fract( x );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix(
		mix( mix( cartWearHash( i ), cartWearHash( i + vec3( 1.0, 0.0, 0.0 ) ), f.x ),
			mix( cartWearHash( i + vec3( 0.0, 1.0, 0.0 ) ), cartWearHash( i + vec3( 1.0, 1.0, 0.0 ) ), f.x ), f.y ),
		mix( mix( cartWearHash( i + vec3( 0.0, 0.0, 1.0 ) ), cartWearHash( i + vec3( 1.0, 0.0, 1.0 ) ), f.x ),
			mix( cartWearHash( i + vec3( 0.0, 1.0, 1.0 ) ), cartWearHash( i + vec3( 1.0, 1.0, 1.0 ) ), f.x ), f.y ),
		f.z );
}

float cartWearFbm( vec3 p ) {
	float sum = 0.0;
	float amp = 0.5;
	for ( int i = 0; i < 4; i ++ ) {
		sum += amp * cartWearNoise( p );
		p = p * 2.03 + 17.1;
		amp *= 0.5;
	}
	return sum;
}
`;

const WEAR_FRAGMENT_EVAL = /* glsl */ `
	vec3 wearP = vWearPos + uWearSeed;
	vec3 wearModel = vWearPos / uWearScale;
	// * Height inside the part's own bounds: 0 at its lowest point, 1 at its highest.
	float wearY = clamp( ( wearModel.y - uWearBoxMin.y ) / max( uWearBoxMax.y - uWearBoxMin.y, 1e-4 ), 0.0, 1.0 );
	float wearBreakup = cartWearFbm( wearP * 6.0 );
	float wearLow = 1.0 - smoothstep( 0.0, max( uWearGrimeHeight, 0.05 ), wearY );
	// * Up-facing ledges hold dust as well as the underside collecting road grime.
	float wearLedge = smoothstep( 0.55, 0.95, normalize( vWearNormal ).y ) * 0.35;
	float wearGrime = clamp( ( max( wearLow, wearLedge ) * 0.75 + 0.25 ) * smoothstep( 0.3, 0.72, wearBreakup ), 0.0, 1.0 ) * uWearGrime;
	float wearScuff = smoothstep( 0.52, 0.78, cartWearFbm( wearP * 9.0 + 3.7 ) ) * uWearScuff;
	// * Scratches: ridged noise stretched along a per-cart direction; faded once sub-pixel.
	vec3 wearQ = wearP * 18.0;
	wearQ.xz = mat2( 0.8, -0.6, 0.6, 0.8 ) * wearQ.xz;
	float wearRidge = 1.0 - abs( cartWearNoise( wearQ * vec3( 1.0, 1.0, 0.04 ) ) * 2.0 - 1.0 );
	float wearScratchMask = smoothstep( 0.6, 0.8, cartWearNoise( wearP * 3.0 + 11.0 ) );
	float wearFootprint = length( fwidth( vWearPos ) );
	float wearScratch = uWearScratch > 0.0
		? smoothstep( 0.975, 0.997, wearRidge ) * wearScratchMask
			* ( 1.0 - smoothstep( 0.006, 0.02, wearFootprint ) ) * uWearScratch
		: 0.0;
	// * Chips: metres to the nearest box face on each axis; the middle of the three is small
	// * only near two faces at once, which is a box edge (rims, corner posts).
	vec3 wearToFace = min( wearModel - uWearBoxMin, uWearBoxMax - wearModel ) * uWearScale;
	float wearEdgeDist = max( min( wearToFace.x, wearToFace.y ), min( max( wearToFace.x, wearToFace.y ), wearToFace.z ) );
	float wearEdge = 1.0 - smoothstep( 0.008, 0.035, wearEdgeDist );
	float wearChipNoise = cartWearFbm( wearP * 16.0 + 5.3 );
	float wearChip = uWearChip > 0.0
		? wearEdge * smoothstep( 0.52, 0.72, wearChipNoise ) * uWearChip
		: 0.0;
	// * Bump marks: rubber streaks stretched horizontally, only on walls at bumper height.
	float wearWall = 1.0 - smoothstep( 0.35, 0.6, abs( normalize( vWearNormal ).y ) );
	float wearBand = smoothstep( 0.12, 0.25, wearY ) * ( 1.0 - smoothstep( 0.5, 0.65, wearY ) );
	float wearBump = uWearBump > 0.0
		? smoothstep( 0.5, 0.72, cartWearNoise( wearP * vec3( 2.5, 22.0, 2.5 ) ) )
			* smoothstep( 0.36, 0.56, cartWearFbm( wearP * 4.0 + 9.1 ) ) * wearWall * wearBand * uWearBump
		: 0.0;
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.76, 0.77, 0.80 ), wearGrime );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.85, 0.88, 0.92 ), wearScratch * 0.3 );
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.65, wearBump * 0.35 );
	diffuseColor.rgb = mix( diffuseColor.rgb, mix( diffuseColor.rgb, vec3( 0.82, 0.85, 0.9 ), 0.55 ), wearChip * 0.55 );
`;

const WEAR_EMISSIVE = /* glsl */ `
	totalEmissiveRadiance *= 1.0 - clamp( wearChip * 0.25 + wearBump * 0.2 + wearGrime * 0.18, 0.0, 0.35 );
`;

const WEAR_ROUGHNESS = /* glsl */ `
	roughnessFactor = clamp( roughnessFactor + wearScuff * 0.24 + wearGrime * 0.16 - wearScratch * 0.15, 0.04, 1.0 );
	roughnessFactor = mix( roughnessFactor, 0.65, wearBump * 0.4 );
	roughnessFactor = mix( roughnessFactor, 0.32, wearChip * 0.5 );
`;

const WEAR_METALNESS = /* glsl */ `
	metalnessFactor = mix( metalnessFactor, 0.55, max( wearScratch, wearChip ) * 0.5 );
	metalnessFactor = mix( metalnessFactor, 0.0, wearBump * 0.4 );
`;

const WEAR_CLEARCOAT = /* glsl */ `
	#ifdef USE_CLEARCOAT
		#ifdef CART_ENAMEL
			// Rub marks follow the basket in metres. Fade the fine streaks
			// before they alias on distant carts. Match upgradeCartMaterialToTsl.
			float stroke = dot(vWearPos, vec3(5.0, 94.0, -7.0));
			float grain = cos(stroke + sin(stroke * .41 + vWearPos.x * 16.0));
			float satin = .5 + .5 * grain * (1.0 - smoothstep(.65, 2.5, fwidth(stroke)));
			float facing = smoothstep(.12, .88, abs(dot(normal, normalize(vViewPosition))));
			material.clearcoatRoughness = min(1.0, material.clearcoatRoughness + facing * (.07 + satin * .12));
			material.clearcoat *= 1.0 - facing * (.18 + satin * .22);
		#endif
		material.clearcoat *= 1.0 - clamp( wearScuff * 0.3 + wearGrime * 0.2 + wearChip * 0.35 + wearBump * 0.25, 0.0, 0.55 );
		material.clearcoatRoughness = clamp( material.clearcoatRoughness + wearScuff * 0.22, 0.0325, 1.0 );
	#endif
`;

/**
 * @param {string} src
 * @param {string} chunk
 * @param {string} addition
 * @returns {string}
 */
function injectAfter(src, chunk, addition) {
  const token = `#include <${chunk}>`;
  if (!src.includes(token)) {
    throw new Error(`[cartWear] shader chunk ${token} not found`);
  }
  return src.replace(token, `${token}\n${addition}`);
}

/**
 * Adds procedural wear to one cart part material. Chains any existing onBeforeCompile and
 * is a no-op for roles without a wear profile or materials that already carry wear.
 *
 * @param {THREE.MeshPhysicalMaterial} mat
 * @param {string} role Rave GLTF part role (body / wheel / fork / handle get wear).
 * @param {THREE.BufferGeometry | null | undefined} geometry Part geometry — its bounds set the grime height band and the chip edges.
 * @param {number} modelScale Model-space → metres (the rave GLTF model scale).
 * @returns {boolean} true when wear was applied
 */
export function applyCartWear(mat, role, geometry, modelScale) {
  const profile = CART_WEAR_PROFILES[role];
  if (!profile || !mat || /** @type {any} */ (mat).isMeshPhysicalMaterial !== true) return false;
  const ud = /** @type {Record<string, unknown>} */ (mat.userData);
  if (ud.cartWear === true) return false;
  applyCartFinish(mat, role);

  const boxMin = new THREE.Vector3(-0.5, -0.5, -0.5);
  const boxMax = new THREE.Vector3(0.5, 0.5, 0.5);
  if (geometry) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    if (
      box
      && Number.isFinite(box.min.x) && Number.isFinite(box.min.y) && Number.isFinite(box.min.z)
      && box.max.x > box.min.x && box.max.y > box.min.y && box.max.z > box.min.z
    ) {
      boxMin.copy(box.min);
      boxMax.copy(box.max);
    }
  }

  // * Deterministic per-material offset so no two carts share the same scuff layout.
  wearSeedCounter += 1;
  const n = wearSeedCounter;
  const seed = new THREE.Vector3(
    ((n * 12.9898) % 97) + 3.1,
    ((n * 78.233) % 89) + 5.7,
    ((n * 37.719) % 83) + 1.3,
  );

  // * vWearPos is in metres, so every noise frequency in the shader is "features per metre".
  const scale = Number.isFinite(modelScale) && modelScale > 0 ? modelScale : 1;
  const uniforms = {
    uWearScale: { value: scale },
    uWearGrime: { value: profile.grime },
    uWearScuff: { value: profile.scuff },
    uWearScratch: { value: profile.scratch },
    uWearGrimeHeight: { value: profile.grimeHeight },
    uWearChip: { value: profile.chip },
    uWearBump: { value: profile.bump },
    uWearBoxMin: { value: boxMin },
    uWearBoxMax: { value: boxMax },
    uWearSeed: { value: seed },
  };
  ud.cartWear = true;
  ud.cartWearUniforms = uniforms;

  const prevOnBeforeCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevOnBeforeCompile === "function") prevOnBeforeCompile.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    let vs = shader.vertexShader;
    vs = injectAfter(vs, "common", WEAR_VERTEX_PARS);
    vs = injectAfter(vs, "begin_vertex", WEAR_VERTEX);
    shader.vertexShader = vs;
    let fs = shader.fragmentShader;
    fs = injectAfter(fs, "common", WEAR_FRAGMENT_PARS);
    fs = injectAfter(fs, "color_fragment", WEAR_FRAGMENT_EVAL);
    fs = injectAfter(fs, "roughnessmap_fragment", WEAR_ROUGHNESS);
    fs = injectAfter(fs, "metalnessmap_fragment", WEAR_METALNESS);
    fs = injectAfter(fs, "emissivemap_fragment", WEAR_EMISSIVE);
    fs = injectAfter(fs, "lights_physical_fragment", WEAR_CLEARCOAT);
    shader.fragmentShader = fs;
  };
  const prevCacheKey = (
    typeof mat.customProgramCacheKey === "function"
    && mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
  )
    ? mat.customProgramCacheKey
    : null;
  mat.customProgramCacheKey = () => {
    const prev = prevCacheKey ? prevCacheKey.call(mat) : "";
    return prev ? `${prev}:${CART_WEAR_CACHE_KEY}` : CART_WEAR_CACHE_KEY;
  };
  mat.needsUpdate = true;
  return true;
}
