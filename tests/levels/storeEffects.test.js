// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { triggerArenaKoFlash, resetArenaReactiveLights, setArenaSuddenDeathMode } from "../../src/levels/arenaReactiveLights.js";
import * as T from "three";
import { buildStoreTileTexture, createStoreEffects } from "../../src/levels/storeEffects.js";

const options = vi.hoisted(() => ({impactFlashesEnabled:true}));
vi.mock("../../src/stores/settingsStore.js", () => ({ settingsStore:{getState:()=>options} }));

beforeEach(() => {
  options.impactFlashesEnabled=true;
  const gradient=()=>({ addColorStop(){} });
  vi.spyOn(HTMLCanvasElement.prototype,"getContext").mockReturnValue({
    createRadialGradient:gradient,createLinearGradient:gradient,fillRect(){},fillText(){},
    translate(){},beginPath(){},arc(){},stroke(){},
  });
});
afterEach(()=>vi.restoreAllMocks());

function setup(reduced=false, tsl=null, belowFloor=[]) {
  vi.spyOn(window,"matchMedia").mockReturnValue({matches:reduced});
  const scene=new T.Scene();
  const floor=new T.Mesh(new T.PlaneGeometry(6,6,2,2).rotateX(-Math.PI/2));
  // Leave two triangles out, as the production mesh does over each shaft.
  floor.geometry.setIndex(Array.from(floor.geometry.index.array.slice(6)));
  const fx=createStoreEffects(scene,floor,{
    size:2,CEILING_FIXTURE_Y:14.28,belowFloor,
    fixtureWorldXZ:(i,j)=>({x:i*12,z:j*12}),
    getCeilingPanelKind:(i,j)=>i===1?"dead":j===0?"buzz":"lit",
  },tsl);
  fx.applyQualityTier({reflector:true,skyExtras:true,dustMul:1});
  return {scene,floor,fx,get:n=>scene.getObjectByName("store-"+n)};
}

it("keeps tile scale and reuses the exact openings in the reflection and light pools",()=>{
  const map=buildStoreTileTexture();
  expect(map.repeat.toArray()).toEqual([.75,.75]);
  expect([map.wrapS,map.wrapT]).toEqual([T.RepeatWrapping,T.RepeatWrapping]);
  map.dispose();
  const {floor,fx,get,scene}=setup();
  const mirror=get("reflection");
  expect(mirror.geometry.index.array).toEqual(floor.geometry.index.array);
  expect(get("lighting").children.at(-1).geometry.index.array).toEqual(floor.geometry.index.array);
  const dispose=vi.spyOn(mirror.getRenderTarget(),"dispose");
  for(let i=0;i<300;i++)fx.update(i*20);
  const count=get("dust").children[0].geometry.instanceCount;
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(315);
  fx.applyQualityTier({reflector:false,skyExtras:false,dustMul:.35});
  expect(get("reflection")).toBeUndefined();
  expect(dispose).toHaveBeenCalledOnce();
  expect(get("air").visible).toBe(false);
  fx.dispose();
  expect(scene.children).toHaveLength(0);
});

it("suppresses sparks and freezes the dim diffuser when flashes are disabled",()=>{
  const {fx,get}=setup();
  fx.update(100);
  expect(get("sparks").visible).toBe(true);
  options.impactFlashesEnabled=false;
  expect(fx.steady).toBe(true);
  expect(fx.reducedMotion).toBe(false);
  fx.update(200);
  expect(get("sparks").visible).toBe(false);
  const panel=get("lighting").children[0];
  const color=panel.material.color.clone();
  fx.update(19200);
  expect(panel.material.color).toEqual(color);
  expect(get("sparks").visible).toBe(false);
  fx.dispose();
});

it("keeps paper motion and sparks off under reduced motion",()=>{
  const {fx,get}=setup(true);
  expect(fx.reducedMotion).toBe(true);
  expect(fx.steady).toBe(true);
  fx.update(100);
  const positions=()=>get("paper").children.map(mesh=>mesh.position.toArray());
  const still=positions();
  fx.update(19100);
  expect(positions()).toEqual(still);
  expect(get("sparks").visible).toBe(false);
  fx.dispose();
});

