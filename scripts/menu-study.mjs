// Capture the real local Vite app in a disposable profile. No production URL support.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { createServer } from "vite";
import assert from "node:assert/strict";
const [style = "arena", width = "1600", height = "900", mode] = process.argv.slice(2);
assert.ok(["locked","arena"].includes(style) && /^\d+$/.test(width) && /^\d+$/.test(height));
const out = ".diag-captures/menu/" + width;
await mkdir(out, {recursive:true});
const server = await createServer({server:{host:"127.0.0.1",port:0,open:false,hmr:false}});
await server.listen();
const browser = await chromium.launch({channel:"chrome", args:["--mute-audio","--enable-gpu","--ignore-gpu-blocklist"]});
const page = await browser.newPage({viewport:{width:+width,height:+height},hasTouch:+width < 900,
  reducedMotion:+width < 900 ? "reduce":"no-preference"});
page.setDefaultTimeout(30000);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m=> {if (m.type()==="error" && !m.text().includes("ERR_NAME_NOT_RESOLVED")) errors.push(m.text().slice(0,250))});
page.on("response", r=>{if (r.status()>=400 && r.url().startsWith(server.resolvedUrls.local[0])) errors.push(r.url())});
await page.addInitScript(()=>Object.assign(localStorage,{
  cartRaveUsername:"Cart #128", cartRaveHowToSeen:"1", cartRaveBootSeen:"1", cartRaveLevel:"zanzibar",
  cartRaveQualityTier:"high",cartRaveTierMigration:"2",cartRaveMuted:"true",
}));
const go = query=>page.goto(server.resolvedUrls.local[0]+"?diag=1&analytics=off"+query,{waitUntil:"domcontentloaded"});
const shot = async name=>{
  await page.mouse.move(2,2);
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(340);
  console.log(style, name, await page.evaluate(()=>Array.from(document.querySelectorAll(
    ".cr-content,.lk-panel,.lk-scroll,#cr-cup-screen,.results-panel,.cr-commandlist,.cr-context,.lk-categories,"+
    ".cr-screen,.cr-screen-panels,.cr-howto-slide,.cr-screen-card,.hud-lobby,.esc-panel,.esc-body,.br-info,.cr-gamepad-keyboard-card"
  )).filter(e=>e.offsetWidth && (e.scrollWidth>e.clientWidth+3||e.scrollHeight>e.clientHeight+3))
    .map(e=>[e.className||e.id,e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])));
  await page.screenshot({path:out+"/"+style+"-"+name+".png"});
};
const click = s=>page.locator(s).click();
try {
 const extension = ["extra","pause","lobby"].includes(mode);
 if(extension){
  const {captureMenus} = await import("./menu-extensions.mjs");
  await captureMenus({mode,go,shot,click,page,browser});
 }
 if(!extension && mode!=="results"){
  await go(style === "locked" ? "&devUnlocks=off" : "");
  await page.waitForFunction(()=>window.__cartRaveBootstrapped && !document.getElementById("cr-boot-splash"));
  await page.focus("[data-cmd=solo-page]");
  if (style === "arena") await page.waitForSelector("#cr-root.cr-root--attract");
  if (+width > 1024 && +height > 680) await page.waitForSelector("#cr-menu-cart-holder:not(.cr-cart-preview-loading) canvas");
  if (style === "arena" && +width > 1024) await page.waitForSelector("#cr-title-3d-host canvas");
  await page.waitForTimeout(1300);
  await shot("main");
  if (style === "arena") {
    const selection = await page.locator('[data-cmd="solo-page"].is-selected').evaluate(async button => {
      const label = button.querySelector(".cr-btn-label");
      const type = getComputedStyle(label);
      const faces = await document.fonts.load(type.fontWeight + " " + type.fontSize + " " + type.fontFamily);
      const tag = getComputedStyle(button, "::before");
      const left = button.getBoundingClientRect().left + parseFloat(tag.left);
      const icon = button.querySelector("svg").getBoundingClientRect();
      return {
        barlow: faces.some(face => face.family.replaceAll('"', "") === "Barlow Semi Condensed" && face.weight === "800"),
        iconInside: left <= icon.left && left + parseFloat(tag.width) >= icon.right,
        labelClear: left + parseFloat(tag.width) < label.getBoundingClientRect().left,
      };
    });
    assert.ok(selection.barlow, "Home needs the bundled Barlow Semi Condensed ExtraBold face");
    assert.ok(selection.iconInside && selection.labelClear, "The price tag should cover only the selected icon");
    await page.focus('[data-cmd="customize"]');
    await shot("customize");
    await click("[data-cmd=solo-page]");
    await shot("solo");
    await click("#cr-arena-next");
    await page.waitForTimeout(2600);
    await shot("next");
    await click("#cr-arena-prev");
    await click('[data-cmd="back"]');
    await click('[data-cmd="online-page"]');
    await shot("online");
    await click('[data-cmd="back"]');
    await page.waitForTimeout(1600);
  }
  await click('[data-cmd="customize"]');
  await page.waitForSelector("#cr-customize-cart-holder:not(.cr-cart-preview-loading) canvas");
  await shot("paint");
  const name = await page.locator("#cr-name-display").boundingBox();
  const text = await page.locator("#cr-name-text").evaluate(el => el.scrollWidth);
  assert.ok(name && name.width + 1 >= text, "The Locker clipped Cart #128");
  const player = await page.locator("#cr-player-card").boundingBox();
  const preview = await page.locator(".lk-front").boundingBox();
  assert.ok(player && preview && (player.x + player.width <= preview.x || player.y + player.height <= preview.y),
    "The player controls cover the preview identity");
  await click('[data-tab="pattern"]');
  await click('[data-item="dots"]');
  await page.waitForTimeout(550);
  await shot("patterns");
  if (style === "arena") {
    assert.equal(await page.locator("#cr-root .cr-content").evaluate(e=>getComputedStyle(e).opacity),"0");
  }
  if (style === "locked") {
    assert.ok(await page.locator("#cr-customize-pattern-row .lk-lock").count());
    await click("#cr-customize-pattern-row button:has(.lk-lock) >> nth=0");
    assert.ok(await page.isDisabled("#cr-customize-done"));
  }
  const pixels = () => page.locator("#cr-customize-pattern-row canvas").evaluateAll(tiles =>
    tiles.map(tile=>tile.toDataURL()));
  const pink = await pixels();
  assert.equal(new Set(pink).size,12);
  await click('[data-tab="body"]');
  await click('[data-item="blue"]');
  await click('[data-tab="pattern"]');
  const blue = await pixels();
  assert.equal(blue.length,12);
  assert.ok(blue.every((tile,i)=>tile!==pink[i]));
  await shot("blue");
  await click('[data-tab="body"]');
  await click('[data-item="pink"]');
  await click('#cr-customize-screen [data-station="staff"]');
  await click('[data-item="kevin"]');
  await shot("staff");
  await click('#cr-customize-screen [data-station="card"]');
  await shot("card");
  await click('#cr-customize-screen [data-station="locker"]');
  await click('[data-tab="pattern"]');
  await page.focus('[data-item="classic"]');
  await page.evaluate(async ()=>{
    const pad = {id:"Review pad",index:0,connected:true,mapping:"standard",timestamp:1,
      axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,"getGamepads",{configurable:true,value:()=>[pad,null,null,null]});
    const event = new Event("gamepadconnected");
    Object.defineProperty(event,"gamepad",{value:pad});
    window.dispatchEvent(event);
    const frames = ()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    await frames();
    for (const index of [15,0]) {
      for (const pressed of [true,false]) {
        pad.buttons[index] = {pressed,value:Number(pressed)};
        pad.timestamp++;
        await frames();
      }
    }
    delete navigator.getGamepads;
  });
  assert.equal(await page.locator("[data-item=stripes]").getAttribute("aria-pressed"),"true");
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.item),"waves");
  await click("#cr-customize-back");
  await page.evaluate(async ()=>{
    const cup = await import("/src/progression/shiftCups.js");
    const {renderCupScreen} = await import("/src/ui/cupScreen.js");
    const dialog = document.querySelector("#cr-cup-screen");
    window.showSchedule=()=>renderCupScreen(dialog,cup.getCupScreenModel(),{back:()=>dialog.close()});
    window.showSchedule();
    dialog.showModal();
  });
  await shot("schedule");
  await page.evaluate(async ()=>{
    const cup = await import("/src/progression/shiftCups.js");
    const slots = [{kind:"human"},...["Karen","Kevin","Wayne"].map(name=>({kind:"npc",name}))];
    for (const [i,scores] of [[14,7,9,4],[9,12,5,3],[7,3,16,10]].entries()){
      const m = cup.launchCupMatch(i);
      cup.recordCupPodium({attemptId:m.id,mode:"solo",levelId:m.levelId,slots,playerSlot:0,winner:i,scores});
      cup.leaveCupMatch();
    }
    window.showSchedule();
    document.querySelector("[data-cup-round][autofocus]").focus();
  });
  await click('#cr-cup-screen [data-panel="standings"]');
  await page.waitForSelector('#cr-cup-screen [data-sheet="standings"]');
  await shot("standings");
  assert.equal(await page.locator("[data-ranked] tr").count(),4);
 }
 if (!extension && mode!=="menus"){
  await go("&room=solo&level=zanzibar&preset=high&renderer=webgl");
  await page.waitForFunction(()=>window.__ccDiag?.snapshot("round")?.phase==="running",null,{timeout:60000});
  const controls = await page.evaluate(()=>[window.__ccDiag.control.setScores({0:19,1:14,2:8,3:5}),window.__ccDiag.control.rewindRoundClock(1100)]);
  assert.ok(controls.every(c=>c.ok));
  await page.waitForSelector("#results-overlay .results-btn",{timeout:45000});
  if (await page.isVisible("#rotate-prompt-dismiss")) await click("#rotate-prompt-dismiss");
  await page.waitForTimeout(5500);
  await shot("results");
 }
 assert.deepEqual(errors,[]);
} catch(e){await shot("error");throw e}
finally {await browser.close();await server.close()}
