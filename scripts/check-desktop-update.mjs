// Run after npm run desktop:pack. No live Worker or Steam connection required.
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { _electron } from "playwright";
import { MSG, PROTOCOL_VERSION } from "../shared/protocol.js";

const manifest = JSON.parse(await readFile("release/FROZEN_COMPARISON.json", "utf8"));
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-update-"));
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({
  executablePath: resolve(manifest.artifacts.executable),
  args: ["--user-data-dir=" + profile, "--party=127.0.0.1:8899"],
  env,
});
try {
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.waitForFunction(() => window.__cartRaveBootstrapped);
  assert.equal(await page.evaluate(async () => (await window.__cartClashDesktop.getInfo()).packaged), true);
  assert.ok(await page.evaluate(hash => Array.from(document.scripts).some(s => s.src.includes(hash)), manifest.bundle));
  await page.evaluate(() => {
    localStorage.setItem("cartRaveUsername", "PromptQA");
    localStorage.setItem("cartRaveHowToSeen", "1");
  });
  await page.route("**/api/match/quickplay", route => route.fulfill({
    headers: { "access-control-allow-origin": "*" },
    json: { room: "quickplayNAabc12", ticket: crypto.randomUUID() },
  }));
  let response;
  const joins = [];
  await page.routeWebSocket(/.*/, socket => {
    socket.onMessage(raw => {
      const msg = JSON.parse(String(raw));
      if (msg.type !== MSG.join) return;
      joins.push(msg.v);
      socket.send(JSON.stringify(response));
    });
  });
  const url = new URL(page.url());
  url.searchParams.set("room", "quickplay");
  const next = PROTOCOL_VERSION + 1;
  for (response of [
    { type: MSG.joinRejected, reason: "outdated_client", minVersion: next },
    { type: MSG.hello, v: next },
  ]) {
    joins.length = 0;
    url.searchParams.set("case", response.type);
    await page.goto(url.href);
    const dialog = page.locator("#cr-update-prompt");
    await dialog.waitFor();
    assert.deepEqual(joins, [PROTOCOL_VERSION]);
    assert.ok((await dialog.innerText()).includes("server v" + (PROTOCOL_VERSION + 1)));
    assert.equal(await dialog.locator("#cr-update-prompt-action").innerText(), "GET LATEST BUILD");
    const focus = () => page.evaluate(() => document.activeElement.id);
    assert.equal(await focus(), "cr-update-prompt-action");
    await page.keyboard.press("Tab");
    assert.equal(await focus(), "cr-update-prompt-dismiss");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await focus(), "cr-update-prompt-action");
    if (response.type === MSG.hello) await dialog.locator("#cr-update-prompt-dismiss").click();
    else await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await page.locator("[data-cmd=solo-page]").click({ trial: true });
    assert.deepEqual(joins, [PROTOCOL_VERSION]);
    console.log("Passed", response.type, manifest.gitSha, manifest.bundle);
  }
} finally {
  await app.close();
}
