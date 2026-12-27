import { describe, expect, it, vi } from "vitest";
import { Box3, BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, Texture, Vector3 } from "three";
import * as stockProps from "../../src/levels/stockProps.js";
import { buildBreakRoom } from "../../src/levels/breakRoom.js";

function meshData(scene) {
  const meshes = [];
  scene.traverse(child => {
    if (child.isMesh) meshes.push(child);
  });
  return meshes;
}

describe("Employee break room", () => {
  it("keeps each loaded machine on its mark, with independent failure and disposal", async () => {
    const released=[];
    const load=vi.spyOn(stockProps,"loadStockProp").mockImplementation(async (kind,own)=>{
      if(kind==="cooler")return null;
      const group=new Group();
      group.name=kind;
      const mesh=new Mesh(new BoxGeometry(),new MeshStandardMaterial({vertexColors:true}));
      if(kind==="vending")mesh.material.name="m_trans__glass__clean_a01";
      group.add(mesh);
      released.push(vi.spyOn(mesh.geometry,"dispose"),vi.spyOn(mesh.material,"dispose"));
      own({dispose(){mesh.geometry.dispose();mesh.material.dispose();}});
      return group;
    });
    const room=buildBreakRoom({},{stock:["coffee","cooler","vending"]});
    try {
      await room.ready;
      expect(load.mock.calls.map(args=>args[0]).sort()).toEqual(["coffee","cooler","vending"]);
      const vending=room.scene.getObjectByName("vending");
      const brewer=room.scene.getObjectByName("coffee");
      expect(vending.children).toHaveLength(1);
      expect(brewer.children).toHaveLength(1);
      expect(vending.children[0].material).toMatchObject({transparent:true,depthWrite:false});
      room.scene.updateMatrixWorld(true);
      // Both machines face local +X in the GLBs. In the room,
      // their controls need to point away from the left wall.
      for(const model of [vending,brewer]){
        const facing=new Vector3(1,0,0).transformDirection(model.matrixWorld);
        expect(facing.x).toBeCloseTo(1,4);
      }
      expect(new Box3().setFromObject(vending).min.y).toBeCloseTo(.003,3);
      expect(new Box3().setFromObject(brewer).min.y).toBeCloseTo(1.213,3);
      expect(room.scene.getObjectByName("Water cooler")).toBeDefined();
    }finally {
      room.dispose();
      room.dispose();
      load.mockRestore();
    }
    for(const release of released)expect(release).toHaveBeenCalledOnce();
  });

  it("keeps maintenance props behind the side rails and shares one cup stack",async()=>{
    const load=vi.spyOn(stockProps,"loadStockProp").mockImplementation(async(kind,own)=>{
      const model=new Group();
      model.name=kind;
      const mesh=new Mesh(new BoxGeometry(),new MeshStandardMaterial());
      own({dispose(){mesh.geometry.dispose();mesh.material.dispose();}});
      model.add(mesh);
      return model;
    });
    const room=buildBreakRoom({},{stock:["cup","cup","toolcart","wetfloor","bin"]});
    const release=vi.fn();
    try{
      await room.ready;
      expect(load).toHaveBeenCalledTimes(4);
      const stack=room.scene.getObjectByName("cup").children[0];
      expect(stack.isInstancedMesh).toBe(true);
      expect(stack.count).toBe(5);
      expect(room.coffeeCup.geometry).toBe(stack.geometry);
      expect(room.coffeeCup.material).toBe(stack.material);
      stack.addEventListener("dispose",release);
      room.scene.updateMatrixWorld(true);
      for(const kind of ["toolcart","wetfloor","bin"]){
        const bounds=new Box3().setFromObject(room.scene.getObjectByName(kind));
        expect(kind==="bin"?-bounds.max.x:bounds.min.x).toBeGreaterThan(6.6);
        expect(bounds.min.y).toBeCloseTo(.003,2);
      }
    }finally{
      room.dispose();
      room.dispose();
      load.mockRestore();
    }
    expect(release).toHaveBeenCalledOnce();
  });

  it("cancels outstanding machines when leaving before the set is ready",async()=>{
    const signals=[];
    const load=vi.spyOn(stockProps,"loadStockProp").mockImplementation(async(kind,own,signal)=>{
      signals.push(signal);
      return null;
    });
    try{
      const room=buildBreakRoom({},{stock:["vending"]});
      room.dispose();
      await room.ready;
      expect(load.mock.calls.map(args=>args[0])).toEqual(["vending"]);
      expect(signals.every(signal=>signal.aborted)).toBe(true);
      expect(meshData(room.scene)).toHaveLength(0);
    }finally{load.mockRestore();}
  });

  it("keeps Kevin’s spot and changes the fridge only at the two story events", () => {
    for(const [dennisMissing,garyDefeated] of [[false,false],[true,false],[true,true]]){
      const room=buildBreakRoom({completed:5,dennisMissing,garyDefeated,reducedMotion:true});
      const find=name=>room.scene.getObjectByName(name);
      expect(find("kevin parking").parent.position.x).toBe(-3.54);
      expect(!!find("Dennis")).toBe(!dennisMissing);
      expect(!!find("Sunglasses milk")).toBe(garyDefeated);
      const door=find("Fridge door");
      const y=door.position.y;
      room.update(.01,1,true);
      expect(door.position.y).toBeLessThan(y);
      room.dispose();
    }
  });

  it("moves security in for Chapter 2 and leaves the log out once Earl is beaten", () => {
    for (const [chapter, earlDefeated] of [[1, false], [2, false], [2, true]]) {
      const room = buildBreakRoom({ chapter, earlDefeated, completed: 5, garyDefeated: true, dennisMissing: true });
      expect(!!room.scene.getObjectByName("Break room camera")).toBe(chapter === 2);
      expect(!!room.scene.getObjectByName("Photocopied log")).toBe(earlDefeated);
      expect(room.scene.getObjectByName("wayne parking")).toBeUndefined();
      expect(room.scene.getObjectByName("karen parking")).toBeUndefined();
      expect(room.scene.getObjectByName("gary parking")?.parent.position.x).toBe(chapter === 2 ? 2.84 : undefined);
      expect(meshData(room.scene).length).toBeLessThan(80);
      room.dispose();
    }
  });

  it("keeps the Scene 4 photo after Match 2, including a failed qualifier", () => {
    for (const completed of [1, 2, 5]) {
      const room = buildBreakRoom({ completed, qualified: false });
      expect(!!room.scene.getObjectByName("Gary and Dennis")).toBe(completed >= 2);
      room.dispose();
    }
  });

  it("keeps the overhead ceiling and fluorescents visible in Free Drive and on exit", () => {
    const room = buildBreakRoom();
    const ceiling = room.scene.getObjectByName("Ceiling");
    expect(ceiling.visible).toBe(true);
    room.setDriving(true);
    expect(ceiling.visible).toBe(true);
    room.setDriving(false);
    expect(ceiling.visible).toBe(true);
    const hemi = room.scene.children.find(child => child.isHemisphereLight);
    expect(hemi.intensity).toBeCloseTo(1.05, 2);
    expect(room.scene.background.getHex()).toBe(0x141528);
    room.dispose();
  });

  it("borrows the player cart atlas, rolls 36 tires and releases only local copies", async () => {
    const cart=new Group(), geometry=new BoxGeometry(.3,.3,.1);
    const material=new MeshStandardMaterial({map:new Texture()});
    const source=[material,geometry,material.map].map(asset=>vi.spyOn(asset,"dispose"));
    for(let i=0;i<24;i++){
      const part=new Mesh(geometry,material);
      part.name="tripo_part_"+i;
      part.position.set(i*.01,0,.3);
      cart.add(part);
    }
    const room=buildBreakRoom({}, {cartSource:Promise.resolve(cart)});
    await room.ready;
    const train=room.scene.getObjectByName("Cart return");
    const baskets=train.getObjectByName("Return baskets"), wheels=train.getObjectByName("Return wheels");
    expect(baskets.count).toBe(9);
    expect(baskets.material.map).toBe(material.map);
    expect(baskets.geometry).not.toBe(geometry);
    expect(wheels.count).toBe(36);
    const positions=wheels.instanceMatrix.array.slice();
    room.update(.01,1);
    expect(wheels.instanceMatrix.array).not.toEqual(positions);
    room.update(.01,0);
    expect(wheels.instanceMatrix.array).toEqual(positions);
    const local=[wheels,wheels.geometry,wheels.material,baskets.geometry,baskets.material]
      .map(asset=>vi.spyOn(asset,"dispose"));
    room.dispose();
    for(const dispose of local)expect(dispose).toHaveBeenCalledOnce();
    for(const dispose of source)expect(dispose).not.toHaveBeenCalled();
    expect(cart.children).toHaveLength(24);
    const still=buildBreakRoom({reducedMotion:true},{cartSource:Promise.resolve(cart)});
    await still.ready;
    const paused=still.scene.getObjectByName("Return wheels");
    const version=paused.instanceMatrix.version;
    still.update(.25,7);
    still.update(.25,20);
    expect(paused.instanceMatrix.version).toBe(version);
    expect(still.scene.getObjectByName("Cart return").visible).toBe(true);
    still.dispose();
    for(const dispose of source)expect(dispose).not.toHaveBeenCalled();
    material.dispose();geometry.dispose();material.map.dispose();
  });

  it("keeps the fallback train when loading fails and ignores late arrivals", async () => {
    const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
    try{
      const room=buildBreakRoom({}, {cartSource:Promise.reject(new Error("offline"))});
      await room.ready;
      const cart=room.scene.getObjectByName("Cart return");
      expect(cart.children.some(group=>group.isGroup&&group.visible&&group.children.length>0)).toBe(true);
      expect(warn).toHaveBeenCalled();
      room.dispose();
      const closed=buildBreakRoom({}, {cartSource:Promise.resolve(new Group())});
      closed.dispose();
      await closed.ready;
      expect(meshData(closed.scene)).toHaveLength(0);
    }finally{warn.mockRestore();}
  });

  it("keeps a single motionless cart train and steady tube under reduced motion", () => {
    const room = buildBreakRoom({ reducedMotion: true, flashes: true });
    const cart = room.scene.getObjectByName("Cart return");
    const tube = room.scene.getObjectByName("Old fluorescent");
    const initial = cart.position.clone();
    expect(room.update(.01, 6.3)).toBe(false);
    expect(tube.intensity).toBe(14);
    room.update(.01, 20);
    expect(cart.position).toEqual(initial);
    expect(cart.visible).toBe(true);
    room.dispose();
  });

  it("stops a brownout and moving fixtures when motion changes mid-visit", () => {
    const progress = { reducedMotion: false, flashes: true };
    const room = buildBreakRoom(progress);
    const find = name => room.scene.getObjectByName(name);
    try {
      room.update(.016, 6.3);
      expect(find("Old fluorescent").intensity).toBeCloseTo(8);
      progress.reducedMotion = true;
      room.update(.016, 6.31, true, true);
      expect(find("Old fluorescent").intensity).toBe(14);
      expect(find("Fridge door").position.y).toBe(-1);
      expect(find("Microwave steam").visible).toBe(false);
      expect(find("Cart return").position.x).toBe(-.88);
      room.update(.016, 7.65);
      expect(find("Foil sparks").visible).toBe(false);
      expect(find("Cart return").position.x).toBe(-.88);
      progress.reducedMotion = false;
      room.update(.016, 7.7);
      expect(find("Cart return").position.x).not.toBe(-.88);
      expect(find("Foil sparks").visible).toBe(true);
    } finally { room.dispose(); }
  });

  it("passes the window, then leaves it clear without affecting the lights when flashes are off", () => {
    const room = buildBreakRoom({ flashes: false });
    const train = room.scene.getObjectByName("Cart return");
    expect(room.update(.016, 1.5)).toBe(false);
    expect(room.update(.016, 1.6)).toBe(true);
    expect(room.update(.016, 6.3)).toBe(false);
    expect(Math.abs(train.position.x)).toBeLessThan(1);
    expect(room.scene.getObjectByName("Old fluorescent").intensity).toBe(14);
    room.update(.016, 10);
    expect(train.visible).toBe(false);
    expect(room.update(.016, 29.1)).toBe(false);
    expect(room.update(.016, 30.6)).toBe(true);
    room.dispose();
  });

  it("adds campaign souvenirs with bounded geometry and preserves the save", () => {
    const first = buildBreakRoom();
    const progress = Object.freeze({
      completed: 5, qualified: true, complaints: 1000, wins: 2, champion: true, secretWin: true,
    });
    const last = buildBreakRoom(progress);
    last.update(.016, 18);
    expect(last.scene.getObjectByName("Lunch tray").visible).toBe(true);
    expect(last.scene.getObjectByName("Cart return").visible).toBe(false);
    expect(first.scene.getObjectByName("Lunch tray")).toBeUndefined();
    const meshes = meshData(last.scene);
    expect(meshes.length).toBeGreaterThan(meshData(first.scene).length);
    expect(meshes.length).toBeLessThan(80);
    for (const { geometry } of meshes) {
      geometry.computeBoundingSphere();
      expect(Number.isFinite(geometry.boundingSphere.radius)).toBe(true);
    }
    first.dispose();
    last.dispose();
  });

  it("releases its own geometry and materials once and leaves the caller's actors alone", () => {
    const room = buildBreakRoom({ completed: 3 });
    const actor = new Object3D();
    room.scene.add(actor);
    const resources = new Set(meshData(room.scene).flatMap(m => [m.geometry,m.material]));
    const calls = [...resources].map(resource => vi.spyOn(resource,"dispose"));
    room.dispose();
    room.dispose();
    for (const call of calls) expect(call).toHaveBeenCalledOnce();
    expect(actor.parent).toBe(room.scene);
    expect(meshData(room.scene)).toHaveLength(0);
  });

  it("keeps the photocopied log and safety sign clear of shelf and punch clock geometry", () => {
    const room = buildBreakRoom({ chapter: 2, completed: 5, champion: true, earlDefeated: true, dennisMissing: true });
    room.scene.updateMatrixWorld(true);

    const logBox = new Box3().setFromObject(room.scene.getObjectByName("Photocopied log"));
    const shelfCanopy = new Box3(new Vector3(7.535, 1.94, -1.46), new Vector3(7.915, 2.04, 2.66));
    const shelfBackboard = new Box3(new Vector3(7.855, 1.12, -1.38), new Vector3(7.895, 1.94, 2.58));
    const championPlaque = new Box3(new Vector3(7.89, 2.818, 0.07), new Vector3(7.93, 3.432, 2.35));
    const microwaveRules = new Box3(new Vector3(7.87, 2.66, 3.39), new Vector3(7.91, 3.44, 4.77));
    expect(logBox.min.y).toBeGreaterThan(2.1);
    expect(logBox.intersectsBox(shelfCanopy)).toBe(false);
    expect(logBox.intersectsBox(shelfBackboard)).toBe(false);
    expect(logBox.intersectsBox(championPlaque)).toBe(false);
    expect(logBox.intersectsBox(microwaveRules)).toBe(false);

    const safetyBox = new Box3().setFromObject(room.scene.getObjectByName("Safety sign"));
    const clockBackboard = new Box3(new Vector3(-6.92, 0.555, -5.94), new Vector3(-4.88, 3.305, -5.86));
    expect(safetyBox.max.x).toBeLessThan(clockBackboard.min.x);
    expect(safetyBox.intersectsBox(clockBackboard)).toBe(false);
    room.dispose();
  });

  it("gates microwave burrito, turntable, sparks and steam fade cleanly on door state", () => {
    const room = buildBreakRoom({ flashes: true, reducedMotion: false });
    const door = room.scene.getObjectByName("Microwave door");
    const plate = room.scene.getObjectByName("Turntable");
    const burrito = room.scene.getObjectByName("Burrito");
    const sparks = room.scene.getObjectByName("Foil sparks");
    const steam = room.scene.getObjectByName("Microwave steam");

    // Door starts shut: turntable integrates by dt and sparks fire on the beat.
    room.update(0.05, 0.05, false, false);
    expect(burrito.visible).toBe(true);
    expect(sparks.visible).toBe(true);
    expect(plate.rotation.y).toBeCloseTo(0.07, 5);

    // Opening the door hides the burrito and sparks; steam fades smoothly past 1.6s and stops by 2.0s.
    room.update(0.1, 1.0, false, true);
    expect(burrito.visible).toBe(false);
    expect(sparks.visible).toBe(false);
    room.update(0.25, 2.75, false, true); // age = 1.75
    expect(steam.visible).toBe(true);
    room.update(0.25, 3.0, false, true); // age = 2.0
    expect(steam.visible).toBe(false);

    // Closing the door keeps burrito/sparks/turntable paused while the door is still swinging shut.
    const angleBeforeClose = plate.rotation.y;
    room.update(0.05, 3.85, false, false); // elapsed % 1.9 = 0.05 (spark beat window), door still wide open
    expect(Math.abs(door.rotation.y)).toBeGreaterThanOrEqual(0.15);
    expect(burrito.visible).toBe(false);
    expect(sparks.visible).toBe(false);
    expect(plate.rotation.y).toBeCloseTo(angleBeforeClose, 5);

    // Once the door settles near shut, burrito reappears and turntable integrates from previous angle (no jump to elapsed*1.4).
    for (let i = 0; i < 12; i += 1) room.update(0.05, 3.9 + i * 0.05, false, false);
    expect(Math.abs(door.rotation.y)).toBeLessThan(0.15);
    expect(burrito.visible).toBe(true);
    expect(plate.rotation.y).toBeGreaterThan(angleBeforeClose);
    expect(plate.rotation.y).toBeLessThan(2);

    // InstancedMesh.dispose() is invoked on room.dispose().
    const instancedDispose = vi.spyOn(InstancedMesh.prototype, "dispose");
    try {
      room.dispose();
      expect(instancedDispose).toHaveBeenCalledTimes(2);
    } finally {
      instancedDispose.mockRestore();
    }
  });

  it("gates microwave sparks and steam under flashes=false and reducedMotion=true", () => {
    const noFlash = buildBreakRoom({ flashes: false, reducedMotion: false });
    noFlash.update(0.05, 0.05, false, false);
    expect(noFlash.scene.getObjectByName("Foil sparks").visible).toBe(false);
    noFlash.update(0.05, 1.0, false, true);
    expect(noFlash.scene.getObjectByName("Microwave steam").visible).toBe(true);
    noFlash.dispose();

    const reduced = buildBreakRoom({ flashes: true, reducedMotion: true });
    reduced.update(0.05, 0.05, false, false);
    expect(reduced.scene.getObjectByName("Foil sparks").visible).toBe(false);
    reduced.update(0.05, 1.0, false, true);
    expect(reduced.scene.getObjectByName("Microwave steam").visible).toBe(false);
    reduced.dispose();
  });
});
