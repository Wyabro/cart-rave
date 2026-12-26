// Runs from menu-study.mjs with a disposable local game profile.
import assert from "node:assert/strict";

export async function captureMenus({mode,go,shot,click,page,browser}) {
  const esc = () => page.keyboard.press("Escape");
  const dismissRotate = async () => {
    if (await page.isVisible("#rotate-prompt-dismiss")) await click("#rotate-prompt-dismiss");
  };
  if (mode === "pause") {
    await go("&room=solo&level=zanzibar&preset=high&renderer=webgl");
    await page.waitForFunction(()=>window.__ccDiag?.snapshot("round")?.phase==="running",null,{timeout:60000});
    await dismissRotate();
    await page.waitForTimeout(1200);
    await esc();
    await page.waitForSelector("#esc-overlay.is-open");
    await shot("pause");
    await click(".esc-btn--settings");
    await click(".esc-mute-btn");
    await shot("pause-settings");
    await click(".esc-disclosure-summary");
    await page.locator(".esc-toggle-grid").scrollIntoViewIfNeeded();
    const grid = await page.locator(".esc-toggle-grid").boundingBox();
    const controls = await page.locator(".esc-section--controls").boundingBox();
    assert.ok(grid.x+grid.width <= controls.x || grid.y+grid.height <= controls.y);
    await shot("advanced");
    await click(".esc-btn--resume");
    await page.waitForSelector("#esc-overlay.is-open",{state:"hidden"});
    return;
  }
  if (mode === "lobby") {
    const {unstable_dev} = await import("wrangler");
    const worker = await unstable_dev("party/index.ts", {config:"wrangler.jsonc", ip:"127.0.0.1",port:0,
      local:true,persist:false,logLevel:"error",experimental:{disableExperimentalWarning:true}});
    try {
      assert.ok(worker.port);
      const room = "&room=KALE7&party=127.0.0.1:"+worker.port;
      await go(room);
      const url = new URL(page.url());
      await page.focus("#cr-btn-join-invite");
      await page.waitForTimeout(1500);
      await shot("invite");
      await click("#cr-btn-join-invite");
      await dismissRotate();
      await page.waitForSelector(".hud-lobby");
      const guest = await browser.newPage();
      await guest.addInitScript(()=>Object.assign(localStorage,{cartRaveUsername:"Overtime",cartRaveMuted:"true",
        cartRaveBootSeen:"1",cartRaveHowToSeen:"1"}));
      await guest.goto(url.href);
      await guest.click("#cr-btn-join-invite");
      await guest.click(".hud-lobby-btn--ready");
      await page.locator(".hud-lobby-name").filter({hasText:/overtime/i}).first().waitFor();
      await dismissRotate();
      await page.waitForTimeout(3200);
      assert.equal(await page.locator(".hud-lobby [aria-pressed=true]").count(),2);
      await page.waitForSelector(".hud-lobby-slot.is-ready");
      await shot("lobby");
      await guest.close();
    } finally {
      await worker.stop();
    }
    return;
  }
  await go("");
  await page.waitForFunction(()=>window.__cartRaveBootstrapped && !document.getElementById("cr-boot-splash"));
  await page.focus("[data-cmd=solo-page]");
  await page.waitForTimeout(1800);
  for (const name of ["settings","challenges","howto"]) {
    if(name==="challenges") {
      await click('[data-cmd="customize"]');
      await click("#cr-challenges-open");
    } else {
      if(name==="howto") await click("[data-cmd=solo-page]");
      await click('[data-cmd="'+name+'"]');
    }
    await page.waitForSelector("#cr-"+name+"-screen");
    if(name==="settings") {
      await click("#cr-settings-mute-btn");
      await click('[data-settings-tab="graphics"]');
      const ultra = await page.locator('#cr-quality-seg [data-tier="ultra"]').boundingBox();
      assert.ok(ultra.x + ultra.width <= page.viewportSize().width);
    }
    if(name==="howto") {
      const course = page.frameLocator("#cr-howto-screen iframe");
      await course.locator("main").waitFor();
      await shot(name);
      for(let i=2;i<=6;i++){
        await course.locator("#next").click();
        await course.getByText("LESSON 0"+i+" / 06").waitFor();
        await shot("howto"+i);
      }
    } else await shot(name);
    await click("#cr-"+name+"-back");
    if(name==="challenges") await page.keyboard.press("Escape");
    if(name==="howto") await click("[data-cmd=back]");
  }
  for(const [target,view] of [["#cr-name-edit","keyboard"],["#cr-join-code","code"]]) {
    await page.dispatchEvent(target,"cartrave:gamepad-activate");
    await page.waitForSelector("#cr-gamepad-text-entry");
    await shot(view);
    await click('[data-gamepad-keyboard-action="cancel"]');
  }
  await click("#cr-cup-open");
  await page.waitForSelector("#cr-cup-scene[open]");
  await esc();
  await page.waitForSelector("#cr-break-room[open]");
  await page.waitForTimeout(1600);
  await shot("break");
  await click('#cr-break-room [data-action="back"]');
}
