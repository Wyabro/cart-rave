/**
 * WebGL shader hooks for local reflections and light probes.
 *
 * Three resolves `#include` chunks when it compiles a program, so changing a
 * chunk reaches every lit material without touching the materials themselves.
 * Call before the first program compiles. Only programs lit by the probe grid
 * use the changes, so tiers below High compile Three's own code.
 */
import { ShaderChunk, ShaderLib } from "three";
import { getDebugParams } from "../utils/debugParams.js";

/** @param {number} [w] */
const vec = (w) => (w === undefined ? { x: 0, y: 0, z: 0 } : { x: 0, y: 0, z: 0, w });

/**
 * Plain objects keep their identity when Three clones uniforms, so one write
 * here reaches every program. `boxMin.w` turns the room correction on and
 * `diffuse[0].w` keeps the arena's original diffuse environment.
 */
export const reflectionUniforms = {
  boxMin: vec(0), boxMax: vec(0), boxEye: vec(),
  diffuse: { red: vec(0), green: vec(0), blue: vec(0) },
};

let installed = false;

/** @param {string} source @param {string} from @param {string} to */
function swap(source, from, to) {
  if (!source.includes(from)) throw new Error(`Three.js lighting shader changed: ${from.trim().slice(0, 60)}`);
  return source.replace(from, to);
}

/** @param {boolean} guarded Limit the hooks to scenes with the probe grid, which only High adds. */
function installReflections(guarded) {
  const original = ShaderChunk.envmap_physical_pars_fragment;
  let chunk = original;
  chunk = swap(chunk, "vec3 getIBLIrradiance( const in vec3 normal ) {", /* glsl */ `
  uniform vec4 arenaBoxMin, arenaBoxMax, arenaDiffuseR, arenaDiffuseG, arenaDiffuseB;
  uniform vec3 arenaBoxEye;

  // Aim the capture at the room's walls instead of at infinity. Points outside
  // the room and very rough surfaces keep the plain direction.
  vec3 arenaReflection( vec3 ray, float roughness ) {
    if ( arenaBoxMin.w < .5 ) return ray;
    vec3 p = ( ( vec4( - vViewPosition, 1. ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
    if ( any( lessThan( p, arenaBoxMin.xyz - .1 ) ) || any( greaterThan( p, arenaBoxMax.xyz + .1 ) ) ) return ray;
    vec3 safeRay = max( abs( ray ), vec3( 1e-6 ) ) * ( step( vec3( 0. ), ray ) * 2. - 1. );
    vec3 wall = max( ( arenaBoxMin.xyz - p ) / safeRay, ( arenaBoxMax.xyz - p ) / safeRay );
    vec3 local = p + ray * max( min( min( wall.x, wall.y ), wall.z ), 0. ) - arenaBoxEye;
    return normalize( mix( normalize( local ), ray, pow4( roughness ) ) );
  }

  vec3 getIBLIrradiance( const in vec3 normal ) {`);
  chunk = swap(chunk, "vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );", /* glsl */ `
      vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
      if ( arenaDiffuseR.w > 0. ) {
        vec4 n = vec4( worldNormal, 1. );
        return max( vec3( dot( arenaDiffuseR, n ), dot( arenaDiffuseG, n ), dot( arenaDiffuseB, n ) ), 0. );
      }`);
  chunk = swap(chunk, "reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );",
    "reflectVec = arenaReflection( transformDirectionByInverseViewMatrix( reflectVec, viewMatrix ), roughness );");
  ShaderChunk.envmap_physical_pars_fragment = guarded
    ? `#if NUM_LIGHT_PROBE_GRIDS > 0\n${chunk}\n#else\n${original}\n#endif` : chunk;
  const { boxMin, boxMax, boxEye, diffuse } = reflectionUniforms;
  for (const key of ["standard", "physical", "lambert", "phong"]) {
    Object.assign(ShaderLib[key].uniforms, {
      arenaBoxMin: { value: boxMin }, arenaBoxMax: { value: boxMax }, arenaBoxEye: { value: boxEye },
      arenaDiffuseR: { value: diffuse.red }, arenaDiffuseG: { value: diffuse.green }, arenaDiffuseB: { value: diffuse.blue },
    });
  }
}

function installProbes() {
  // Three supplies the probe texture and bounds. This texture holds first-order
  // light, one slab per colour, as the difference from the arena centre.
  const pars = ShaderChunk.lightprobes_pars_fragment;
  const head = pars.slice(0, pars.indexOf("bool isInsideLightProbeGrid"));
  if (!head.includes("probesResolution[ NUM_LIGHT_PROBE_GRIDS ]")) throw new Error("Three.js probe uniforms changed");
  ShaderChunk.lightprobes_pars_fragment = `${head}
vec3 arenaProbeLight( vec3 p, vec3 n ) {
  vec3 low = probesMin[ 0 ], span = probesMax[ 0 ] - low, count = probesResolution[ 0 ];
  if ( any( lessThan( p, low ) ) || any( greaterThan( p, low + span ) ) ) return vec3( 0. );
  // Step off the surface so a wall does not read the probe behind it.
  vec3 at = clamp( ( p + n * .3 - low ) / span, .5 / count, 1. - .5 / count );
  float slab = count.z + 2., z = at.z * count.z + 1.;
  vec4 basis = vec4( n, 1. );
  return vec3(
    dot( texture( probesSH[ 0 ], vec3( at.xy, z / ( 3. * slab ) ) ), basis ),
    dot( texture( probesSH[ 0 ], vec3( at.xy, ( z + slab ) / ( 3. * slab ) ) ), basis ),
    dot( texture( probesSH[ 0 ], vec3( at.xy, ( z + 2. * slab ) / ( 3. * slab ) ) ), basis ) );
}
#endif
`;
  const begin = ShaderChunk.lights_fragment_begin;
  const start = begin.indexOf("#if NUM_LIGHT_PROBE_GRIDS > 0"), end = begin.indexOf("#if defined( RE_IndirectSpecular )");
  if (start < 0 || end < start) throw new Error("Three.js probe lighting changed");
  // Baked decks already hold this bounce. Never remove more than half the fill.
  ShaderChunk.lights_fragment_begin = `${begin.slice(0, start)}#if NUM_LIGHT_PROBE_GRIDS > 0 && ! defined( USE_LIGHTMAP )
    vec3 probeWorldPos = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
    irradiance = max( irradiance + arenaProbeLight( probeWorldPos, transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ) ), irradiance * .5 );
  #endif

#endif

${begin.slice(end)}`;
}

/** Installs the requested hooks once, before the first shader compile. */
export function installLightingShaders() {
  const { reflections, probes } = getDebugParams();
  if (installed || !(reflections || probes)) return;
  installed = true;
  if (reflections) installReflections(probes);
  if (probes) installProbes();
}
