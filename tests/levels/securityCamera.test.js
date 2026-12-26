import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareSecurityFrames, breakRoomRecording } from "../../src/levels/securityCamera.js";

describe("Chapter 2 security cameras", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("decodes one cart sheet for both monitors, without drawing after disposal", async () => {
    const decode = vi.fn(() => Promise.resolve());
    vi.stubGlobal("Image", class { decode() { return decode(); } });
    const controller = new AbortController();
    const kit = { pending: [], signal: controller.signal };
    const basket = vi.fn(), desk = vi.fn();
    prepareSecurityFrames(kit, basket);
    prepareSecurityFrames(kit, desk);
    expect(basket).not.toHaveBeenCalled();
    await Promise.all(kit.pending);
    expect(decode).toHaveBeenCalledOnce();
    expect(basket.mock.calls[0][0]).toBe(desk.mock.calls[0][0]);
    expect(desk.mock.calls[0][0].src).toMatch(/cinematics\/security-carts\.webp$/);

    const late = vi.fn(), aborted = { pending: [], signal: controller.signal };
    prepareSecurityFrames(aborted, late);
    controller.abort();
    await Promise.all(aborted.pending);
    expect(late).not.toHaveBeenCalled();
  });

  it("pins the same Kevin portrait while the clock advances and flags only the late frame", () => {
    const atlas = {};
    const g = new Proxy({
      drawImage: vi.fn(), fillText: vi.fn(), createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (obj, name) => obj[name] ?? (() => {}) });
    for (const stamp of ["8:00", "8:05", "8:11", "8:16"]) {
      breakRoomRecording(g, 1280, 788, atlas, stamp);
      expect(g.fillText.mock.calls.at(-1)[0]).toBe(stamp === "8:16"
        ? "UNAUTHORIZED BREAK  +01:00" : "BREAK IN PROGRESS");
    }
    expect(g.drawImage).toHaveBeenCalledTimes(4);
    for (const call of g.drawImage.mock.calls) {
      expect(call[0]).toBe(atlas);
      expect(call).toEqual(g.drawImage.mock.calls[0]);
    }
    breakRoomRecording(g, 1024, 768, atlas, "08:16", true);
    expect(g.fillText.mock.calls.map(args => args[0])).toEqual(expect.arrayContaining(["BREAK START 8:00", "08:16"]));
    expect(g.fillText.mock.calls.at(-1)[0]).toBe("UNAUTHORIZED BREAK  +01:00");
  });

  it("keeps a fallback on decode failure and skips loading during blockout", async () => {
    const decode = vi.fn(() => Promise.reject(new Error("offline")));
    vi.stubGlobal("Image", class { decode() { return decode(); } });
    const draw = vi.fn();
    const kit = { pending: [], signal: new AbortController().signal };
    prepareSecurityFrames(kit, draw);
    await Promise.all(kit.pending);
    expect(draw).toHaveBeenCalledWith(null);
    prepareSecurityFrames({ ...kit, pass: 1 }, draw);
    expect(decode).toHaveBeenCalledOnce();
    expect(draw).toHaveBeenCalledTimes(2);
  });
});
