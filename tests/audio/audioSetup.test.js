// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from "vitest";
import { initAudioSystem } from "../../src/audioSetup.js";
import { playSfx } from "../../src/audioManager.js";
import { strictSlotIndexForConn } from "../../src/netcode.js";

vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn() }));
vi.mock("../../src/netcode.js", () => ({ strictSlotIndexForConn: vi.fn(), getYouConnId: () => "local" }));

const context = { state: "running" };
const audio = { getSfxVolume: vi.fn(), getIsMuted: vi.fn() };
let leader;

beforeEach(() => {
  vi.clearAllMocks();
  strictSlotIndexForConn.mockReturnValue(1);
  audio.getSfxVolume.mockReturnValue(.6);
  audio.getIsMuted.mockReturnValue(false);
  leader = initAudioSystem({ context }, audio).leaderHum;
});

it("plays Glass lift once per local lead and rearms after a tie", () => {
  for (const slot of [null, -1, 0, 1, 1, 1]) leader.setLeader(slot);
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("leadChime");
  leader.setLeader(null);
  leader.setLeader(1);
  expect(playSfx).toHaveBeenCalledTimes(2);
});

it("leaves time for the register and cancels stale chimes on a lost lead", () => {
  const rush = { time: 2, slots: [{}, { receipt: { time: 2 } }] };
  leader.setLeader(1, rush);
  rush.time = 2.48;
  leader.setLeader(1, rush);
  expect(playSfx).not.toHaveBeenCalled();
  rush.time = 2.5;
  leader.setLeader(1, rush);
  leader.setLeader(null);
  rush.slots[1].receipt.time = 2.5;
  leader.setLeader(1, rush);
  leader.setLeader(0, rush);
  rush.time = 3.4;
  leader.setLeader(0, rush);
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("leadChime");
});

it("does not catch up after mute, zero volume or spectating", () => {
  audio.getIsMuted.mockReturnValueOnce(true);
  leader.setLeader(1);
  leader.setLeader(1);
  leader.setLeader(null);
  audio.getSfxVolume.mockReturnValueOnce(0);
  leader.setLeader(1);
  leader.setLeader(null);
  strictSlotIndexForConn.mockReturnValue(-1);
  leader.setLeader(1);
  leader.setLeader(-1);
  expect(playSfx).not.toHaveBeenCalled();
});
