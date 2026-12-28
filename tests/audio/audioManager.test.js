// @vitest-environment happy-dom
//
// Regression tests for the gameplay music playlist lifecycle.
// * Bug (Stability Pass 1): tracks 1..n are constructed with preload:false, and
// * Howler 2.2.4 never calls load() on such a Howl by itself — play() queues
// * silently forever, so the playlist died after the first track and stayed dead
// * for every later match (the track index was never reset either).
// * The mock Howl reproduces exactly that contract: play() on an "unloaded"
// * instance is a silent no-op until load() is called explicitly.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("howler", () => {
  class MockHowl {
    constructor(opts) {
      this.opts = opts;
      this._state = opts.preload === false ? "unloaded" : "loaded";
      // * Howler's Sound pool lives on the Howl as `_sounds`; the music low-pass
      // * wrap helper iterates it. html5 music Howls get a real <audio> node so
      // * wrapMusicElements / createMediaElementSource can be asserted.
      this._sounds = opts.html5 && typeof document !== "undefined"
        ? [{ _node: document.createElement("audio") }]
        : [];
      this.loadCalls = 0;
      this.playCalls = 0;
      this.fadeCalls = [];
      this.isPlaying = false;
      /** Howler private: true while an html5 play() promise is in flight. */
      this._playLock = false;
      /** @type {Array<{ event: string, action: () => void }>} */
      this._queue = [];
      /** @type {Record<string, Array<() => void>>} */
      this._once = {};
      /** When true, load() stays "loading" until emitLoad() (async warm tests). */
      this.deferLoad = false;
      /** When true, play() holds _playLock and playing() like an in-flight html5 promise. */
      this.blockPlayPromise = false;
      /** Every value passed to volume() as a SETTER (MENU-MUSIC-VOL-1). */
      this.volumeCalls = [];
      MockHowl.instances.push(this);
    }
    state() { return this._state; }
    once(event, fn) {
      (this._once[event] ||= []).push(fn);
      return this;
    }
    load() {
      this.loadCalls += 1;
      if (this.deferLoad) {
        this._state = "loading";
        return this;
      }
      this._state = "loaded";
      this._emitOnce("load");
      return this;
    }
    /** Complete a deferred load() — mirrors Howler async decode. */
    emitLoad() {
      this._state = "loaded";
      this.opts.onload?.call(this);
      this._emitOnce("load");
      const queued = this._queue.splice(0, this._queue.length);
      for (const task of queued) {
        if (task.event === "play") task.action();
      }
    }
    emitLoadError() {
      this._emitOnce("loaderror");
    }
    _emitOnce(event) {
      const list = this._once[event] || [];
      this._once[event] = [];
      for (const fn of list) fn();
    }
    play() {
      this.playCalls += 1;
      // * Howler 2.2.4: play() while not loaded queues until load. playing() stays
      // * false. A second play() without an id would allocate another Sound.
      if (this._state !== "loaded") {
        this._queue.push({ event: "play", action: () => this.play() });
        return null;
      }
      // * Howler html5: setParams() clears _paused (playing() true) and holds
      // * _playLock until the media play() promise settles. Autoplay-blocked
      // * first visits sit in this state until playerror.
      if (this.blockPlayPromise) {
        this._playLock = true;
        this.isPlaying = true;
        return 1;
      }
      this.isPlaying = true;
      this.opts.onplay?.call(this);
      return 1;
    }
    stop() { this.isPlaying = false; return this; }
    pause() { this.isPlaying = false; return this; }
    playing() { return this.isPlaying; }
    rate() { return this; }
    volume(...args) {
      if (args.length) this.volumeCalls.push(args[0]);
      return this;
    }
    fade(...args) { this.fadeCalls.push(args); return this; }
    unload() { return this; }
    emitEnd() { this.opts.onend?.call(this); }
    /**
     * Howler html5 _playLock race: the media element's play() promise resolves AFTER
     * stop() ran, restarting playback. Model as playback flipping on + onplay firing.
     */
    emitLatePlay() {
      this.isPlaying = true;
      this.opts.onplay?.call(this);
    }
  }
  MockHowl.instances = [];
  const Howler = {
    _volume: 1,
    state: "running",
    _html5AudioPool: [],
    html5PoolSize: 10,
    autoUnlock: false,
    /** Howler private: sampleRate-reload latch (see initAudioManager pin). */
    _mobileUnloaded: false,
    autoSuspend: true,
    ctx: null,
    masterGain: null,
    volume: () => {},
    mute: () => {},
    stop: () => {},
  };
  return { Howl: MockHowl, Howler };
});

import { Howl as MockHowl, Howler as MockHowler } from "howler";
import {
  initAudioManager,
  setGamePlaylist,
  playGameMusic,
  stopGameMusic,
  registerFinishMusic,
  updateFinishMusic,
  updateFallAudio,
  updateWheelRoll,
  resetFallAudio,
  loadMenuMusic,
  loadMenuPlaylist,
  getMenuTrackCount,
  playMenuMusic,
  stopMenuMusic,
  duckMusic,
  setMusicLowPass,
  pulseMusicLowPass,
  registerSfx,
  playSfx,
  stopAllSfx,
  playCartDeath,
  playCartCrash,
  playRamRise,
  playRamSurge,
  getSfxPlayDiagnostics,
  registerAmbience,
  prefetchSfxByPrefix,
  prefetchSfxByPrefixAsync,
  prefetchSfxKeysAsync,
  prefetchGameMusicAsync,
  prefetchAmbienceAsync,
  materializeGamePlaylistIfPending,
  hasMaterializedGamePlaylist,
  setSfxPerVolume,
  getAudioDebugState,
  fadeOutSfx,
} from "../../src/audioManager.js";
import { audioStore, AUDIO_VOLUME_MAX } from "../../src/stores/audioStore.js";
import { CONFIG } from "../../src/config.js";
import * as cupDirection from "../../src/orchestration/cupDirection.js";

describe("Power Surge", () => {
  it("scales impact pitch, level and the brief music dip with the confirmed hit", () => {
    vi.useFakeTimers();
    registerSfx("powerSurge", ["power-surge.opus"]);
    const surge = MockHowl.instances.at(-1);
    const rate = vi.spyOn(surge, "rate");
    const volume = vi.spyOn(surge, "volume").mockReturnValue(1);
    try {
      playGameMusic();
      const [track] = gameTracks();
      playRamSurge("heavy", .56);
      const lightDip = track.fadeCalls.at(-1)[1];
      const lightVolume = volume.mock.calls.at(-1)[0];
      vi.advanceTimersByTime(140);
      expect(track.fadeCalls).toHaveLength(2);
      playRamSurge("heavy", 1);
      expect(track.fadeCalls.at(-1)[1]).toBeLessThan(lightDip);
      expect(volume.mock.calls.at(-1)[0]).toBeGreaterThan(lightVolume);
      expect(rate.mock.calls[1][0]).toBeLessThan(rate.mock.calls[0][0]);
      playRamSurge("heavy", 1);
      expect(rate.mock.calls[2][0]).not.toBe(rate.mock.calls[1][0]);
      expect(Math.abs(rate.mock.calls[2][0] - .96)).toBeLessThan(.013);
      vi.advanceTimersByTime(140);
      expect(track.fadeCalls).toHaveLength(3);
    } finally {
      stopGameMusic();
      vi.useRealTimers();
      rate.mockRestore();
      volume.mockRestore();
    }
  });

  it("keeps normal crashes while loading and selects separate rise and hit clips", () => {
    registerSfx("cartCrash", ["crash.opus"]);
    const crash = MockHowl.instances.at(-1);
    registerSfx("powerSurge", ["power-surge.opus"], { preload: false });
    const surge = MockHowl.instances.at(-1);
    const play = vi.spyOn(surge, "play");
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const volume = vi.spyOn(crash, "volume").mockReturnValue(1);
    const state = audioStore.getState();
    try {
      expect(playRamRise(1)).toBeNull();
      expect(playRamSurge("heavy", 1)).toBe(false);
      playCartCrash(1.2);
      expect(volume).toHaveBeenLastCalledWith(1, 1);
      expect(play).not.toHaveBeenCalled();
      surge.load();
      expect(getSfxPlayDiagnostics("powerSurge")).toMatchObject({ howlState: "loaded", howlerState: "running" });
      playCartCrash(.6);
      expect(volume).toHaveBeenLastCalledWith(.675, 1);
      const crashOptions = {};
      playCartCrash(1.35, crashOptions);
      expect(volume).toHaveBeenLastCalledWith(1, 1);
      crashOptions.onSurge();
      expect(volume).toHaveBeenLastCalledWith(.14, 1);
      expect(playRamSurge("light", .7)).toBe(false);
      expect(playRamSurge("single", 1)).toBe(false);
      expect(playRamRise(1)).toBe(1);
      expect(playRamSurge("heavy", 1)).toBe(true);
      expect(playRamSurge("nitro", .9)).toBe(true);
      state.setMuted(true);
      expect(playRamRise(1)).toBeNull();
      playRamSurge("nitro", 1);
      expect(play.mock.calls).toEqual([["rise"], ["hit"], ["hit"]]);
    } finally {
      state.setMuted(state.isMuted);
      volume.mockRestore();
      random.mockRestore();
      play.mockRestore();
    }
  });
});

