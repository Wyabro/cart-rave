import assert from "node:assert/strict";
import { readFile, writeFile, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { running, finish, compareFrame, openMatch } from "./shared.mjs";
import { CHAPTERS } from "../../src/progression/cupChapters.js";
import { startFriends } from "../../scripts/frame-gap-friends.mjs";
import { evaluateSoakGrowth } from "../lib/soakGrowth.mjs";
import { tracker, frameStats, installMotion, isGuestJump, scoreMismatches, compareFrameGaps } from "./metrics.mjs";

const info = () => {
  const d = window.__ccDiag;
  return { round: d.snapshot("round"), night: d.snapshot("night"), score: d.snapshot("score").scores };
};
async function checkRound(page, spec) {
  const { round, night } = await page.evaluate(info);
  assert.equal(round.phase, "running");
  assert.equal(round.mode, "solo");
  assert.equal(round.levelId, spec.arena);
  assert.equal(night.rules, spec.rules);
  assert.equal(night.difficulty, spec.difficulty);
  assert(
    await page.evaluate(
      (r) => r === "classic" || !!window.__ccDiag.snapshot(r === "checkoutRush" ? r : "zone"),
      spec.rules,
    ),
    "Missing objective",
  );
  return round.localSlotIndex;
}

async function frames(page) {
  await page.evaluate(() => {
    const start = performance.now();
    const state = (window.nightFrames = { gaps: [], hitches: [], tasks: [] });
    // Browser time and game timings answer different questions. A long rAF
    // interval alone doesn't tell us how long JavaScript ran.
    const observe = (entries) => {
      for (const e of entries)
        state.tasks.push({
          type: e.entryType,
          start: e.startTime,
          duration: e.duration,
          blockingMs: e.blockingDuration,
          renderStart: e.renderStart,
          styleAndLayoutStart: e.styleAndLayoutStart,
          scripts: e.scripts?.map((s) => ({
            start: s.startTime,
            invoker: s.invoker,
            duration: s.duration,
            location: s.sourceURL?.split("/").pop(),
            fn: s.sourceFunctionName,
            offset: s.sourceCharPosition,
            layout: s.forcedStyleAndLayoutDuration,
          })),
        });
    };
    const observer = new PerformanceObserver((list) => observe(list.getEntries()));
    for (const type of ["longtask", "long-animation-frame"])
      if (PerformanceObserver.supportedEntryTypes.includes(type)) observer.observe({ type });
    state.stop = () => {
      observe(observer.takeRecords());
      observer.disconnect();
    };
    const keys = ["simMs", "visMs", "visRenderMs", "visHudMs", "visFxMs", "visSyncMs"];
    const totals = {},
      prev = {};
    let last, lastCallback;
    function tick(t) {
      if (window.nightFrames !== state) return;
      const callback = performance.now();
      const dt = t - last;
      if (dt > 0) state.gaps.push(dt);
      const hit = dt >= 100;
      const before = hit && { ...prev };
      for (const key of keys) {
        const value = window.__ccLoopDbg?.[key] ?? 0;
        prev[key] = value - (totals[key] ?? value);
        totals[key] = value;
      }
      if (hit) {
        const end = performance.now();
        state.hitches.push({
          start: last,
          atEpochMs: performance.timeOrigin + last,
          callbackGapMs: callback - lastCallback,
          previousCallbackDelayMs: lastCallback - last,
          callbackDelayMs: callback - t,
          end,
          gapMs: dt,
          second: (last - start) / 1000,
          hidden: document.hidden,
          focused: document.hasFocus(),
          before,
          after: { ...prev },
          events: window.__ccDiag
            .events()
            .filter(
              (e) => e.t >= last - 250 &&
                (["longframe", "host_send_gap", "snap_gap"].includes(e.type) || e.ch === "ko" || e.ch === "night"),
            ),
        });
      }
      last = t;
      lastCallback = callback;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}
async function collect(page, file, cycle, timelines) {
  const { gaps, resources, hitches } = await page.evaluate(() => {
    const { gaps, hitches, tasks, stop } = window.nightFrames;
    stop();
    window.nightFrames = null;
    for (const h of hitches)
      h.tasks = tasks.filter((e) => e.start + e.duration >= h.start && e.start <= h.end);
    return { gaps, hitches, resources: window.__ccDiag.snapshot("resources") };
  });
  if (timelines) timelines[cycle] = hitches;
  const trace = hitches.length ? "frames-" + cycle + ".json" : null;
  if (trace) await writeFile(file(trace), JSON.stringify(hitches, null, 2));
  return { ...frameStats(gaps), ...resources, trace, gaps100: hitches.length };
}

function drive(page, pattern) {
  let held = [];
  return async (t) => {
    const keys = [];
    if (t >= 0) {
      const tick = Math.floor(t * 2);
      keys.push(pattern === "reverse" && tick % 14 > 9 ? "s" : "w");
      if (pattern === "slalom" || tick % 12 >= 7) keys.push(tick % 24 < 12 ? "a" : "d");
      if (pattern !== "standard" && tick % 7 < 4) keys.push("Shift");
      if (pattern === "hop" && tick % 4 === 1) keys.push("Space");
    }
    for (const key of held) if (!keys.includes(key)) await page.keyboard.up(key);
    for (const key of keys) if (!held.includes(key)) await page.keyboard.down(key);
    held = keys;
  };
}

export async function match({ page, spec, log, file, check }) {
  await running(page);
  const local = await checkRound(page, spec);
  await page.evaluate(installMotion, spec.arena);
  const adaptive = spec.kind === "balance" && spec.pattern === "adaptive";
  if (adaptive)
    await page.evaluate(() => {
      window.__nightDriver = { next: 0, decisions: 0 };
    });
  const initial = await page.evaluate(() => ({ t: performance.now(), seq: window.__ccDiag.tail }));
  const data = tracker(initial.t, local);
  const input = drive(page, spec.pattern);
  await frames(page);
  let seq = initial.seq,
    forced = false,
    lastBeat = 0;
  for (;;) {
    check();
    const sample = await page.evaluate(({ cursor, specHasZone }) => {
      const d = window.__ccDiag;
      return {
        t: performance.now(),
        seq: d.tail,
        changes: d.events(cursor),
        motion: window.__nightMotion.drain(),
        carts: window.__ccTest.getState().carts,
        ai: d.snapshot("ai"),
        zone: specHasZone ? d.snapshot("zone") : null,
        night: d.snapshot("night"),
        round: d.snapshot("round"),
        score: d.snapshot("score").scores,
      };
    }, { cursor: seq, specHasZone: spec.rules === "blueLightSpecial" });
    seq = sample.seq;
    const seconds = (sample.t - initial.t) / 1000;
    if (sample.round.phase === "podium") {
      data.processEvents(sample.changes, sample.motion);
      break;
    }
    assert.equal(sample.round.phase, "running");
    assert.equal(sample.carts.length, 4);
    assert.equal(sample.ai.npcs.length, 3);
    data.sample(sample);
    if (seconds - lastBeat > 30) {
      log("active " + Math.round(seconds) + "s");
      lastBeat = seconds;
    }
    if (spec.quick && seconds > spec.quick && !forced) {
      await input(-1);
      await finish(page);
      forced = true;
    }
    if (!forced && !adaptive) await input(seconds);
    await page.waitForTimeout(spec.kind === "stress" ? 75 : 200);
  }
  await input(-1);
  const { round, score } = await page.evaluate(info);
  const { events, ...row } = data.finish();
  if (adaptive) {
    row.driverDecisions = await page.evaluate(() => window.__nightDriver.decisions);
    assert(row.driverDecisions > 0, "Adaptive driver did not run");
  }
  const perf = await collect(page, file, 1);
  await writeFile(file("events.json"), JSON.stringify(events));
  assert(
    row.slots.every((a) => a.samples > 0 && a.steps > 0),
    "Missing live cart samples",
  );
  if (!spec.quick)
    assert(row.seconds >= 140 || round.endReason === "suddenDeath", "Unexpectedly short match");
  if (row.issues.length) await page.screenshot({ path: file("podium.jpg") });
  return { ...row, perf, local, winner: round.winnerSlotIndex, score, eventFile: "events.json", forced };
}

export async function visual({ page, spec, file }) {
  await running(page);
  await checkRound(page, spec);
  const name = spec.arena + ".png";
  const current = await page.screenshot({ path: file("frame.png") });
  const path = resolve(".diag-captures/pw-regression/baseline", name);
  let base;
  try {
    base = await readFile(path);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  if (base) await copyFile(path, file("reference.png"));
  const diff = await compareFrame(page, current, base ?? current);
  assert(diff.lit > 0.1, "Dark or empty frame");
  return { ...diff, reference: !!base, changedFrame: !!base && (diff.mean >= 15 || diff.changed >= 0.12) };
}

export async function performanceRun({ page, spec, emit, check, file }) {
  const cdp = await page.context().newCDPSession(page);
  const series = [];
  for (let i = 0; i < spec.cycles; i++) {
    await running(page);
    const state = await page.evaluate(info);
    if (!i) await checkRound(page, spec);
    assert(!Object.values(state.score).some(Boolean), "Rematch kept old scores");
    await page.waitForTimeout(spec.quick ? 500 : 4000);
    await frames(page);
    const input = drive(page, "standard");
    for (let j = 0; j < (spec.quick ? 6 : 90); j++) {
      await input(j * 0.5);
      await page.waitForTimeout(500);
      check();
    }
    await input(-1);
    const perf = await collect(page, file, i + 1);
    await finish(page);
    await page.waitForFunction(() => window.__ccDiag.snapshot("round").phase === "podium");
    await page.waitForTimeout(1250);
    await cdp.send("HeapProfiler.collectGarbage");
    const heap = (await cdp.send("Runtime.getHeapUsage")).usedSize / 1048576;
    const resources = await page.evaluate(() => window.__ccDiag.snapshot("resources"));
    const row = { arena: state.round.levelId, cycle: i + 1, perf: { ...perf, ...resources, heap } };
    series.push(row);
    emit(row);
    if (i + 1 < spec.cycles)
      await page
        .locator("button.results-btn")
        .filter({ hasText: /play again/i })
        .click({ timeout: 22000 });
  }
  const issues = [];
  // Only compare like arenas in the same renderer.
  if (new Set(series.map((r) => r.arena)).size === 1)
    for (const [key, tolerance] of Object.entries({
      heap: 8,
      textures: 6,
      geometries: 12,
      programs: 5,
      howls: 3,
    })) {
      const values = series.map((r) => r.perf[key]);
      if (!values.every(Number.isFinite)) continue;
      const result = evaluateSoakGrowth(values, tolerance);
      if (!result.pass) issues.push({ type: "Rematch growth · " + key, detail: result.detail });
    }
  return { issues };
}

export async function campaign({ page, spec, emit, check }) {
  const load = async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => window.__cartRaveBootstrapped && window.__nightCup && !document.querySelector("#cr-boot-splash"),
      null,
      { timeout: 60000 },
    );
    return page.evaluate(() => {
      const cup = window.__nightCup;
      const model = cup.getCupScreenModel();
      return {
        save: cup.campaignSaveInfo(),
        qualified: model.qualified,
        places: model.matches.map((m) => m.place),
        boss: model.boss,
        chapters: model.chapters,
        rewards: Object.keys(JSON.parse(localStorage.cartRaveStaff ?? "{}")).filter(
          (k) => JSON.parse(localStorage.cartRaveStaff)[k] === true,
        ),
        unlocks: window.__ccDiag.snapshot("unlocks")?.levels,
      };
    });
  };
  let revision = 0;
  for (const chapter of [1, 2]) {
    const data = CHAPTERS[chapter];
    for (const [index, m] of data.schedule.entries()) {
      check();
      await openMatch(page, index, spec.difficulty, chapter === 1);
      await running(page, spec.earlySkip);
      await checkRound(page, { ...spec, arena: m.levelId, rules: m.rules });
      await page.keyboard.down("w");
      await page.waitForTimeout(spec.quick ? 700 : 10000);
      await page.keyboard.up("w");
      await finish(page);
      await page.waitForFunction(
        ({ chapter, index }) =>
          ["A", "B"].some((k) => {
            const profile = JSON.parse(localStorage["cartRaveCupSave" + k] ?? "null")?.data;
            return !!(chapter === 1 ? profile : profile?.second)?.run.results[index];
          }),
        { chapter, index },
      );
      const state = await load();
      check();
      emit({ chapter, stage: index + 1, arena: m.levelId, rules: m.rules, ...state });
      assert.equal(state.save.chapter, chapter);
      assert.equal(state.save.completed, index + 1);
      assert.equal(state.save.difficulty, spec.difficulty);
      assert(state.save.revision > revision && !state.save.dirty && !state.save.conflict);
      revision = state.save.revision;
      assert.equal(state.places[index], 1);
      if (index === 4) assert(state.qualified && state.boss.available);
      if (chapter === 1 && index === 1) assert(state.rewards.includes("identity"));
      if (chapter === 1 && index === 2) assert(state.rewards.includes("transfer"));
    }
    // Exercise real checkpoint persistence with synthetic boss outcomes.
    await page.evaluate(() => {
      const c = window.__nightCup,
        { id } = c.launchBoss();
      c.recordBossCheckpoint({ attemptId: id, phase: 2 });
      c.recordBossResult({ attemptId: id, phase: 2, won: false });
      c.leaveCupMatch();
    });

    const loss = await load();
    assert.equal(loss.boss.phase, 2);
    assert.equal(loss.boss.losses, 1);
    emit({ chapter, stage: "checkpoint", ...loss });
    await page.evaluate(() => {
      const c = window.__nightCup,
        { id, phase } = c.launchBoss();
      if (phase !== 2) throw Error("Checkpoint did not resume");
      c.recordBossCheckpoint({ attemptId: id, phase: 3 });
      c.recordBossResult({ attemptId: id, phase: 3, won: true, clean: false, trick: true });
      c.leaveCupMatch();
      if (c.getCupScreenModel().chapter === 1) {
        c.finishCupLate();
        c.openNextChapter();
      } else c.finishCupAftermath();
    });

    const win = await load();
    emit({ chapter, stage: "synthetic win", ...win });
    assert(win.chapters[1].unlocked && win.save.chapter === 2);
    for (const key of chapter === 1 ? ["gary", "banana"] : ["earl", "property", "trail", "extended"])
      assert(win.rewards.includes(key), "Missing " + key);
    assert(!win.rewards.includes(chapter === 1 ? "clean" : "record"), "Retry earned clean win");
  }
  return {};
}
export async function friends({ page, open, url, spec, check, emit, file }) {
  const guest = await open("Guest");
  for (const p of [page, guest])
    await p.addInitScript(({ delay: ms, variation = 0 }) => {
      const send = RTCDataChannel.prototype.send;
      const delay = (window.nightDelay = { n: 0, total: 0, min: null, max: null });
      if (!ms) return;
      RTCDataChannel.prototype.send = function (payload) {
        if (this.readyState !== "open") return send.call(this, payload);
        const at = performance.now(),
          copy = structuredClone(payload);
        // A four-second wave changes latency without reversing send order.
        const wait = ms + variation * Math.sin(at * Math.PI / 2000);
        setTimeout(() => {
          if (this.readyState === "open") {
            const elapsed = performance.now() - at;
            delay.total += elapsed;
            delay.min = Math.min(delay.min ?? elapsed, elapsed);
            delay.max = Math.max(delay.max ?? elapsed, elapsed);
            delay.n++;
            send.call(this, copy);
          }
        }, wait);
      };
    }, spec);
  const session = await startFriends({ host: page, guest, url });
  let heartbeat;
  try {
    await session.beginRound();
    const clients = [page, guest];
    await Promise.all(clients.map(frames));
    const timelines = { runner: [] };
    // Independent of both tabs. Record late ticks only during live driving.
    let lastBeat = Date.now();
    heartbeat = setInterval(() => {
      const now = Date.now();
      if (now - lastBeat >= 60) timelines.runner.push({ atEpochMs: lastBeat, gapMs: now - lastBeat });
      lastBeat = now;
    }, 20);
    await guest.evaluate(() => {
      let previous;
      window.nightDisplay = [];
      window.__nightPose = (cart) => {
        const { x, y, z } = cart._displayPos;
        const at = Date.now();
        const dead = !!(cart._shatterState || cart.respawnAtMs || cart.isSuddenDeathSpectator);
        const v = cart.body.linvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        if (previous && !dead && !previous.dead) {
          const meters = Math.hypot(x - previous.x, y - previous.y, z - previous.z);
          const ms = at - previous.at;
          window.nightDisplay.push({ at, ms, meters, speed, prevSpeed: previous.speed });
        }
        previous = { at, x, y, z, dead, speed };
      };
    });
    const traces = new Map(),
      hostEvents = new Map(),
      display = [];
    const read = () =>
      Promise.all(
        clients.map((p) =>
          p.evaluate(() => {
            const s = window.__ccTest.getState(),
              d = window.__ccDiag;
            const events = d.events(window.nightCursor ?? d.tail);
            window.nightCursor = d.tail;
            return {
              ack: s.ackForSelf,
              slot: s.localSlotIndex,
              carts: s.carts,
              delay: window.nightDelay,
              phase: s.phase,
              level: d.snapshot("round").levelId,
              score: d.snapshot("score").scores,
              flow: s.flow,
              events: events
                .filter((e) => e.ch === "score" || (s.isHost &&
                  (e.ch === "ko" || (e.ch === "night" && ["hit", "spill-bonus"].includes(e.type)))))
                .map((e) => ({ ...e, at: performance.timeOrigin + e.t })),
              display: window.nightDisplay?.splice(0) ?? [],
            };
          }),
        ),
      );
    const [host, start] = await read();
    const { slot } = start;
    const firstSnap = start.flow.reconcileTrace.at(-1)?.snapSeq ?? -1;
    const origin = host.carts.find((c) => c.slot === slot);
    assert.equal(host.level, start.level);
    if (spec.arena) assert.equal(host.level, spec.arena, "Unexpected Friends arena");
    const driveHost = drive(page, "standard"),
      driveGuest = drive(guest, spec.pattern ?? "hop");
    const scores = [], scoreEvents = [];
    let moved = 0, latest;
    for (let j = 0; j < (spec.quick ? 12 : 120); j++) {
      await Promise.all([driveHost(j * 0.5), driveGuest(j * 0.5)]);
      await guest.waitForTimeout(500);
      check();
      const [a, b] = await read();
      for (const e of a.events) {
        if (e.victim === slot) hostEvents.set(e.seq, e);
        if (e.ch === "score" || e.ch === "ko" || e.type === "spill-bonus")
          scoreEvents.push({ side: "host", ...e });
      }
      for (const e of b.events) scoreEvents.push({ side: "guest", ...e });
      for (const trace of b.flow.reconcileTrace)
        if (trace.snapSeq > firstSnap) traces.set(trace.snapSeq, trace);
      display.push(...b.display);
      const remote = a.carts.find((c) => c.slot === slot);
      if (remote) moved = Math.max(moved, Math.hypot(remote.x - origin.x, remote.z - origin.z));
      scores.push({ at: Date.now(), host: a.score, guest: b.score });
      latest = b;
    }
    await Promise.all([driveHost(-1), driveGuest(-1)]);
    const [hostFrames, guestFrames] = await Promise.all([
      collect(page, file, "host", timelines),
      collect(guest, file, "guest", timelines),
    ]);
    clearInterval(heartbeat);
    const frameGaps = compareFrameGaps(timelines.host, timelines.guest, timelines.runner);
    const { guest: seats } = await session.endRound();
    const {
      inputAck,
      snapGapAvgMs,
      snapGapMaxMs,
      snapGapsOver100,
      reconcileErrMaxM,
      reconcileTeleports,
      transport,
    } = latest.flow;
    assert(display.length, "Missing guest display samples");
    const corrections = [...traces.values()]
      .filter((t) => t.teleported)
      .map((t) => {
        const frames = display.filter((f) => f.at >= t.atEpochMs && f.at < t.atEpochMs + 175);
        const nearby = [...hostEvents.values()].filter((e) => Math.abs(e.at - t.atEpochMs) <= 500);
        return { ...t, frames, nearby };
      });
    const largeDisplaySteps = display.filter(isGuestJump);
    const { differences, longestMs } = scoreMismatches(scores);
    await writeFile(
      file("corrections.json"),
      JSON.stringify({
        slot, corrections, largeDisplaySteps, frameGaps, scoreDifferences: differences,
        scoreEvents: scoreEvents.sort((a, b) => a.at - b.at), traces: [...traces.values()],
      }, null, 2),
    );
    const metrics = {
      arena: host.level,
      hostFrames,
      guestFrames,
      delay: spec.delay,
      actualDelay: latest.delay.n ? latest.delay.total / latest.delay.n : 0,
      sharedHostGaps: frameGaps.host.filter(g => g.peerOverlapMs > 0).length,
      minDelay: latest.delay.min,
      maxDelay: latest.delay.max,
      snapshots: seats.lastSnap - seats.firstSnap,
      moved,
      ack: inputAck.active?.avgMs ?? inputAck.avgMs,
      rtt: transport.avgMs,
      snapGapAvgMs,
      snapGapMaxMs,
      snapGapsOver100,
      reconcileErrMaxM,
      reconcileTeleports,
      launchCatchups: corrections.filter((t) => t.launchCatchupMs).length,
      burstCatchups: corrections.filter((t) => t.burstCatchupMs).length,
      replayCatchups: corrections.filter((t) => t.replayCatchupMs).length,
      displayJumps: largeDisplaySteps.length,
      maxDisplayStepM: display.reduce((max, f) => Math.max(max, f.meters), 0),
      untraced: Math.max(0, reconcileTeleports - corrections.length),
      scoreDisagreements: differences.length,
      longestScoreMismatchMs: longestMs,
    };
    emit(metrics);
    assert(
      moved > 0.5 && latest.ack > (start.ack ?? 0) && inputAck.samples > 0,
      "No acknowledged guest movement",
    );
    assert(corrections.every(t => (t.steps?.length ?? 0) === t.replayedInputs), "Incomplete input replay trace");
    assert(!spec.delay || latest.delay.n > 0, "No delayed traffic");
    if (spec.variation) assert(latest.delay.max - latest.delay.min >= spec.variation, "Missing delay variation");
    await finish(page);
    await Promise.all(
      clients.map((p) => p.waitForFunction(() => window.__ccDiag.snapshot("round").phase === "podium")),
    );
    const [a, b] = await Promise.all(clients.map((p) => p.evaluate(info)));
    assert.deepEqual(a.score, b.score);
    assert.equal(a.round.winnerSlotIndex, b.round.winnerSlotIndex);
    assert.equal(a.round.winnerSlotIndex, host.slot);
    return { winner: a.round.winnerSlotIndex, score: a.score, verifiedSync: true };
  } finally {
    clearInterval(heartbeat);
    await session.close();
  }
}
