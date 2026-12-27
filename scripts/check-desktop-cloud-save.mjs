// Run after npm run desktop:pack. Checks that progress reaches the save file and moves between PCs.
// Two profile folders stand in for two PCs. Pass --source to run the unpacked electron/ and dist/ folders.
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron } from "playwright";
import { checkDesktopPage, desktopBuild } from "./desktop-build.mjs";

const manifest = desktopBuild({ options: { source: { type: "boolean" } } });
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

async function launch(profile, run) {
  const app = await _electron.launch({
    ...(manifest ? { executablePath: resolve(manifest.artifacts.executable) } : {}),
    args: [...(manifest ? [] : [".", "--no-sandbox"]), "--user-data-dir=" + profile, "--mute-audio", "--preset=low", "--party=127.0.0.1:8899"],
    env,
  });
  try {
    const page = await app.firstWindow();
    await page.waitForFunction(() => window.__cartRaveBootstrapped, null, { timeout: 90000 });
    if (manifest) await checkDesktopPage(page, manifest);
    await run(page);
  } finally {
    await app.close();
  }
}

const pc1 = await mkdtemp(join(tmpdir(), "cart-clash-pc1-"));
const pc2 = await mkdtemp(join(tmpdir(), "cart-clash-pc2-"));
const file = profile => join(profile, "saves", "progress.json");
const read = async profile => JSON.parse(await readFile(file(profile), "utf8"));
const local = page => page.evaluate(() => ({ score: localStorage.cartRaveBestScore, client: localStorage.cartRaveClientId, volume: localStorage.cartRaveVolume }));

try {
  await launch(pc1, page => page.evaluate(() => {
    localStorage.cartRaveBestScore = "41";
    localStorage.cartRaveClientId = "pc-one";
    localStorage.cartRaveVolume = "11";
  }));
  let save = await read(pc1);
  assert.equal(save.data.cartRaveBestScore, "41", "Closing the game must write the last change");
  assert.ok(!("cartRaveClientId" in save.data) && !("cartRaveVolume" in save.data));

  await mkdir(join(pc2, "saves"));
  await copyFile(file(pc1), file(pc2));
  await launch(pc2, async page => {
    const state = await local(page);
    assert.equal(state.score, "41", "A new PC must start from the copied save");
    assert.notEqual(state.client, "pc-one");
    await page.evaluate(() => { localStorage.cartRaveBestScore = "77"; });
    let score;
    for (let i = 0; i < 40 && score !== "77"; i += 1) {
      await page.waitForTimeout(500);
      score = (await read(pc2)).data.cartRaveBestScore;
    }
    assert.equal(score, "77", "Changes must be saved during play");
  });

  await copyFile(file(pc2), file(pc1));
  await launch(pc1, async page => {
    const state = await local(page);
    assert.equal(state.score, "77", "The first PC must pick up the newer save");
    assert.equal(state.volume, "11", "Volume stays with the PC");
  });
  console.log("Desktop save transfer passed", manifest?.gitSha ?? "source", manifest?.bundle ?? "");
} finally {
  await Promise.allSettled([
    rm(pc1, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }),
    rm(pc2, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }),
  ]);
}
