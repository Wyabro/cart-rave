import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { getClassicPitWallSpec } from "../../src/levels/arena.js";
import { CONFIG } from "../../src/config.js";

describe("Cart Rave fall path", () => {
  it("joins the lip and shaft without a shelf at any angle", () => {
    const { segments, jointY, wallVertices, lipVertices } = getClassicPitWallSpec(CONFIG.record.radius);
    const lipRadiusAt = (y) => lipVertices[0] + (lipVertices[6] - lipVertices[0])
      * (y - lipVertices[1]) / (lipVertices[7] - lipVertices[1]);
    const wallRadius = wallVertices[0];
    expect(lipRadiusAt(jointY)).toBeCloseTo(wallRadius, 5);
    // A tilted 40 m/s strike reached the end cap when these surfaces just touched.
    expect(lipRadiusAt(wallVertices[1])).toBeLessThan(wallRadius - 0.4);
    expect(lipVertices[0]).toBeGreaterThan(wallRadius + 0.4);
    expect(wallVertices[0]).toBe(wallVertices[6]);
    expect(wallVertices[2]).toBe(wallVertices[8]);
    for (const vertices of [lipVertices, wallVertices]) {
      for (const i of [0, 6]) {
        const halfWidth = vertices[i] * Math.tan(Math.PI / segments);
        expect(vertices[i + 2]).toBeCloseTo(-halfWidth, 5);
        expect(vertices[i + 5]).toBeCloseTo(halfWidth, 5);
      }
    }
  });

  it("keeps a wheels-first cart inside the shaft at faces and corners", () => {
    const { pitInnerRadius, wallVertices } = getClassicPitWallSpec(CONFIG.record.radius);
    const face = wallVertices[0];
    const corner = Math.hypot(face, wallVertices[2]);
    // The wheels extend about 0.9 m beyond the underside of the tipped collider.
    expect(pitInnerRadius - corner).toBeGreaterThan(0.95);
    expect(pitInnerRadius - face).toBeLessThan(1.3);
    expect(corner - face).toBeLessThan(0.25);
  });
});

// WALL-SLIDE-CLASSIC-1 — Cart Rave's vertical pit surfaces must not average friction
// with the cart.
//
// Rapier combines the two colliders' friction with Average by default, and the cart carries
// friction 1.1 (CONFIG.cart.friction). So Classic's containment lip, written 0.02 — the author
// reaching for ice — behaved like 0.56, and the shaft staves (0.05) like 0.575. The lip comment
// block in arena.js is an extended fight against carts grinding on that hull (inward lean so
// there is no resting equilibrium, knife edge so there is no flat top to park on); ice friction
// was the third leg of that fix and the only one that never took effect.
//
// Same bug and same fix as STORE-WALL-SLIDE-1 on Storerooms — see tests/backroomsPitWall.test.js.
//
// Rapier is stubbed in unit tests (vitest.config.js aliases it to an empty object), so there is
// no world to measure friction in. This is a source assertion, the same approach used by
// tests/spawnRing.test.js, and it exists because the rule is one chained call that is trivially
// dropped when a collider is edited later.

const src = readFileSync(new URL("../../src/levels/arena.js", import.meta.url), "utf8");
const MIN_RULE = "setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)";

/** Source between two unique anchors, so the slice does not drift as the file is edited. */
function sliceBetween(startAnchor, endAnchor) {
  const a = src.indexOf(startAnchor);
  const b = src.indexOf(endAnchor, a);
  expect(a, `anchor missing: ${startAnchor}`).toBeGreaterThan(-1);
  expect(b, `anchor missing: ${endAnchor}`).toBeGreaterThan(a);
  return src.slice(a, b);
}

describe("WALL-SLIDE-CLASSIC-1 — Classic pit walls do not average friction with the cart", () => {
  it("sets the Min rule exactly twice", () => {
    // Shaft wall staves + containment lip hulls. Nothing else in Classic is wall-class.
    const hits = src.split(MIN_RULE).length - 1;
    expect(hits).toBe(2);
  });

  it("attaches each rule to the friction value it governs, not just somewhere in the file", () => {
    // A bare count would pass if a third Min appeared on the record floor. Requiring the rule
    // to sit in the same chain as its own setFriction() fails for the right reason instead.
    for (const value of ["0.02", "0.05"]) {
      const chain = new RegExp(
        `setFriction\\(${value.replace(".", "\\.")}\\)\\s*\\n\\s*\\.${MIN_RULE.replace(/[.()]/g, (c) => `\\${c}`)}`,
      );
      expect(src, `Min not chained to setFriction(${value})`).toMatch(chain);
    }
  });

  it("leaves the backstop cylinder on the default Average rule", () => {
    // Floor canary. The cylinder's top cap doubles as the shaft floor and sits at y -64, below
    // the -30 fall KO line — corpse-only. If it ever acquires Min, someone has run a "make the
    // pit consistent" sweep, which is exactly the move that would sand the driving feel off.
    const backstop = sliceBetween("Native cylinder collider", "--- Shaft walls");
    expect(backstop).not.toContain("setFrictionCombineRule");
  });

  it("leaves the restitution combine rule to the cart", () => {
    // The cart sets Min in entities.js. It caps the bounce from both sections at 0.3.
    expect(src).not.toContain("setRestitutionCombineRule");
  });
});
