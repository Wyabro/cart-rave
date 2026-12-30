// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { managerBeats } from "../../src/ui/managerShots.js";
import { Howler } from "howler";
import { audioStore } from "../../src/stores/audioStore.js";
import { cupShots } from "../../src/ui/cupShots.js";
import { createCupSceneSound, prepareCupVoices } from "../../src/ui/cupSceneSound.js";

vi.mock("howler", () => ({ Howler: {} }));

const param = () => ({
  setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(),
});
const node = () => ({ start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() });
const outputs = fn => fn.mock.results.map(r => r.value);
const original = audioStore.getState();
let mix;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async url => ({ ok: true, arrayBuffer: async () => url })));
  Howler.ctx = {
    currentTime: 10, state: "running", sampleRate: 48000,
    decodeAudioData: async url => ({
      url, duration: url.includes("BR_KEVIN_01") ? 3 : /effects|PP-|UB02-|UB-release|-steel|-tension/.test(url) ? 40 : .5,
    }),
    createGain: vi.fn(() => ({ ...node(), gain: param() })),
    createBufferSource: vi.fn(node),
    createOscillator: vi.fn(() => ({ ...node(), frequency: param() })),
    createBuffer: vi.fn((_, length, rate) => ({ duration: length / rate, getChannelData: () => new Float32Array(length) })),
  };
  mix = createCupSceneSound();
});
afterEach(() => {
  mix?.stop();
  audioStore.setState(original);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function load(scene, context = {}) {
  const shots = cupShots(scene, context);
  await prepareCupVoices(shots, new AbortController().signal);
  return shots;
}

it("stops remaining voices even when one source rejects stop", () => {
  mix.voice({ duration: 1 });
  mix.voice({ duration: 2 });
  const [first, second] = outputs(Howler.ctx.createBufferSource);
  first.stop.mockImplementationOnce(() => { throw new DOMException("Inactive", "InvalidStateError"); });
  expect(() => mix.stop()).not.toThrow();
  expect(second.stop).toHaveBeenCalledWith(10.07);
});

it.each([["lockdown", "seal"], ["codeBrown", "armor"], ["codeBrown", "gate"]])(
  "layers %s %s detail in shot time alongside both continuous tracks", async (scene, id) => {
    const shot = (await load(scene)).find(s => s.id === id);
    mix.cue(id, .1, shot);
    const ctx = Howler.ctx;
    expect(ctx.createBuffer).toHaveBeenCalledExactlyOnceWith(2, expect.any(Number), ctx.sampleRate);
    const [detail] = outputs(ctx.createBuffer);
    const sources = outputs(ctx.createBufferSource);
    expect(sources).toHaveLength(3);
    for (const buffer of [detail, shot.foley, shot.score]) {
      const source = sources.find(s => s.buffer === buffer);
      expect(source.start).toHaveBeenCalledWith(10, buffer === detail ? .1 : shot.startSec + .1);
    }
    expect(ctx.createOscillator).not.toHaveBeenCalled();
  },
);

it("skips during a voice read without aborting the body or decoding late audio", async () => {
  const scene = new AbortController();
  const shots = [{ principle: true, line: "test", at: 0, duration: 1 }];
  const decode = vi.spyOn(Howler.ctx, "decodeAudioData");
  let release;
  const body = new Promise(resolve => { release = resolve; });
  const reading = [], pending = [];
  fetch.mockImplementation(async (url, { signal }) => {
    if (url.endsWith("-effects.opus")) {
      pending.push(signal);
      return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    }
    return { ok: true, arrayBuffer: () => { reading.push(signal); return body; } };
  });
  const done = vi.fn();
  const loading = prepareCupVoices(shots, scene.signal).then(done);
  try {
    // Room tone, release tail and speech are reading while effects still await headers.
    await vi.waitFor(() => expect(reading).toHaveLength(3));
    scene.abort();
    expect(pending[0].aborted).toBe(true);
    expect(reading.every(signal => !signal.aborted)).toBe(true);
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  } finally {
    release("delayed");
    await loading;
  }
  expect(decode).not.toHaveBeenCalled();
  expect(shots[0].voice).toBeUndefined();
  expect(shots[0].score).toBeUndefined();
  expect(shots[0].roomTail).toBeUndefined();
});

it("releases a skip during decoding and ignores late buffers and errors", async () => {
  const scene = new AbortController();
  const shot = { night: "lockdown", line: "test", at: 0, duration: 1 };
  const warn = vi.spyOn(console, "warn");
  const pending = [];
  vi.spyOn(Howler.ctx, "decodeAudioData").mockImplementation(url =>
    new Promise((resolve, reject) => pending.push({ url, resolve, reject })));
  const done = vi.fn();
  const loading = prepareCupVoices([shot], scene.signal).then(done);
  try {
    await vi.waitFor(() => expect(pending).toHaveLength(4));
    scene.abort();
    await vi.waitFor(() => expect(done).toHaveBeenCalledOnce());
  } finally {
    for (const { url, resolve, reject } of pending) {
      if (url.endsWith("-steel.opus")) reject(new DOMException("Skipped", "AbortError"));
      else resolve({ url, duration: 10 });
    }
    await loading;
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  expect(warn).not.toHaveBeenCalled();
  expect(shot).toEqual({ night: "lockdown", line: "test", at: 0, duration: 1 });
  expect(Howler.ctx.createBufferSource).not.toHaveBeenCalled();
});

// Ogg Opus stores the final sample position and decoder pre-skip at 48 kHz.
// Check the actual files too. Mocked decodeAudioData cannot detect a long
// replacement take that would shift the next picture and its effects.
function duration(name) {
  const bytes = readFileSync("public/sounds/cup/" + name + ".opus");
  const header = bytes.indexOf("OpusHead");
  const last = bytes.lastIndexOf("OggS");
  expect(header, name).toBeGreaterThan(0);
  expect(bytes[last + 5] & 4, name).toBe(4);
  return (Number(bytes.readBigUInt64LE(last + 6)) - bytes.readUInt16LE(header + 10)) / 48000;
}

it("fits the Chapter 1 dialogue and effects to the original picture on both podium branches", () => {
  const scenes = [
    ["opening", "orientation"], ["expression"], ["principle"], ["award"], ["road"],
    ["travel", "lift"], ["refreshments"], ["gary", "dennis"], ["gary", "dennis", 2],
    ["manager"], ["late"],
  ];
  const lines = new Set();
  for (const [scene, track = scene, rank = 1] of scenes) {
    const shots = scene === "manager" ? managerBeats() : cupShots(scene, { rank, levelId: "rooftop", imitation: 3 });
    const total = shots.reduce((sum, shot) => sum + shot.duration, 0);
    expect(duration(track + "-effects"), scene).toBeCloseTo(total, 5);
    for (const shot of shots) {
      if (!shot.line) continue;
      lines.add(shot.line);
      expect(shot.at + duration(shot.line) + .27, shot.line).toBeLessThanOrEqual(shot.duration);
    }
  }
  expect(lines.size).toBe(34);
});

it("loads a single shared effects track only for the active Chapter 1 scene", async () => {
  for (const [scene, context, name] of [
    ["expression"], ["principle"], ["award"], ["road"], ["travel", { levelId: "rooftop" }, "lift"],
    ["refreshments"], ["gary", { rank: 2 }, "dennis"], ["refrigeration", {}, "manager"], ["late"],
  ]) {
    fetch.mockClear();
    const shots = await load(scene, context);
    const tracks = fetch.mock.calls.map(([url]) => url).filter(url => url.endsWith("-effects.opus"));
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toContain("/sounds/cup/" + (name ?? scene) + "-effects.opus");
    expect(shots.every(s => s.foley === shots[0].foley && s.foley.url === tracks[0])).toBe(true);
  }
  fetch.mockClear();
  await load("travel", { levelId: "backrooms", retry: true });
  expect(fetch.mock.calls.some(([url]) => url.endsWith("-effects.opus"))).toBe(false);
});

const rooftop = [
  "zeroTolerance", "enhance", "binder", "motionSensor", "stakeout", "lockdown", "arrest",
  "codeBrown", "earlLoss", "earlVictory", "paperTrail", "arrestAgain", "nightTravel",
];
function nightRoute(id) {
  if (id === "arrestAgain") return cupShots("arrest", { retry: true });
  if (id === "nightTravel") return cupShots("travel", { chapter: 2, levelId: "rooftop", retry: true });
  return cupShots(id, {});
}

it("fits every Chapter 2 performance and prop track to its own picture, including retries", () => {
  const lines = new Set();
  for (const id of rooftop) {
    const shots = nightRoute(id);
    const end = shots.reduce((sum, shot) => sum + shot.duration, 0);
    expect(duration("UB-" + id + "-effects"), id).toBeCloseTo(end, 4);
    if (id === "zeroTolerance") expect(duration("UB01-patrol")).toBeCloseTo(end, 4);
    for (const shot of shots) if (shot.line) {
      lines.add(shot.line);
      expect(shot.at + duration(shot.line) + .27, shot.line).toBeLessThanOrEqual(shot.duration + .0001);
    }
  }
  expect(lines.size).toBe(37);
});

it("resumes the matching night effects and keeps electronic cues without doubling impacts", async () => {
  for (const id of rooftop) {
    const shots = nightRoute(id);
    await prepareCupVoices(shots, new AbortController().signal);
    expect(shots.every(s => s.foley === shots[0].foley)).toBe(true);
    if (id === "lockdown" || id === "codeBrown") {
      expect(shots[0].foley.url).toContain("/sounds/cup/" + id + "-steel.opus");
      expect(shots[0].score.url).toContain("/sounds/cup/" + id + "-tension.opus");
      const end = shots.at(-1).startSec + shots.at(-1).duration;
      for (const suffix of ["-steel","-tension"]) expect(duration(id + suffix)).toBeCloseTo(end, 4);
    } else expect(shots[0].foley.url).toContain("/sounds/cup/UB-" + id + "-effects.opus");
  }
  const [first, second] = await load("enhance");
  const ctx = Howler.ctx;
  mix.cue(second.id, .1, second);
  const [fx] = outputs(ctx.createBufferSource);
  expect(fx.buffer).toBe(second.foley);
  expect(fx.start).toHaveBeenCalledWith(10, second.startSec + .1);
  mix.cue(first.id, 0, first);
  expect(ctx.createBuffer).not.toHaveBeenCalled();
  expect(outputs(ctx.createOscillator).some(osc =>
    osc.frequency.setValueAtTime.mock.calls.some(([hz]) => hz === 1480))).toBe(true);
  mix.cue(first.id, 0, { ...first, foley: undefined });
  expect(ctx.createBuffer).toHaveBeenCalled();
});

it("keeps the recording out of a long speech hold and the following shot", async () => {
  const [, defense, welcome] = await load("expression");
  expect(defense.duration).toBeCloseTo(3.27);
  mix.cue(defense.id, .5, defense);
  mix.cue(defense.id, 2.5, defense);
  mix.cue(welcome.id, 0, welcome);
  const ctx = Howler.ctx;
  const sources = outputs(ctx.createBufferSource).filter(source=>source.buffer===defense.foley);
  expect(sources).toHaveLength(2);
  expect(sources[0].start).toHaveBeenCalledWith(10, 3.5);
  expect(sources[0].stop).toHaveBeenCalledWith(11.5);
  expect(sources[1].start).toHaveBeenCalledWith(10, 5);
  expect(ctx.createBuffer).not.toHaveBeenCalled();
  expect(ctx.createOscillator).not.toHaveBeenCalled();
});

it("seeks to the rooftop drop in both tracks on a short retry, preserving the separate controls", async () => {
  const [retry] = await load("travel", { levelId: "rooftop", retry: true });
  mix.cue(retry.id, .5, retry);
  const ctx = Howler.ctx;
  const [fx, score] = outputs(ctx.createBufferSource);
  const [, , music, sfx] = outputs(ctx.createGain);
  expect(fx.buffer).toBe(retry.foley);
  expect(fx.connect.mock.calls[0][0].connect).toHaveBeenCalledWith(sfx);
  const fade = score.connect.mock.calls[0][0];
  expect(fade.connect.mock.calls[0][0].connect).toHaveBeenCalledWith(music);
  for (const source of [fx, score]) {
    expect(source.start).toHaveBeenCalledWith(10, 25.4);
    expect(source.stop).toHaveBeenCalledWith(11.1);
  }
  audioStore.setState({ sfxVolume: 0, musicVolume: .4, isMuted: false });
  expect(sfx.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 10, .008);
  expect(music.gain.setTargetAtTime).toHaveBeenLastCalledWith(.4, 10, .008);
});

it("keeps Gary's original source marks across all partial cuts", async () => {
  for (const [scene, context, start] of [
    ["loss", { losses: 1 }, 5.5], ["loss", { losses: 2 }, 10.4], ["loss", { losses: 5 }, 13.4],
    ["loss", { losses: 10 }, 16.4], ["gary", { retry: true, phase: 3 }, 19.4], ["victory", {}, 22.35],
  ]) {
    const [shot] = await load(scene, context);
    mix.cue(shot.id, .2, shot);
    const source = outputs(Howler.ctx.createBufferSource).findLast(source=>source.buffer===shot.foley);
    expect(source.buffer.url).toContain("manager-effects.opus");
    expect(source.start.mock.calls[0][1]).toBeCloseTo(start + .2);
    expect(source.stop.mock.calls[0][0]).toBeCloseTo(10 + shot.pictureDuration - .2);
  }
});

it("retains the scanner and only synthesizes tire impacts if the recorded track fails", async () => {
  const ctx = Howler.ctx;
  const [, , scan] = await load("road");
  mix.cue(scan.id, 0, scan);
  expect(outputs(ctx.createBufferSource).map(source=>source.buffer)).toEqual([scan.foley,scan.score]);
  expect(ctx.createBuffer).not.toHaveBeenCalled();
  expect(ctx.createOscillator).toHaveBeenCalledTimes(2);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const decode = ctx.decodeAudioData;
  ctx.decodeAudioData = async url => {
    if (url.endsWith("road-effects.opus")) throw Error("decode failed");
    return decode(url);
  };
  const [, , fallback] = await load("road");
  expect(warn).toHaveBeenCalledOnce();
  mix.cue(fallback.id, 0, fallback);
  expect(ctx.createBuffer).toHaveBeenCalledTimes(2);
  expect(ctx.createOscillator).toHaveBeenCalledTimes(7);
});

it("discards recordings still loading at skip and fades playing effects on stop", async () => {
  const shots = cupShots("late", {});
  const skip = new AbortController();
  const pending = prepareCupVoices(shots, skip.signal);
  skip.abort();
  await pending;
  expect(shots.every(s => !s.foley)).toBe(true);
  const [trophy] = await load("late");
  mix.cue(trophy.id, 0, trophy);
  const [source] = outputs(Howler.ctx.createBufferSource);
  mix.stop();
  mix = null;
  expect(source.stop).toHaveBeenLastCalledWith(10.07);
});

it("guards invalid segment bounds and keeps the Dennis punchline clear on resume", () => {
  const ctx = Howler.ctx;
  mix.cue("bad", 0, { foley: { duration: 10 }, duration: 2, startSec: undefined });
  mix.cue("neg", 0, { foley: { duration: 10 }, duration: 2, startSec: -5 });
  expect(ctx.createBufferSource).not.toHaveBeenCalled();

  mix.cue("tuesday", 0.44, { dennis: true, foley: { duration: 30 }, startSec: 10, duration: 3 });
  expect(ctx.createOscillator).not.toHaveBeenCalled();
  expect(outputs(ctx.createBufferSource)[0].start).toHaveBeenCalledWith(10,10.44);
  mix.cue("tuesday", 1.5, { dennis: true, foley: { duration: 30 }, startSec: 10, duration: 3 });
  expect(ctx.createOscillator).not.toHaveBeenCalled();
});

it.each([true, false])("reserves acoustic decay for a gameplay handoff (%s)", handoff => {
  vi.useFakeTimers();
  try {
    const ctx = Howler.ctx;
    ctx.createDelay = vi.fn(() => ({ ...node(), delayTime: {} }));
    audioStore.setState({ isMuted: false, sfxVolume: .8 });
    const scene = createCupSceneSound();
    const [, speech, score, effects, wet] = outputs(ctx.createGain).slice(-5);
    const taps = outputs(ctx.createDelay);
    expect(taps).toHaveLength(4);
    for (const tap of taps) {
      expect(speech.connect).not.toHaveBeenCalledWith(tap);
      expect(score.connect).not.toHaveBeenCalledWith(tap);
      expect(effects.connect).toHaveBeenCalledWith(tap);
      expect(tap.connect).toHaveBeenCalledWith(wet);
    }
    scene.stop(handoff);
    if (handoff) {
      expect(wet.gain.exponentialRampToValueAtTime).toHaveBeenCalledWith(.0001, 10.4);
      audioStore.setState({ isMuted: true });
      expect(wet.disconnect).toHaveBeenCalled();
    } else expect(wet.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
    vi.advanceTimersByTime(430);
    for (const tap of taps) expect(tap.disconnect).toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});

it.each([true, false])("routes a receding stereo tail only on live handoff (%s)", async handoff => {
  const shot = (await load("lockdown"))[0];
  expect(fetch.mock.calls.some(([path]) => path.includes("UB02-"))).toBe(false);
  mix.cue(shot.id, .1, shot);
  expect(Howler.ctx.createOscillator).not.toHaveBeenCalled();
  mix.stop(handoff);
  const sources = outputs(Howler.ctx.createBufferSource);
  expect(sources).toHaveLength(handoff ? 3 : 2);
  if (handoff) {
    const tail = sources.at(-1);
    expect(tail.buffer.url).toContain("/sounds/cup/roof-tail.opus");
    expect(duration("roof-tail")).toBeCloseTo(8.5, 4);
    expect(tail.start).toHaveBeenCalledWith(10);
    const bridge = tail.connect.mock.calls[0][0];
    audioStore.setState({isMuted:true});
    expect(bridge.gain.setTargetAtTime).toHaveBeenCalledWith(0, 10, .008);
    tail.onended();
    expect(bridge.disconnect).toHaveBeenCalledOnce();
  }
});

it.each([{ isMuted: true, sfxVolume: 1 }, { isMuted: false, sfxVolume: 0 }])(
  "keeps a live exit silent with %o", async settings => {
    audioStore.setState(settings);
    const [shot] = await load("lockdown");
    mix.cue(shot.id, 0, shot);
    mix.stop(true);
    expect(outputs(Howler.ctx.createBufferSource).map(source => source.buffer))
      .toEqual([shot.foley, shot.score]);
  },
);

it("uses stereo room and pressure tracks and ducks the bed under a decoded take", async () => {
  for(const [cue,stem] of [["expression","PP-room"],["refrigeration","PP-cooling"],["travel","PP-lift"],
    ["zeroTolerance","UB02-roof"],["enhance","UB02-roof"],["arrest","UB02-pressure"]]){
    const shots=await load(cue,{levelId:"rooftop"});
    expect(shots[0].score.url).toContain(stem+".opus");
    for(const shot of shots){
      const mark=shot.startSec+(shot.music?.[1]??0);
      expect(duration(stem)).toBeGreaterThanOrEqual(mark+(shot.pictureDuration??shot.duration)-.001);
    }
    const bytes=readFileSync("public/sounds/cup/"+stem+".opus");
    expect(bytes[bytes.indexOf("OpusHead")+9]).toBe(2);
  }
  const [,defense]=await load("expression");
  mix.cue(defense.id,0,defense);
  const source=outputs(Howler.ctx.createBufferSource).find(node=>node.buffer===defense.score);
  const fade=source.connect.mock.calls[0][0];
  const bed=fade.connect.mock.calls[0][0].gain;
  expect(bed.linearRampToValueAtTime).toHaveBeenCalledWith(.26,10+defense.at);
  expect(fetch.mock.calls.some(([path])=>/UB02-(night|brown|code)|patrol|ascent|fanfare/.test(path))).toBe(false);
});

it.each([true,false])("reserves warm room decay for live gameplay (%s)", async live => {
  const shot=(await load("principle"))[0];
  mix.cue(shot.id,0,shot);
  mix.stop(live);
  const played=outputs(Howler.ctx.createBufferSource).some(source=>source.buffer===shot.roomTail);
  expect(played).toBe(live);
  expect(shot.roomTail.url).toContain("PP-release.opus");
});

it("carries dock room tone across boarding, dispatch and arrival without restarting it", async () => {
  const shots=await load("travel",{levelId:"classicRecord",rank:1});
  expect(shots.map(s=>s.id)).toEqual(["boarding","dispatch","arrival"]);
  expect(shots[0].roomMark).toBe(0);
  expect(shots[2].roomMark).toBeCloseTo(4.95);
  for(const shot of shots){
    expect(shot.score.url).toContain("PP-room.opus");
    expect(shot.roomTail.url).toContain("PP-release.opus");
  }
  // Mid-shot resume on arrival skips already-passed synth notes while keeping later hits (U3).
  mix.cue("arrival", 0.3, shots[2]);
  const freqs = outputs(Howler.ctx.createOscillator).map(o => o.frequency.setValueAtTime.mock.calls[0]);
  expect(freqs).toEqual([[908, 10.4]]);
});

it("recovers deferred cue and voice when a suspended AudioContext resumes on statechange (U2)", async () => {
  const listeners = new Set();
  Howler.ctx.state = "suspended";
  Howler.ctx.resume = vi.fn(async () => {});
  Howler.ctx.addEventListener = vi.fn((ev, fn) => { if (ev === "statechange") listeners.add(fn); });
  Howler.ctx.removeEventListener = vi.fn((ev, fn) => { if (ev === "statechange") listeners.delete(fn); });
  const shot = (await load("principle"))[0];
  const deferred = createCupSceneSound();
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  try {
    deferred.cue(shot.id, 0.2, shot);
    deferred.voice({ url: "voice", duration: 2 }, 0.1);
    expect(Howler.ctx.createBufferSource).not.toHaveBeenCalled();

    // Context resumes 250 ms later -> cue & voice start at offset + 0.25 s.
    clock.mockReturnValue(1250);
    Howler.ctx.state = "running";
    for (const fn of [...listeners]) fn();
    const starts = outputs(Howler.ctx.createBufferSource).map(s => [s.buffer?.url, s.start.mock.calls[0]]);
    expect(starts.some(([u, args]) => u === "voice" && Math.abs(args[1] - 0.35) < 1e-6)).toBe(true);
    expect(starts.some(([u]) => u?.includes("PP-room.opus"))).toBe(true);
  } finally {
    deferred.stop();
    clock.mockRestore();
  }
  expect(listeners.size).toBe(0);
});
