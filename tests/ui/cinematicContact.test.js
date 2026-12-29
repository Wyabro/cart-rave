// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import * as T from "three";
import { createCartContact, satinMouth } from "../../src/levels/expressionCast.js";

it("keeps the wheel shadow level through a scaled wheelie and a reverse seek", () => {
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    save() {}, restore() {}, translate() {}, scale() {}, fillRect() {},
    createRadialGradient() { return { addColorStop() {} }; },
  });
  const base = new T.Group();
  const swivelPivot = new T.Group();
  swivelPivot.position.set(.733, .316, -.568);
  try {
    const contact = createCartContact(base, [{ c: { swivelPivot } }]);
    const [shadow] = base.children;
    const disposals = [shadow.geometry, shadow.material, shadow.material.map].map(o => vi.spyOn(o, "dispose"));
    expect(shadow.visible).toBe(false);
    function sample(height, pitch, scale) {
      base.position.set(-.3, height, 4);
      base.rotation.set(pitch, 1.6, 0, "YXZ");
      base.scale.setScalar(scale);
      contact.update();
      expect(shadow.visible).toBe(true);
      expect(shadow.userData.noShadow).toBe(true);
      expect(shadow.getWorldDirection(new T.Vector3()).y).toBeCloseTo(1);
      expect(shadow.getWorldPosition(new T.Vector3()).y).toBeCloseTo(.034 * scale);
      return shadow.material.opacity;
    }
    const resting = sample(0, 0, 1);
    expect(sample(.26, .2, 1.2)).toBeLessThan(resting);
    expect(sample(0, 0, 1)).toBe(resting);
    contact.dispose();
    expect(base.children).toHaveLength(0);
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce();
  } finally {
    canvas.mockRestore();
  }
});

it("keeps authored lip travel and corrects only brow placement", () => {
  const root = new T.Group();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([-.1,0,0, .1,0,0, 0,.217,0],3));
  geometry.morphAttributes.position = [new T.Float32BufferAttribute([-.1,.04,0, .1,.04,0, .03,.28,0],3)];
  geometry.morphAttributes.position[0].name="charge";
  for(const name of ["boost","hit","fall","hop"]){
    const target=geometry.attributes.position.clone();
    target.name=name;
    geometry.morphAttributes.position.push(target);
  }
  const face = new T.Mesh(geometry,new T.MeshStandardMaterial());
  face.name = "tripo_part_7";
  root.add(face);
  const paint=new T.MeshStandardMaterial({color:0x2bff7a,emissiveIntensity:1.25,toneMapped:false});
  const body=new T.Mesh(geometry,paint);
  body.userData.raveGltfPartRole="body";
  root.add(body);
  const release = satinMouth(root,"earl");
  const pose = face.geometry.morphAttributes.position[0];
  expect(geometry.attributes.position.getY(2)).toBeCloseTo(.217);
  for(const neutral of [face.geometry.attributes.position,...face.geometry.morphAttributes.position.slice(1,3)]){
    expect(neutral.getY(2)).toBeCloseTo(.298,4);
  }
  expect(pose.getY(2)).toBeCloseTo(.298,4);
  expect(pose.getX(2)).toBeCloseTo(.03);
  expect(pose.getX(0)).toBeCloseTo(-.1);
  expect(geometry.morphAttributes.position[0].getX(0)).toBeCloseTo(-.1);
  release();
  expect(face.geometry).toBe(geometry);
  expect(body.material).toBe(paint);
  for(const night of [false,true]){
    const restore=satinMouth(root,"gary",night);
    expect(body.material.toneMapped).toBe(false);
    expect(body.material.color.getHex()).toBe(0x2bff7a);
    expect(body.material.emissiveIntensity).toBeCloseTo(night?.9:1.25);
    expect(paint.emissiveIntensity).toBe(1.25);
    restore();
    expect(body.material).toBe(paint);
  }
  paint.dispose();
  face.material.dispose();
  geometry.dispose();
});
