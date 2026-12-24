// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { createBoostDial } from "../../src/ui/boostDial.js";

const calls = vi.hoisted(() => []);
vi.mock("@rive-app/canvas-advanced", () => ({
  default: async () => ({
    load: async () => ({
      defaultArtboard: () => ({ animationByName: name => name, draw() {}, advance() {} }),
    }),
    makeRenderer: () => ({ clear() {}, save() {}, restore() {}, flush() {} }),
    LinearAnimationInstance: class {
      constructor(name) { this.name = name; }
      apply() { calls.push([this.name, Math.round(this.time * 60)]); }
    },
    resolveAnimationFrame() {},
  }),
}));

it("follows charge and depletion, settles at ready and reuses the canvas on remount", async () => {
  vi.stubGlobal("fetch", async () => new Response(new Uint8Array(1)));
  try {
    const paint = await createBoostDial();
    const root = document.createElement("div");
    paint(root, "ready", 200, 0);
    paint(root, "ready", 200, 20);
    paint(root, "charging", 50, 100);
    paint(root, "active", 150, 200);
    paint(root, "cooldown", 100, 500);
    paint(root, "ready", 200, 600);
    paint(root, "ready", 200, 2600);
    paint(root, "ready", 200, 2700);
    expect(calls).toEqual([["ready", 200], ["charging", 50], ["active", 50],
      ["cooldown", 100], ["ready", 0], ["ready", 200]]);
    // A charge cancelled before it fires settles without the recovery sweep.
    paint(root, "charging", 10, 2800);
    paint(root, "ready", 200, 2900);
    expect(calls.slice(6)).toEqual([["charging", 10], ["ready", 200]]);
    const next = document.createElement("div");
    const canvas = root.firstChild;
    paint(next, "ready", 200, 3000);
    expect(next.firstChild).toBe(canvas);
    expect(root.children).toHaveLength(0);
  } finally {
    vi.unstubAllGlobals();
  }
});
