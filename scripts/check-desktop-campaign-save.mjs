// node scripts/check-desktop-campaign-save.mjs [release/manifest.json]
// Use a private profile across two launches. Verify writes before the quit flush.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { relative, resolve } from "node:path";
import { _electron } from "playwright";

const build = JSON.parse(await readFile(process.argv[2] ?? "release/PT2_MERGED.json", "utf8"));
const profile = await mkdtemp(resolve(tmpdir(), "cart-clash-campaign-"));
const dir = resolve(".diag-captures", "desktop-" + build.gitSha);
await mkdir(dir, { recursive: true });
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const room = "#cr-break-room[open]";
const schedule = "#cr-cup-screen[open]";

// The first Save / Load package kept its difficulty controls on the main sheet.
async function openDifficulty(page) {
  await page.waitForSelector(schedule);
  const opener = page.locator(schedule + ' [data-panel="difficulty"]');
  if (await opener.count()) await opener.click();
}

async function checkpoint(page) {
  const keys = ["cartRaveCupSaveA", "cartRaveCupSaveB"];
  const file = JSON.parse(await readFile(resolve(profile, "saves/progress.json"), "utf8"));
  const local = await page.evaluate(names => names.map(key => localStorage.getItem(key)), keys);
  assert.deepEqual(keys.map(key => file.data[key] ?? null), local, "Desktop file differs from the campaign in memory");
  const records = local.filter(Boolean).map(raw => JSON.parse(raw));
  const latest = records.sort((a, b) => b.revision - a.revision)[0];
  assert.ok(latest?.data.openingSeen && Number.isSafeInteger(latest.savedAt), "Missing campaign or timestamp");
  return latest;
}

async function launch(check) {
  const app = await _electron.launch({
    executablePath: resolve(build.artifacts.executable), env,
    args: ["--user-data-dir=" + profile, "--mute-audio", "--party=127.0.0.1:8899",
      "--url=app://cart-clash/index.html?nettest=1&analytics=off"],
  });
  try {
    assert.equal(relative(profile, await app.evaluate(({ app }) => app.getPath("userData"))), "", "Unexpected profile");
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(18000);
    await page.waitForFunction(() => window.__cartRaveBootstrapped && !document.getElementById("cr-boot-splash"),
      null, { timeout: 45000 });
    assert.ok(await page.evaluate(async hash => (await window.__cartClashDesktop.getInfo()).packaged
      && Array.from(document.scripts).some(s => s.src.includes(hash)), build.bundle));
    await check(page);
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}

let saved;
await launch(async page => {
  await page.click("#cr-cup-open");
  await page.waitForSelector("#cr-cup-scene[open]");
  await page.keyboard.press("Escape");
  await page.click("#cr-cup-scene[open] button");
  await page.click(room + " [data-station=schedule]");
  await page.waitForSelector(schedule);
  await page.locator("#cr-save-status").waitFor({ state: "hidden" });
  const initial = await checkpoint(page);
  const difficulty = initial.data.run.difficulty === "easy" ? "hard" : "easy";
  await openDifficulty(page);
  await page.evaluate(() => {
    // Sample visible frames, not two mutations in the same JS task.
    window.saveStates = [];
    function sample() {
      const notice = document.getElementById("cr-save-status");
      if (notice?.checkVisibility()) window.saveStates.push(notice.dataset.state);
      if (!window.saveStates.includes("saved")) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });
  await page.click(schedule + ' [data-cup-difficulty="' + difficulty + '"]');
  await page.waitForSelector('#cr-save-status[data-state="saved"]');
  await page.waitForFunction(() => window.saveStates.includes("saved"));
  const states = await page.evaluate(() => window.saveStates);
  assert.ok(states.includes("saving") && states.lastIndexOf("saved") > states.indexOf("saving")
    && !states.includes("error"), "Autosave transitions: " + states.join(", "));
  const auto = await checkpoint(page);
  assert.equal(auto.data.run.difficulty, difficulty);
  assert.equal(auto.revision, initial.revision + 1);
  await page.screenshot({ path: resolve(dir, "autosave.jpg"), quality: 90 });

  await page.click(schedule + ' [data-action="back"]');
  await page.click(room + " [data-save-open]");
  await page.waitForSelector(room + " [data-save-panel]");
  await page.click(room + " [data-save-game]");
  saved = await checkpoint(page);
  assert.equal(saved.revision, auto.revision + 1);
  assert.ok(saved.savedAt > auto.savedAt);
  assert.deepEqual(saved.data, auto.data);
  assert.match(await page.innerText(room + " [data-save-note]"), /game saved/i);
  await page.screenshot({ path: resolve(dir, "campaign-save.jpg"), quality: 90 });
  await page.click(room + " [data-load-game]");
  await page.waitForSelector(room + " [data-station=clock]:focus");
  await page.waitForSelector('#cr-save-status[data-state="loaded"]:popover-open');
  await page.screenshot({ path: resolve(dir, "campaign-loaded.jpg"), quality: 90 });
  assert.deepEqual(await checkpoint(page), saved, "Load rewrote the checkpoint");

  // Simulate an external write to this disposable profile. The native write
  // must fail without replacing that file or claiming the game was saved.
  const path = resolve(profile, "saves/progress.json");
  const original = await readFile(path, "utf8");
  const changed = JSON.stringify({ ...JSON.parse(original), id: "another-device" });
  await page.click(room + " [data-save-open]");
  await writeFile(path, changed);
  await page.click(room + " [data-save-game]");
  await page.waitForSelector('#cr-save-status[data-state="file-error"]');
  assert.equal(await readFile(path, "utf8"), changed);
  await page.click(room + ' [data-action="back"]');
  await page.click(room + " [data-save-open]");
  assert.equal(await page.isDisabled(room + " [data-load-game]"), true);
  assert.match(await page.innerText(room + " [data-save-note]"), /local copy only/i);
  await writeFile(path, original);
  await page.click(room + " [data-save-game]");
  await page.waitForSelector('#cr-save-status[data-state="saved"]');
  const retry = await checkpoint(page);
  assert.deepEqual(retry.data, saved.data);
  saved = retry;
});

await launch(async page => {
  await page.click("#cr-cup-open");
  await page.click(room + " [data-station=schedule]");
  await openDifficulty(page);
  await page.waitForSelector(schedule + ' [data-cup-difficulty="' + saved.data.run.difficulty + '"][aria-pressed=true]');
  assert.deepEqual(await checkpoint(page), saved, "Restart changed campaign progress");
});
console.log("Campaign autosave, manual save, load and restart passed", build.gitSha, build.bundle, dir);
