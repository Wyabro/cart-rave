import { beforeEach, expect, it, vi } from "vitest";
import { playSfx } from "../../src/audioManager.js";
import { resetCartSounds, updateCartSounds } from "../../src/effects/cartSounds.js";

vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn() }));

const cart = { mesh: { quaternion: { x: 0, y: 0, z: 0, w: 1 } } };
const sample = (now, { speed = 16, turn = 0, axis = 1, load = 3, voids = 0, grounded = 4 - voids, wet = false } = {}) =>
  updateCartSounds(cart, { x: 0, z: -speed }, turn, axis, load, { grounded, overVoid: voids }, now, wet);

beforeEach(() => {
  resetCartSounds();
  vi.clearAllMocks();
});

it("catches a real overhang only after all four wheels are back", () => {
  sample(10, { voids: 1 });
  sample(99, { grounded: 3 });
  expect(playSfx).not.toHaveBeenCalled();
  sample(150);
  sample(200, { voids: 1 });
  sample(300);
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("edgeSave", undefined, { volume: .866 });
});

it("ignores minor skims, a full fall and discontinuous motion", () => {
  sample(10, { voids: 1 });
  sample(26);
  sample(100, { voids: 2 });
  sample(180, { voids: 4 });
  sample(200);
  sample(300, { voids: 1 });
  sample(1100);
  expect(playSfx).not.toHaveBeenCalled();
});

it("skids once when braking from speed, never for coasting or reversing", () => {
  sample(0);
  sample(80, { speed: 15 });
  sample(100, { speed: -14, axis: -1 });
  expect(playSfx).not.toHaveBeenCalled();
  sample(200);
  sample(250, { speed: 13, axis: -1 });
  sample(300, { speed: 12, axis: -1 });
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("quickStop", undefined, { volume: .879 });
});

it("sprays once per wet turn, even empty, and lets the spray settle between turns", () => {
  const turn = { wet: true, turn: 2, load: 0 };
  sample(0, turn);
  sample(100, turn);
  sample(200);
  sample(300, turn);
  for (let t = 400; t <= 1700; t += 100) sample(t, turn);
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("wetWheels", undefined, { volume: .76 });
  sample(1800);
  sample(1900, { ...turn, turn: -2, load: 3 });
  expect(playSfx.mock.calls.map(([key]) => key)).toEqual(["wetWheels", "wetWheels", "groceries"]);
});

it("keeps the spray out of dry, slow, airborne, edge and impact turns", () => {
  const turn = { wet: true, turn: 2, load: 0 };
  sample(0, { ...turn, wet: false });
  sample(100, { ...turn, speed: 4 });
  sample(200, { ...turn, grounded: 0 });
  sample(300, { ...turn, voids: 1 });
  resetCartSounds();
  updateCartSounds({ ...cart, lastRammedAtMs: 350 }, { x: 0, z: -16 }, 2, 1, 0,
    { grounded: 4, overVoid: 0 }, 400, true);
  expect(playSfx).not.toHaveBeenCalled();
});

it("only shifts a substantial load, once per hard turn", () => {
  sample(0, { turn: 2, load: 1 });
  sample(100);
  expect(playSfx).not.toHaveBeenCalled();
  sample(200, { turn: -2 });
  sample(280, { turn: -2 });
  sample(360);
  sample(430, { turn: 2 });
  expect(playSfx).toHaveBeenCalledExactlyOnceWith("groceries", undefined, { volume: .762 });
});
