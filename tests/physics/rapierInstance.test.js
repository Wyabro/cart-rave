import { readFileSync } from "node:fs";
import { describe, it, expect, vi } from "vitest";
import {
  supportsWasmSimd,
  initRapier,
  getRapierBuild,
  RAPIER,
} from "../../src/physics/rapierInstance.js";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
const rapierPkg = JSON.parse(
  readFileSync(new URL("../../node_modules/@dimforge/rapier3d/package.json", import.meta.url), "utf8"),
);
const rapierSimdPkg = JSON.parse(
  readFileSync(new URL("../../node_modules/@dimforge/rapier3d-simd/package.json", import.meta.url), "utf8"),
);

describe("rapierInstance", () => {
  it("exposes a boolean simd128 probe", () => {
    expect(typeof supportsWasmSimd()).toBe("boolean");
  });

  it("simd128 probe is a valid module when the runtime supports SIMD", () => {
    // * Happy-dom / modern V8 should accept the fixed probe (was always false when truncated).
    // * If the environment has no SIMD, validate returns false — still a boolean, not a throw.
    const ok = supportsWasmSimd();
    expect(ok === true || ok === false).toBe(true);
    // * Node 24+ and Chromium-based test envs support wasm SIMD.
    if (typeof WebAssembly !== "undefined") {
      expect(ok).toBe(true);
    }
  });

  it("defaults to the standard build even when SIMD is supported", async () => {
    const mod = await initRapier();
    expect(mod).toBeTruthy();
    expect(getRapierBuild()).toBe("standard");
    expect(RAPIER).toBe(mod);
  });

  it.each([
    ["production", "query", "standard"],
    ["production", "storage", "standard"],
    ["development", "query", "simd"],
    ["development", "storage", "simd"],
  ])("%s with a %s opt-in reports %s for replay metadata", async (mode, source, expected) => {
    vi.resetModules();
    vi.stubEnv("MODE", mode);
    vi.stubGlobal("location", { search: source === "query" ? "?rapier=simd" : "" });
    vi.stubGlobal("localStorage", {
      getItem: key => source === "storage" && key === "cartRaveRapierSimd" ? "1" : null,
    });
    try {
      const instance = await import("../../src/physics/rapierInstance.js");
      await instance.initRapier();
      expect(instance.getRapierBuild()).toBe(expected);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("rapier and rapier-simd resolve to the same installed version", () => {
    expect(pkg.dependencies["@dimforge/rapier3d"]).toBe(pkg.dependencies["@dimforge/rapier3d-simd"]);
    expect(rapierPkg.version).toBe(rapierSimdPkg.version);
    expect(rapierPkg.version).toBe("0.21.0");
  });
});
