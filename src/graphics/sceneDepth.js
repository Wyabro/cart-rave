import { DepthTexture } from "three";

// AO and arena lighting can join or leave independently. Borrow any depth
// attachment supplied by the composer without taking ownership of it.
const users = new WeakMap();

/** @param {import("three").WebGLRenderTarget[]} targets */
export function retainSceneDepth(targets) {
  const attachments = targets.map(target => {
    if (!target.depthTexture) {
      target.dispose();
      target.depthTexture = new DepthTexture(target.width, target.height);
      users.set(target.depthTexture, 0);
    }
    const depth = target.depthTexture;
    if (users.has(depth)) users.set(depth, users.get(depth) + 1);
    return { target, depth };
  });
  return () => {
    for (const { target, depth } of attachments.splice(0)) {
      if (!users.has(depth)) continue;
      const remaining = users.get(depth) - 1;
      if (remaining) {
        users.set(depth, remaining);
        continue;
      }
      users.delete(depth);
      if (target.depthTexture === depth) {
        target.dispose();
        target.depthTexture = null;
      }
      depth.dispose();
    }
  };
}
