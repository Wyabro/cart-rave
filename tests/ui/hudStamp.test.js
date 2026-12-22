// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { setStampCue, showStamp } from "../../src/ui/hudStamp.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setStampCue(() => {});
  document.body.replaceChildren();
});

function setup(reduced) {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  const host = document.body.appendChild(document.createElement("div"));
  const play = vi.fn();
  setStampCue(play);
  return { host, play };
}

it.each([
  ["ready", "READY"], ["chapter", "CHAPTER COMPLETE"],
  ["receipt", "CHECKED OUT"], ["best", "PERSONAL BEST"],
])("keeps the %s label and cue with reduced motion", (kind, label) => {
  const { host, play } = setup(true);
  showStamp(host, kind, 100);
  host.firstChild.getClientRects = () => [{}];
  expect(host.textContent).toBe(label);
  expect(play).not.toHaveBeenCalled();
  vi.advanceTimersByTime(100);
  expect(play).toHaveBeenCalledWith(kind);
  expect(host.querySelector("svg")).toBeNull();
});

it("does not play stale cues after a player leaves or a dialog closes", () => {
  const { host, play } = setup(true);
  showStamp(host, "ready");
  host.firstChild.getClientRects = () => [{}];
  host.replaceChildren();
  host.hidden = true;
  showStamp(host, "chapter");
  host.firstChild.getClientRects = () => [{}];
  vi.runAllTimers();
  expect(play).not.toHaveBeenCalled();
});

it("plays one impact with Lottie at the strike, then keeps the label", async () => {
  const { host, play } = setup(false);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {} });
  const original = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = () => ({ playState: "running" });
  try {
    showStamp(host, "best", 180);
    host.firstChild.getClientRects = () => [{}];
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(379);
    expect(play).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(play).toHaveBeenCalledExactlyOnceWith("best");
    expect(host.querySelector("svg")).not.toBeNull();
    const { default: lottie } = await import("lottie-web/build/player/lottie_light.js");
    lottie.getRegisteredAnimations()[0].trigger("complete");
    expect(host.querySelector("svg")).toBeNull();
    expect(host.textContent).toBe("PERSONAL BEST");
  } finally {
    HTMLElement.prototype.animate = original;
    vi.restoreAllMocks();
  }
});

it("destroys active rays on replacement and dialog close", async () => {
  const { host } = setup(false);
  const dialog = document.body.appendChild(document.createElement("dialog"));
  dialog.append(host);
  dialog.setAttribute("open", "");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {} });
  const original = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = () => ({ playState: "running", cancel: vi.fn() });
  try {
    const { default: lottie } = await import("lottie-web/build/player/lottie_light.js");
    const count = () => lottie.getRegisteredAnimations().length;
    const initial = count();
    for (const kind of ["best", "chapter"]) {
      showStamp(host, kind);
      expect(count()).toBe(initial);
      host.firstChild.getClientRects = () => [{}];
      await vi.dynamicImportSettled();
      await vi.advanceTimersByTimeAsync(200);
      expect(count()).toBe(initial + 1);
    }
    dialog.removeAttribute("open");
    dialog.dispatchEvent(new Event("close"));
    expect(count()).toBe(initial);
    expect(host.querySelector("svg")).toBeNull();
  } finally {
    HTMLElement.prototype.animate = original;
    vi.restoreAllMocks();
  }
});
