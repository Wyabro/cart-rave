import { build } from "vite";
import { resolve } from "node:path";

// These transforms live only in the private preview. Fail on source drift instead
// of silently losing events or altering the application in the working tree.
export async function buildNight(outDir) {
  const seen = new Set();
  const hooks = {
    "utils/gameplayDiagnostics.js": (code) =>
      `
      import {getActiveAiDifficulty as nightDifficulty} from "../aiDifficulty.js";
      import {getActiveRulesetId as nightRules} from "../modes/ruleset.js";
      ` +
      after(
        code,
        "function registerProbes(deps) {",
        `
        registerDiagProbe("night",()=>({
          difficulty:nightDifficulty(),
          rules:nightRules(deps.getMode(),deps.getLevelId()),
          decisions: (deps.getCarts()||[]).map(c=>c && ({
            target:c.aiTarget?.targetSlot??null,intent:c.aiDriveIntent??null,
            tactic:c.aiTarget?.tactic??null, charging:!!c.isChargingBoost,
          }))
        }));
      `,
      ),
    "progression/shiftCups.js": (code) =>
      code +
      `
      globalThis.__nightCup={getCupScreenModel,launchBoss,recordBossCheckpoint,
        recordBossResult,leaveCupMatch,finishCupLate,openNextChapter,finishCupAftermath,campaignSaveInfo};
    `,
    "directives/directiveEngine.js": (code) =>
      'import { recordDiagEvent as traceBonus } from "../utils/diagnostics.js";\n' +
      after(code, "deps.addScore(attackerSlotIndex, points);",
        'traceBonus("night", "spill-bonus", { attackerSlotIndex, victimSlotIndex, points });'),
    // Preserve each replay input and its result on the existing diagnostic
    // trace. No changes to host physics or the public bundle.
    "gameLoop.js": (code) => after(
      code,
      /localInputOverride: input\.input,\s*\}\);/,
      `if (traceContext) {
        const p = localCart.body.translation(), v = localCart.body.linvel();
        (traceContext.steps ??= []).push({ seq: input.seq, input: { ...input.input },
          pos: [p.x, p.y, p.z], velocity: [v.x, v.y, v.z] });
      }`,
    ),
    "frameVisuals.js": (code) => after(code, "cart._displayReady = true;", "globalThis.__nightPose?.(cart);"),
    "simulation.js": (code) => {
      code =
        'import { driveBalance } from "../tools/overnight/driver.mjs";\n' +
        after(
          code,
          "readBodyStateIntoScratch(localCart);",
          "if (isHost && canDrive && !localInputOverride && globalThis.__nightDriver) axis = driveBalance(now, localCart, allCarts, globalThis.__nightDriver);",
        );
      code = after(
        code,
        "cart.body.applyImpulse(_pendingRamStepImpulse, true);",
        "if (isHost) globalThis.__nightMotion?.ram(cart, before, CONFIG.ramming.launchSoftLimit);",
      );
      code = after(
        code,
        'mark("physics.step", () => world.step(eventQueue));',
        "if (isHost) globalThis.__nightMotion?.step(allCarts, dt, world, round.isSuddenDeath, RAPIER.ShapeType);",
      );
      code = after(code, "cart._acLauncherState = cycleStartMs;", "globalThis.__nightMotion?.fan(cart);");
      return after(
        after(
          code,
          "GameState.recordHit(victimSlotIndex, attackerSlotIndex, wasCritical, impactSpeed, fromPodium);",
          `recordDiagEvent("night","hit",{attacker:attackerSlotIndex,victim:victimSlotIndex,
        x:vp.x,z:vp.z,speed:impactSpeed,boost:isRammerBoosting,clash,
        target:rammer.aiTarget?.targetSlot??null,critical:wasCritical});`,
        ),
        "cart.ramBoostActiveUntilMs = nowMs + boostDurationMs;",
        'recordDiagEvent("night","boost",{slot:cart.slotIndex,target:cart.aiTarget?.targetSlot??null});',
      );
    },
    "physics/boost.js": (code) =>
      'import {recordDiagEvent as noteBoost} from "../utils/diagnostics.js";\n' +
      after(
        code,
        "cart.lastRamBoostTimeMs = nowMs;",
        'noteBoost("night","boost",{slot:cart.slotIndex,target:cart.aiTarget?.targetSlot??null});',
      ),
    "modes/checkoutRush.js": (code) =>
      'import {recordDiagEvent as noteBag} from "../utils/diagnostics.js";\n' +
      after(
        after(
          after(
            code,
            "bag.stolen = bag.former >= 0 && bag.former !== winner;",
            'noteBag("night","pickup",{slot:winner,stolen:bag.stolen,item:bag.special||"bag"});',
          ),
          "slot.load -= released;",
          'noteBag("night","drop",{slot:index,count:released});',
        ),
        "awards.push([i, points]);",
        'noteBag("night","bank",{slot:i,points,count:slot.load});',
      ),
  };
  function after(code, marker, addition) {
    if (code.split(marker).length !== 2) throw Error("Review overnight instrumentation at " + marker);
    return code.replace(marker, (match) => match + "\n" + addition);
  }
  await build({
    logLevel: "error",
    build: { outDir: resolve(outDir), emptyOutDir: false },
    plugins: [
      {
        name: "local-night-probes",
        enforce: "pre",
        transform(code, id) {
          const key = Object.keys(hooks).find((k) => id.endsWith("/src/" + k));
          if (!key) return;
          seen.add(key);
          return hooks[key](code);
        },
      },
    ],
  });
  for (const k of Object.keys(hooks)) if (!seen.has(k)) throw Error("Missing QA hook " + k);
}
