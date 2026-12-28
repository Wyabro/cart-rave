/**
 * Compares each bot arena map with the arena's real colliders.
 *
 *   node scripts/bot-map-check.mjs [arena ...]
 *
 * It loads the arena in the game and drops a ray on every half meter. Where the ray finds
 * no floor, the map must show a drop. Where something stops a bumper between two neighboring
 * spots, the map must show a solid.
 * Any disagreement further than TOLERANCE_M from the mapped edge fails the check. So does a
 * floor that the map has at another height, unless a ledge that explains it is as close.
 */
import { createServer } from "vite";
import { chromium } from "playwright";

const ARENAS = ["classicRecord", "backrooms", "zanzibar", "rooftop", "slickrockDivide", "lastCheckout"];
const TOLERANCE_M = 0.6;

function compare({ world, map, RAPIER, tolerance }) {
  const HIGH_Y = 3.6; // above the banks, below the spawn decks
  const CART_TOP_Y = 1.6;
  const HEADROOM_M = 2.2;
  const BUMPER_Y = 0.7;
  const HEIGHT_TOLERANCE_M = 0.2;
  const REACH_M = 3; // scenery further out than this never carries a cart
  const HALF = 48;
  const STEP = 0.5;
  const COUNT = (HALF * 2) / STEP;
  const fixed = (collider) => !collider.isSensor() && !collider.parent()?.isDynamic();
  const cast = (from, direction, reach) => world.castRay(
    new RAPIER.Ray(from, direction), reach, true, undefined, undefined, undefined, undefined, fixed);
  const at = (i) => -HALF + i * STEP + 0.013;
  const round = (values) => values.map((value) => +value.toFixed(2));
  const heights = new Float64Array(COUNT * COUNT).fill(-Infinity);
  const report = { floor: 0, drop: 0, walls: 0, floorMisses: [], wallMisses: [], heightMisses: [], idleSolids: [], worstEdge: 0, worstWall: 0, worstHeight: 0 };
  for (let i = 0; i < COUNT; i += 1) {
    for (let j = 0; j < COUNT; j += 1) {
      const x = at(i);
      const z = at(j);
      const left = map.floorLeft(x, z);
      if (left < -REACH_M) continue;
      const fall = (from) => {
        // Two rays, because one can slip through the seam between two triangles.
        return Math.max(...[0, 0.03].map((shift) => {
          const hit = cast({ x: x + shift, y: from, z: z + shift }, { x: 0, y: -1, z: 0 }, 40);
          return hit ? from - hit.timeOfImpact : -Infinity;
        }));
      };
      // Check for driveable floor below overhead scenery as well as the highest hit.
      const high = fall(HIGH_Y);
      // Banks are continuous terrain over the slab. There is no route underneath.
      const low = !map.banked && high > CART_TOP_Y ? fall(CART_TOP_Y) : high;
      const under = low > -0.3 && (high === HIGH_Y || !cast({ x, y: low + 0.1, z }, { x: 0, y: 1, z: 0 }, HEADROOM_M));
      const y = under ? low : high;
      heights[i * COUNT + j] = y;
      const floor = y > -0.3;
      report[floor ? "floor" : "drop"] += 1;
      if (floor !== left > 0) {
        report.worstEdge = Math.max(report.worstEdge, Math.abs(left));
        if (Math.abs(left) > tolerance) report.floorMisses.push(round([x, z, y, left]));
      }
      if (!floor || left <= 0 || map.solidLeft(x, z, y) < tolerance) continue;
      for (const top of new Set([y, high])) {
        // The ray started inside something, or landed on top of a solid such as a bollard.
        if (top > HIGH_Y - 0.01 || map.solidLeft(x, z, top - 0.1) < tolerance) continue;
        const gaps = [[0, 0], [tolerance, 0], [-tolerance, 0], [0, tolerance], [0, -tolerance]]
          .map(([dx, dz]) => Math.abs(map.floorY(x + dx, z + dz, top + 0.4) - top));
        const gap = Math.min(...gaps);
        report.worstHeight = Math.max(report.worstHeight, gap);
        if (gap > HEIGHT_TOLERANCE_M) report.heightMisses.push(round([x, z, top, map.floorY(x, z, top + 0.4)]));
      }
    }
  }
  const touched = new Set();
  for (let i = 0; i < COUNT - 1; i += 1) {
    for (let j = 0; j < COUNT - 1; j += 1) {
      const here = heights[i * COUNT + j];
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        const there = heights[(i + di) * COUNT + j + dj];
        if (Math.min(here, there) < -0.3) continue;
        const y = Math.min(here, there) + BUMPER_Y;
        if (!cast({ x: at(i), y, z: at(j) }, { x: di, y: 0, z: dj }, STEP)) continue;
        report.walls += 1;
        const x = at(i) + (di * STEP) / 2;
        const z = at(j) + (dj * STEP) / 2;
        let gap = Infinity;
        for (const [index, solid] of map.solids.entries()) {
          const room = map.distanceTo(solid, x, z);
          if (room <= tolerance) touched.add(index);
          gap = Math.min(gap, room);
        }
        report.worstWall = Math.max(report.worstWall, gap);
        if (gap > tolerance) report.wallMisses.push(round([x, z, y, map.floorLeft(x, z)]));
      }
    }
  }
  report.idleSolids = map.solids.filter((_, index) => !touched.has(index));
  return report;
}

