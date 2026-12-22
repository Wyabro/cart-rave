import {expect, it, vi} from "vitest";
import * as T from "three";
import {applyCartWear} from "../../src/carts/cartWear.js";
import {createStoreCasters} from "../../src/levels/storeCasters.js";

it("batches matching reflected parts with their own motion and wear and restores the originals",()=>{
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(60,1,.1,100);
  camera.position.set(0,2,8);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const geometry=new T.BoxGeometry();
  const parts=[0,1,100,-1,-2].map(x=>{
    const cart=new T.Group();
    scene.add(cart);
    cart.userData.isRaveGltf=true;
    const material=new T.MeshPhysicalMaterial();
    applyCartWear(material,"wheel",geometry,1);
    const wheel=new T.Mesh(geometry,material);
    wheel.userData.raveGltfPartRole="wheel";
    cart.add(wheel);
    cart.position.set(x,1,0);
    wheel.rotation.x=x;
    return wheel;
  });
  parts[3].material.roughness=.25;
  parts[4].material.color.setHex(0xffcc00);
  scene.updateMatrixWorld();
  const fx=createStoreCasters(scene);
  fx.begin(camera);
  const group=scene.getObjectByName("store-mirror-casters");
  const batch=group.children[0];
  expect(batch.count).toBe(2);
  expect(parts[3].visible).toBe(true);
  expect(parts[4].visible).toBe(true);
  for(let i=0;i<2;i++){
    expect(parts[i].visible).toBe(false);
    const matrix=new T.Matrix4();
    batch.getMatrixAt(i,matrix);
    expect(matrix.elements).toEqual(Array.from(new Float32Array(parts[i].matrixWorld.elements)));
    const seed=parts[i].material.userData.cartWearUniforms.uWearSeed.value;
    expect(batch.geometry.attributes.storeWearSeed.getX(i)).toBeCloseTo(seed.x);
    expect(parts[i].material.defines.STORE_REFLECTED_CASTERS).toBeUndefined();
  }
  fx.end();
  expect(parts.every(o=>o.visible)).toBe(true);
  expect(group.visible).toBe(false);
  parts[0].parent.position.y=-.4;
  scene.updateMatrixWorld();
  fx.begin(camera);
  expect(parts[0].visible).toBe(false);
  expect(batch.count).toBe(2);
  fx.end();
  expect(parts[0].visible).toBe(true);
  // storeMirrorPass hides the cart after its last part clears the floor.
  parts[0].parent.visible=false;
  fx.begin(camera);
  expect(batch.count).toBe(1);
  fx.end();
  const dispose=vi.spyOn(geometry,"dispose");
  fx.dispose();
  expect(group.parent).toBeNull();
  expect(dispose).not.toHaveBeenCalled();
});
