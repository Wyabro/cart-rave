// Reuse the running game context. Each cue starts on a shot boundary or its
// dialogue mark. Closing the scene fades this mix without stopping the game.
import { Howler } from "howler";
import { audioStore } from "../stores/audioStore.js";
import { publicUrl } from "../utils/publicUrl.js";

export async function prepareCupVoices(shots, signal) {
  const ctx = Howler.ctx;
  if (!ctx || ctx.state === "closed") return;
  const score = shots.some(shot => shot.tape != null)
    ? fetch(publicUrl("sounds/cup/orientation-score.opus"), { signal }).then(async response => {
      if (!response.ok) throw Error(String(response.status));
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (!signal.aborted) for (const shot of shots) if (shot.tape != null) shot.score = buffer;
    }).catch(error => {
      if (!signal.aborted) console.warn("[Shift Cups] Missing VHS score", error);
    }) : null;
  await Promise.all([score, ...shots.map(async shot => {
    if (!shot.line) return;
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
  })]);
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
    cue(id, offset = 0, shot = null) {
      if (ctx.state !== "running") return;
      if (shot?.score && shot.tape + offset < shot.score.duration) {
        const source = ctx.createBufferSource();
        source.buffer = shot.score;
        play(source, groups.music, ctx.currentTime, shot.tape + offset);
        source.stop(ctx.currentTime + shot.duration - offset);
      }
      const fx = (at, hz, duration, level, end = hz) => {
        if (at >= offset) note(hz, duration, level, at - offset, end);
      };
      if (id === "sunset") {
        fx(.46, 94, 2.6, .075, 213);
        fx(.72, 660, .92, .052);
        fx(1.12, 494, 1.32, .045);
      }
      if (id === "brochure") {
        if (!offset) [440,523,494,330].forEach((hz,i)=>note(hz,2.5,.032,i*.68,hz,true));
        // The air vent briefly sounds like surf as the horizon fills the frame.
        const wash = ctx.createBufferSource();
        wash.buffer = ctx.createBuffer(1, ctx.sampleRate*3, ctx.sampleRate);
        const samples = wash.buffer.getChannelData(0);
        let air = 0;
        for (let i = 0; i < samples.length; i++) {
          air = .92*air + .08*(Math.random()*2-1);
          samples[i] = air * .21 * Math.sin(Math.PI*i/samples.length)**2;
        }
        play(wash, groups.sfx, ctx.currentTime + Math.max(0,3-offset), Math.max(0,offset-3));
      }
      if (id === "doors") {
        fx(.49, 945, .28, .039, 370);
        fx(1, 184, 1.5, .083, 54);
        fx(2.39, 88, .18, .22, 33);
      }
      if (id === "cassette") {
        fx(.43, 290, .8, .059, 184);
        fx(1.22, 162, .15, .17, 36);
      }
      if (id === "orientation") fx(1.79, 1245, .61, .046);
      if (id === "transfer") {
        for (let i=0;i<6;i++) fx(.22+i, 935, .35, .051);
      }
      if (id === "family" || id === "portrait") {
        const at = id === "family" ? 5.2 : 1.1;
        fx(at, 820, .07, .086, 125);
        fx(at+.08, 182, .12, .095, 35);
        fx(at+.2, 1245, .61, .046);
      }
      if (id === "review" || id === "notice" || id === "thanks") {
        for (let row=0;row<(id === "review" ? 5 : 1);row++) {
          for (let j=0;j<9;j++) fx(row*1.45+j*.036, 480+j*31, .064, .038, 111);
        }
        if (id === "thanks") fx(.5, 180, .22, .18, 34);
      }
      if (id === "register") {
        fx(2.53, 184, .19, .18, 40);
        fx(2.7, 880, .53, .079);
        fx(2.88, 1318, .83, .061);
      }
      if (id === "confirmed" && !offset) {
        [392,494,587,784].forEach((hz,i)=>note(hz,1.5,.054,i*.17,hz,true));
        fx(2.45, 421, .36, .079, 74);
        fx(2.8, 144, .19, .14, 46);
      }
      if (id === "enter") note(68, 2.5, .12, 0, 49);
      if (id === "karen_emergency") note(760, .18, .06, .65);
      if (id === "elevator_jolt") note(146, .42, .24, 0, 30);
      if (id === "derg_close") note(520, .14, .04, .55);
      if (id === "rooftop_title") note(98, 1.5, .21, 0, 39);
      if (id === "dispatch") note(56, 1.85, .24, 0, 103);
      if (id === "arrival") {
        note(90, 1.2, .25, 0, 33);
        note(908, .14, .05, .1);
        note(908, .14, .05, .7);
      }
      if (id === "classified") {
        [440, 523.25, 493.88, 329.63].forEach((hz, i) => note(hz, .92, .04, i * .31, hz, true));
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
