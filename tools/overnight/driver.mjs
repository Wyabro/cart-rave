// Imported only by buildNight. Use the same planner and controls on every
// difficulty. Leave the human slot, cooldowns and normal fall rules intact.
import { drive, canIdle, pickRunUp } from "../../src/bots/driver.js";
import { getArenaMap } from "../../src/bots/arenaMap.js";
import { _aiDeliveryTarget, _aiZoneObjective } from "../../src/bots/goals.js";
import { botTargetPosition } from "../../src/bots/targets.js";
import { _scratchLinvel as velocity, _scratchPos as pos } from "../../src/physics/stepState.js";
import { CONFIG } from "../../src/config.js";

export function selectGoal(map, cart, carts, point, zone, bag) {
  if (bag) return { x: bag.x, z: bag.z, targetSlot: bag.targetSlot, kind: "checkout" };
  if (zone?.count) return { x: zone.zoneX, z: zone.zoneZ, kind: "ring" };
  let goal,
    best = Infinity;
  for (const other of carts) {
    if (other === cart || other?._shatterState) continue;
    const p = botTargetPosition(other);
    if (!p || map.floorLeft(p.x, p.z) < 1) continue;
    const d = Math.hypot(point.x - p.x, point.z - p.z);
    if (d >= best) continue;
    best = d;
    goal = { x: p.x, z: p.z, targetSlot: other.slotIndex, kind: "rival" };
  }
  return goal;
}

export function driveBalance(now, cart, carts, state) {
  if (cart.respawnAtMs != null || cart._shatterState) {
    state.next = 0;
    return { forward: 0, turn: 0 };
  }
  const map = getArenaMap();
  const rethink = !cart.aiTarget || now >= state.next;
  if (rethink) {
    const goal = selectGoal(
      map,
      cart,
      carts,
      pos,
      _aiZoneObjective?.(),
      _aiDeliveryTarget?.(cart.slotIndex, "medium"),
    );
    cart.aiTarget = goal ?? { ...(pickRunUp(map) ?? { x: pos.x, z: pos.z }), kind: "recover" };
    cart.aiSteerGain = 1.1;
    state.next = now + 200;
    state.decisions++;
  }
  const target = cart.aiTarget;
  const d = Math.hypot(target.x - pos.x, target.z - pos.z);
  const holding = target.kind === "ring" && d < CONFIG.modes.blueLightSpecial.radiusM * 0.55;
  const move = drive(
    map,
    now,
    cart,
    carts,
    (other) => other.slotIndex === target.targetSlot,
    holding,
    rethink,
  );
  const speed = Math.hypot(velocity.x, velocity.z);
  if (move.forward > 0 && !cart.aiPlanEscaping && canIdle(map)) {
    if (holding || (target.kind === "ring" && speed > d * 1.45) || (target.kind === "checkout" && speed > 18))
      move.forward = 0;
    if (
      target.kind === "rival" &&
      Math.abs(move.yawError) < 0.25 &&
      d > 6 &&
      d < 16 &&
      map.pathClear(pos, target, 2, pos.y)
    )
      move.boostHeld = true;
  }
  return move;
}
