import { CONFIG } from "../config.js";
import { RAPIER } from "../physics/rapierInstance.js";
import { resetCartPulseScale } from "../animations.js";

// A boss cart lives for one Solo session. Scale the round-cuboid hull along
// with the model, holding its contact plane and driving mass fixed. Half
// widths are measured from the middle of the cart, before scaling.
export function fitBossHull(cart, left, right, z, scale) {
  if (!cart?.collider) return;
  const { size, collider } = CONFIG.cart;
  const half = size.y/2 - collider.hyReduction;
  const y = half*scale;
  cart.collider.setShape(new RAPIER.RoundCuboid((left+right)*scale/2, y, z*scale, collider.roundRadius));
  cart.collider.setTranslationWrtParent({ x:(right-left)*scale/2, y:collider.localYOffset+y-half, z:0 });
}

// Grow the model and its ride height in one step. Impact tweens return to
// userData.baseScale, so end any that began at the old size.
export function scaleBoss(cart, scale) {
  const mesh = cart?.mesh;
  if (!mesh) return false;
  const { size, collider, visualOffset } = CONFIG.cart;
  const restY = size.y/2 - collider.hyReduction + collider.roundRadius - collider.localYOffset;
  mesh.userData.bossStockScale ??= mesh.userData.baseScale ?? mesh.scale.x;
  cart.bossLift = (scale-1) * (restY+visualOffset);
  mesh.userData.baseScale = mesh.userData.bossStockScale * scale;
  resetCartPulseScale(mesh);
  return true;
}
