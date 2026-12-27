import { describe, it, expect, vi } from "vitest";
import { Scene, Group, Matrix4, Mesh, Vector3 } from "three";
import { createBreakRoomDrive, staffParking } from "../../src/progression/breakRoomDrive.js";

function room(extra = {}, stock) {
  const scene = new Scene();
  const progress = Object.freeze({
    completed: 5, wins: 2, places: Object.freeze([2, 1, 3, 1, 4]), reducedMotion: false, ...extra,
  });
  const onProp = vi.fn();
  const drive = createBreakRoomDrive(scene, progress, [], stock, onProp);
  const props = scene.getObjectByName("BreakRoomProps").children;
  const advance = (ticks, throttle = 0, steer = 0, boost = false) => {
    for (let i = 0; i < ticks; i++) drive.step(1 / 120, { throttle, steer, boost });
    return { ...drive.step(0, {}) };
  };
  return { scene, drive, progress, props, advance, onProp };
}

describe("break room drive", () => {
  it("hops once per press and turns faster until landing", () => {
    const {drive}=room();
    const state=drive.step(.1,{hop:true,steer:1});
    expect(drive.lift).toBeGreaterThan(0);
    expect(Math.abs(state.yaw)).toBeGreaterThan(.5);
    for(let i=0;i<7;i++) drive.step(.1,{hop:true});
    expect(drive.lift).toBe(0);
    drive.step(.02,{});
    drive.step(.1,{hop:true});
    expect(drive.lift).toBeGreaterThan(0);
    drive.dispose();
  });

  it("reduces the next hop without moving the cart back to its parking space", () => {
    const progress = { completed: 0, wins: 0, reducedMotion: false };
    const drive = createBreakRoomDrive(new Scene(), progress);
    try {
      const state = drive.step(0, {});
      state.x = 2;
      for (const reduced of [false, true, false]) {
        progress.reducedMotion = reduced;
        drive.step(.1, { hop: true });
        drive.step(.1, {});
        expect(drive.lift).toBeCloseTo(reduced ? .22 : .64);
        expect(state.x).toBe(2);
        for (let i = 0; i < 4; ++i) drive.step(.1, {});
      }
    } finally { drive.dispose(); }
  });

  it("opens the fridge from the clear aisle and shuts it on a second hit", () => {
    const {drive,advance,onProp}=room();
    const state=drive.step(0,{});
    for(const open of [true,false]){
      Object.assign(state,{x:-5.4,z:-2.35,yaw:Math.PI/2});
      advance(54,1);
      expect(drive.fridgeOpen).toBe(open);
      expect(onProp).toHaveBeenCalledExactlyOnceWith("fridge", open ? "open" : "close");
      onProp.mockClear();
      advance(40,-1);
    }
    drive.dispose();
  });

  it.each([false, true])("serves one burrito per door swing and sounds its first landing (reduced motion %s)", reducedMotion => {
    const {drive,props,advance,onProp}=room({reducedMotion});
    const state=drive.step(0,{});
    const burritos=()=>props.filter(p=>p.name==="FlyingBurrito");
    const ram=()=>{
      Object.assign(state,{x:5.4,z:4.08,yaw:-Math.PI/2,speed:0});
      advance(54,1);
      advance(40,-1);
    };
    ram();
    expect(drive.lunchesServed).toBe(1);
    expect(drive.lunchOpen).toBe(true);
    expect(burritos()).toHaveLength(1);
    expect(state.notice).toContain("LUNCH");
    ram();
    expect(drive.lunchesServed).toBe(1);
    for(let i=2;i<=8;i++){
      advance(480);
      expect(drive.lunchOpen).toBe(false);
      ram();
      expect(drive.lunchesServed).toBe(i);
    }
    expect(burritos()).toHaveLength(6);
    advance(600);
    expect(onProp.mock.calls).toEqual(Array.from({length:8}, () => [
      ["microwave", "serve"], ["microwave", "land"],
    ]).flat());
    for(const {position} of burritos()){
      expect(Math.abs(position.x)).toBeLessThanOrEqual(6.6);
      expect(position.y).toBeCloseTo(.09);
    }
    drive.dispose();
  });

  it.each([[2.84, .1], [4.62, -2.04]])("lets the cart cross the vacated space at %s", (x,z) => {
    const {drive,advance}=room({chapter:1});
    Object.assign(drive.step(0,{}),{x,z:z+2,yaw:0});
    const end=advance(90,1);
    expect(end.z).toBeLessThan(z-.75);
    expect(end.notice).toBe("");
    drive.dispose();
  });

  it("keeps Kevin and the Chapter 2 Gary separate from the vending toy", () => {
    expect(staffParking(1).map(s=>s.id)).toEqual(["kevin"]);
    expect(staffParking(2).map(s=>s.id)).toEqual(["kevin","gary"]);
    const {drive,advance}=room({chapter:2});
    Object.assign(drive.step(0,{}),{x:2.84,z:2.1,yaw:0});
    expect(advance(40,1)).toMatchObject({notice:"TEMPORARY MANAGEMENT",miniGary:false});
    drive.dispose();
  });

  it.each(["wayne","karen"])("scatters only %s's props on direct impact", owner => {
    const scene = new Scene();
    const toys = ["wayne","karen","wayne","karen"].map(id=>{
      const mesh=new Group();
      mesh.position.set(...(id==="wayne" ? [3.82,.17,.25] : [5.76,.06,-1.81]));
      return {owner:id,mesh,loose:false,h:.15,r:.15};
    });
    const drive=createBreakRoomDrive(scene,{completed:4,wins:0,reducedMotion:false},toys);
    const {x,z}=toys.find(t=>t.owner===owner).mesh.position;
    const state=drive.step(0,{});
    Object.assign(state,{x,z:z+2,yaw:0});
    for(let i=0;i<6;i++) drive.step(.1,{throttle:1});
    expect(toys.filter(t=>t.loose).map(t=>t.owner)).toEqual([owner,owner]);
    expect(state.notice).toBe(owner==="karen" ? "COMPLAINT FILED" : "CLEANUP ON AISLE THREE");
    expect(state.z).toBeLessThan(z);
    drive.dispose();
  });

  it("adds one separate banana to the five round trophies only after Gary loses", () => {
    expect(room().scene.getObjectByName("GaryTrophy")).toBeUndefined();
    const { props, drive } = room({ garyDefeated: true });
    expect(props.filter(p => p.name === "RoundTrophy")).toHaveLength(5);
    expect(props.filter(p => p.name === "GaryTrophy")).toHaveLength(1);
    expect(new Set(props.map(p => p.position.z)).size).toBe(6);
    drive.dispose();
  });

  it("starts facing the board, pivots, reverses, boosts and stays inside the room", () => {
    const { advance } = room();
    expect(advance(0)).toEqual({ x: 0, z: 1.9, yaw: 0, speed: 0, notice: "", miniGary: false });
    expect(advance(100, 1).z).toBeLessThan(0);
    expect(advance(80, -1).speed).toBeLessThan(0);
    expect(advance(150, -1).z).toBeCloseTo(5.1);
    expect(advance(50, 1, 0, true).speed).toBeGreaterThan(6);
    expect(advance(200, 1).z).toBeCloseTo(-4.15);
    expect(advance(54, 0, 1).yaw).toBeCloseTo(-Math.PI / 2, 1);
    expect(advance(180, 1).x).toBeCloseTo(6);
    expect(advance(300, -1, 0, true).x).toBeCloseTo(-6);
  });

  it("uses the same fixed steps at 30 Hz and 120 Hz and caps a stalled frame", () => {
    const slow = room(), fast = room();
    for (let i = 0; i < 36; i++) slow.drive.step(1 / 30, { throttle: 1, steer: 0.55 });
    expect(slow.advance(0)).toEqual(fast.advance(144, 1, 0.55));
    slow.drive.step(240, { throttle: 1 });
    expect(slow.advance(0)).toEqual(fast.advance(12, 1));
  });

  it.each([false, true])("tumbles every earned trophy and restores it on reentry, reduced motion %s", reducedMotion => {
    const { scene, drive, progress, props, advance, onProp } = room({ reducedMotion });
    const original = props.map(t => t.position.clone());
    expect(original).toHaveLength(5);
    expect(original.every(p => p.y > 1.12)).toBe(true);
    expect(props[1].geometry).toBe(props[3].geometry);
    expect(props[0].geometry).not.toBe(props[1].geometry);
    advance(54, 0, 1);
    expect(advance(155, 1).notice).toContain("HALL OF FAME");
    expect(onProp).toHaveBeenCalledExactlyOnceWith("trophyKnock");
    expect(props.every(t => t.position.x < 7.02 && t.rotation.x > 0)).toBe(true);
    expect(advance(420).notice).toBe("");
    for (const t of props) {
      expect(t.position.y).toBeCloseTo(0.211);
      expect(Math.abs(Math.sin(t.rotation.x))).toBeCloseTo(1);
    }
    const dispose = vi.spyOn(props[1].geometry, "dispose");
    drive.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(scene.children).toHaveLength(0);
    const next = createBreakRoomDrive(scene, progress);
    expect(scene.getObjectByName("BreakRoomProps").children.map(t => t.position)).toEqual(original);
    next.dispose();
  });

  it("only knocks down nearby awards when the cart nudges one end of the shelf", () => {
    const { props, advance } = room();
    advance(54, 0, 1);
    advance(264, 0.55);
    advance(360);
    expect(props.map(t => t.position.y < 1.12)).toEqual([false, false, false, true, true]);
  });

  it("does not grant a trophy by hitting the empty shelf", () => {
    const { props, advance, onProp } = room({ completed: 0, wins: 0, places: [] });
    advance(54, 0, 1);
    expect(advance(160, 1).notice).toContain("EMPTY SHELF");
    expect(onProp).not.toHaveBeenCalled();
    expect(props).toHaveLength(0);
  });

  it("requires an actual vending machine ram and keeps Gary until exit", () => {
    const { advance } = room();
    advance(54, 0, -1);
    expect(advance(550, 0.3).miniGary).toBe(false);
    advance(60, -1);
    const ram = advance(110, 1);
    expect(ram.miniGary).toBe(true);
    expect(ram.notice).toContain("GARY");
    expect(advance(440)).toMatchObject({ miniGary: true, notice: "" });
  });

  it("knocks Little Gary across the floor without changing progress", () => {
    const { drive, advance } = room();
    advance(54, 0, -1);
    advance(160, 1);
    expect(advance(1).miniGary).toBe(true);
    advance(250);
    const start = drive.mini.x;
    advance(140, -1);
    advance(250);
    expect(drive.mini.x).toBeGreaterThan(start + 1);
    expect(drive.mini.y).toBe(0);
    expect(Math.abs(drive.mini.x)).toBeLessThanOrEqual(6.25);
  });

  it.each([false, true])("borrows the counter cup for a pooled spill, late load %s", late => {
    const template = new Mesh();
    const geometry = vi.spyOn(template.geometry, "dispose");
    const material = vi.spyOn(template.material, "dispose");
    const counter = { coffeeCup: late ? undefined : template };
    const { scene, drive, props, advance } = room({ completed: 0, reducedMotion: late }, counter);
    Object.assign(drive.step(0), { x: -5.4, z: 3.3, yaw: Math.PI / 2 });
    for (let i = 0; i < 54 && !props.length; i++) advance(1, 1);
    if (late) {
      const previous = props[0].position.clone();
      counter.coffeeCup = template;
      drive.step(0);
      const moved = new Vector3().setFromMatrixPosition(new Matrix4().fromArray(props[0].instanceMatrix.array));
      expect(moved.distanceTo(previous)).toBeLessThan(.00001);
    }
    const [shells, sleeves] = props;
    expect(shells.isInstancedMesh).toBe(true);
    expect(shells.geometry).toBe(template.geometry);
    expect(shells.material).toBe(template.material);
    expect(sleeves.instanceMatrix).toBe(shells.instanceMatrix);
    const pose = new Matrix4();
    shells.getMatrixAt(0, pose);
    const origin = new Vector3().setFromMatrixPosition(pose);
    expect(origin.x).toBeCloseTo(-6.65, 2);
    expect(origin.y - .14).toBeGreaterThan(1.213);
    expect(origin.z).toBeCloseTo(3.3, 1);
    advance(30, 1);
    shells.getMatrixAt(0, pose);
    expect(pose.elements[12]).toBeGreaterThan(origin.x);
    expect(shells.count).toBe(1);
    for (const count of [5, 17, 32, 32]) {
      advance(40, -1);
      advance(105, 1);
      expect(shells.count).toBe(count);
      expect(sleeves.count).toBe(count);
      expect(props).toHaveLength(2);
    }
    advance(440);
    for (let i = 0; i < shells.count; i++) {
      shells.getMatrixAt(i, pose);
      expect(pose.elements[13]).toBeCloseTo(.117, 2);
    }
    const releases = [shells, sleeves, sleeves.geometry, sleeves.material].map(o => vi.spyOn(o, "dispose"));
    drive.dispose();
    expect(scene.children).toHaveLength(0);
    for (const release of releases) expect(release).toHaveBeenCalledOnce();
    expect(geometry).not.toHaveBeenCalled();
    expect(material).not.toHaveBeenCalled();
    template.geometry.dispose();
    template.material.dispose();
  });

  it("requires separate coffee orders, reuses cups and clears them on exit", () => {
    const { scene, drive, props, advance, onProp } = room({ completed: 0 });
    advance(62, 0, -1);
    expect(advance(155, 1).notice).toContain("COFFEE");
    advance(30, 1);
    expect(props).toHaveLength(1);
    advance(7, 0, 1); // Square up against the counter for subsequent orders.
    for (const count of [5, 17, 32, 32, 32]) {
      advance(40, -1);
      advance(105, 1);
      expect(props).toHaveLength(count);
    }
    advance(440);
    expect(onProp.mock.calls).toEqual([1,4,12,23,23,23].map(n => ["coffeeDrop", "cups" + n]));
    expect(new Set(props.map(cup => cup.geometry)).size).toBe(1);
    expect(props.every(cup => cup.position.y < 0.2 && cup.position.y > 0)).toBe(true);
    drive.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
