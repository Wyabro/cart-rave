// @vitest-environment happy-dom

import { describe, it, expect, vi } from "vitest";
import {
  scrambleFrameText,
  animateResultsPodiumShow,
  cancelResultsAnimations,
} from "../../src/ui/resultsOverlay.js";

describe("RESULTS-RECEIPT-1: verdict Text Scramble & receipt Typewriter", () => {
  it("scrambleFrameText preserves separators, locks left-to-right, and resolves verbatim at 1", () => {
    const target = "TOP OF THE RECEIPT · 12 PTS";
    const start = scrambleFrameText(target, 0, 1);
    expect(start.length).toBe(target.length);
    expect(start).not.toBe(target);
    expect(start.includes("·")).toBe(true);
    expect(start[3]).toBe(" ");

    const mid = scrambleFrameText(target, 0.5, 3);
    expect(mid.slice(0, Math.floor(target.length * 0.5))).toBe(
      target.slice(0, Math.floor(target.length * 0.5)),
    );

    expect(scrambleFrameText(target, 1, 5)).toBe(target);
    expect(scrambleFrameText("", 0.5, 1)).toBe("");
  });

  it("restores exact final verdict text immediately if cancelled mid-scramble", () => {
    const prevMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    try {
      const overlay = document.createElement("div");
      const panel = document.createElement("div");
      const title = document.createElement("h2");
      const verdict = document.createElement("p");
      verdict.textContent = "CLEAN-UP ON AISLE 3";
      const line = document.createElement("div");
      const total = document.createElement("span");
      total.textContent = "135 PTS";
      line.append(total);
      overlay.append(panel, title, verdict, line);

      animateResultsPodiumShow({
        overlay,
        panel,
        title,
        verdict,
        scoreRows: [],
        receiptLines: [line],
        receiptTotal: { element: total, score: 135 },
      });

      // Immediately after start, verdict is scrambled.
      expect(verdict.textContent).not.toBe("CLEAN-UP ON AISLE 3");

      // Cancelling restores the exact final string with zero leftover glyphs.
      expect(total.textContent).toBe("0 PTS");
      cancelResultsAnimations(overlay);
      expect(total.textContent).toBe("135 PTS");
      expect(verdict.textContent).toBe("CLEAN-UP ON AISLE 3");
    } finally {
      window.matchMedia = prevMatchMedia;
    }
  });
});
