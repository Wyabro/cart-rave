// Reuse the running game context. Each cue starts on a shot boundary or its
// dialogue mark. Closing the scene fades this mix without stopping the game.
import { Howler } from "howler";
import { audioStore } from "../stores/audioStore.js";
import { publicUrl } from "../utils/publicUrl.js";

export async function prepareCupVoices(shots, signal) {
  const ctx = Howler.ctx;
  if (!ctx || ctx.state === "closed") return;
  await Promise.all(shots.map(async shot => {
    if (!shot.line || shot.line.includes("_ELEV_")) return;
    try {
      const response = await fetch(publicUrl("sounds/cup/" + shot.line + ".opus"), { signal });
      if (!response.ok) throw new Error("Voice " + response.status);
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (signal.aborted) return;
      shot.voice = buffer;
      // Longer deliveries hold the shot. Short takes keep the reaction beat.
      shot.duration = Math.max(shot.duration, shot.at + buffer.duration + .27);
    } catch (error) {
      if (!signal.aborted) console.warn("[Shift Cups] Subtitles only", shot.line, error);
    }
  }));
}

export function createCupSceneSound() {
  const ctx = Howler.ctx;
  if (!ctx || ctx.state === "closed") return null;
  const mix = ctx.createGain();
  mix.connect(Howler.masterGain ?? ctx.destination);
  const groups = { voice: ctx.createGain(), music: ctx.createGain(), sfx: ctx.createGain() };
  for (const group of Object.values(groups)) group.connect(mix);
  function volumes({ isMuted, voiceVolume, musicVolume, sfxVolume }) {
    for (const [bus, level] of [[groups.voice, voiceVolume], [groups.sfx, sfxVolume], [groups.music, musicVolume]]) {
      bus.gain.setTargetAtTime(isMuted ? 0 : level, ctx.currentTime, .008);
    }
  }
  for (const group of Object.values(groups)) group.gain.value = 0;
  volumes(audioStore.getState());
  const unsubscribe = audioStore.subscribe(volumes);

  const active = new Set();
  function play(source, output, at = ctx.currentTime, offset = 0) {
    source.connect(output);
    source.onended = () => active.delete(source);
    active.add(source);
    source.start(at, offset);
  }
  function note(hz, duration, level, delay = 0, endHz = hz, music = false) {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = music ? "triangle" : "sine";
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(endHz, start + duration);
    const envelope = ctx.createGain();
    envelope.connect(music ? groups.music : groups.sfx);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(level, start + Math.min(duration * .12, music ? .12 : .006));
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    play(osc, envelope, start);
    osc.stop(start + duration + .01);
  }

  return {
    cue(id) {
      if (ctx.state !== "running") return;
      if (id === "enter") note(68, 2.5, .12, 0, 49);
      if (id === "karen_emergency") note(760, .18, .06, .65);
      if (id === "elevator_jolt") note(146, .42, .24, 0, 30);
      if (id === "derg_close") note(520, .14, .04, .55);
      if (id === "rooftop_title") note(98, 1.5, .21, 0, 39);
      if (id === "dispatch") note(56, 1.85, .24, 0, 103);
      if (id === "delivery" || id === "arrival") {
        note(90, 1.2, .25, 0, 33);
        note(908, .14, .05, .1);
        note(908, .14, .05, .7);
      }
      if (id === "assembly" || id === "classified") {
        [440, 523.25, 493.88, 329.63].forEach((hz, i) => note(hz, .92, .04, i * .31, hz, true));
      }
      if (id === "repair") {
        note(680, .24, .07, .08, 1260);
        note(1210, .35, .11, 1.03);
        note(2332, .37, .045, 1.03);
      }
      if (id === "badge") {
        note(330, .18, .095, .68, 77);
        note(1047, .42, .06, .74);
      }
      if (id === "orientation") {
        [523, 659, 784, 1046].forEach((hz, i) => note(hz, .8, .055, 1.12 + i * .11));
      }
      if (id === "inspection" || id === "organic" || id === "refrigeration") {
        const emergency = id === "refrigeration";
        if (emergency) note(38, 1.6, .22, 0, 230);
        [73.42, 110, 146.83, 174.61, 220, 293.66].forEach((hz, i) =>
          note(hz, emergency ? 4.5 : 2.35, .043, i * .054 + (id === "organic" ? 1.65 : 0), hz, true));
      }
      if (id === "banana") note(130, .25, .16, 1.88, 45);
    },
    voice(buffer, offset = 0) {
      if (!buffer || offset >= buffer.duration || ctx.state !== "running") return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      play(source, groups.voice, ctx.currentTime, offset);
    },
    stop() {
      unsubscribe();
      mix.gain.setTargetAtTime(0, ctx.currentTime, .014);
      for (const source of active) source.stop(ctx.currentTime + .07);
      setTimeout(() => mix.disconnect(), 100);
    },
  };
}
