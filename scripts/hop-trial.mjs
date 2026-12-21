// This plugin runs only in the comparison server or the explicit trial recorder.
import assert from "node:assert/strict";
export function hopTrial() {
  return { name:"hop-trial", enforce:"pre", transform(code,id) {
    function replace(from,to) {
      assert.equal(code.split(from).length,2,from);
      code = code.replace(from,to);
    }
    if (id.endsWith("/src/orchestration/gameBoot.js")) {
      replace("const driverSlots = Netcode.getNetSlots();",
        "$&\n    const turnScale = trialMultiplier(Netcode.detectGameMode());");
      replace("if (driver) driver.driftEnabled =", "if (driver) driver.trialTurn = turnScale;\n      $&");
      return 'import {trialMultiplier} from "/scripts/hop-trial.js";\n'+code;
    }
    if (id.endsWith("/src/simulation.js")) {
      replace("CONFIG.cart.hop.turnMultiplier * 0.74","(cart.trialTurn ?? CONFIG.cart.hop.turnMultiplier) * 0.74");
      return code;
    }
    if (id.endsWith("/src/frameVisuals.js")) {
      replace("const restoreDrift =","const restoreHop = poseHop(driftDriver,now);\n  $&");
      replace("if (restoreDrift) restoreDrift();","$&\n    restoreHop?.();");
      return 'import {poseHop} from "/scripts/hop-trial.js";\n'+code;
    }
  }};
}
if (process.argv.includes("--serve")) {
  const {build,preview} = await import("vite");
  const {default:project} = await import("../vite.config.js");
  const config = project({mode:"production"});
  // Keep the main preview and its dist manifest intact.
  const settings = {...config, configFile:false, logLevel:"error",
    plugins:[config.plugins[0],hopTrial()],
    build:{...config.build,outDir:".diag-captures/hop75-build"},
    preview:{host:"127.0.0.1",port:5320,strictPort:true,open:false}};
  await build(settings);
  const server = await preview(settings);
  server.printUrls();
}
