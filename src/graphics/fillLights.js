/**
 * Keeps ambient and hemisphere lights as diffuse fill in WebGL.
 *
 * Three.js r188 also reflects them in standard and physical materials. Every
 * arena already reflects its own environment map, so that counts the fill twice
 * and washes out approved arenas, Sundial Station most. Import this for its side
 * effect before the first shader compiles. The WebGPU half is in
 * webgpu/threeCompat.js.
 */
import { ShaderChunk } from "three";

const SIGNATURE = "vec3 getIndirectLightRadiance( const in vec3 lookupVec, const in vec3 lookupNormal, const in float roughness ) {";

if (!ShaderChunk.lights_pars_begin.includes(SIGNATURE)) throw new Error("Three.js fill light reflections changed");
ShaderChunk.lights_pars_begin = ShaderChunk.lights_pars_begin.replace(SIGNATURE, `${SIGNATURE}
	return vec3( 0.0 );
}

vec3 unusedFillRadiance( const in vec3 lookupVec, const in vec3 lookupNormal, const in float roughness ) {`);