describe("cinematic sound timing", () => {
  it("starts at the shared clock, corrects large jumps and stops on pause or mute", () => {
    registerFinishMusic("final-ten.opus");
    const music = MockHowl.instances.at(-1);
    const play = vi.spyOn(music, "play");
    music.seek = vi.fn(() => 5.2);
    const state = audioStore.getState();
    try {
      updateFinishMusic(4800);
      playGameMusic();
      updateFinishMusic(10001);
      expect(play).not.toHaveBeenCalled();
      updateFinishMusic(4800);
      expect(music.seek).toHaveBeenCalledWith(5.2);
      expect(music.seek.mock.invocationCallOrder[0]).toBeLessThan(play.mock.invocationCallOrder[0]);
      updateFinishMusic(4790);
      expect(music.seek).toHaveBeenCalledTimes(2);
      updateFinishMusic(3000);
      expect(music.seek).toHaveBeenLastCalledWith(7, 1);
      expect(play).toHaveBeenCalledTimes(1);
      state.setMusicVolume(.35);
      expect(music.volumeCalls.at(-1)).toBeCloseTo(.35);
      updateFinishMusic(0);
      expect(music.playing()).toBe(false);
      updateFinishMusic(2900);
      expect(music.seek).toHaveBeenLastCalledWith(7.1);
      state.setMuted(true);
      updateFinishMusic(2800);
      expect(music.playing()).toBe(false);
      state.setMuted(false);
      updateFinishMusic(40);
      expect(play).toHaveBeenCalledTimes(2);
    } finally {
      state.setMuted(state.isMuted);
      state.setMusicVolume(state.musicVolume);
      stopGameMusic();
    }
  });

  it("follows the two highest scores, a late tie and overtime without stacking on rematch", () => {
    registerFinishMusic("final-ten.opus", "close-finish.opus", "sudden-break.opus");
    const [ten, close, sudden] = MockHowl.instances.slice(-3);
    for (const stem of [ten, close, sudden]) stem.seek = vi.fn(() => 3);
    playGameMusic();
    const tie = [4, 19, 1, 19];
    updateFinishMusic(14500, [12, 19, 1, 3]);
    expect(close.playing()).toBe(false);
    updateFinishMusic(12000, [4, 19, 1, 17]);
    expect(close.seek).toHaveBeenCalledWith(3);
    updateFinishMusic(7000, tie);
    expect(close.playCalls).toBe(1);
    expect(close.seek).toHaveBeenLastCalledWith(8, 1);
    expect(ten.playCalls).toBe(1);
    updateFinishMusic(350, tie);
    expect(ten.playing()).toBe(false);
    updateFinishMusic(-2300, tie, true);
    expect(close.playing()).toBe(false);
    expect(sudden.seek).toHaveBeenCalledWith(2.3);
    updateFinishMusic(-3000, tie, true);
    expect(sudden.playCalls).toBe(1);
    updateFinishMusic(-10110, tie, true);
    expect(sudden.playing()).toBe(false);
    updateFinishMusic(150000, [0, 0, 0, 0]);
    updateFinishMusic(9000, [0, 0, 0, 0]);
    expect(ten.playing()).toBe(true);
    expect(close.playing()).toBe(false);
    updateFinishMusic(8900, tie);
    expect(close.playCalls).toBe(2);
    stopGameMusic();
    expect([ten, close, sudden].every(s => !s.playing())).toBe(true);
  });

  it("keeps one wheel loop across speed changes and fades on liftoff or exit", () => {
    registerSfx("cartRoll", "gameplay/cartRoll.opus", { loop: true, pool: 1 });
    const roll = MockHowl.instances.at(-1);
    vi.spyOn(roll, "volume").mockReturnValue(1);
    const rate = vi.spyOn(roll, "rate");
    updateWheelRoll(1);
    expect(roll.playCalls).toBe(0);
    updateWheelRoll(4.5);
    updateWheelRoll(4.9);
    updateWheelRoll(11);
    updateWheelRoll(1);
    expect(roll.playCalls).toBe(1);
    expect(rate).toHaveBeenCalledTimes(3);
    expect(roll.fadeCalls).toHaveLength(0);
    updateWheelRoll(0);
    updateWheelRoll(0);
    expect(roll.fadeCalls).toHaveLength(1);
    roll._emitOnce("fade");
    expect(roll.playing()).toBe(false);
    updateWheelRoll(12);
    expect(roll.playCalls).toBe(2);
    stopGameMusic();
    expect(roll.fadeCalls).toHaveLength(2);
    roll._emitOnce("fade");
    expect(roll.playing()).toBe(false);
  });

  it("loads the same caster loop through a turn, retains the trim and avoids tiny rate changes", () => {
    const state = audioStore.getState();
    registerSfx("cartRoll", "roll.opus", { loop: true });
    const roll = MockHowl.instances.at(-1);
    const rate = vi.spyOn(roll, "rate");
    const volume = vi.spyOn(roll, "volume").mockReturnValue(1);
    try {
      updateWheelRoll(12, 0, 0);
      const straight = volume.mock.calls.at(-1)[0];
      updateWheelRoll(12, 56, 0);
      updateWheelRoll(12, 55, 0);
      expect(roll.playCalls).toBe(1);
      expect(rate).toHaveBeenCalledTimes(2);
      expect(rate.mock.calls[1][0]).toBeGreaterThan(rate.mock.calls[0][0]);
      const loaded = volume.mock.calls.at(-1)[0];
      expect(loaded).toBeGreaterThan(straight);
      state.setSfxVolume(.4);
      expect(volume).toHaveBeenLastCalledWith(.4 * loaded, 1);
      updateWheelRoll(12, 0, 0);
      expect(rate.mock.calls.at(-1)[0]).toBe(rate.mock.calls[0][0]);
    } finally {
      updateWheelRoll(0);
      state.setSfxVolume(state.sfxVolume);
      rate.mockRestore();
      volume.mockRestore();
    }
  });

  it("keeps slow wheels quiet across slider changes and stops on mute", () => {
    const state = audioStore.getState();
    registerSfx("cartRoll", "gameplay/cartRoll.opus", { loop: true });
    const roll = MockHowl.instances.at(-1);
    const volume = vi.spyOn(roll, "volume").mockImplementation((...args) => args.length === 1 && args[0] === 1 ? 0 : .5);
    try {
      updateWheelRoll(5);
      state.setSfxVolume(.4);
      expect(volume).toHaveBeenLastCalledWith(.4 * (.054 * 5), 1);
      state.setMuted(true);
      expect(roll.playing()).toBe(false);
      updateWheelRoll(8);
      expect(roll.playCalls).toBe(1);
      state.setMuted(false);
      expect(roll.playing()).toBe(false);
      updateWheelRoll(5);
      expect(roll.playCalls).toBe(2);
    } finally {
      updateWheelRoll(0);
      state.setSfxVolume(state.sfxVolume);
      state.setMuted(state.isMuted);
    }
  });

  it("plays one wind, shatter and return for the local fall", () => {
    registerSfx("death", "gameplay/scrapHeap.opus");
    const wreck = MockHowl.instances.at(-1);
    registerSfx("respawn", "gameplay/respawn.opus");
    const respawn = MockHowl.instances.at(-1);
    registerSfx("canyonFall", "canyon-fall.opus");
    const fall = MockHowl.instances.at(-1);
    vi.spyOn(fall, "volume").mockReturnValue(1);
    const play = vi.spyOn(fall, "play");
    const falling = { falling: true, fall: { floorY: 0 }, playerPosition: { y: -7 } };
    updateFallAudio(falling, false, -61);
    updateFallAudio(falling, false, -61);
    updateFallAudio({ ...falling, playerPosition: { y: -60 } }, false, -61);
    expect(fall.fadeCalls).toHaveLength(1);
    playCartDeath();
    updateFallAudio(falling, true, -61);
    expect(wreck.playCalls).toBe(1);
    expect(respawn.playCalls).toBe(0);
    updateFallAudio({}, false, -61);
    updateFallAudio({}, false, -61);
    expect(play.mock.calls).toEqual([["wind"]]);
    expect(respawn.playCalls).toBe(1);
    resetFallAudio();
    expect(fall.playing()).toBe(false);
  });

  it("does not play a respawn for a recovery, a spectator or a new round", () => {
    registerSfx("respawn", "gameplay/respawn.opus");
    const respawn = MockHowl.instances.at(-1);
    registerSfx("canyonFall", "canyon-fall.opus");
    const play = vi.spyOn(MockHowl.instances.at(-1), "play");
    const falling = { falling: true, fall: { floorY: 0 }, playerPosition: { y: -2 } };
    updateFallAudio(falling, false, NaN);
    updateFallAudio(falling, false, -15);
    updateFallAudio({}, false, -15);
    updateFallAudio(falling, false, -15);
    playCartDeath();
    updateFallAudio(null, true, -15);
    updateFallAudio({}, false, -15);
    expect(play.mock.calls).toEqual([["wind"], ["wind"]]);
    expect(respawn.playCalls).toBe(0);
  });
});

describe("cart death audio layer", () => {
  it("arms one real return even on short falls with no wind and uses only the mixed destruction clip", () => {
    resetFallAudio();
    registerSfx("death", "gameplay/scrapHeap.opus");
    registerSfx("explosionAdd", "explosion-add.opus");
    registerSfx("respawn", "gameplay/respawn.opus");
    const [death, explosion, respawn] = MockHowl.instances.slice(-3);
    updateFallAudio({}, false, -15);
    expect(respawn.playCalls).toBe(0);
    playCartDeath();
    expect(death.playCalls).toBe(1);
    expect(explosion.playCalls).toBe(0);
    updateFallAudio({}, true, -15);
    updateFallAudio({}, false, -15);
    updateFallAudio({}, false, -15);
    expect(respawn.playCalls).toBe(1);
  });
});