const wanted = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const server = await createServer({
  server: { host: "127.0.0.1", port: 5480, open: false, hmr: false, watch: null }, logLevel: "error",
  plugins: [{
    name: "bot-map-check", enforce: "pre",
    transform(code, id) {
      if (!id.endsWith("/src/orchestration/gameBoot.js")) return;
      const step = "const physicsStep = runPhysicsStep(";
      if (code.split(step).length !== 2) throw Error("Map check hook needs review");
      return `import { getArenaMap as mapCheckMap } from "../bots/arenaMap.js";
        import { RAPIER as mapCheckRapier } from "../physics/rapierInstance.js";
        ${code.replace(step, `
          if (!window.mapCheck && GameState.getRoundState().phase === "running") {
            try {
              window.mapCheck = (${compare})({
                world: gameCtx.deps.physics.world, map: mapCheckMap(), RAPIER: mapCheckRapier, tolerance: ${TOLERANCE_M},
              });
            } catch (error) { window.mapCheck = { error: error.stack }; }
          }
          ${step}`)}`;
    },
  }],
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: "chrome", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
  const queue = wanted.length ? wanted : [...ARENAS];
  const check = async () => {
    for (let level = queue.shift(); level; level = queue.shift()) {
      const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
      page.on("pageerror", (error) => console.error(level, error.message.slice(0, 200)));
      await page.addInitScript((id) => {
        for (const call of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "drawRangeElements"]) {
          WebGL2RenderingContext.prototype[call] = () => {};
        }
        Object.assign(localStorage, {
          cartRaveUsername: "MapCheck", cartRaveHowToSeen: "1", cartRaveBootSeen: "1", cartRaveLevel: id,
          cartRaveQualityTier: "low", cartRaveTierMigration: "2", cartRaveMuted: "true",
        });
      }, level);
      await page.goto(`${server.resolvedUrls.local[0]}?room=solo&rules=classic&preset=low&renderer=webgl&level=${level}`);
      const result = await (await page.waitForFunction(() => window.mapCheck, null, { timeout: 90000 })).jsonValue();
      await page.close();
      if (result.error) throw Error(result.error);
      const misses = result.floorMisses.length + result.wallMisses.length + result.heightMisses.length + result.idleSolids.length;
      console.log(`${misses ? "FAIL" : "ok  "} ${level}: ${result.floor} floor and ${result.drop} drop spots agree within ${result.worstEdge.toFixed(2)} m,`
        + ` ${result.walls} wall spots within ${(result.worstWall ?? Infinity).toFixed(2)} m,`
        + ` heights within ${result.worstHeight.toFixed(2)} m`);
      if (misses) {
        process.exitCode = 1;
        console.log(`  floor (x, z, real height, map) ${JSON.stringify(result.floorMisses.slice(0, 12))} of ${result.floorMisses.length}`);
        console.log(`  walls (x, z, bumper height, floor left) ${JSON.stringify(result.wallMisses.slice(0, 24))} of ${result.wallMisses.length}`);
        console.log(`  heights (x, z, real, map) ${JSON.stringify(result.heightMisses.slice(0, 24))} of ${result.heightMisses.length}`);
        console.log(`  mapped but not found ${JSON.stringify(result.idleSolids)}`);
      }
    }
  };
  await Promise.all([check(), check()]);
} finally {
  await browser?.close();
  await server.close();
}
