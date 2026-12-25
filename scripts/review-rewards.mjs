// Local renderer review. Each run gets a disposable browser profile.
// node scripts/review-rewards.mjs [width] [height] [menu|round|friends|all]
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

const [w = "1440", h = "900", mode = "all"] = process.argv.slice(2);
const out = ".diag-captures/extras/";
await mkdir(out, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false, hmr: false, watch: null } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", args: ["--mute-audio", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({
  viewport: { width: +w, height: +h }, hasTouch: +w < 900,
  reducedMotion: +w < 900 ? "reduce" : "no-preference",
});
const errors = [];
page.on("pageerror", e => errors.push(e.message));
await page.addInitScript(() => {
  Object.assign(localStorage, {
    cartRaveUsername: "Cart #128", cartRaveHowToSeen: "1", cartRaveBootSeen: "1",
    cartRaveQualityTier: "high", cartRaveTierMigration: "2",
  });
});
const wait = ms => page.waitForTimeout(ms);
const click = s => page.locator(s).first().click({ timeout: 5000 });
const go = s => page.goto(server.resolvedUrls.local[0] + "?diag=1&analytics=off&renderer=webgl&devUnlocks=off" + s, { waitUntil: "commit" });
const shot = async name => {
  await page.mouse.move(1, 1);
  await wait(150);
  await page.screenshot({ path: out + w + "-" + name + ".png" });
  console.log(w, name, await page.evaluate(() => {
    const overflow = [];
    for (const el of document.querySelectorAll("#cr-reward,.hud-toast,.notice-panel,#lk-goal,.cr-load__title-line,#cr-arena-sub,.results-receipt-val")) {
      if (!el.offsetWidth) continue;
      const r = el.getBoundingClientRect();
      if (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 3) overflow.push(el.id || el.className);
    }
    const ribbon = document.querySelector(".hud-toast.active");
    return { overflow, focus: document.activeElement?.id || document.activeElement?.className,
      ribbon: ribbon ? [ribbon.parentElement.className, ribbon.parentElement.offsetTop, ribbon.offsetTop] : null };
  }));
};
const dismiss = async () => {
  if (await page.isVisible("#rotate-prompt-dismiss")) {
    await shot("rotate");
    await click("#rotate-prompt-dismiss");
  }
};
const grant = (...events) => page.evaluate(async list => {
  const { unlockStore } = await import("/src/stores/unlockStore.js");
  for (const [id, n] of list) unlockStore.getState().recordEvent(id, n);
}, events);
try {
  if (mode === "friends" || (mode === "all" && +w >= 900)) {
    const { unstable_dev } = await import("wrangler");
    const worker = await unstable_dev("party/index.ts", { config: "wrangler.jsonc", ip: "127.0.0.1", port: 0,
      local: true, persist: false, logLevel: "error", experimental: { disableExperimentalWarning: true } });
    try {
      // Delay only this local profile's next signaling connection. A loopback
      // reconnect can otherwise complete before the HUD draws its next frame.
      let socket, reconnect;
      await page.routeWebSocket(url => url.port === String(worker.port), async ws => {
        if (reconnect) await reconnect;
        socket = ws;
        ws.connectToServer();
      });
      await go("&room=KALE7&party=127.0.0.1:" + worker.port);
      const url = page.url();
      await page.click("#cr-btn-join-invite");
      await page.waitForSelector(".hud-lobby", { timeout: 45000 });
      await dismiss();
      await wait(500);
      assert.ok(await page.locator(".hud-lobby-btn--ready:focus").count());
      await page.evaluate(async () => (await import("/src/input.js")).setInputMode("gamepad"));
      const guest = await browser.newPage();
      await guest.addInitScript(() => Object.assign(localStorage, { cartRaveUsername: "Overtime", cartRaveBootSeen: "1", cartRaveHowToSeen: "1" }));
      await guest.goto(url);
      await guest.click("#cr-btn-join-invite");
      await page.waitForSelector(".cr-conn-toast.is-joined");
      await wait(340);
      await shot("friends");
      await guest.click(".hud-lobby-btn--ready");
      await page.waitForSelector(".hud-lobby-slot.is-ready");
      await click(".hud-lobby-btn--ready");
      await page.waitForFunction(() => window.__ccDiag.snapshot("round").phase === "running", null, { timeout: 65000 });
      await wait(1600);
      assert.ok(socket);
      reconnect = wait(3600);
      await socket.close({ code: 1012, reason: "Local review" });
      await page.waitForSelector(".hud-conn", { timeout: 20000 });
      await shot("reconnect");
      await page.waitForSelector(".hud-conn", { state: "hidden", timeout: 30000 });
      console.log("After interruption", await page.evaluate(() => window.__ccDiag.snapshot("round").phase));
      assert.equal(await page.evaluate(() => window.__ccDiag.snapshot("round").phase), "running");
      await shot("return");
      await guest.close();
    } finally {
      await worker.stop();
    }
  }
  if (mode === "menu" || mode === "all") {
    await go("");
    await page.waitForSelector("#cr-boot-splash");
    await shot("boot");
    await page.waitForFunction(() => window.__cartRaveBootstrapped && !document.querySelector("#cr-boot-splash"));
    await wait(1600);
    await dismiss();
    await click("[data-cmd=solo-page]");
    await page.focus("#cr-solo");
    await page.evaluate(async () => (await import("/src/ui/updatePrompt.js")).showOutdatedClientPrompt());
    await shot("update");
    assert.equal(await page.evaluate(() => document.activeElement.id), "cr-update-prompt-action");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "cr-update-prompt-dismiss");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => document.activeElement.id), "cr-solo");
    if (await page.isVisible("#cr-arena-next")) {
      await click("#cr-arena-next");
      await wait(350);
      await shot("arena");
    }
    await click("[data-cmd=back]");
    await grant(["sd_win", 3]);
    await wait(260);
    await shot("reward");
    await click("[data-cmd=customize]");
    await page.waitForSelector("#cr-customize-cart-holder:not(.cr-cart-preview-loading) canvas", { timeout: 20000 });
    await click("[data-tab=pattern]");
    await click("#cr-customize-pattern-row button:has(.lk-lock)");
    await wait(1000);
    await page.waitForSelector("#cr-reward", { state: "hidden", timeout: 6500 });
    await shot("locker");
    await page.keyboard.press("Escape");
    await wait(450);
    for (const id of ["zanzibar", "backrooms", "classicRecord", "rooftop", "slickrockDivide"]) {
      await page.evaluate(async levelId => {
        const ui = await import("/src/ui/loadingScreen.js");
        window.loading = ui.withModeEntryLoading(report => new Promise(resolve => {
          report(52);
          window.done = resolve;
        }), { levelId });
      }, id);
      await page.waitForFunction(() => !!window.done);
      await wait(260);
      await shot(id);
      await page.evaluate(async () => {
        window.done();
        window.done = null;
        await window.loading;
      });
    }
    await page.evaluate(async () => (await import("/src/ui/loadingScreen.js")).showQualityApplyLoading());
    await wait(300);
    await shot("quality");
  }
  if (mode === "round" || mode === "all") {
    await go("&room=solo&level=zanzibar&rules=classic");
    await page.waitForFunction(() => window.__ccDiag?.snapshot("round")?.phase === "running", null, { timeout: 65000 });
    await dismiss();
    await wait(1450);
    await grant(["untouchable", 1]);
    await page.waitForSelector('.hud-toast.active[data-kind="unlock"]');
    await wait(250);
    await shot("unlock");
    assert.equal(await page.locator("#cr-reward:visible,.cr-unlock-toast--show,.hud-toast.active").count(), 1);
    await page.evaluate(async () => {
      const { challengeStore } = await import("/src/stores/challengeStore.js");
      const daily = challengeStore.getState().dailyChallenges;
      challengeStore.setState({ dailyChallenges: daily.map((c, i) => i ? c : { ...c, isComplete: true, progress: c.goal }) });
    });
    await page.waitForSelector('.hud-toast.active[data-kind="challenge"]', { timeout: 15000 });
    await wait(220);
    await shot("challenge");
    await grant(["round_win", 12], ["ko_void", 150], ["spill", 7]);
    await page.waitForSelector('.hud-toast.active[data-kind="unlock"]', { timeout: 15000 });
    await wait(300);
    await shot("multi");
    await wait(5200);
    await shot("multi-next");
    assert.match(await page.locator(".hud-toast").innerText(), /Jackpot/i);
    await wait(5000);
    await page.evaluate(() => {
      window.CartRave.showConnectionToast("joined", "Aisle Ace");
      window.CartRave.showConnectionToast("left", "Price Check");
      window.CartRave.showToast("Host changed to Aisle Ace");
    });
    await wait(320);
    await shot("connection");
    await wait(3600);
    await page.evaluate(() => {
      window.__ccDiag.control.setScores({ 0: 60, 1: 20, 2: 10, 3: 0 });
      window.__ccDiag.control.rewindRoundClock(1200);
    });
    await page.waitForFunction(() => window.__ccDiag.snapshot("round").phase === "podium", null, { timeout: 20000 });
    if (await page.isVisible(".replay-overlay")) {
      await wait(345);
      await shot("replay");
      await wait(4760);
      await shot("replay-score");
    }
    await page.waitForSelector("#results-overlay", { timeout: 25000 });
    await wait(2800);
    await shot("results");
    assert.match(await page.locator(".results-receipt").innerText(), /Green Mirror/i);
  }
  assert.deepEqual(errors, []);
} catch (e) {
  await shot("error");
  console.log(errors);
  throw e;
} finally {
  await browser.close();
  await server.close();
}
