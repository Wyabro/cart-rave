// Shared by the dedicated Vite server and the offline regression runner.
const nested = new Set([
  "centerRecovery",
  "pendingRam",
  "spawn",
  "aiTarget",
  "_preStepLinvel",
]);
// Only pendingRam has a nested mutable vector. Avoid JSON and Rapier getters
// while sampling the external cart changes on each host tick.
function sameFields(a, b) {
  if (!a || !b) return a === b;
  for (const k in a) {
    if (Object.is(a[k], b[k])) continue;
    if (k !== "impulse" || !sameFields(a[k], b[k])) return false;
  }
  for (const k in b) if (!(k in a)) return false;
  return true;
}
export function state(cart, previous) {
  const out = {};
  for (const k in cart) {
    const v = cart[k];
    if (previous && Object.is(v, previous[k])) continue;
    if (
      typeof v === "number" ||
      typeof v === "string" ||
      typeof v === "boolean" ||
      v === null
    )
      out[k] = v;
    else if (nested.has(k) && v && !sameFields(v, previous?.[k])) {
      out[k] =
        k === "pendingRam" ? { ...v, impulse: { ...v.impulse } } : { ...v };
    }
  }
  return out;
}
// Changes a callback made to any cart partway through a step.
export function changes(carts, before) {
  const out = [];
  carts.forEach((c, i) => {
    if (!c || !before[i]) return;
    const delta = state(c, before[i]);
    if (Object.keys(delta).length) out.push([c.slotIndex, delta]);
  });
  return out;
}

// Formats 1-3 omit the Spill Bonus grant to the attacker. Only the score kept
// it. A knockout award lands between steps, so its cargo is in the next delta.
export function missingAwards(t, points) {
  const awards = new Map();
  if (t.format > 3 || t.rules !== "classic") return awards;
  for (const [i, f] of t.frames.entries()) {
    const next = t.frames[i + 1];
    const victims = Object.keys(f.spills ?? {}).map(Number);
    if (!next || !victims.length) continue;
    const found = t.roster.flatMap(([slot], j) => {
      const delta = next.delta[j];
      return next.scores[slot] - f.scores[slot] === points &&
        !("lifeCargoPoints" in delta || "hasSpilled" in delta) &&
        victims.some((v) => v !== slot) ? [slot] : [];
    });
    if (found.length) awards.set(f, found);
  }
  return awards;
}
const fields = "x y z qx qy qz qw vx vy vz wx wy wz".split(" ");
export function pose({ body }) {
  const p = body.translation(),
    q = body.rotation(),
    v = body.linvel(),
    w = body.angvel();
  return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, w.x, w.y, w.z];
}
export function check(step, slot, expected, actual) {
  for (let i = 0; i < fields.length; i++) {
    if (expected[i] !== actual[i] || !Number.isFinite(actual[i]))
      throw Error(
        `Step ${step} cart ${slot} ${fields[i]} expected ${expected[i]} got ${actual[i]}`,
      );
  }
}
// Themed spill props reuse colliders. Both setters matter even when the
// next item restores the default bounce. Keep this separate from body ops.
export const colliderMethods = ["setHalfExtents", "setRestitution"];
export const methods = [
  "setTranslation",
  "setRotation",
  "setLinvel",
  "setAngvel",
  "setEnabled",
  "applyImpulse",
  "applyTorqueImpulse",
  "wakeUp",
  "sleep",
  "setGravityScale",
  "setBodyType",
  "setLinearDamping",
  "setAngularDamping",
  "setAdditionalMassProperties",
];
export function encode(k, v) {
  if (Object.is(v, -0)) return { $number: "-0" };
  return typeof v === "number" && !Number.isFinite(v)
    ? { $number: String(v) }
    : v;
}
export function decode(k, v) {
  if (["__proto__", "prototype", "constructor"].includes(k))
    throw Error("Unsafe replay key");
  return v && typeof v === "object" && Object.hasOwn(v, "$number")
    ? Number(v.$number)
    : v;
}

// Compare poses directly for field-level errors. Also check timers and pending impulses.
export function fingerprint(carts, poses, scores) {
  const bytes = new Uint8Array(8),
    view = new DataView(bytes.buffer);
  let hash = 2166136261;
  function add(value) {
    view.setFloat64(0, value ?? 0, true);
    for (let i = 0; i < 8; i++) hash = Math.imul(hash ^ bytes[i], 16777619);
  }
  for (const [i, c] of carts.entries()) {
    for (const value of poses[i]) add(value);
    add(scores[c.slotIndex]);
    add(c.cargoFullness01);
    add(c.respawnAtMs);
    add(c.hopAwaitingLand);
    add(c.isChargingBoost);
    add(c.ramBoostActiveUntilMs);
    add(c.boostCooldownUntilMs);
    add(c.pendingRam?.remainingSteps);
    add(c.pendingRam?.impulse?.x);
    add(c.pendingRam?.impulse?.z);
  }
  return hash >>> 0;
}
