// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { getClip } from "../../src/ui/interfaceMotion.js";
import Rive from "@rive-app/canvas-advanced";

vi.mock("@rive-app/canvas-advanced", () => ({ default: vi.fn() }));

it("shares pending loads and retries the runtime and both failed animation files", async () => {
  const rive = {
    load: vi.fn(async () => ({
      artboardByName: () => ({ bounds: { maxX: 10, maxY: 10 }, animationByName() {} }),
    })),
    LinearAnimationInstance: class {},
    makeRenderer: () => ({}),
  };
  Rive.mockRejectedValueOnce(Error("offline")).mockResolvedValue(rive);
  const fetchFile = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) }));
  vi.stubGlobal("fetch", fetchFile);
  try {
    await expect(getClip("focus")).rejects.toThrow("offline");
    for (const name of ["focus", "ring"]) {
      fetchFile.mockResolvedValueOnce({ ok: false });
      await expect(getClip(name)).rejects.toThrow("unavailable");
      const [a, b] = await Promise.all([getClip(name), getClip(name)]);
      expect(a).toBe(b);
    }
    expect(Rive).toHaveBeenCalledTimes(2);
    expect(fetchFile).toHaveBeenCalledTimes(5);
  } finally {
    vi.unstubAllGlobals();
  }
});
