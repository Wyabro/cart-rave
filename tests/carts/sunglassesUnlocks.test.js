import { describe, expect, it } from "vitest";
import { SUNGLASSES_STYLES } from "../../src/carts/cartThemeConfig.js";
import { PROGRESSION_EVENTS } from "../../src/progression/eventIds.js";
import { SUNGLASSES_UNLOCKS } from "../../src/unlockConfig.js";

describe("sunglasses style and unlock registry", () => {
  it("keeps every style paired with one unlock definition", () => {
    expect(Object.keys(SUNGLASSES_UNLOCKS).sort()).toEqual(SUNGLASSES_STYLES.map((s) => s.id).sort());
  });

  it("keeps Green as the only feat and prices the rest", () => {
    const { silverMirror, greenMirror, ...sold } = SUNGLASSES_UNLOCKS;
    expect(silverMirror.free).toBe(true);
    expect(greenMirror).toMatchObject({ event: PROGRESSION_EVENTS.UNTOUCHABLE, goal: 1 });
    for (const item of Object.values(sold)) expect([200, 500, 1000]).toContain(item.price);
  });

  it("keeps the six earned palettes distinct", () => {
    const newStyles = SUNGLASSES_STYLES.slice(-6);
    expect(newStyles.map((s) => s.label)).toEqual(["Obsidian", "Hazard", "Pearl", "Sunset", "Lagoon", "Rose"]);
    expect(new Set(newStyles.map((s) => s.color)).size).toBe(6);
    for (const style of newStyles) expect(style.gradient).toHaveLength(4);
  });
});
