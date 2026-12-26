import { expect, it, vi } from "vitest";
import { fadeOutSfx, playSfx, registerSfx } from "../../src/audioManager.js";
import { createBreakRoomSounds } from "../../src/ui/breakRoomSounds.js";

vi.mock("../../src/audioManager.js", () => ({
  fadeOutSfx: vi.fn(), hasSfx: () => false, registerSfx: vi.fn(), playSfx: vi.fn(),
}));

it("separates fridge directions, replaces the previous hit and stops the train only on room exit", () => {
  const sounds = createBreakRoomSounds();
  expect(registerSfx).toHaveBeenCalledWith("fridge", expect.stringContaining("/sounds/menu/fridge.opus"),
    { sprite: { open: [0, 665], close: [680, 1231] } });
  playSfx.mockReturnValueOnce(1).mockReturnValueOnce(2).mockReturnValueOnce(3).mockReturnValueOnce(4);
  sounds.play("cartReturn");
  sounds.play("fridge", "open");
  sounds.play("fridge", "close");
  sounds.play("miniGary");
  expect(playSfx.mock.calls).toEqual([
    ["cartReturn", undefined, { volume: .76 }], ["fridge", "open", { volume: .85 }],
    ["fridge", "close", { volume: .85 }], ["miniGary", undefined, { volume: .81 }],
  ]);
  expect(fadeOutSfx).toHaveBeenCalledExactlyOnceWith("fridge", 2, 40);
  sounds.stopProps();
  expect(fadeOutSfx.mock.calls.slice(1)).toEqual([["fridge", 3, 40], ["miniGary", 4, 40]]);
  sounds.dispose();
  expect(fadeOutSfx).toHaveBeenLastCalledWith("cartReturn", 1, 40);
});

it("lets the microwave door ring out through the landing and stops both on park", () => {
  vi.clearAllMocks();
  const sounds = createBreakRoomSounds();
  expect(registerSfx).toHaveBeenCalledWith("microwave", expect.stringContaining("/sounds/menu/microwave.opus"),
    { sprite: { serve: [0, 1060], land: [1060, 627] } });
  playSfx.mockReturnValueOnce(5).mockReturnValueOnce(6);
  sounds.play("microwave", "serve");
  sounds.play("microwave", "land");
  expect(playSfx.mock.calls).toEqual([
    ["microwave", "serve", { volume: .83 }], ["microwave", "land", { volume: .83 }],
  ]);
  expect(fadeOutSfx).not.toHaveBeenCalled();
  sounds.stopProps();
  expect(fadeOutSfx.mock.calls).toEqual([["microwave", 5, 40], ["microwave", 6, 40]]);
});