/** Minimal AudioContext stub — only what initAudioManager touches. */
function makeAudioContextStub() {
  const ctx = {
    currentTime: 0,
    state: "running",
    /** Filters handed out by createBiquadFilter, for observing the module's filter. */
    filters: [],
    createGain: () => ({
      gain: { setValueAtTime: () => {} },
      connect: () => {},
    }),
    createBiquadFilter: () => {
      const filter = {
        type: "",
        Q: {},
        rampCalls: 0,
        connectedTo: undefined,
        frequency: {
          value: 0,
          cancelScheduledValues: () => {},
          setTargetAtTime: (value, time, tc) => {
            filter.frequency.value = value;
            filter.frequency.lastRamp = { value, time, tc };
            filter.rampCalls += 1;
          },
        },
        connect: (target) => {
          filter.connectedTo = target;
        },
      };
      ctx.filters.push(filter);
      return filter;
    },
    createMediaElementSource: () => ({ connect: () => {} }),
    destination: {},
    addEventListener: () => {},
    removeEventListener: () => {},
    suspendCalls: 0,
    resumeCalls: 0,
    suspend() {
      ctx.suspendCalls += 1;
      ctx.state = "suspended";
      return Promise.resolve();
    },
    resume() {
      ctx.resumeCalls += 1;
      ctx.state = "running";
      return Promise.resolve();
    },
  };
  return ctx;
}

/** The game-track Howls created by the most recent materialization. */
function gameTracks() {
  return MockHowl.instances.filter((h) => h.opts.html5 && h.opts.onend && !h.opts.menuTrack);
}

function menuPlaylistHowls() {
  return MockHowl.instances.filter((h) => h.opts.menuTrack);
}

beforeAll(() => {
  initAudioManager(makeAudioContextStub());
  // * Dev music gate (vitest runs with import.meta.env.DEV): unlocks on first gesture.
  window.dispatchEvent(new Event("pointerdown"));
});

beforeEach(() => {
  stopGameMusic();
  MockHowl.instances.length = 0;
  setGamePlaylist(["track-a.opus", "track-b.opus", "track-c.opus"]);
});

