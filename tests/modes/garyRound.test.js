// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Group, Scene } from "three";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { updateGameFlow } from "../../src/gameFlow.js";
import { clearGaryFight, getGaryFight, stepGaryFight } from "../../src/modes/garyRound.js";
import { getCupScreenModel, launchCupMatch, launchGary, leaveCupMatch, recordCupPodium } from "../../src/progression/shiftCups.js";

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
      linvel:()=>({x:0,y:0,z:-6}),
    },
  }));
  const deps = {
    getAllCarts:()=>carts, getLocalSlotIndex:()=>0,
    getRoundState:()=>({ phase:"running", startedAtMs:100 }),
    isHost:()=>true, detectGameMode:()=>"solo",
    getScene:()=>scene, addScore:vi.fn(), endRound:vi.fn(),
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

describe("Gary host handoff", ()=>{
  it("saves phase two before a timeout, delivers a single loss and restores the original standings", ()=>{
    qualify();
    const standings = getCupScreenModel().rows;
    expect(launchGary()?.phase).toBe(1);
    document.body.innerHTML = '<div id="hud"></div>';
    const { carts, deps, scene, frame } = setup();
    frame();
    expect(document.querySelector(".gary-hud")).toBeTruthy();
    for (let i=0;i<330;i++) stepGaryFight(carts,1/60);
    frame(5500);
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
});
