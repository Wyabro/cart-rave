import { gunzipSync } from "node:zlib";

// The local preview has no capture API. Keep auto-captures in the case
// directory, with filenames independent of user-supplied labels.
export function localCapture({ label, encoding, body }, id) {
  const kind = /^auto-(net|assert|error)-/.exec(label)?.[1] ?? "manual";
  const json = encoding === "gzip-base64" ? gunzipSync(Buffer.from(body, "base64")).toString() : body;
  const bundle = JSON.parse(json);
  if (!bundle || typeof bundle !== "object") throw Error("Invalid capture bundle");
  return { kind, name: "capture-" + kind + "-" + id + ".json", json };
}

export async function running(page, earlySkip = false) {
  await page.waitForFunction(
    (early) => {
      const selector = early ? "#cr-cup-scene[open] button" : "#cr-cup-scene[open][data-shot] button";
      document.querySelector(selector)?.click();
      return window.__ccDiag?.snapshot("round")?.phase === "running";
    },
    earlySkip,
    { timeout: 90000, polling: 200 },
  );
}
// Used for accelerated checks only. Never end a full balance or stress round here.
export async function finish(page) {
  await page.evaluate(() => {
    const d = window.__ccDiag;
    const scores = { 0: 0, 1: 0, 2: 0, 3: 0 };
    scores[d.snapshot("round").localSlotIndex] = 50;
    d.control.setScores(scores);
    d.control.rewindRoundClock(1000);
  });
}

export async function openMatch(page, i, difficulty = "easy", firstChapter = true) {
  const click = (selector) => page.locator(selector).click();
  await page.waitForFunction(
    () => window.__cartRaveBootstrapped && !document.querySelector("#cr-boot-splash"),
    null,
    { timeout: 60000 },
  );
  await click("#cr-cup-open");
  if (!i && firstChapter) {
    await page.waitForSelector("#cr-cup-scene[open][data-shot]");
    await page.keyboard.press("Escape");
    await click("#cr-cup-scene[open][data-shot] button");
  }
  await click('#cr-break-room [data-station="schedule"]');
  await page.waitForSelector("#cr-cup-screen[open]");
  if (!i) {
    const panel = page.locator("#cr-cup-screen [data-panel=difficulty]");
    if (await panel.count()) await panel.click();
    await click('[data-cup-difficulty="' + difficulty + '"]');
  }
  await click('[data-cup-round="' + i + '"]');
}

export async function compareFrame(page, shot, reference) {
  return page.evaluate(
    async (images) => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 36;
      const ctx = canvas.getContext("2d");
      const pixels = [];
      for (const src of images) {
        const img = new Image();
        img.src = "data:image/png;base64," + src;
        await img.decode();
        ctx.drawImage(img, 0, 0, 64, 36);
        pixels.push(ctx.getImageData(0, 0, 64, 36).data);
      }
      let sum = 0,
        changed = 0,
        lit = 0;
      const [a, b] = pixels;
      for (let i = 0; i < a.length; i += 4) {
        const diff =
          (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
        sum += diff;
        if (diff > 40) changed++;
        if (a[i] + a[i + 1] + a[i + 2] > 45) lit++;
      }
      return { mean: sum / 2304, changed: changed / 2304, lit: lit / 2304 };
    },
    [shot, reference].map((b) => b.toString("base64")),
  );
}
