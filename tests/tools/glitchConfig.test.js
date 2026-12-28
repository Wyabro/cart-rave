// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

describe("legacy site separation", () => {
  it("keeps upload options in the deployment tool", () => {
    const tool = readFileSync(new URL("../../tools/glitch-deploy.mjs", import.meta.url), "utf8");
    expect(tool).toContain('GLITCH_GAME_VERSION = "0.8.6"');
    expect(tool).toContain('GLITCH_BUILD_TYPE = "playtest"');
    expect(tool).not.toContain("src/analytics");
  });

  it("does not load external site trackers in the menu or game", () => {
    for (const file of ["index.html", "src/analytics/analytics.js", "src/analytics/gameplayAnalytics.js",
      "src/hud.js", "src/ui/cart-rave-menu.js", "src/orchestration/menuPlayEntry.js", "src/orchestration/gameSession.js"]) {
      const source = readFileSync(new URL("../../" + file, import.meta.url), "utf8");
      expect(source, file).not.toMatch(/glitch\.fun|glitchPlatform|glitchConfig|trackGlitchEvent|GameAnalyticsTracker|cloudflareinsights|VITE_GLITCH|GLITCH_DEPLOY_TOKEN|PokiSDK|CrazyGames\.SDK/i);
    }
  });
});

describe("glitch-deploy token load", () => {
  const src = readFileSync(new URL("../../tools/glitch-deploy.mjs", import.meta.url), "utf8");

  it("reads GLITCH_DEPLOY_TOKEN from .env.local when the shell is empty", () => {
    expect(src).toMatch(/function loadDeployToken\(/);
    expect(src).toMatch(/process\.env\.GLITCH_DEPLOY_TOKEN/);
    expect(src).toMatch(/["']\.env\.local["']/);
    expect(src).toContain("GLITCH_DEPLOY_TOKEN");
    const load = src.slice(src.indexOf("function loadDeployToken"), src.indexOf("const token = loadDeployToken"));
    expect(load).not.toMatch(/VITE_GLITCH_TITLE_TOKEN/);
  });
});
