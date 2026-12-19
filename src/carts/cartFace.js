// The base mesh is the closed smile. All other expressions are glTF morph targets.
const BLEND_MS = { smile: 235, charge: 200, boost: 104, hop: 115, hit: 75, fall: 143 };
const REACTIONS = ["charge", "boost", "hop", "hit", "fall"];
const faces = new WeakMap();

/** Prepare shared geometry once, before measuring or cloning the cart. */
export function prepareCartFaceGeometry(scene) {
  const mouth = scene?.getObjectByName("tripo_part_7");
  const geometry = mouth?.geometry;
  const names = mouth?.morphTargetDictionary;
  if (!geometry?.morphTargetsRelative || !REACTIONS.every(key => Number.isInteger(names?.[key]))) return;

  // Three sums the bounds of relative targets, but the poses never add together.
  // Absolute poses give the correct union for framing and culling. Preserve the
  // names on the attributes so new Mesh instances inherit the glTF dictionary.
  for (const key of ["position", "normal"]) {
    const base = geometry.attributes[key];
    const targets = geometry.morphAttributes[key];
    if (!targets) continue;
    for (const name of REACTIONS) {
      const target = targets[names[name]];
      target.name = name;
      for (let i = 0; i < target.count; i++) {
        target.setXYZ(i, base.getX(i) + target.getX(i), base.getY(i) + target.getY(i), base.getZ(i) + target.getZ(i));
      }
    }
  }
  geometry.morphTargetsRelative = false;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

/** Bind the per-cart weights after the face group and paint are in place. */
export function bindCartFace(root, { rebind = false } = {}) {
  const mouth = root?.getObjectByName("tripo_part_7");
  const indices = mouth?.morphTargetDictionary;
  const weights = mouth?.morphTargetInfluences;
  if (!weights || !REACTIONS.every(key => Number.isInteger(indices?.[key])) || (!rebind && faces.has(root))) return;

  // Only the animated mouth carries this palette. Leave legacy trim, cart
  // patterns and both procedural visor materials under their existing policies.
  const mat = mouth.material;
  if (mat?.map) {
    mat.color.setHex(0xffffff);
    mat.emissive.setHex(0xffffff);
    mat.emissiveMap = mat.map;
    mat.emissiveIntensity = 2.55;
    mat.metalness = 0.74;
    mat.roughness = 0.31;
    mat.clearcoat = 0.6;
    mat.clearcoatRoughness = 0.18;
    mat.envMapIntensity = 0.9;
  }
  const visor = root.getObjectByName("SunglassesVisor");
  faces.set(root, {
    weights, indices, visor,
    restY: visor?.position.y,
    restRotation: visor?.quaternion.clone(),
    from: new Float32Array(weights.length),
    pose: "smile", start: 0, resetAt: 0, moving: false,
  });
}

function reaction(cart, now, resetAt) {
  if (cart.fallEntryTimeMs != null) return "fall";
  if (cart.lastRamTimeMs > resetAt && now - cart.lastRamTimeMs < 510) return "hit";
  if (cart.lastHopAtMs > resetAt && now - cart.lastHopAtMs < 440) return "hop";
  if (cart.ramBoostActiveUntilMs > now ||
    (cart.lastRamBoostTimeMs > resetAt && now - cart.lastRamBoostTimeMs < 465)) return "boost";
  return cart.isChargingBoost ? "charge" : "smile";
}

/** Read existing game events only. No physics or network state is written. */
export function updateCartFace(cart, now, running) {
  const face = faces.get(cart?.mesh);
  if (!face) return;
  const reset = !running || cart.isShattering || cart.isSuddenDeathSpectator || cart.respawnAtMs != null;
  if (reset) face.resetAt = now;
  const pose = reset ? "smile" : reaction(cart, now, face.resetAt);
  const { weights, indices } = face;
  if (pose !== face.pose) {
    face.from.set(weights);
    face.pose = pose;
    face.start = now;
    face.moving = true;
  }
  if (!face.moving) return;
  const t = reset ? 1 : Math.min(1, Math.max(0, (now - face.start) / BLEND_MS[pose]));
  const blend = t * t * (3 - 2 * t);
  for (let i = 0; i < weights.length; i++) {
    weights[i] = face.from[i] * (1 - blend) + (i === indices[pose] ? blend : 0);
  }
  face.moving = t < 1;
  poseVisor(face);
}

// The replay and podium use separate meshes with baked local matrices.
// Bind only those copies. Their shared materials and the live weights stay untouched.
export function bindStageFace(model) {
  const mouth = model.getObjectByName("tripo_part_7");
  const weights = mouth?.morphTargetInfluences;
  const indices = mouth?.morphTargetDictionary;
  if (!weights || !REACTIONS.every(key => Number.isInteger(indices?.[key]))) return null;
  const visor = model.getObjectByName("SunglassesVisor");
  if (visor) {
    visor.matrix.decompose(visor.position, visor.quaternion, visor.scale);
    visor.matrixAutoUpdate = true;
  }
  const face = { weights, indices, visor, restY: visor?.position.y, restRotation: visor?.quaternion.clone() };
  return ({ charge = 0, boost = 0, hop = 0, hit = 0, fall = 0 } = {}, tilt = 0) => {
    const sum = Math.max(1, charge + boost + hop + hit + fall);
    weights[indices.charge] = charge / sum;
    weights[indices.boost] = boost / sum;
    weights[indices.hop] = hop / sum;
    weights[indices.hit] = hit / sum;
    weights[indices.fall] = fall / sum;
    poseVisor(face, tilt);
  };
}

function poseVisor(face, tilt = 0) {
  const { visor, weights, indices } = face;
  if (!visor) return;

  // Offsets in the authored face group's local units. Always start from rest.
  const charge = weights[indices.charge];
  const hit = weights[indices.hit];
  visor.position.y = face.restY - 0.0196 * charge + 0.0163 * weights[indices.boost]
    + 0.0226 * weights[indices.hop] - 0.0256 * weights[indices.fall] + 0.0059 * hit + 0.026 * tilt;
  visor.quaternion.copy(face.restRotation);
  visor.rotateX(0.098 * hit - 0.026 * charge - 0.12 * tilt);
}
