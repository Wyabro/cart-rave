// Fights Officer Earl a few dozen times at full speed and prints the results.
// node scripts/earl-fight-sim.mjs [baseUrl] [--one=kind,level,seed,phase,traceEvery]
import { chromium } from "playwright";
import { createServer } from "vite";

const args = process.argv.slice(2);
let base = args.find(a => a.startsWith("http")), server;
if (!base) {
  server = await createServer({ server:{ port:4118, open:false }, logLevel:"error" });
  await server.listen();
  base = server.resolvedUrls.local[0];
}
const browsers = [];
async function open() {
  const browser = await chromium.launch();
  browsers.push(browser);
  const page = await browser.newPage();
  page.on("pageerror", e => console.error(String(e)));
  // Any page of this origin will do. The menu never has to boot.
  await page.route("**/earl-sim", r => r.fulfill({ contentType:"text/html", body:"<canvas></canvas>" }));
  await page.goto(new URL("/earl-sim", base).href);
  return page;
}
const run = (page, ...a) => page.evaluate(async a => (await import("/tests/rapier-live/earlFight.mjs")).play(...a), a);
try {
  const one = args.find(a => a.startsWith("--one="))?.slice(6).split(",");
  if (one) {
    const { trace, ...rest } = await run(await open(), one[0], one[1], +(one[3] ?? 1), +one[2], +(one[4] ?? 0));
    if (trace) console.log(trace.join("\n"));
    console.log(rest);
  } else {
    // One page per driver. Each page is its own process, so they run side by side.
    await Promise.all(["straight","bold","careful"].map(async kind => {
     const own = await open();
     for (const level of ["easy","medium","hard"]) {
      const runs = [];
      for (const seed of [0,1,2,3,4,5]) runs.push(await run(own, kind, level, 1, seed));
      console.log(kind.padEnd(9), level.padEnd(7), runs.map(r => `${r.won ? "won" : r.lost ? "fell" : "time"}@${Math.round(r.time)} p${r.phase} a${r.alarms} r${r.resets} [${r.phases[2] ?? "-"},${r.phases[3] ?? "-"}] h${r.hits}`).join(" | "));
     }
    }));
    const page = await open(), again = [await run(page,"careful","medium"), await run(page,"careful","medium")].map(r => JSON.stringify(r));
    if (again[0] !== again[1]) throw new Error("The same drive gave two different fights.");
  }
} finally {
  await Promise.all(browsers.map(b => b.close()));
  await server?.close();
}
