import * as T from "three";
import {afterEach, expect, it, vi} from "vitest";
import {buildProduceBay} from "../../src/levels/produceBay.js";
import {loadStockProp} from "../../src/levels/stockProps.js";

vi.mock("../../src/levels/stockProps.js", () => ({loadStockProp:vi.fn()}));
vi.mock("../../src/levels/produceProps.js", () => ({
  supervisorBadge:vi.fn(), lettering:vi.fn(), stockSoup:vi.fn(), fruitNest:()=>new T.Group(),
}));
vi.mock("../../src/levels/storeStaging.js", () => ({
  buildBoothStagingAtlasTexture:()=>new T.Texture(), remapGeometryUvV:vi.fn(),
  shippingLabelGeometry:()=>new T.BoxGeometry(), storeCrateGeometry:()=>new T.BoxGeometry(),
}));
vi.mock("../../src/levels/displayBananas.js", () => ({
  displayBananas:()=>Array.from({length:7},()=>new T.Group()),
}));
vi.mock("../../src/progression/cupPlayerName.js", () => ({cupPlayerName:()=>"Player"}));

afterEach(()=>{
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function scene(flags,unavailable=false){
  const pen={fillRect(){},strokeRect(){},fillText(){},beginPath(){},ellipse(){},arc(){},fill(){},
    createLinearGradient:()=>({addColorStop(){}})};
  vi.stubGlobal("document",{createElement:()=>({getContext:()=>pen})});
  const world=new T.Scene(), cast={player:{body:new T.Group()},karen:{body:new T.Group()}};
  const group=(parent,x=0,y=0,z=0)=>{
    const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
  };
  const box=(parent,x,y,z,w,h,d)=>{
    const m=group(parent,x,y,z);
    m.material={};
    m.scale.set(w,h,d);
    return m;
  };
  loadStockProp.mockImplementation(async kind=>{
    if(unavailable)return null;
    const model=new T.Group();
    model.name="StockProp:"+kind;
    model.add(new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial()));
    if(kind==="rack")model.add(new T.Mesh(new T.BoxGeometry(1,.623,1).translate(0,-.0205,0),new T.MeshStandardMaterial()));
    return model;
  });
  const signal=new AbortController().signal;
  await buildProduceBay({world,cast,box,group,pass:2,signal,own:x=>x,...flags}).ready;
  world.updateMatrixWorld(true);
  return world;
}

it.each([{}, {award:true}, {missing:true}, {refreshments:true}])("supports all carton rows and keeps the forklift on its mark %j",async flags=>{
  const world=await scene(flags);
  const [posts,decks]=world.getObjectsByProperty("name","StockProp:rack");
  const cartons=world.getObjectByName("StockCartons");
  expect(posts.count).toBe(flags.award?18:10);
  expect(decks.count*6).toBe(cartons.count);
  expect(loadStockProp).toHaveBeenCalledTimes(5);
  const deck=new T.Matrix4(),parcel=new T.Matrix4();
  for(let i=0;i<cartons.count;i++){
    cartons.getMatrixAt(i,parcel);
    decks.getMatrixAt(Math.floor(i/6),deck);
    const top=new T.Vector3(0,i%6<3?-.332:.291,0).applyMatrix4(deck);
    const bottom=new T.Vector3(0,-.5,0).applyMatrix4(parcel);
    expect(top.y).toBeCloseTo(bottom.y,4);
  }
  const bounds=name=>new T.Box3().setFromObject(world.getObjectByName("StockProp:"+name),true);
  expect(bounds("table").max.y).toBeCloseTo(.92);
  const truck=bounds("lifttruck");
  expect(truck.min.y).toBeCloseTo(0);
  expect(truck.min.z).toBeGreaterThan(-4.53);
  if(flags.missing)expect(truck.max.z).toBeLessThan(-3.12);
  if(flags.award)expect(truck.max.x).toBeLessThan(4.77);
  expect(truck.intersectsBox(bounds("table"))).toBe(false);
});

it("keeps all four shelves and the soup stand when requests fail",async()=>{
  const world=await scene({},true);
  expect(world.getObjectByName("FallbackCartons").count).toBe(60);
  expect(world.getObjectByName("StockProp:lifttruck")).toBeUndefined();
  const parts=[];
  world.traverse(m=>parts.push(m));
  expect(parts.filter(m=>m.scale.y===.095&&m.scale.x===2.11)).toHaveLength(20);
  expect(parts.some(m=>m.scale.x===.65&&m.position.y===.885)).toBe(true);
});
