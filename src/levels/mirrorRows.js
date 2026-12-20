import * as T from "three";

// The mirror is horizontal. Rows above its highest projected corner cannot
// contribute to the glass. Keep the original viewport, texel spacing and blur.
export function limitMirrorRows(mirror, targetFor, topDown, blurY = .005) {
  const before = mirror.onBeforeRender;
  const clip = new T.Matrix4();
  const corner = new T.Vector4();
  mirror.geometry.computeBoundingBox();
  const {min,max} = mirror.geometry.boundingBox;
  const corners = [];
  for (const z of min.z === max.z ? [min.z] : [min.z,max.z]) {
    for (const x of [min.x,max.x]) for (const y of [min.y,max.y]) corners.push([x,y,z]);
  }
  mirror.onBeforeRender = function(renderer, scene, camera, ...args) {
    const target = targetFor(camera);
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(this.matrixWorld);
    let upper = -1;
    for (const [x,y,z] of corners) {
      corner.set(x,y,z,1).applyMatrix4(clip);
      if (corner.w > 0) upper = Math.max(upper,corner.y/corner.w);
      // Behind the eye, y <= -abs(w) guarantees y <= upper*w for any visible upper.
      else if (corner.y > corner.w) upper = 1;
    }
    const height = Math.min(target.height, Math.ceil((upper*.5+.5+blurY)*target.height)+2);
    target.scissor.set(0,topDown ? target.height-height : 0,target.width,height);
    target.scissorTest = height < target.height;
    before.call(this,renderer,scene,camera,...args);
  };
  return mirror;
}