it("tints dim fixtures on a KO and keeps Sudden Death readable with flashes off",()=>{
  const {fx,get}=setup();
  const panel=get("lighting").children[0].material.color;
  const wash=get("lighting").children.at(-1).material.color;
  try {
    triggerArenaKoFlash(0x22e6ff);
    fx.update(100);
    expect(panel.b).toBeGreaterThan(panel.r);
    expect(wash.b).toBeGreaterThan(wash.r);
    options.impactFlashesEnabled=false;
    fx.update(100);
    expect(panel.b).toBe(panel.r);
    setArenaSuddenDeathMode(true);
    fx.update(100);
    expect(panel.r).toBeGreaterThan(panel.b);
    expect(wash.r).toBeGreaterThan(wash.b);
    resetArenaReactiveLights();
    fx.update(100);
    expect(panel.b).toBe(panel.r);
    expect(wash.toArray()).toEqual([1,1,1]);
  } finally {
    resetArenaReactiveLights();
    fx.dispose();
  }
});

it.each([["low",4],["medium",8],["high-lite",16],["high",16],["ultra",16]])(
  "caps two packaging bursts on %s and releases the scene listener",
  (tier,capacity)=>{
    options.qualityTier=tier;
    const {fx,scene}=setup();
    const slips=scene.getObjectByName("sale-receipts");
    const scraps=scene.getObjectByName("carton-scraps");
    const impact={type:"store-impact",position:{x:2,y:.5,z:3}};
    const clock=vi.spyOn(performance,"now").mockReturnValue(100);
    try {
      for(let i=0;i<4;i++)scene.dispatchEvent(impact);
      clock.mockReturnValue(300);
      fx.update(300);
      expect(slips.count).toBe(capacity);
      expect(scraps.count).toBe(capacity);
      expect(slips.visible).toBe(true);
      clock.mockReturnValue(2000);
      fx.update(2000);
      expect(slips.visible).toBe(false);
      expect(scraps.visible).toBe(false);
    } finally {
      delete options.qualityTier;
      fx.dispose();
    }
    expect(slips.parent).toBeNull();
    expect(scraps.parent).toBeNull();
    expect(scene._listeners["store-impact"]).toHaveLength(0);
  },
);

it("suppresses the packaging burst with reduced motion",()=>{
  const {fx,scene}=setup(true);
  scene.dispatchEvent({type:"store-impact",position:{x:1,y:0,z:2}});
  fx.update(100);
  expect(scene.getObjectByName("sale-receipts").visible).toBe(false);
  fx.dispose();
});

it("keeps partly visible carts and restores mirror exclusions after a failed draw",()=>{
  const shaft=new T.Group(), pit=new T.Group();
  pit.visible=false;
  let draw;
  const {scene,fx}=setup(false,null,[shaft,pit]);
  scene.add(shaft,pit);
  const cart=new T.Group();
  cart.userData.isRaveGltf=true;
  cart.add(new T.Mesh(new T.BoxGeometry(1,2,1)));
  scene.add(cart);
  const mirror=scene.getObjectByName("store-reflection");
  const camera=new T.PerspectiveCamera(55,16/9,.1,100);
  camera.position.set(0,3,6);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld();
  const renderer={xr:{enabled:false},shadowMap:{autoUpdate:false},
    getRenderTarget:()=>{draw();throw new Error("capture failed");}};
  for (const y of [-.4,-5]) {
    cart.position.y=y;
    scene.updateMatrixWorld();
    draw=()=>{
      expect(scene.matrixWorldAutoUpdate).toBe(false);
      expect(shaft.visible).toBe(false);
      expect(cart.visible).toBe(y> -1);
    };
    expect(()=>mirror.onBeforeRender(renderer,scene,camera)).toThrow("capture failed");
    expect(scene.matrixWorldAutoUpdate).toBe(true);
    expect(cart.visible).toBe(true);
    expect(shaft.visible).toBe(true);
    expect(pit.visible).toBe(false);
    mirror.visible=true;
  }
  fx.dispose();
});

it("adds deterministic scuff pairs only to the preview and keeps the tile UV scale", () => {
  const ctx = document.createElement("canvas").getContext("2d");
  const arc = vi.spyOn(ctx, "arc");
  const original = buildStoreTileTexture();
  const count = arc.mock.calls.length;
  arc.mockClear();
  const first = buildStoreTileTexture(true);
  const calls = arc.mock.calls.slice();
  expect(calls).toHaveLength(count + 32);
  expect(first.repeat).toEqual(original.repeat);
  arc.mockClear();
  const second = buildStoreTileTexture(true);
  expect(arc.mock.calls).toEqual(calls);
  for (const texture of [original, first, second]) texture.dispose();
});
