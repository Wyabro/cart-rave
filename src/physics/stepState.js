/** @type {number | undefined} */
export let _stepRoundNowMs = undefined;

/** @param {number | undefined} roundNowMs */
export function setStepRoundNowMs(roundNowMs) {
  _stepRoundNowMs = roundNowMs;
}

// * Per-cart physics state scratch — populated once at the top of each per-cart
// * control pass in runFixedPhysicsStep, then read by every downstream helper
// * (applyArcadeControls, applyEnvironmentResponse, AI, ramming). Rapier getters
// * like body.translation()/.linvel()/.angvel()/.rotation() allocate a fresh JS
// * object at the WASM boundary on every call; caching into these plain objects
// * collapses ~14 allocs/cart/step down to 4.
export const _scratchPos = { x: 0, y: 0, z: 0 };

export const _scratchRot = { x: 0, y: 0, z: 0, w: 1 };

export const _scratchLinvel = { x: 0, y: 0, z: 0 };

export const _scratchAngvel = { x: 0, y: 0, z: 0 };
