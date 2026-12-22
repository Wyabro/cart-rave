// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { playRewardMotion, stopRewardMotion, setUnlockChime } from "../../src/ui/rewardMotion.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setUnlockChime(() => {});
  document.body.replaceChildren();
});

function setup(reduced = false) {
  const notice = document.createElement("aside");
  const title = document.createElement("strong");
  title.textContent = "Banana crate";
  notice.append(title);
  document.body.append(notice);
  const cancel = vi.fn();
  title.animate = vi.fn(() => ({ cancel }));
  const chime = vi.fn();
  setUnlockChime(chime);
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  return { notice, title, cancel, chime };
}

it("leaves the name and chime available with reduced motion", () => {
  const { notice, title, chime } = setup(true);
  playRewardMotion(notice, title, "unlock");
  expect(chime).toHaveBeenCalledOnce();
  expect(title.animate).not.toHaveBeenCalled();
  expect(notice.textContent).toBe("Banana crate");
});

it("drops stale loads and keeps the challenge silent on the unlock channel", async () => {
  const { notice, title, cancel, chime } = setup();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {} });
  playRewardMotion(notice, title, "unlock");
  playRewardMotion(notice, title, "challenge");
  await vi.dynamicImportSettled();
  expect(chime).toHaveBeenCalledOnce();
  expect(cancel).toHaveBeenCalledOnce();
  expect(notice.querySelectorAll(".reward-motion svg")).toHaveLength(1);
  expect(notice.querySelector(".reward-motion")?.getAttribute("aria-hidden")).toBe("true");
  stopRewardMotion(notice);
  stopRewardMotion(notice);
  expect(notice.children).toHaveLength(1);
});

it("keeps the title animating when the optional player fails", async () => {
  const { notice, title, cancel } = setup();
  vi.doMock("lottie-web/build/player/lottie_light.js", () => { throw Error("offline"); });
  try {
    playRewardMotion(notice, title, "unlock");
    await vi.dynamicImportSettled();
    expect(notice.querySelector(".reward-motion")).toBeNull();
    expect(cancel).not.toHaveBeenCalled();
    stopRewardMotion(notice);
    expect(cancel).toHaveBeenCalledOnce();
  } finally {
    vi.doUnmock("lottie-web/build/player/lottie_light.js");
  }
});