describe("Electron focus and music", () => {
  let nativeFocus, mute, windowListeners, documentListeners, state, ctx, listener;
  beforeEach(() => {
    state = audioStore.getState();
    mute = vi.spyOn(MockHowler, "mute");
    windowListeners = vi.spyOn(window, "addEventListener");
    documentListeners = vi.spyOn(document, "addEventListener");
    listener = { setMasterVolume: vi.fn() };
    ctx = makeAudioContextStub();
    window.__cartClashDesktop = {
      runtime: "electron",
      getInfo: async () => ({}),
      onFocusChange: (callback) => {
        nativeFocus = callback;
        return () => {};
      },
    };
    initAudioManager(ctx, { getAudioListener: () => listener });
  });
  afterEach(() => {
    stopMenuMusic();
    stopGameMusic();
    nativeFocus?.(true);
    for (const args of windowListeners.mock.calls) window.removeEventListener(...args);
    for (const args of documentListeners.mock.calls) document.removeEventListener(...args);
    windowListeners.mockRestore();
    documentListeners.mockRestore();
    mute.mockRestore();
    state.setMuted(state.isMuted);
    delete window.__cartClashDesktop;
    initAudioManager(makeAudioContextStub());
  });

  it.each([false, true])("keeps the native state across late renderer events (user muted %s)", (muted) => {
    state.setMuted(muted);
    // The bridge might not have delivered any native transition yet.
    window.dispatchEvent(new Event("blur"));
    expect(mute).toHaveBeenLastCalledWith(true);
    window.dispatchEvent(new Event("focus"));
    expect(mute).toHaveBeenLastCalledWith(false);
    playGameMusic();
    const [track] = gameTracks();
    expect(track.playing()).toBe(true);

    nativeFocus(false);
    window.dispatchEvent(new Event("focus"));
    expect(mute).toHaveBeenLastCalledWith(true);
    expect(track.playing()).toBe(false);
    expect(ctx.state).toBe("suspended");

    nativeFocus(true);
    window.dispatchEvent(new Event("blur"));
    expect(mute).toHaveBeenLastCalledWith(false);
    expect(ctx.state).toBe("running");
    expect(track.playing()).toBe(true);
    expect(track.playCalls).toBe(2);
    expect(track.volumeCalls.at(-1) === 0).toBe(muted);
    expect(audioStore.getState().isMuted).toBe(muted);
    expect(listener.setMasterVolume).toHaveBeenLastCalledWith(muted ? 0 : 1);
  });

  it("pauses a late game start and defers loading the next track until focus returns", () => {
    playGameMusic();
    const [track, next] = gameTracks();
    nativeFocus(false);
    track.emitLatePlay();
    expect(track.playing()).toBe(false);
    track.emitEnd();
    expect(next.playCalls).toBe(0);
    nativeFocus(true);
    expect(next.playing()).toBe(true);
    expect(next.playCalls).toBe(1);
  });

  it("stops a late game track play after stopGameMusic", () => {
    playGameMusic();
    const [track] = gameTracks();
    stopGameMusic();
    track.emitLatePlay();
    expect(track.playing()).toBe(false);
    expect(track.volumeCalls.at(-1)).toBe(0);
  });

  it("holds a late menu load, start and track change while in the background", () => {
    loadMenuPlaylist(["menu-a.opus", "menu-b.opus"]);
    playMenuMusic(0);
    const [track, next] = menuPlaylistHowls();
    nativeFocus(false);
    track.emitLoad();
    expect(track.playing()).toBe(false);
    track.emitLatePlay();
    expect(track.playing()).toBe(false);
    track.emitEnd();
    expect(next.playCalls).toBe(0);
    nativeFocus(true);
    expect(next.playing()).toBe(true);
    expect(next.playCalls).toBe(1);
  });

  it("syncs initial unfocused state via bridge.isFocused() and ignores stale DOM focus", async () => {
    let localNativeFocus;
    window.__cartClashDesktop = {
      runtime: "electron",
      getInfo: async () => ({}),
      isFocused: async () => false,
      onFocusChange: (cb) => {
        localNativeFocus = cb;
        return () => {};
      },
    };
    const bootCtx = makeAudioContextStub();
    initAudioManager(bootCtx, { getAudioListener: () => listener });
    await Promise.resolve();
    await Promise.resolve();

    expect(mute).toHaveBeenLastCalledWith(true);
    expect(bootCtx.state).toBe("suspended");

    playGameMusic();
    const [track] = gameTracks();
    expect(track.playing()).toBe(false);

    window.dispatchEvent(new Event("focus"));
    expect(mute).toHaveBeenLastCalledWith(true);
    expect(track.playing()).toBe(false);

    localNativeFocus(true);
    expect(mute).toHaveBeenLastCalledWith(false);
    expect(bootCtx.state).toBe("running");
    expect(track.playing()).toBe(true);
    nativeFocus = localNativeFocus;
  });

  it("locks native focus authority from initial bridge.isFocused() true before any Alt-Tab", async () => {
    let localNativeFocus;
    window.__cartClashDesktop = {
      runtime: "electron",
      getInfo: async () => ({}),
      isFocused: async () => true,
      onFocusChange: (cb) => {
        localNativeFocus = cb;
        return () => {};
      },
    };
    const bootCtx = makeAudioContextStub();
    initAudioManager(bootCtx, { getAudioListener: () => listener });
    await Promise.resolve();
    await Promise.resolve();

    playGameMusic();
    const [track] = gameTracks();
    expect(track.playing()).toBe(true);

    // Stray DOM blur (e.g. F11 transition) before any native focus event must be ignored.
    window.dispatchEvent(new Event("blur"));
    expect(mute).not.toHaveBeenLastCalledWith(true);
    expect(track.playing()).toBe(true);
    expect(bootCtx.state).toBe("running");
    nativeFocus = localNativeFocus;
  });

  it("does not let a late isFocused() resolution override an earlier onFocusChange(false)", async () => {
    let resolveInitial;
    let localNativeFocus;
    window.__cartClashDesktop = {
      runtime: "electron",
      getInfo: async () => ({}),
      isFocused: () => new Promise((r) => { resolveInitial = r; }),
      onFocusChange: (cb) => {
        localNativeFocus = cb;
        return () => {};
      },
    };
    const bootCtx = makeAudioContextStub();
    initAudioManager(bootCtx, { getAudioListener: () => listener });

    localNativeFocus(false);
    resolveInitial(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(mute).toHaveBeenLastCalledWith(true);
    expect(bootCtx.state).toBe("suspended");
    nativeFocus = localNativeFocus;
  });

  it("resumes AudioContext even if focus returns while suspend() is still in flight", async () => {
    let resolveSuspend;
    const bounceCtx = makeAudioContextStub();
    bounceCtx.suspend = () => new Promise((resolve) => {
      bounceCtx.suspendCalls += 1;
      resolveSuspend = () => {
        bounceCtx.state = "suspended";
        resolve();
      };
    });
    initAudioManager(bounceCtx, { getAudioListener: () => listener });

    nativeFocus(false);
    expect(bounceCtx.suspendCalls).toBe(1);
    // Focus returns before suspend() settles (rapid Alt-Tab or F11 bounce).
    nativeFocus(true);
    // The immediate resume can settle first while the context is still running.
    await Promise.resolve();
    // Now the in-flight suspend() resolves and flips state to "suspended".
    resolveSuspend();
    await Promise.resolve();
    await Promise.resolve();

    expect(bounceCtx.state).toBe("running");
    expect(bounceCtx.resumeCalls).toBeGreaterThanOrEqual(2);
  });

  it("suspends again when a pending resume completes after a second blur", async () => {
    let finishResume;
    const resume = vi.spyOn(ctx, "resume").mockImplementationOnce(() => new Promise(resolve => {
      finishResume = () => {
        ctx.state = "running";
        resolve();
      };
    }));
    nativeFocus(false);
    await Promise.resolve();
    nativeFocus(true);
    expect(resume).toHaveBeenCalledOnce();
    nativeFocus(false);
    finishResume();
    await Promise.resolve();
    expect(ctx.state).toBe("suspended");
    expect(mute).toHaveBeenLastCalledWith(true);
    nativeFocus(true);
    expect(ctx.state).toBe("running");
  });

  it("suspends again if a delayed audio unlock runs in the background", () => {
    const add = vi.spyOn(ctx, "addEventListener");
    initAudioManager(ctx, { getAudioListener: () => listener });
    const onStateChange = add.mock.calls.find(([name]) => name === "statechange")[1];
    nativeFocus(false);
    ctx.state = "running";
    onStateChange();
    expect(ctx.state).toBe("suspended");
  });

  it("mutes a visible cinematic without freezing its dialogue clock on native blur", () => {
    const active = vi.spyOn(cupDirection, "cupSceneActive").mockReturnValue(true);
    try {
      nativeFocus(false);
      expect(mute).toHaveBeenLastCalledWith(true);
      expect(listener.setMasterVolume).toHaveBeenLastCalledWith(0);
      expect(ctx.suspendCalls).toBe(0);
      nativeFocus(true);
      expect(mute).toHaveBeenLastCalledWith(false);
      expect(ctx.resumeCalls).toBe(0);
    } finally {
      active.mockRestore();
    }
  });

  it("does not allocate a second game player when Howler is waiting for canplaythrough", () => {
    playGameMusic();
    const [track] = gameTracks();
    track._playLock = true;
    track.isPlaying = false;
    nativeFocus(false);
    nativeFocus(true);
    expect(track.playCalls).toBe(1);
    track._playLock = false;
    track.emitLatePlay();
    expect(track.playing()).toBe(true);
  });

  it("suppresses one-shot SFX while backgrounded and keeps listener silent across mute toggles", () => {
    registerSfx("cartCrash", ["crash.opus"]);
    const crash = MockHowl.instances.at(-1);
    const savedMuted = state.isMuted;
    try {
      nativeFocus(false);
      expect(playSfx("cartCrash")).toBeNull();
      expect(crash.playCalls).toBe(0);

      // Toggling mute preference while backgrounded must not un-silence listener.
      state.setMuted(true);
      state.setMuted(false);
      expect(listener.setMasterVolume).toHaveBeenLastCalledWith(0);

      nativeFocus(true);
      expect(listener.setMasterVolume).toHaveBeenLastCalledWith(1);
      expect(playSfx("cartCrash")).toBe(1);
      expect(crash.playCalls).toBe(1);
    } finally {
      state.setMuted(savedMuted);
    }
  });

  it("clears stale queued Howler pause tasks on foreground return", () => {
    playGameMusic();
    const [track] = gameTracks();
    nativeFocus(false);
    // Simulate Howler queuing a pause while _playLock was held.
    track._queue.push({ event: "pause", action: () => track.pause() });
    nativeFocus(true);
    expect(track._queue.some((t) => t.event === "pause")).toBe(false);
  });

  it("still mutes, pauses, and suspends on document.hidden even while nativeFocus is true", () => {
    playGameMusic();
    const [track] = gameTracks();
    nativeFocus(true);
    expect(track.playing()).toBe(true);
    expect(ctx.state).toBe("running");

    const desc = Object.getOwnPropertyDescriptor(document, "hidden");
    try {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(mute).toHaveBeenLastCalledWith(true);
      expect(track.playing()).toBe(false);
      expect(ctx.state).toBe("suspended");

      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(mute).toHaveBeenLastCalledWith(false);
      expect(track.playing()).toBe(true);
      expect(ctx.state).toBe("running");
    } finally {
      if (desc) Object.defineProperty(document, "hidden", desc);
      else Object.defineProperty(document, "hidden", { value: false, configurable: true });
    }
  });

  it("keeps Electron main/preload focus, fullscreen, and sandbox contracts intact", () => {
    const mainSrc = readFileSync(resolve(process.cwd(), "electron/main.cjs"), "utf8");
    const preloadSrc = readFileSync(resolve(process.cwd(), "electron/preload.cjs"), "utf8");
    expect(mainSrc).toContain('handleTrusted("desktop:is-focused"');
    expect(mainSrc).toContain('win.on("hide"');
    expect(mainSrc).toContain('win.on("show"');
    expect(mainSrc).toContain("if (input.isAutoRepeat) return;");
    expect(mainSrc).toContain("contextIsolation: true");
    expect(mainSrc).toContain("nodeIntegration: false");
    expect(mainSrc).toContain("sandbox: true");
    expect(preloadSrc).toContain('isFocused: () => ipcRenderer.invoke("desktop:is-focused")');
  });
});

describe("mix headroom and cue balance", () => {
  afterEach(() => {
    stopGameMusic();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("holds the strongest dip through a second impact, a track swap and a slider adjustment", () => {
    vi.useFakeTimers();
    const state = audioStore.getState();
    try {
      state.setMusicVolume(.7);
      playGameMusic();
      const [a, b] = gameTracks();
      duckMusic(.3, 1600);
      vi.advanceTimersByTime(250);
      duckMusic(.45, 600);
      expect(a.fadeCalls).toHaveLength(1);
      a.emitEnd();
      expect(b.volumeCalls.at(-1)).toBeCloseTo(.7 * CONFIG.audio.gameMusicGain * .3);
      state.setMusicVolume(.6);
      expect(b.volumeCalls.at(-1)).toBeCloseTo(.6 * CONFIG.audio.gameMusicGain * .3);
      vi.advanceTimersByTime(1349);
      expect(b.fadeCalls).toHaveLength(0);
      vi.advanceTimersByTime(1);
      expect(b.fadeCalls).toHaveLength(1);
      expect(b.fadeCalls[0][1]).toBeCloseTo(.6 * CONFIG.audio.gameMusicGain);
    } finally {
      state.setMusicVolume(state.musicVolume);
    }
  });

  it("extends a duck across the final ten and clears it on a round reset", () => {
    vi.useFakeTimers();
    playGameMusic();
    const [track] = gameTracks();
    const level = Math.min(audioStore.getState().musicVolume, 1);
    registerFinishMusic("last.opus");
    const finish = MockHowl.instances.at(-1);
    duckMusic(.4, 300);
    updateFinishMusic(10000);
    expect(finish.volumeCalls.at(-1)).toBeCloseTo(.4 * level);
    vi.advanceTimersByTime(200);
    duckMusic(.7, 500);
    vi.advanceTimersByTime(499);
    expect(finish.fadeCalls).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(finish.fadeCalls.at(-1)[1]).toBeCloseTo(level);
    duckMusic(.3, 1000);
    stopGameMusic();
    playGameMusic();
    expect(track.volumeCalls.at(-1)).toBeCloseTo(level * CONFIG.audio.gameMusicGain);
    registerFinishMusic(null);
  });

  it("merges coincident floor thuds at the strongest level without swallowing a later landing", () => {
    vi.useFakeTimers();
    registerSfx("floor", "Floor.opus");
    const floor = MockHowl.instances.at(-1);
    const volume = vi.spyOn(floor, "volume").mockReturnValue(1);
    playSfx("floor", undefined, { volume: .61 });
    vi.advanceTimersByTime(8);
    for (const v of [.5, .9, .6]) playSfx("floor", undefined, { volume: v });
    expect(floor.playCalls).toBe(1);
    expect(volume).toHaveBeenLastCalledWith(.9, 1);
    vi.advanceTimersByTime(50);
    playSfx("floor");
    expect(floor.playCalls).toBe(2);
  });

  it("keeps the original charge level relative to the slider until the loop stops", () => {
    const state = audioStore.getState();
    try {
      registerSfx("chargeUp", "Charge_up.opus", { loop: true });
      const charge = MockHowl.instances.at(-1);
      const volume = vi.spyOn(charge, "volume");
      const id = playSfx("chargeUp", undefined, { volume: .45 });
      charge.opts.onend(id); // loop boundary
      state.setSfxVolume(.4);
      expect(volume).toHaveBeenLastCalledWith(.4 * .45, id);
      charge.opts.onstop(id);
      state.setSfxVolume(.8);
      expect(volume).toHaveBeenLastCalledWith(.8);
    } finally {
      state.setSfxVolume(state.sfxVolume);
    }
  });

  it("only varies rapid repeat foley, preserving explicit rates and cart boost", () => {
    vi.useFakeTimers();
    registerSfx("cartLand", "land.opus");
    const rate = vi.spyOn(MockHowl.instances.at(-1), "rate");
    playSfx("cartLand");
    expect(rate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(480);
    playSfx("cartLand");
    expect(rate.mock.calls[0][0]).toBeCloseTo(.973);
    playSfx("cartLand", undefined, { rate: 1.2 });
    expect(rate).toHaveBeenLastCalledWith(1.2, 1);
    vi.advanceTimersByTime(1800);
    playSfx("cartLand");
    expect(rate).toHaveBeenCalledTimes(2);
    registerSfx("boost", "Boost.opus");
    const boost = vi.spyOn(MockHowl.instances.at(-1), "rate");
    playSfx("boost");
    playSfx("boost");
    expect(boost).not.toHaveBeenCalled();
  });
});

describe("gameplay playlist rotation", () => {
  it.each(["keydown", "pointerdown"])("retries blocked game music once on %s", event => {
    playGameMusic();
    const [track] = gameTracks();
    track.isPlaying = false;
    track.opts.onplayerror.call(track, 1, "blocked");
    window.dispatchEvent(new Event(event));
    window.dispatchEvent(new Event(event));
    expect(track.playCalls).toBe(2);
    expect(track.playing()).toBe(true);
  });

  it("ignores late playback errors after the playlist stops", () => {
    playGameMusic();
    const [track] = gameTracks();
    track.isPlaying = false;
    track.opts.onplayerror.call(track, 1, "blocked");
    stopGameMusic();
    track.opts.onplayerror.call(track, 1, "blocked");
    window.dispatchEvent(new Event("keydown"));
    expect(track.playCalls).toBe(1);
  });

  it("advances to the next (lazily loaded) track when one ends", () => {
    playGameMusic();
    const tracks = gameTracks();
    expect(tracks).toHaveLength(3);
    expect(tracks[0].isPlaying).toBe(true);
    expect(tracks[1].state()).toBe("unloaded");

    tracks[0].emitEnd();

    expect(tracks[1].loadCalls).toBe(1);
    expect(tracks[1].isPlaying).toBe(true);

    tracks[1].emitEnd();

    expect(tracks[2].isPlaying).toBe(true);
  });

  it("wraps around to the first track after the last one ends", () => {
    playGameMusic();
    const tracks = gameTracks();

    tracks[0].emitEnd();
    tracks[1].emitEnd();
    tracks[2].emitEnd();

    expect(tracks[0].playCalls).toBe(2);
    expect(tracks[0].isPlaying).toBe(true);
  });

  it("restarts from track 0 on the next match after a mid-playlist stop", () => {
    playGameMusic();
    const tracks = gameTracks();
    tracks[0].emitEnd();
    expect(tracks[1].isPlaying).toBe(true);

    // Return to menu, then start match 2.
    stopGameMusic();
    expect(tracks.some((t) => t.isPlaying)).toBe(false);

    playGameMusic();

    expect(tracks[0].isPlaying).toBe(true);
    expect(tracks[1].isPlaying).toBe(false);
  });

  it("does not advance after an explicit stop (onend during teardown)", () => {
    playGameMusic();
    const tracks = gameTracks();
    stopGameMusic();

    tracks[0].emitEnd();

    expect(tracks.every((t) => !t.isPlaying)).toBe(true);
  });
});

// * Playtest 2026-07-16 + 2026-07-17: menu music kept playing over (or stealing)
// * the in-game playlist. Root causes: (1) late boot-splash / first-gesture hooks
// * called playMenuMusic after Solo started game music; (2) playMenuMusic used to
// * stop the game bus to "win". Invariant: game owns the bus until stopGameMusic.
describe("menu/game music exclusivity", () => {
  function menuTrack() {
    return MockHowl.instances.find((h) => h.opts.menuTrack);
  }

  beforeEach(() => {
    stopMenuMusic();
    loadMenuMusic("menu.opus");
  });

  it("playGameMusic force-stops menu music even without an explicit stopMenuMusic", () => {
    playMenuMusic();
    expect(menuTrack().isPlaying).toBe(true);

    playGameMusic();

    expect(menuTrack().isPlaying).toBe(false);
    expect(gameTracks()[0].isPlaying).toBe(true);
  });

  it("playGameMusic clears the menu play request so a late menu-track load stays silent", () => {
    playMenuMusic();
    playGameMusic();

    // * html5-streamed menu Howl finishing its load after game entry must not
    // * resurrect itself via the onload replay hook.
    menuTrack().opts.onload?.call(menuTrack());

    expect(menuTrack().isPlaying).toBe(false);
    expect(gameTracks()[0].isPlaying).toBe(true);
  });

  it("playMenuMusic is a no-op while game music owns the bus (late tryStartMenuMusic)", () => {
    playGameMusic();
    expect(gameTracks()[0].isPlaying).toBe(true);

    // * Boot-splash dismiss / menu pointerdown can still fire after Solo — must not
    // * kill level music or layer the menu track on top.
    playMenuMusic();

    expect(gameTracks()[0].isPlaying).toBe(true);
    expect(menuTrack().isPlaying).toBe(false);
  });

  it("menu return path: stopGameMusic then playMenuMusic swaps cleanly", () => {
    playGameMusic();
    expect(gameTracks()[0].isPlaying).toBe(true);

    stopGameMusic();
    playMenuMusic();

    expect(gameTracks().every((t) => !t.isPlaying)).toBe(true);
    expect(menuTrack().isPlaying).toBe(true);
  });

  it("stopMenuMusic zeros volume so a stuck HTML5 element cannot stay audible", () => {
    playMenuMusic();
    stopMenuMusic();
    // * MockHowl.volume returns `this` when used as a setter in production code;
    // * re-read via the last volume() call args — production passes 0 as first arg.
    expect(menuTrack().isPlaying).toBe(false);
  });

  // * Run-6 regression: the 320ms deferred menu-hide (run-5 transition overlap) let a
  // * pending HTML5 play() promise resolve AFTER stopMenuMusic — the menu track
  // * restarted under the level playlist. The Howl-level onplay guard is the terminal
  // * backstop: playback that starts while intent flags say "silent" dies instantly.
  it("a late play() resolution after game entry is killed by the onplay guard", () => {
    playMenuMusic();
    playGameMusic();
    expect(menuTrack().isPlaying).toBe(false);

    menuTrack().emitLatePlay();

    expect(menuTrack().isPlaying).toBe(false);
    expect(gameTracks()[0].isPlaying).toBe(true);
  });

  it("duck release never fades the stopped menu track back up mid-game", () => {
    vi.useFakeTimers();
    try {
      playMenuMusic();
      playGameMusic();
      menuTrack().fadeCalls.length = 0;

      duckMusic(0.4, 50);
      vi.advanceTimersByTime(1000);

      // * Game track ducks and releases; the menu Howl must be untouched — a fade
      // * back to _musicVol on a "stopped" html5 element re-arms the bleed.
      expect(menuTrack().fadeCalls).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("menu playlist rotation", () => {
  beforeEach(() => {
    stopMenuMusic();
    loadMenuPlaylist(["menu-a.opus", "menu-b.opus"]);
  });

  it("plays the requested start index first", () => {
    playMenuMusic(1);
    const tracks = menuPlaylistHowls();
    expect(tracks).toHaveLength(2);
    expect(getMenuTrackCount()).toBe(2);
    expect(tracks[1].isPlaying).toBe(true);
    expect(tracks[0].isPlaying).toBe(false);
  });

  it("warms the next track and advances when one ends", () => {
    playMenuMusic(0);
    const tracks = menuPlaylistHowls();
    expect(tracks[0].isPlaying).toBe(true);
    expect(tracks[1].loadCalls).toBe(1);

    tracks[0].emitEnd();

    expect(tracks[1].isPlaying).toBe(true);
    expect(tracks[0].isPlaying).toBe(false);
  });

  it("wraps to the first track after the second ends", () => {
    playMenuMusic(0);
    const tracks = menuPlaylistHowls();

    tracks[0].emitEnd();
    tracks[1].emitEnd();

    expect(tracks[0].isPlaying).toBe(true);
  });

  it("does not advance after stopMenuMusic", () => {
    playMenuMusic(0);
    const tracks = menuPlaylistHowls();
    stopMenuMusic();

    tracks[0].emitEnd();

    expect(tracks.every((t) => !t.isPlaying)).toBe(true);
  });

  it("playGameMusic stops every menu track", () => {
    playMenuMusic(0);
    playGameMusic();

    expect(menuPlaylistHowls().every((t) => !t.isPlaying)).toBe(true);
    expect(gameTracks()[0].isPlaying).toBe(true);
  });

  it("a late play() on either menu track dies during game", () => {
    playMenuMusic(0);
    playGameMusic();

    for (const t of menuPlaylistHowls()) {
      t.emitLatePlay();
      expect(t.isPlaying).toBe(false);
    }
    expect(gameTracks()[0].isPlaying).toBe(true);
  });

  it("playMenuMusic does not retarget while a menu track is already playing", () => {
    playMenuMusic(0);
    const tracks = menuPlaylistHowls();
    playMenuMusic(1);
    expect(tracks[0].isPlaying).toBe(true);
    expect(tracks[1].isPlaying).toBe(false);
  });

  it("a late playMenuMusic(random) cannot desync the index and start a second song", () => {
    // * Track 0 starts; its warm load of track 1 is still in flight (real decode
    // * is async — the mock defers it until emitLoad).
    const tracks = menuPlaylistHowls();
    tracks[1].deferLoad = true;
    playMenuMusic(0);
    expect(tracks[0].isPlaying).toBe(true);
    expect(tracks[1].state()).toBe("loading");

    // * A later first-gesture / boot-splash hook re-requests with a different
    // * random index while track 0 is still audible. Must be a no-op that leaves
    // * the index pointing at the audible track.
    playMenuMusic(1);

    // * Track 1 finishes decoding; it must NOT start because track 0 owns the bus.
    tracks[1].emitLoad();
    expect(tracks[0].isPlaying).toBe(true);
    expect(tracks[1].isPlaying).toBe(false);
  });

  it("a second playMenuMusic(random) while the first track is still loading starts only one song", () => {
    // * MENU-MUSIC-2C: boot + initMenu both call playMenuMusic(random) before
    // * Howler reports playing(). The first play() is queued; a later startIdx
    // * must not retarget or queue the other track.
    const tracks = menuPlaylistHowls();
    tracks[0].deferLoad = true;
    tracks[0]._state = "unloaded";
    tracks[0].isPlaying = false;
    tracks[0]._queue.length = 0;

    playMenuMusic(0);
    expect(tracks[0].state()).toBe("loading");
    expect(tracks[0].isPlaying).toBe(false);
    expect(tracks[0]._queue.some((t) => t.event === "play")).toBe(true);
    const playsAfterFirst = tracks[0].playCalls;

    playMenuMusic(1);
    expect(getAudioDebugState().menuTrackIdx).toBe(0);
    expect(tracks[0].playCalls).toBe(playsAfterFirst);
    expect(tracks[1].isPlaying).toBe(false);

    tracks[0].emitLoad();
    expect(tracks[0].isPlaying).toBe(true);
    expect(tracks[1].isPlaying).toBe(false);
  });

  it("onplay stops a non-current menu Howl while the menu still owns the bus", () => {
    playMenuMusic(0);
    const tracks = menuPlaylistHowls();
    expect(tracks[0].isPlaying).toBe(true);

    tracks[1].emitLatePlay();

    expect(tracks[1].isPlaying).toBe(false);
    expect(tracks[0].isPlaying).toBe(true);
  });

  it("keeps startIdx when the DEV gate blocks playback (first-load original-song bug)", async () => {
    vi.resetModules();
    const am = await import("../../src/audioManager.js");
    MockHowl.instances.length = 0;
    am.initAudioManager(makeAudioContextStub());
    am.loadMenuPlaylist(["menu-a.opus", "menu-b.opus"]);
    am.playMenuMusic(1);
    const dbg = am.getAudioDebugState();
    expect(dbg.menuTrackIdx).toBe(1);
    expect(dbg.menuShouldPlay).toBe(true);
    const tracks = MockHowl.instances.filter((h) => h.opts.menuTrack);
    expect(tracks.every((t) => !t.isPlaying)).toBe(true);

    // * First gesture unlocks the gate and re-calls playMenuMusic with a new
    // * random. Must start the stored index, not retarget.
    window.dispatchEvent(new Event("pointerdown"));
    am.playMenuMusic(0);
    expect(am.getAudioDebugState().menuTrackIdx).toBe(1);
    expect(tracks[1].isPlaying).toBe(true);
    expect(tracks[0].isPlaying).toBe(false);
  });

  it("first-gesture playMenuMusic kicks the html5 node while autoplay play() is locked", () => {
    // * MENU-MUSIC-FIRST-1: boot play() is blocked by autoplay. Howler reports
    // * playing() during _playLock. The first click used to no-op, then the
    // * promise rejected with no retry.
    const tracks = menuPlaylistHowls();
    const el = tracks[0]._sounds[0]._node;
    const elPlay = vi.fn().mockResolvedValue(undefined);
    el.play = elPlay;

    tracks[0].blockPlayPromise = true;
    playMenuMusic(0);
    expect(tracks[0]._playLock).toBe(true);
    expect(tracks[0].isPlaying).toBe(true);
    const howlPlays = tracks[0].playCalls;

    playMenuMusic(1);

    expect(getAudioDebugState().menuTrackIdx).toBe(0);
    expect(elPlay).toHaveBeenCalled();
    expect(tracks[0].playCalls).toBe(howlPlays);
    expect(tracks[1].playCalls).toBe(0);
  });

  it("first-gesture playMenuMusic kicks the html5 node while a play is still queued", () => {
    const tracks = menuPlaylistHowls();
    tracks[0].deferLoad = true;
    tracks[0]._state = "unloaded";
    tracks[0]._queue.length = 0;
    const el = tracks[0]._sounds[0]._node;
    const elPlay = vi.fn().mockResolvedValue(undefined);
    el.play = elPlay;

    playMenuMusic(0);
    expect(tracks[0]._queue.some((t) => t.event === "play")).toBe(true);
    const howlPlays = tracks[0].playCalls;

    playMenuMusic(1);

    expect(getAudioDebugState().menuTrackIdx).toBe(0);
    expect(elPlay).toHaveBeenCalled();
    expect(tracks[0].playCalls).toBe(howlPlays);
    expect(tracks[1].isPlaying).toBe(false);
  });
});

// * Run-7 2e: host mid-round resume freezes from late announcer decode. Play-entry
// * must await pack load, not only kick load().
describe("prefetchSfxByPrefixAsync (announcer warm)", () => {
  beforeEach(() => {
    // * Unique keys each test so registry grows but filters stay precise.
  });

  it("sync load resolves loaded=total without waiting on the network", async () => {
    registerSfx("announcer_warm_a_01", ["a.opus"], { preload: false });
    registerSfx("announcer_warm_a_02", ["b.opus"], { preload: false });
    registerSfx("other_sfx", ["c.opus"], { preload: false });

    const result = await prefetchSfxByPrefixAsync("announcer_warm_a_");
    expect(result.total).toBe(2);
    expect(result.loaded).toBe(2);
    expect(result.timedOut).toBe(false);

    const warmed = MockHowl.instances.filter((h) =>
      (h.opts.src || []).some((s) => s === "a.opus" || s === "b.opus"),
    );
    expect(warmed.every((h) => h.state() === "loaded")).toBe(true);
    expect(warmed.every((h) => h.loadCalls >= 1)).toBe(true);
  });

  it("waits for deferred decode then resolves", async () => {
    registerSfx("announcer_warm_b_01", ["d.opus"], { preload: false });
    const howl = MockHowl.instances[MockHowl.instances.length - 1];
    howl.deferLoad = true;

    const pending = prefetchSfxByPrefixAsync("announcer_warm_b_");
    // * Kick has started; still loading until emitLoad.
    expect(howl.loadCalls).toBe(1);
    expect(howl.state()).toBe("loading");

    howl.emitLoad();
    const result = await pending;
    expect(result).toEqual({ loaded: 1, total: 1, timedOut: false });
    expect(howl.state()).toBe("loaded");
  });

  it("times out with partial loaded count when decode never finishes", async () => {
    vi.useFakeTimers();
    try {
      registerSfx("announcer_warm_c_01", ["e.opus"], { preload: false });
      const howl = MockHowl.instances[MockHowl.instances.length - 1];
      howl.deferLoad = true;

      const pending = prefetchSfxByPrefixAsync("announcer_warm_c_", { maxWaitMs: 50 });
      expect(howl.state()).toBe("loading");

      await vi.advanceTimersByTimeAsync(60);
      const result = await pending;
      expect(result.total).toBe(1);
      expect(result.loaded).toBe(0);
      expect(result.timedOut).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

// * Cap-54: first music/ambience/countdown decode at countdown start ~1.3s host LT.
// * Play-entry warm must materialize + await these before commitMenuHidden plays them.
describe("play-entry audio warm (music / ambience / countdown keys)", () => {
  it("materializeGamePlaylistIfPending builds tracks without playing", () => {
    // * beforeEach may already have materialized a default playlist — replace it.
    setGamePlaylist([["warm-track-0.opus"], ["warm-track-1.opus"]]);
    materializeGamePlaylistIfPending();
    expect(hasMaterializedGamePlaylist()).toBe(true);
    const tracks = MockHowl.instances.filter((h) =>
      (h.opts.src || []).some((s) => String(s).startsWith("warm-track-")),
    );
    expect(tracks.length).toBeGreaterThanOrEqual(2);
    expect(tracks.every((h) => h.playCalls === 0)).toBe(true);
  });

  it("prefetchGameMusicAsync loads track 0", async () => {
    setGamePlaylist([["warm-music-a.opus"]]);
    const result = await prefetchGameMusicAsync();
    expect(result.total).toBe(1);
    expect(result.loaded).toBe(1);
    expect(result.timedOut).toBe(false);
    const track = MockHowl.instances.find((h) =>
      (h.opts.src || []).includes("warm-music-a.opus"),
    );
    expect(track?.state()).toBe("loaded");
    expect(track?.playCalls ?? 0).toBe(0);
  });

  it("prefetchAmbienceAsync loads beds without playing", async () => {
    registerAmbience("warm_bed", "warm-bed.opus", 0.3);
    const result = await prefetchAmbienceAsync(["warm_bed", "missing_key"]);
    expect(result.total).toBe(1);
    expect(result.loaded).toBe(1);
    expect(result.timedOut).toBe(false);
    const bed = MockHowl.instances.find((h) =>
      (h.opts.src || []).includes("warm-bed.opus"),
    );
    expect(bed?.state()).toBe("loaded");
    expect(bed?.playCalls ?? 0).toBe(0);
  });

  it("prefetchSfxKeysAsync warms only the listed keys", async () => {
    registerSfx("countdown_warm_3", ["cw3.opus"], { preload: false });
    registerSfx("countdown_warm_skip", ["cws.opus"], { preload: false });
    const result = await prefetchSfxKeysAsync(["countdown_warm_3", "nope"]);
    expect(result).toEqual({ loaded: 1, total: 1, timedOut: false });
    const hit = MockHowl.instances.find((h) => (h.opts.src || []).includes("cw3.opus"));
    const skip = MockHowl.instances.find((h) => (h.opts.src || []).includes("cws.opus"));
    expect(hit?.loadCalls).toBeGreaterThanOrEqual(1);
    expect(skip?.loadCalls ?? 0).toBe(0);
  });

  it("fire-and-forget prefetch still kicks load without awaiting", () => {
    registerSfx("announcer_warm_d_01", ["f.opus"], { preload: false });
    const howl = MockHowl.instances[MockHowl.instances.length - 1];
    expect(howl.state()).toBe("unloaded");
    prefetchSfxByPrefix("announcer_warm_d_");
    expect(howl.loadCalls).toBe(1);
    expect(howl.state()).toBe("loaded");
  });
});

// * MENU-MUSIC-VOL-1 — the store's volume domain is 0..AUDIO_VOLUME_MAX (1.15) but Howler
// * only accepts 0..1, and it fails ASYMMETRICALLY: the volume() setter silently ignores
// * anything >1 (falls through to its getter branch, never throws), while the Howl
// * constructor does not validate at all. A >1 value therefore reaches `_volume`, and the
// * `node.volume = _volume` write every Sound performs on play — including at each loop
// * restart — throws IndexSizeError, stranding a fresh <audio> element at its DEFAULT 1.0.
// * That is full scale: menu music far LOUDER than the player set, unfixable afterwards
// * because the corrective setter refuses the poisoned value forever.
describe("volume clamp at the Howler boundary (MENU-MUSIC-VOL-1)", () => {
  const initial = audioStore.getState();
  const restore = { music: initial.musicVolume, sfx: initial.sfxVolume };

  afterEach(() => {
    audioStore.getState().setMusicVolume(restore.music);
    audioStore.getState().setSfxVolume(restore.sfx);
    setSfxPerVolume("cartCrash", 1);
  });

  it("the premise still holds: the store domain reaches above Howler's ceiling", () => {
    // * If this ever fails the clamp is merely redundant, not wrong — but the comments
    // * above it would be lying, so make that loud rather than silent.
    expect(AUDIO_VOLUME_MAX).toBeGreaterThan(1);
    audioStore.getState().setMusicVolume(AUDIO_VOLUME_MAX);
    expect(audioStore.getState().musicVolume).toBeGreaterThan(1);
  });

  it("never CONSTRUCTS a music Howl above 1, even at max slider", () => {
    audioStore.getState().setMusicVolume(AUDIO_VOLUME_MAX);
    MockHowl.instances.length = 0;
    loadMenuMusic("menu.opus");
    const menu = MockHowl.instances.find((h) => (h.opts.src || []).includes("menu.opus"));
    expect(menu).toBeDefined();
    expect(menu.opts.volume).toBeLessThanOrEqual(1);
    // * MENU-MUSIC-GAIN-1: slider is clamped to 1 first, then scaled by menuMusicGain.
    expect(menu.opts.volume).toBeCloseTo(Math.min(1, AUDIO_VOLUME_MAX) * CONFIG.audio.menuMusicGain, 6);
  });

  it("never WRITES a music volume above 1, even at max slider", () => {
    loadMenuMusic("menu.opus");
    const menu = MockHowl.instances.find((h) => (h.opts.src || []).includes("menu.opus"));
    menu.volumeCalls.length = 0;
    audioStore.getState().setMusicVolume(AUDIO_VOLUME_MAX);
    playMenuMusic();
    expect(menu.volumeCalls.length).toBeGreaterThan(0);
    for (const v of menu.volumeCalls) expect(v).toBeLessThanOrEqual(1);
  });

  it("passes legal values through untouched — the clamp is not a rescale", () => {
    // * Guards against "fixing" this by dividing by AUDIO_VOLUME_MAX, which decayed
    // * saved volume ~1/1.15 per page load the last time it was tried.
    loadMenuMusic("menu.opus");
    const menu = MockHowl.instances.find((h) => (h.opts.src || []).includes("menu.opus"));
    menu.volumeCalls.length = 0;
    audioStore.getState().setMusicVolume(0.5);
    expect(menu.volumeCalls).toContain(0.5 * CONFIG.audio.menuMusicGain);
  });

  it("never constructs an SFX Howl above 1, even at max slider", () => {
    audioStore.getState().setSfxVolume(AUDIO_VOLUME_MAX);
    registerSfx("clamp_probe", ["clamp-probe.opus"], { preload: false });
    const sfx = MockHowl.instances.find((h) =>
      (h.opts.src || []).includes("clamp-probe.opus"),
    );
    expect(sfx.opts.volume).toBeLessThanOrEqual(1);
  });

  it("clamps the sfxVol x perVol PRODUCT, not just the slider", () => {
    // * setSfxPerVolume accepts up to 5, so a legal slider value alone is not enough.
    registerSfx("cartCrash", ["crash.opus"], { preload: false });
    const sfx = MockHowl.instances.find((h) => (h.opts.src || []).includes("crash.opus"));
    sfx.volumeCalls.length = 0;
    audioStore.getState().setSfxVolume(0.9);
    setSfxPerVolume("cartCrash", 4);
    expect(sfx.volumeCalls.length).toBeGreaterThan(0);
    for (const v of sfx.volumeCalls) expect(v).toBeLessThanOrEqual(1);
  });
});

// * VOICE-BUS-1 — "The Store PA" voice takes (announcer_* keys) ride a third volume
// * category (VOICE) independent of SFX. Same clamp discipline as MENU-MUSIC-VOL-1:
// * the store domain reaches 1.15 but Howler's ceiling is 1.0, so the bus clamps
// * through howlerVol() and never divides by AUDIO_VOLUME_MAX.
describe("VOICE-BUS-1: announcer voice bus vs SFX bus", () => {
  const initial = audioStore.getState();
  const restore = {
    music: initial.musicVolume,
    sfx: initial.sfxVolume,
    voice: initial.voiceVolume,
  };

  afterEach(() => {
    audioStore.getState().setMusicVolume(restore.music);
    audioStore.getState().setSfxVolume(restore.sfx);
    audioStore.getState().setVoiceVolume(restore.voice);
    setSfxPerVolume("cartCrash", 1);
  });

  function findHowl(src) {
    return MockHowl.instances.find((h) => (h.opts.src || []).includes(src));
  }

  it("constructs announcer_* Howls at the VOICE category volume, not SFX", () => {
    audioStore.getState().setVoiceVolume(0.8);
    audioStore.getState().setSfxVolume(0.2);
    MockHowl.instances.length = 0;
    registerSfx("announcer_voice_bus_a", ["voice-a.opus"], { preload: false });
    registerSfx("plain_sfx_bus_a", ["plain-a.opus"], { preload: false });
    expect(findHowl("voice-a.opus").opts.volume).toBeCloseTo(0.8);
    expect(findHowl("plain-a.opus").opts.volume).toBeCloseTo(0.2);
  });

  it("voiceVolume moves only the announcer_* Howls and never writes above 1", () => {
    audioStore.getState().setSfxVolume(0.4);
    registerSfx("announcer_voice_bus_b", ["voice-b.opus"], { preload: false });
    registerSfx("plain_sfx_bus_b", ["plain-b.opus"], { preload: false });
    const voice = findHowl("voice-b.opus");
    const plain = findHowl("plain-b.opus");
    voice.volumeCalls.length = 0;
    plain.volumeCalls.length = 0;
    // * Store domain 1.15 must clamp to Howler's 1.0 ceiling on the VOICE bus too.
    audioStore.getState().setVoiceVolume(AUDIO_VOLUME_MAX);
    expect(voice.volumeCalls.at(-1)).toBeCloseTo(1);
    expect(voice.volumeCalls.at(-1)).toBeLessThanOrEqual(1);
    // * The re-apply loop visits plain SFX too, but at its own unchanged SFX level.
    expect(plain.volumeCalls.at(-1)).toBeCloseTo(0.4);
  });

  it("plain SFX is unaffected by voiceVolume changes", () => {
    audioStore.getState().setSfxVolume(0.9);
    audioStore.getState().setVoiceVolume(0.7);
    registerSfx("announcer_voice_bus_c", ["voice-c.opus"], { preload: false });
    registerSfx("plain_sfx_bus_c", ["plain-c.opus"], { preload: false });
    const voice = findHowl("voice-c.opus");
    const plain = findHowl("plain-c.opus");
    voice.volumeCalls.length = 0;
    plain.volumeCalls.length = 0;
    audioStore.getState().setVoiceVolume(0.1);
    expect(voice.volumeCalls.at(-1)).toBeCloseTo(0.1);
    expect(plain.volumeCalls.at(-1)).toBeCloseTo(0.9);
  });
});

// * SD-MUSIC-LPF-1 — Sudden Death low-passes the music. Music is html5-streamed
// * outside the graph, so the filter rides a shared BiquadFilter that each music
// * element joins via createMediaElementSource. The gate is decided once at
// * initAudioManager; Apple/WebKit platforms are excluded (that routing has gone
// * silent in several iOS releases).
// *
// * Music-silence regression (2026-08-08): Howler._unlockAudio closes a shared
// * THREE AudioContext when sampleRate !== 44100 and recreates one. Wrapping
// * music into the closed stash silences it permanently. init pins
// * _mobileUnloaded; wrap refuses closed contexts.
describe("SD-MUSIC-LPF-1: music low-pass bus", () => {
  it("opens music with speed, turning and combo without changing the playback clock or voice duck", () => {
    const state = audioStore.getState();
    const ctx = makeAudioContextStub();
    initAudioManager(ctx);
    const filter = ctx.filters[0];
    try {
      state.setSfxVolume(0);
      playGameMusic();
      const [track] = gameTracks();
      track.seek = vi.fn();
      const rate = vi.spyOn(track, "rate");
      duckMusic(.4, 800);
      updateWheelRoll(0, 0, 0);
      const idle = filter.frequency.value;
      updateWheelRoll(12, 0, 0);
      const moving = filter.frequency.value;
      updateWheelRoll(12, 56, 0);
      const turning = filter.frequency.value;
      updateWheelRoll(12, 56, 3);
      const combo = filter.frequency.value;
      expect(moving).toBeGreaterThan(idle);
      expect(turning).toBeGreaterThan(moving);
      expect(combo).toBeGreaterThan(turning);
      const ramps = filter.rampCalls;
      for (let i = 0; i < 60; i++) updateWheelRoll(12.01, 56, 3);
      expect(filter.rampCalls).toBe(ramps);
      expect(track.fadeCalls).toHaveLength(1);
      expect(track.playCalls).toBe(1);
      expect(track.seek).not.toHaveBeenCalled();
      expect(rate).not.toHaveBeenCalled();
      stopGameMusic();
      expect(filter.frequency.value).toBe(20000);
      rate.mockRestore();
    } finally {
      stopGameMusic();
      state.setSfxVolume(state.sfxVolume);
    }
  });

  it("yields to hit pulses, sudden death and finish cues, then clears on spectator entry", () => {
    vi.useFakeTimers();
    const ctx = makeAudioContextStub();
    initAudioManager(ctx);
    const filter = ctx.filters[0];
    try {
      registerFinishMusic("ten.opus");
      playGameMusic();
      updateWheelRoll(12, 0, 0);
      const drive = filter.frequency.value;
      pulseMusicLowPass(180);
      updateWheelRoll(20, 0, 0);
      expect(filter.frequency.value).toBe(280);
      vi.advanceTimersByTime(180);
      expect(filter.frequency.value).toBeGreaterThan(drive);
      expect(filter.frequency.value).toBeLessThan(20000);
      setMusicLowPass(true);
      updateWheelRoll(12, 0, 0);
      expect(filter.frequency.value).toBe(280);
      setMusicLowPass(false);
      expect(filter.frequency.value).toBe(drive);
      updateFinishMusic(10000);
      updateWheelRoll(12, 0, 0);
      expect(filter.frequency.value).toBe(20000);
      updateFinishMusic(0);
      updateWheelRoll(12, 0, 0);
      expect(filter.frequency.value).toBe(drive);
      updateWheelRoll(0, 0, null);
      expect(filter.frequency.value).toBe(20000);
    } finally {
      setMusicLowPass(false);
      stopGameMusic();
      vi.useRealTimers();
    }
  });

  it("wraps a later HTML track when load creates its audio element", () => {
    const ctx = makeAudioContextStub();
    initAudioManager(ctx);
    playGameMusic();
    const [first, next] = gameTracks();
    const connect = vi.fn();
    ctx.createMediaElementSource = vi.fn(() => ({ connect }));
    const element = document.createElement("audio");
    next._sounds = [];
    next.load = () => {
      next._sounds.push({ _node: element });
      next._state = "loaded";
    };
    first.emitEnd();
    expect(ctx.createMediaElementSource).toHaveBeenCalledWith(element);
    expect(connect).toHaveBeenCalledWith(ctx.filters[0]);
    expect(next.playCalls).toBe(1);
    stopGameMusic();
    playGameMusic();
    first.emitEnd();
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("initAudioManager wires the filter into Howler.masterGain and opens it", () => {
    const ctx = makeAudioContextStub();
    initAudioManager(ctx);

    const filter = ctx.filters[0];
    expect(filter).toBeDefined();
    expect(filter.type).toBe("lowpass");
    expect(filter.frequency.value).toBe(20000);
    expect(filter.connectedTo).toBe(MockHowler.masterGain);
  });

  it("keeps cinematic and menu audio running when Howler effects go idle", () => {
    MockHowler.autoSuspend = true;
    initAudioManager(makeAudioContextStub());
    expect(MockHowler.autoSuspend).toBe(false);
  });

  it("pins Howler._mobileUnloaded so unlock cannot close the shared THREE context", () => {
    MockHowler._mobileUnloaded = false;
    initAudioManager(makeAudioContextStub());
    expect(MockHowler._mobileUnloaded).toBe(true);
  });

  it("setMusicLowPass(true) glides the cutoff down and is idempotent", () => {
    const ctx = makeAudioContextStub();
    initAudioManager(ctx);
    const filter = ctx.filters[0];

    setMusicLowPass(true);
    expect(filter.frequency.lastRamp.value).toBe(280);
    const rampsAfterFirst = filter.rampCalls;

    setMusicLowPass(true);
    expect(filter.rampCalls).toBe(rampsAfterFirst);
  });

  it("setMusicLowPass(false) glides the cutoff back to full band", () => {
    const ctx = makeAudioContextStub();
    initAudioManager(ctx);
    const filter = ctx.filters[0];

    setMusicLowPass(true);
    setMusicLowPass(false);

    expect(filter.frequency.lastRamp.value).toBe(20000);
  });

  it("Apple/WebKit platforms never build the filter; setMusicLowPass is a no-op", () => {
    vi.stubGlobal("navigator", {
      vendor: "Apple Computer, Inc.",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
    });
    try {
      const ctx = makeAudioContextStub();
      initAudioManager(ctx);

      expect(ctx.filters).toHaveLength(0);
      expect(() => setMusicLowPass(true)).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
      // * Restore the supported flag for later tests in this file.
      initAudioManager(makeAudioContextStub());
    }
  });

  it("wrapMusicElements does not createMediaElementSource on a closed context", () => {
    const ctx = makeAudioContextStub();
    let mediaSourceCalls = 0;
    ctx.createMediaElementSource = () => {
      mediaSourceCalls += 1;
      return { connect: () => {} };
    };
    initAudioManager(ctx);
    try {
      // * Live wrap at init+load is allowed.
      loadMenuMusic("menu-live.opus");
      const liveCalls = mediaSourceCalls;
      expect(liveCalls).toBeGreaterThan(0);

      // * Simulate Howler.unload() closing the shared THREE context after LPF init.
      ctx.state = "closed";
      MockHowler.ctx = ctx;
      mediaSourceCalls = 0;

      // * ensureMusicLpGraph must disable the dead bus; wrap must not source again.
      expect(() => setMusicLowPass(true)).not.toThrow();
      loadMenuMusic("menu-closed.opus");
      expect(mediaSourceCalls).toBe(0);

      const dbg = getAudioDebugState();
      expect(dbg.howlerMobileUnloaded).toBe(true);
      expect(dbg.musicLpSupported).toBe(true);
      // * Bus cleared (null) once ensure sees only a closed ctx.
      expect(dbg.musicCtxState).toBe(null);
    } finally {
      initAudioManager(makeAudioContextStub());
    }
  });

  it("getAudioDebugState exposes LPF + mobile-unload pin fields", () => {
    initAudioManager(makeAudioContextStub());
    const dbg = getAudioDebugState();
    expect(dbg).toMatchObject({
      musicLpSupported: true,
      musicLpActive: false,
      musicCtxState: "running",
      howlerMobileUnloaded: true,
    });
    expect(typeof dbg.musicWrappedCount).toBe("number");
  });

  it("pulseMusicLowPass briefly dips cutoff and glides back open", () => {
    vi.useFakeTimers();
    try {
      const ctx = makeAudioContextStub();
      initAudioManager(ctx);
      setMusicLowPass(false);
      const filter = ctx.filters[0];
      const setTarget = vi.spyOn(filter.frequency, "setTargetAtTime");

      pulseMusicLowPass(180);
      expect(setTarget).toHaveBeenCalledTimes(1);
      expect(setTarget.mock.calls[0][0]).toBeLessThan(1000);

      vi.advanceTimersByTime(180);
      expect(setTarget).toHaveBeenCalledTimes(2);
      expect(setTarget.mock.calls[1][0]).toBe(20000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pulseMusicLowPass yields to Sudden Death sustained low-pass", () => {
    vi.useFakeTimers();
    try {
      const ctx = makeAudioContextStub();
      initAudioManager(ctx);
      setMusicLowPass(true);
      const filter = ctx.filters[0];
      const setTarget = vi.spyOn(filter.frequency, "setTargetAtTime");

      // Already in SD low-pass: pulse is a no-op.
      pulseMusicLowPass(180);
      vi.advanceTimersByTime(250);
      expect(setTarget).not.toHaveBeenCalled();

      // If SD activates mid-pulse, timer expiry must not reopen the filter.
      setMusicLowPass(false);
      setTarget.mockClear();
      pulseMusicLowPass(180);
      expect(setTarget).toHaveBeenCalledTimes(1);
      setMusicLowPass(true);
      const callsAfterSd = setTarget.mock.calls.length;
      vi.advanceTimersByTime(250);
      expect(setTarget).toHaveBeenCalledTimes(callsAfterSd);
    } finally {
      setMusicLowPass(false);
      vi.useRealTimers();
    }
  });

  it("clears wheel roll state when stopAllSfx or registerSfx resets cartRoll", () => {
    registerSfx("cartRoll", ["roll.opus"], { loop: true, pool: 1 });
    const howl = MockHowl.instances.at(-1);
    updateWheelRoll(8);
    expect(howl.playCalls).toBe(1);
    stopAllSfx("cartRoll");
    updateWheelRoll(8);
    expect(howl.playCalls).toBe(2);
    registerSfx("cartRoll", ["roll2.opus"], { loop: true, pool: 1 });
    const howl2 = MockHowl.instances.at(-1);
    updateWheelRoll(8);
    expect(howl2.playCalls).toBe(1);
    updateWheelRoll(0);
  });

  it("skips fading already-ended voices and does not queue cartReturn while loading", () => {
    registerSfx("cartReturn", ["cart-return.opus"], { preload: false });
    const pass = MockHowl.instances.at(-1);
    // Unloaded/loading ambient cartReturn must not queue into Howler.
    expect(playSfx("cartReturn")).toBeNull();
    expect(pass.playCalls).toBe(0);
    pass.load();
    const id = playSfx("cartReturn");
    expect(id).toBe(1);
    // Once ended naturally, fadeOutSfx must not schedule a fade on the recycled voice.
    pass.stop(id);
    const fadeSpy = vi.spyOn(pass, "fade");
    fadeOutSfx("cartReturn", id, 40);
    expect(fadeSpy).not.toHaveBeenCalled();
    fadeSpy.mockRestore();
  });
});
