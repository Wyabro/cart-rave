// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Group, Scene } from "three";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { updateGameFlow } from "../../src/gameFlow.js";
import { clearGaryFight, getGaryFight, prepareGary, stepGaryFight } from "../../src/modes/garyRound.js";
import { getCupScreenModel, launchCupMatch, launchGary, leaveCupMatch, recordCupPodium } from "../../src/progression/shiftCups.js";

vi.mock("../../src/physics/rapierInstance.js", async original => ({
  ...await original(),
  RAPIER:{ RoundCuboid:class { constructor(x,y,z) { Object.assign(this,{x,y,z}); } } },
}));

function qualify() {
  getCupScreenModel();
  const slots = [
    { kind:"human" }, { kind:"npc", name:"Karen" }, { kind:"npc", name:"Kevin" }, { kind:"npc", name:"Wayne" },
  ];
  for (let i=0; i<5; i++) {
    const live = launchCupMatch(i);
    if (!live) throw new Error("Failed to start match");
    recordCupPodium({
      attemptId:live.id, mode:"solo", slots, levelId:live.levelId, playerSlot:0,
      scores:[8,3,2,1], winner:0,
    });
    leaveCupMatch();
  }
}

function setup() {
  const scene = new Scene();
  const carts = [12,-9].map(z => ({
    mesh:new Group(),
    body:{
      translation:()=>({ x:10, y:.38, z }),
      rotation:()=>({ x:0, y:0, z:0, w:1 }),
      linvel:()=>({x:0,y:0,z:z > 0 ? -9 : 0}),
      mass:()=>2, applyImpulse:vi.fn(),
    },
  }));
  const deps = {
    getAllCarts:()=>carts, getLocalSlotIndex:()=>0,
    getRoundState:()=>({ phase:"running", startedAtMs:100 }),
    isHost:()=>true, detectGameMode:()=>"solo",
    getScene:()=>scene, addScore:vi.fn(), endRound:vi.fn(), onGaryImpact:vi.fn(),
  };
  const frame = (elapsed=0) => updateGameFlow(deps, { now:elapsed, roundNowMs:100+elapsed, dt:1/60 });
  return { carts, deps, scene, frame };
}

afterEach(()=>{
  clearGaryFight();
  leaveCupMatch();
  localStorage.clear();
  document.body.replaceChildren();
});

// The banana's painted skin needs a canvas context. happy-dom has none.
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(/** @type {any} */ (new Proxy({}, {
  get:(_, key) => key === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {},
  set:() => true,
})));

describe("Gary host handoff", ()=>{
  it("saves phase two before a timeout, delivers a single loss and restores the original standings", ()=>{
    qualify();
    const standings = getCupScreenModel().rows;
    expect(launchGary()?.phase).toBe(1);
    document.body.innerHTML = '<div id="hud"></div>';
    const { carts, deps, scene, frame } = setup();
    frame();
    expect(document.querySelector(".gary-hud")).toBeTruthy();
    // Two returned bananas, each followed by a hit while he is dazed.
    for (let i=0;i<1200 && getGaryFight().phase === 1;i++) {
      stepGaryFight(carts,1/60);
      if (getGaryFight().isOpen()) getGaryFight().ram(1);
    }
    frame(5500);
    expect(deps.onGaryImpact).toHaveBeenCalled();
    expect(getCupScreenModel().gary.phase).toBe(2);
    expect(deps.addScore).not.toHaveBeenCalled();
    frame(ROUND_DURATION_MS);
    frame(ROUND_DURATION_MS+30);
    expect(deps.addScore.mock.calls).toEqual([[1,1]]);
    expect(deps.endRound).toHaveBeenCalledTimes(1);
    expect(getGaryFight()).toBeNull();
    expect(scene.children).toHaveLength(0);
    expect(carts[1].mesh.children).toHaveLength(0);
    expect(document.querySelector(".gary-hud")).toBeNull();
    leaveCupMatch();
    expect(getCupScreenModel().rows).toEqual(standings);
    expect(launchGary()).toMatchObject({phase:2, losses:1});
    frame();
    expect(getGaryFight().phase).toBe(2);
  });

  it("skips the scale bounce for reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches:true }));
    try {
      qualify();
      launchGary();
      const { carts, frame } = setup();
      prepareGary(carts[1]);
      frame();
      Object.assign(getGaryFight(), { time:10.3, phase:2, phaseStart:10 });
      frame(10300);
      expect(carts[1].mesh.scale.x).toBeCloseTo(1.56, 5);
    } finally { vi.unstubAllGlobals(); }
  });

  it("grows the model and the hull together and starts a checkpoint at full size", ()=>{
    qualify();
    launchGary();
    const { carts, frame } = setup();
    const gary = carts[1];
    const shapes = [];
    gary.collider = { setShape:s=>shapes.push(s), setTranslationWrtParent:vi.fn() };
    prepareGary(gary);
    expect(gary.mesh.scale.x).toBeCloseTo(1.32);
    const lift = gary.bossLift;
    frame();
    const fight = getGaryFight();
    fight.time = 10;
    fight.phase = 2;
    fight.phaseStart = 10;
    frame(10000);
    expect(gary.mesh.scale.x).toBeCloseTo(1.32);
    fight.time = 10.3;
    const fitted = shapes.length;
    frame(10300);
    expect(gary.mesh.scale.x).toBeGreaterThan(1.32);
    expect(shapes.length).toBeGreaterThan(fitted);
    fight.time = 11;
    frame(11000);
    expect(gary.mesh.scale.x).toBeCloseTo(1.56);
    expect(gary.mesh.userData.baseScale).toBeCloseTo(1.56);
    expect(shapes.at(-1).z / shapes[0].z).toBeCloseTo(1.56/1.32);
    expect(gary.bossLift / lift).toBeCloseTo(.56/.32);
    const settled = shapes.length;
    frame(11100);
    expect(shapes).toHaveLength(settled);

    leaveCupMatch();
    clearGaryFight();
    launchGary();
    prepareGary(gary);
    frame();
    expect(getGaryFight().phase).toBe(2);
    expect(gary.mesh.scale.x).toBeCloseTo(1.56);
  });
});
