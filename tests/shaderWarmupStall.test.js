import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("PORT-02B-SHADER / PORT-03A warm-up RT, mirror pass & respawn cache parity", () => {
  const sceneSrc = readFileSync(resolve(process.cwd(), "src/scene.js"), "utf8");
  const levelOrchSrc = readFileSync(
    resolve(process.cwd(), "src/orchestration/levelOrchestration.js"),
    "utf8",
  );
  const groceryPoolSrc = readFileSync(
    resolve(process.cwd(), "src/effects/groceryPool.js"),
    "utf8",
  );
  const shatterSrc = readFileSync(resolve(process.cwd(), "src/cartShatter.js"), "utf8");
  const entitiesSrc = readFileSync(resolve(process.cwd(), "src/entities.js"), "utf8");

  it("keeps renderer.debug.checkShaderErrors enabled (no production diagnostic tradeoff)", () => {
    expect(sceneSrc).toMatch(/renderer\.debug\.checkShaderErrors\s*=\s*true/);
    expect(levelOrchSrc).not.toMatch(/checkShaderErrors\s*=\s*false/);
  });

  it("keeps flyover compileSceneAsync on a scratch RenderTarget when composer is active", () => {
    expect(levelOrchSrc).toContain("flyScratchRT");
    expect(levelOrchSrc).toMatch(/if\s*\(!isComposerBypassActive\(\)\)\s*\{[\s\S]*?setRenderTarget\(flyScratchRT\)[\s\S]*?await\s+compileSceneAsync\(\)/);
  });

  it("reveals idle groceryPool InstancedMeshes, cart cargoImSlots, and VFX warmup anchors during play-entry warm.render.default so main + mirror passes pre-warm them", () => {
    expect(groceryPoolSrc).toContain("export function setPoolMeshesVisibleForWarmup");
    expect(levelOrchSrc).toContain("GroceryPool.setPoolMeshesVisibleForWarmup(true)");
    expect(levelOrchSrc).toContain("GroceryPool.setPoolMeshesVisibleForWarmup(false)");
    expect(levelOrchSrc).toContain("cargoImSlots");
    expect(levelOrchSrc).toContain("revealedCargoBays");
    expect(levelOrchSrc).toContain("shatterProgramWarmup");
    expect(levelOrchSrc).toContain("cartProgramWarmup");
    expect(levelOrchSrc).toContain("installCartProgramWarmup");
    expect(levelOrchSrc).toContain("koHitmarkerProgramWarmup");
    expect(levelOrchSrc).toContain("waterFxProgramWarmup");
    expect(levelOrchSrc).toContain("ramStreakProgramWarmup");
  });

  it("draws the off-screen Cart Rave stage during warmup (GFX-44)", () => {
    const stage = readFileSync(resolve(process.cwd(), "src/effects/stage.js"), "utf8");
    expect(stage).toContain('stageGroup.name = "classicMainStageGroup"');
    expect(levelOrchSrc).toMatch(/stage = composer\?\.isWebGpuPipeline && \(obj\.parent\?\.name === "classicMainStageGroup"/);
    expect(levelOrchSrc).toMatch(/if \(obj\.frustumCulled && \([^\n]*\bstage\b/);
  });

  it("uses the same Ultra cart scope at warmup, rebuild and shatter cleanup", () => {
    const rebuild = entitiesSrc.slice(entitiesSrc.indexOf("function rebuildCartVisualsIntoRoot"), entitiesSrc.indexOf("// * FIX-EMISSIVE — unconditional"));
    expect(entitiesSrc).toContain('level === "classicRecord" || level === "rooftop" || level === "backrooms" || level === "zanzibar"');
    expect(entitiesSrc).toContain('level === "testArena" && isCheckoutPreview()');
    expect(levelOrchSrc).toContain("Entities.shouldWarmCartFrames()");
    expect(rebuild).toContain("shouldWarmCartFrames()");
    expect(entitiesSrc).toContain("const oldFrame = sceneRef && cart.mesh && shouldWarmCartFrames()");
    expect(rebuild).toContain('getObjectByName?.("CartFrame")');
    expect(rebuild).toContain("frame?.frustumCulled && frame.material?.isNodeMaterial");
    expect(rebuild).toMatch(/frame\.frustumCulled = false;\s*requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => \{ frame\.frustumCulled = true;/);
  });
  it("defers cart-part material disposal and keeps classic pattern cache-key parity across shatter respawn so WebGLProgram.usedTimes never drops to 0 mid-round (PORT-03A / BASKET-PERF-02)", () => {
    const cartRaveGltfSrc = readFileSync(resolve(process.cwd(), "src/carts/cartRaveGltf.js"), "utf8");
    expect(shatterSrc).toContain("deferPartMaterialDispose");
    expect(entitiesSrc).toContain("cleanupShatter(cart, sceneRef, { deferPartMaterialDispose: true })");
    expect(entitiesSrc).toContain('applyCartPattern(cart.mesh, cart.cartPatternId || "classic"');
    expect(cartRaveGltfSrc).toContain("export function installCartProgramWarmup");
    expect(cartRaveGltfSrc).toContain('group.name = "cartProgramWarmup"');
  });
});
