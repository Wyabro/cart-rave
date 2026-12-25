import { createServer } from "vite";
import { chromium } from "playwright";
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { generateRoomCode } from "../../shared/roomCodes.js";
import { writeView } from "./view.mjs";
import { decode } from "./tape.mjs";
const [
  action,
  path = "match.ccr",
  level = "classicRecord",
  rules = "classic",
  steps = "15000",
] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const ramPreview = process.argv.find(arg => arg.startsWith("--ram-preview="))?.slice("--ram-preview=".length);
// Suffix denotes the reduction, not the remaining braking rate.
const brakeScales = new Map([["brake25", .75], ["brake50", .5], ["brake75", .25]]);
const ramTrials = process.argv.includes("--ram-trials");
const manual = process.argv.includes("--manual");
const multiplayer = action === "host";
const fast = process.argv.includes("--fast");
const difficulty = process.argv.find(arg => arg.startsWith("--difficulty="))?.slice("--difficulty=".length) ?? "hard";
const play =
  action === "record" || multiplayer
    ? null
    : gunzipSync(readFileSync(path)).toString();
if (!play && existsSync(path)) throw Error("Choose a new recording path");
if (multiplayer) mkdirSync("dist", { recursive: true });
const data = play ? JSON.parse(play, decode) : null;
const request = {
  play,
  action,
  multiplayer,
  ai: process.argv.includes("--ai"),
  difficulty,
  ramStudy: ramTrials || process.argv.includes("--ram-study"),
  ramTrials,
  ramPreview,
  brakeScale: brakeScales.get(ramPreview),
  captureInput: action === "record" && !!ramPreview,
  level: data?.level ?? level,
  rules: data?.rules ?? rules,
  limit: play ? 15000 : Number(steps),
  build: execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim() + (ramPreview ? "+ram-" + ramPreview : ""),
};
if (
  !Number.isInteger(request.limit) ||
  request.limit < 1 ||
  request.limit > 20000
)
  throw Error("Invalid step limit");

if (!["easy", "medium", "hard"].includes(difficulty)) throw Error("Invalid difficulty");
if (fast && (manual || multiplayer || ramPreview)) throw Error("Fast runs drive a local Solo round by themselves");

if (ramPreview !== undefined && (!["minimum", "recovery", "both", "angled", "grip", ...brakeScales.keys()].includes(ramPreview) ||
    request.ramStudy || multiplayer || data?.multiplayer || request.level !== "classicRecord" ||
    request.rules !== "classic" || !["record", "verify"].includes(action)))
  throw Error("Ram preview requires Cart Rave Solo Classic and minimum, recovery, both, angled, grip, brake25, brake50 or brake75");
if (request.ramStudy && (action !== "verify" || data?.multiplayer || request.rules !== "classic" || request.level !== "classicRecord"))
  throw Error("Ram study requires Cart Rave Solo Classic verification");
// Parallel runs must not replace each other's optimized modules during boot.
const cacheDir = mkdtempSync(resolve("node_modules/.vite-replay-"));
const startServer = () => createServer({
  cacheDir,
  optimizeDeps: { entries: ["index.html"] },
  server: {
    hmr: false,
    host: "127.0.0.1",
    port: 5278,
    open: false,
  },
  logLevel: "error",
  plugins: [
    {
      name: "replay-only",
      enforce: "pre",
      config(config) {
        // Vite skips null overrides when merging the project config. Disable
        // file watching after that merge so captures and worktrees stay idle.
        config.server.watch = null;
      },
      transform(code, id) {
        if (request.captureInput && id.endsWith("/src/input.js")) {
          // Sample the actual poll before deadzone and button filtering. Keep
          // intermediate polls too, including presses between physics ticks.
          const poll = "let lx = gp.axes[0] || 0;";
          const read = "const touch = getTouchAxis();";
          if (!code.includes(poll) || !code.includes(read)) throw Error("Input hook needs review");
          return code.replace(poll, `
            const polls = globalThis.replayPolls ??= [];
            if (polls.length >= 120) polls.shift();
            polls.push({ time: performance.now(), x: gp.axes[0], y: gp.axes[1],
              rt: gp.buttons[7]?.value, pressed: !!gp.buttons[7]?.pressed,
              b: !!gp.buttons[1]?.pressed, bValue: gp.buttons[1]?.value,
              dpad: gp.buttons.slice(12, 16).map(button => button.pressed),
              suppressed: suppressGamepadBoostUntilRelease, ui: _isUiMode });
            ${poll}`).replace(read, `${read}
            globalThis.replayRaw = { forward: targetForward, turn: targetTurn,
              shift: localNitroHeld, touch: { ...touch, boost: isBoostHeld() } };`);
        }
        if (fast && !play && id.endsWith("/src/orchestration/gameBoot.js")) {
          const step = "const physicsStep = runPhysicsStep(";
          if (code.split(step).length !== 2) throw Error("Fast recording hook needs review");
          return 'import { runFastRound } from "/scripts/replay/fast.mjs";\n' + code.replace(step, `
            if (GameState.getRoundState().phase === "running" && !window.replay01.done) {
              runFastRound({
                loopState: gameCtx.loopState,
                physics: gameCtx.deps.physics,
                runPhysicsStep,
                updateFlow: (now, dt) => updateGameFlow(gameCtx.deps.gameFlow, {
                  ...gameCtx.makePhaseContext(dt), now, dt, roundNowMs: getRoundClockNowMs(),
                }),
              });
              return;
            }
            ${step}`);
        }
        if (id.endsWith("/src/levels/lastCheckout.js") || id.endsWith("/src/levels/slickrockDivide.js")) {
          // These callbacks close over the live world. Playback needs the restored one.
          const pair = "world.contactPair(cart.collider,";
          if (code.split(pair).length !== 2) throw Error("Surface replay hook needs review");
          return code.replace(pair, "(cart.replayWorld ?? world).contactPair(cart.collider,");
        }
        if (!id.endsWith("/src/simulation.js")) return;
        if (!code.includes("export function runFixedPhysicsStep({"))
          throw Error("Replay hook needs review");
        const deliveryCall =
          "_aiDeliveryTarget?.(slotIndex, getActiveAiDifficulty(), cart.aiPersonality?.name)";
        if (request.rules === "checkoutRush" && !code.includes(deliveryCall))
          throw Error("Checkout Rush replay hook needs review");
        let instrumented = code
          .replace(
            "export function runFixedPhysicsStep({",
            "function fixedStep({",
          )
          .replaceAll("Math.random()", "draw()")
          .replaceAll(
            "_aiZoneObjective?.()",
            "observe('zone',_aiZoneObjective)",
          )
          .replace(
            "getRoundClockNowMs() - round.startedAtMs",
            "observe('elapsed',()=>getRoundClockNowMs() - round.startedAtMs)",
          );
        // Rapier snapshots omit the JS re-hit cooldown for sustained contact.
        if (request.ramStudy) instrumented += "\nglobalThis.replayContacts = _activeCartContacts;\n";
        if (ramPreview || ramTrials) {
          // Historical previews inject their own rules. Do not apply them twice.
          const gate = 'cartRaveCombat = levelId === "classicRecord";';
          if (!instrumented.includes(gate)) throw Error("Check Cart Rave replay gate");
          instrumented = instrumented.replace(gate, "cartRaveCombat = false;");
          if (request.brakeScale !== undefined) {
            const rate = "rate: 9 * strength";
            if (instrumented.split(rate).length !== 2) throw Error("Check center braking hook");
            instrumented = instrumented.replace(rate,
              `rate: 9 * strength * (previewLevel() === "classicRecord" ? ${request.brakeScale} : 1)`);
          }
          const credit = "callbacks?.onCreditedRam?.(victimSlotIndex, vp);";
          const drive = "const speedError = targetSpeed - (vForward + launchDelta);";
          const controls = "const gripMag = mass * dvRight;";
          for (const marker of [credit, drive, controls]) {
            if (instrumented.split(marker).length !== 2) throw Error("Check preview hook: " + marker);
          }
          instrumented = `import { getCurrentLevelId as previewLevel } from "/src/levels/levelManager.js";\nimport { previewHit, gripScale, driveScale } from "/scripts/replay/ram-preview.mjs";\n` +
            instrumented.replace(credit, 'if (previewLevel() === "classicRecord") previewHit(rammer, victim, nowMs, initial); callbacks?.onCreditedRam?.(victimSlotIndex, vp, initial);')
              .replace(controls, "dvRight *= gripScale(cart); const previewScale = driveScale(cart); " + controls)
              .replace(drive, "accelRate *= previewScale; " + drive);
        }
        if (request.rules === "checkoutRush") {
          instrumented = instrumented.replaceAll(
            deliveryCall,
            `observe('delivery',()=>${deliveryCall})`,
          );
        }
        return (
          'import {drive,draw,observe} from "/scripts/replay/driver.mjs";\n' +
          instrumented +
          "\nexport function runFixedPhysicsStep(args){return drive(fixedStep,args)}"
        );
      },
    },
  ],
});
let browser, worker, server;
try {
  server = await startServer();
  if (multiplayer) {
    const { unstable_dev } = await import("wrangler");
    worker = await unstable_dev("party/index.ts", {
      ip: "127.0.0.1",
      port: 8974,
      local: true,
      experimental: { disableExperimentalWarning: true },
    });
  }
  await server.listen();
  browser = await chromium.launch({
    headless: !manual,
    channel: "chrome",
    args: ["--enable-gpu", "--ignore-gpu-blocklist"],
  });
  const page = await browser.newPage({ viewport: manual && ramPreview ? null : { width: 640, height: 360 } });
  page.on("console", (msg) => {
    if (msg.type() === "error") console.error(msg.text().slice(0, 160));
  });
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) console.log(f.url());
  });
  page.on("pageerror", (e) => console.error(e.message.slice(0, 240)));
  await page.route("https://cloudflareinsights.com/**", (r) =>
    r.fulfill({ status: 204 }),
  );
  if (play)
    await page.route("**/replay-input.ccr", (r) =>
      r.fulfill({ body: play, contentType: "application/json" }),
    );
  if (fast)
    await page.addInitScript(() => {
      // Software rendering is most of the wait, and a replay never reads the picture.
      const calls = ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "drawRangeElements"];
      for (const call of calls) WebGL2RenderingContext.prototype[call] = () => {};
    });
  await page.addInitScript(
    (r) => {
      window.replayRequest = r;
      Object.assign(localStorage, {
        cartRaveUsername: "Replay",
        cartRaveHowToSeen: "1",
        cartRaveBootSeen: "1",
        cartRaveLevel: r.level,
        cartRaveAiDifficulty: r.brakeScale !== undefined || ["angled", "grip"].includes(r.ramPreview) ? "medium" : r.difficulty,
        cartRaveQualityTier: "low",
        cartRaveTierMigration: "2",
        cartRaveMuted: "true",
      });
    },
    { ...request, play: !!play },
  );
  const url = new URL(server.resolvedUrls.local[0]);
  url.search = new URLSearchParams({
    room: "solo",
    level: request.level,
    rules: request.rules,
    preset: "low",
    renderer: "webgl",
  });
  if (multiplayer) {
    url.searchParams.set("room", generateRoomCode());
    url.searchParams.set("party", "127.0.0.1:8974");
    url.searchParams.set("nettest", "1");
    url.searchParams.set("diag", "1");
  }
  await page.goto(url.href, { waitUntil: "domcontentloaded" });
  if (multiplayer) {
    async function enterFriends(client) {
      await client.waitForFunction(
        () => window.__cartRaveBootstrapped === true,
        null,
        { timeout: 60000 },
      );
      await client.evaluate(() =>
        window.dispatchEvent(
          new CustomEvent("cartrave:menu", { detail: { action: "joinroom" } }),
        ),
      );
    }
    await enterFriends(page);
    const ready = ".hud-lobby-btn--ready";
    page.on("websocket", (ws) =>
      console.log("Local connection", new URL(ws.url()).host),
    );
    await page
      .waitForSelector(ready, { timeout: 60000 })
      .catch(async (error) => {
        console.error(
          await page.evaluate(() => document.body.innerText.slice(-450)),
        );
        throw error;
      });
    const guest = await browser.newPage({
      viewport: { width: 640, height: 360 },
    });
    await guest.addInitScript(() =>
      Object.assign(localStorage, {
        cartRaveUsername: "Guest",
        cartRaveHowToSeen: "1",
        cartRaveBootSeen: "1",
        cartRaveMuted: "true",
      }),
    );
    await guest.goto(url.href, { waitUntil: "domcontentloaded" });
    await enterFriends(guest);
    await guest.waitForSelector(ready, { timeout: 90000 });
    await page.waitForFunction(
      () => document.querySelector(".hud-lobby-count")?.textContent === "2/4",
    );
    await page.click(ready);
    await guest.click(ready);
    await guest.waitForFunction(
      () => window.__ccTest?.getState()?.phase === "running",
      null,
      { timeout: 60000 },
    );
    await guest.keyboard.down("w");
    await guest.waitForFunction(
      () => window.__ccTest.getState().latestSnapSeq > 3,
    );
    if (await guest.evaluate(() => window.replay01?.steps))
      throw Error("Guest recorded host data");
  }
  if (!play) {
    await page.waitForFunction(
      () => window.replay01?.steps || window.replay01?.done,
      null,
      { timeout: 90000 },
    );
    if (manual) {
      await page.bringToFront();
      console.log("Manual round", await page.evaluate(() => ({
        difficulty: window.replay01.difficulty, steps: window.replay01.steps, phase: window.replay01.phase, preview: window.replayRequest.ramPreview
      })));
    }
    else {
      await page.keyboard.down("w");
      await page.keyboard.down("a");
    }
  }
  const report = setInterval(
    () =>
      page
        .evaluate(() => [
          window.replay01?.steps,
          window.replay01?.phase,
          window.replay01?.duration,
        ])
        .then(console.log)
        .catch(() => {}),
    20000,
  );
  try {
    await page.waitForFunction(() => window.replay01?.done, null, {
      polling: 300,
      timeout: 210000,
    });
  } finally {
    clearInterval(report);
  }
  const result = await page.evaluate(() => ({
    ...window.replay01,
    export: undefined,
  }));
  if (request.ramStudy && !result.error) {
    const rows = await page.evaluate(() => window.ramStudyRows);
    writeFileSync(path + (ramTrials ? ".trials.json" : ".ram.json"), JSON.stringify(rows, null, 2));
    console.log("Ram contacts", rows.length);
  }
  console.log(result);
  if (action === "play") {
    const target = path + ".html";
    writeView(target, data);
    console.log("Recorded positions", target);
  }
  if (result.error) throw Error(result.error);
  if (!result.steps) throw Error("Empty replay");
  if (play && result.steps !== data.frames.length)
    throw Error("Incomplete verification");
  if (action === "benchmark")
    console.log("Verification ms per tick", result.elapsedMs / result.steps);
  if (!play) {
    const length = await page.evaluate(() => {
      window.output = window.replay01.export();
      return window.output.length;
    });
    let json = "";
    for (let i = 0; i < length; i += 2000000)
      json += await page.evaluate(
        (i) => window.output.slice(i, i + 2000000),
        i,
      );
    if (
      multiplayer &&
      !JSON.parse(json).frames.some((f) =>
        f.remote.some(([, input]) => input.throttle > 0),
      )
    )
      throw Error("Missing guest throttle");
    writeFileSync(path, gzipSync(json), { flag: "wx" });
  }
} finally {
  try {
    await browser?.close();
  } finally {
    try {
      await server?.close();
    } finally {
      rmSync(cacheDir, { recursive: true, force: true });
      await worker?.stop();
    }
  }
}
