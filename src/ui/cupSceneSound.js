// Reuse the running game context. Each cue starts on a shot boundary or its
// dialogue mark. Closing the scene fades this mix without stopping the game.
// The score is a synthesized sketch until Wyatt's music replaces it. Cue times
// match the marks in cupStaging.js.
import { Howler } from "howler";
import { audioStore } from "../stores/audioStore.js";
import { publicUrl } from "../utils/publicUrl.js";

export async function prepareCupVoices(shots, signal) {
  const ctx = Howler.ctx;
  if (!ctx || ctx.state === "closed") return;
  await Promise.all(shots.map(async shot => {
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
  }));
}


const midi = n => 440 * 2 ** ((n - 69) / 12);
const indexed = notes => notes.map((n, i) => [n, i]);

/** Score and effects for each shot ID. k is the kit below, d the shot length. */
const CUES = {
  // Opening. Pizzicato in A minor, one small fanfare, and the attendant's whistle.
  dispatch(k, d) { k.engine(0, d + .3, 52, 78); k.pizz(.2, [57, 64, 60, 64, 57, 64, 59, 62], .26); },
  delivery(k, d) { k.motor(.35, 1.75); k.thud(2.1, .16); k.beep(.1); k.beep(.7); k.bass(0, [45, 45, 43, 40], .82); k.whistle(1.6); k.room(d, .012); },
  unbox(k) { k.strings(0, [57, 60, 64], 1.1, .03); k.rip(.38, .4, .06); k.thud(1.38, .5); k.puff(1.38, .5, .12); k.brass(1.45, [57, 64, 69], .9, .05); },
  film(k) { k.rip(.5, .75, .13); k.bell(1.34, 88, .06); k.bell(1.42, 95, .045); k.pizz(1.5, [69, 72, 76, 81], .14, .06); },
  squeak(k) { [.1, .48, .86, 1.14].forEach((at, i) => k.squeak(at, 1 - i * .12)); k.pizz(.2, [45, 0, 52, 0, 45], .24, .06); k.clank(2.08, .3); k.bell(2.5, 81, .05); },
  badge(k) { k.whoosh(.2, .3, .09); k.thud(.5, .22); k.clank(.51, .12); k.pizz(.85, [64, 60, 57], .18, .06); },
  push(k) { k.puff(.5, .3, .13); k.whoosh(.55, 1.4, .1); k.rolling(.6, 1.9); k.pizz(.6, [57, 60, 64, 69, 72, 76, 81], .15, .07); },
  orientation(k) { k.rolling(0, 1.3); k.puff(1.38, .6, .2); [72, 76, 79, 84].forEach((n, i) => k.bell(1.38 + i * .09, n, .07)); k.brass(1.4, [60, 64, 67], .32); k.brass(1.78, [65, 69, 72], .32); k.brass(2.16, [67, 71, 74, 79], 1.1); k.timp(1.4, 48); k.timp(2.16, 43); },
  objection(k) { k.pizz(.1, [57, 0, 56, 0, 55, 0, 54], .36, .045); k.bass(0, [45, 44, 43, 42], .72); },
  rival(k) { k.skid(.02, .38); k.brass(.42, [62, 69, 74], .22, .045); k.timp(.42, 50); k.crowd(1.2, 1.8, .05); k.pizz(2.1, [62, 61], .2, .05); },
  firstday(k) { k.pizz(0, [57, 64, 60, 64], .3); k.whistle(.55); k.brass(1.95, [57, 60, 64, 69], 1.2, .05); k.timp(1.95, 45); },

  // Trips. Each stop has its own room tone.
  rollcall(k, d) { k.hum(d); k.bass(0, [45, 52, 43, 50, 45, 52], .7); k.pizz(3.7, [57, 57], .16, .05); },
  astray(k, d) { k.hum(d); k.rolling(.05, 1.5); k.squeak(.5, .7); k.engine(1.35, 1.5, 88, 74); k.whistle(1.15); k.pizz(2.7, [57, 56], .22, .05); },
  recount(k, d) { k.hum(d); k.bass(0, [45, 0, 44], .5); k.squeak(1.95, .4); },
  bluelight(k, d) { k.hum(d); [.1, 1.15, 2.3].forEach((at, i) => { k.clank(at, .16); k.bell(at + .04, 76 + i * 3, .06); }); k.strings(0, [57, 60, 63, 66], d, .028); k.rolling(1.2, .6); k.rolling(2.35, .6); },
  claim(k, d) { k.hum(d); k.pizz(0, [57, 60, 64, 63, 60, 57], .3, .04); k.thud(1.05, .14); },
  chosen(k, d) { k.hum(d); k.clank(.75, .26); k.organ(.78, [60, 64, 67, 72], 1.2, .05); k.pizz(2.1, [63, 62], .24, .06); },
  boarding(k, d) { k.engine(0, d, 44, 44); k.thud(.72, .32); k.thud(.86, .2); k.rattle(.75, .4); },
  aisleseat(k, d) { k.engine(0, d, 44, 46); k.pizz(1.9, [57, 56, 55], .22, .05); },
  brake(k, d) { k.engine(0, .5, 50, 50); k.skid(.4, .55); k.thud(.72, .5); k.rattle(.72, .7); k.engine(1.4, d - 1.4, 40, 42); },
  arrival(k, d, { levelId, retry }) {
    if (levelId === "rooftop") {
      // The held elevator chord finally goes off.
      const hit = retry ? .1 : .55;
      k.thunder(hit, 2.6); k.timp(hit, 38, .5); k.brass(hit, [50, 57, 62, 65, 69], 1.1, .075);
      k.strings(hit, [62, 65, 69, 74, 77], d, .055); [0, .42, .84, 1.05, 1.26].forEach(at => k.timp(hit + .84 + at, at === 1.26 ? 38 : 45, .3));
      k.brass(hit + 1.26, [53, 60, 65, 69], .8, .065);
    } else if (levelId === "classicRecord") {
      for (let at = 0; at < d; at += .46) { k.timp(at, 33, .45); k.puff(at + .23, .06, .06); }
      k.bass(.23, [45, 45, 48, 43, 45, 45], .46); k.strings(0, [57, 64, 69, 72], d, .04); k.crowd(.2, d, .08);
    } else { k.hum(d); k.rolling(0, 1.8); k.brass(.1, [57, 64], .3, .045); k.brass(.55, [60, 67, 72], 1.2, .05); k.timp(.1, 45); k.timp(.55, 48); }
  },

  // The freight elevator. One long orchestral climb that nobody deserves.
  lift(k, d) { k.motor(0, 1.8, .05); k.rolling(0, 2.2); k.thud(2.8, .4); k.strings(0, [38, 50], d, .05); k.timp(1.4, 38, .2); k.timp(2.8, 38, .3); },
  rules(k, d) { k.cable(d); k.strings(0, [38, 50, 53], d, .045); },
  button(k, d) { k.cable(d); k.strings(0, [38, 50, 53, 57], d, .05); k.clank(.52, .3); [.54, .87, 1.2].forEach(at => k.buzz(at, .2)); },
  authorized(k, d) { k.cable(d); k.strings(0, [39, 51, 55, 58], d, .045); },
  styles(k, d) { k.cable(d); k.strings(0, [40, 52, 55, 61], d, .045); },
  adjust(k, d) { k.cable(d); k.strings(0, [41, 53, 57, 62], d, .055); k.bell(.44, 86, .035); k.bell(1.19, 86, .035); for (let i = 0; i < 4; i++) k.timp(2 + i * .5, 38, .14 + i * .05); },
  stopit(k, d) { k.cable(d); k.strings(0, [43, 55, 58, 64, 67], d, .06); for (let i = 0; i < 8; i++) k.timp(i * .25, 38, .12 + i * .025); },
  halt(k) { k.thud(.4, .6); k.rattle(.4, .8); k.skid(.38, .3); k.motor(.42, 1, .06, .4); },
  restricted(k, d) { k.bell(.05, 84, .1); k.bell(.32, 80, .1); k.motor(.1, .95, .05); k.hum(d); [.45, .9, 1.32].forEach(at => k.puff(at, .28, .045)); k.whistle(.5, 3); },
  closedoor(k, d) { k.hum(d); k.rolling(0, .8, .5); k.clank(1.3, .16); k.motor(1.4, .95, .06); k.thud(2.33, .3); },
  unseen(k, d) { k.cable(d); k.strings(.2, [45, 57, 61, 64, 67], d + .4, .055); for (let i = 0; i < 9; i++) k.timp(.6 + i * .2, 45, .05 + i * .035); },

  // Last qualifier.
  whisper(k, d) { k.hum(d); k.organ(0, [38, 50, 57], d, .035); k.rolling(0, 1.4, .4); },
  peel(k, d) { k.organ(0, [38, 50, 53], d, .045); k.rolling(.7, 1, .4); k.thud(2.1, .5); k.rattle(2.1, .5); k.brass(2.12, [50, 49], .9, .04); },
  retreat(k, d) { k.hum(d); k.squeak(1.3, .5); k.rolling(1.1, 2.4, .6); k.squeak(2.1, .5); k.pizz(2.9, [57, 56], .25, .05); },

  // Gary. D minor, played absolutely straight.
  gate(k, d) { k.motor(.3, 2.4, .1); k.rattle(.35, 2.2); k.organ(0, [38, 45, 50], d, .06); k.timp(1.7, 38, .4); k.timp(2.4, 38, .45); },
  tie(k, d) { k.organ(0, [38, 45, 50, 53], d, .05); k.rip(.55, .12, .06); k.clank(1, .1); k.bell(1.55, 86, .045); },
  manager(k, d) { k.timp(0, 38, .5); k.brass(0, [50, 57, 62, 65], .5, .07); k.strings(.1, [38, 50, 57, 62], d, .04); k.brass(3.7, [50, 58, 62], .7, .045); },
  standoff(k, d) { k.strings(0, [50, 51, 57], d, .05); for (let i = 0; i < 9; i++) k.timp(.15 + i * .25, 38, .1 + i * .04); k.clank(.62, .1); k.engine(1.2, 1.3, 50, 120); },
  rematch(k, d) { k.timp(0, 38, .5); k.brass(0, [50, 57, 62, 65], .6, .07); k.organ(.2, [38, 50], d, .04); k.timp(2.1, 38, .4); },
  blackout(k) { [.3, .7, 1.1].forEach(at => { k.clank(at, .35); k.thud(at, .3); }); k.motor(0, 1.3, .07, .3); },
  intercom(k, d) { k.bell(.02, 79, .08); k.bell(.24, 76, .08); k.puff(.2, 2.6, .07); k.organ(1.8, [26, 38, 45], d - 1.6, .06); k.motor(2.5, 2.1, .12, 2.2); k.clank(3.4, .3); k.clank(4.3, .4); k.thud(4.4, .4); },
  promotion(k) { k.timp(0, 38, .6); k.brass(0, [38, 50, 57, 62, 65], .9, .08); k.brass(1, [41, 53, 57, 60, 65], .4, .07); k.brass(1.4, [38, 50, 57, 62, 69], 1.6, .085); k.timp(1.4, 38, .6); k.engine(1.3, 1.5, 44, 110); },

  // Losses, then the closing shift.
  dismissal(k, d) { k.hum(d); k.thud(.02, .25); k.squeak(.5, .35); k.squeak(1.25, .28); k.squeak(2.2, .2); k.organ(.3, [50, 53, 57], d, .03); },
  report(k, d) { k.hum(d); k.rolling(.2, 2.8, .6); k.pizz(2.2, [57, 53, 50], .24, .055); },
  shutter(k) { k.motor(0, .75, .1); k.rattle(0, .7); k.thud(.75, .26); k.motor(2.9, .7, .1); k.thud(3.6, .5); k.rattle(3.6, .5); },
  chime(k, d) { k.hum(d); k.brass(0, [62, 65, 69], .5, .05); [79, 76, 72, 67].forEach((n, i) => k.bell(1.5 + i * .34, n, .1)); },
  lastcarts(k, d) { k.hum(d); k.rolling(.4, 3.3, .7); k.squeak(1.1, .4); k.squeak(2.5, .4); [1, 2.2, 3.4].forEach(at => k.clank(at, .22)); k.whistle(1.3, 3); k.organ(0, [38, 45], d, .03); },
  knot(k, d) { k.ticks(d); k.rip(.42, .35, .05); k.rip(1.62, .2, .06); k.cello(.9, [50, 49], .8); },
  clock(k, d) { k.ticks(d, .1); k.cello(.3, [45], d - .4); },
  overtime(k, d) { k.ticks(d, .035); k.cello(.1, [50, 53, 52, 49], 1.05); },
  lightsout(k) { k.cello(0, [50], 1.2); k.clank(1.25, .4); k.thud(1.25, .3); k.whistle(1.6, 3); },

  // Defeat, with full honours.
  banana(k) { k.rolling(0, 1.8, .5); k.thud(1.9, .22); k.bell(2, 62, .04); },
  organic(k, d) { k.hum(d); k.organ(1.9, [38, 50, 57], d - 1.6, .04); },
  requiem(k, d) { k.cello(0, [62, 60, 58, 57], .7); k.organ(0, [38, 50, 53, 57], d, .055); k.strings(.7, [53, 57, 62], d - .5, .045); k.puff(.55, .5, .05); },
  classified(k, d) { k.rip(.2, .3, .07); k.rolling(.4, 1.2, .5); k.strings(1.8, [57, 60, 63], d - 1.8, .045); k.pizz(1.8, [45, 51], .3, .09); },
  witness(k, d) { k.hum(d); k.whistle(.5, 2.4); k.rolling(1.1, .8, .4); k.pizz(2.7, [57, 56], .3, .06); k.strings(2.9, [45, 57, 60, 64], 1.2, .035); },

  // Identity Theft. A nature documentary about two pink carts.
  board(k, d) { k.crowd(0, d, .035); k.pizz(.1, [57, 60, 64, 62, 60, 59, 57], .3, .05); k.bell(.6, 81, .04); },
  mirror(k, d) { k.crowd(0, d, .02); k.pizz(0, [57, 0, 60, 0, 57, 0, 60, 0, 56], .4, .05); k.pizz(.2, [69, 0, 72, 0, 69, 0, 72, 0, 68], .4, .025); },
  copy(k, d) { k.crowd(0, d, .02); k.pizz(0, [57, 0, 60, 0, 64, 0, 63], .45, .05); k.pizz(.225, [57, 0, 60, 0, 64, 0, 63], .45, .035); },
  caught(k) { k.skid(.12, .18); k.strings(.3, [57, 60, 63, 66], 1.6, .045); },
  accuse(k, d) { k.strings(0, [45, 57, 60], d, .03); },
  gasp(k) { k.timp(.02, 45, .5); k.strings(.02, [57, 63, 69, 75], 1.2, .06); k.puff(.1, .4, .06); },
  theft(k, d) { k.strings(0, [45, 57, 60, 64], d, .035); k.timp(2, 45, .3); },
  shared(k, d) { k.crowd(0, d, .035); k.pizz(.5, [57, 60, 64, 69], .24, .06); k.pizz(1.7, [69, 57], .3, .06); },
};

/** @param {{levelId?:string, retry?:boolean}} [context] */
export function createCupSceneSound(context = {}) {
  const ctx = Howler.ctx;
  if (!ctx || ctx.state === "closed") return null;
  const mix = ctx.createGain();
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -9;
  limit.ratio.value = 8;
  mix.connect(limit).connect(Howler.masterGain ?? ctx.destination);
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

  // A warehouse, roughly. Decaying noise is plenty behind dialogue.
  const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const hissData = hiss.getChannelData(0);
  for (let i = 0; i < hissData.length; i++) hissData[i] = Math.random() * 2 - 1;
  const tail = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.7), ctx.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = tail.getChannelData(side);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.4;
  }
  // Music steps back while somebody speaks.
  const duck = ctx.createGain();
  duck.connect(groups.music);
  const buses = { music: duck, sfx: ctx.createGain() };
  buses.sfx.connect(groups.sfx);
  for (const [name, bus] of Object.entries(buses)) {
    const room = ctx.createConvolver(), wet = ctx.createGain();
    room.buffer = tail;
    wet.gain.value = name === "music" ? .5 : .3;
    bus.connect(room).connect(wet).connect(groups[name]);
  }

  const active = new Set();
  function play(source, output, at = ctx.currentTime, offset = 0) {
    source.connect(output);
    source.onended = () => active.delete(source);
    active.add(source);
    source.start(at, offset);
  }

  let zero = 0;
  function envelope(at, length, level, attack, bus) {
    const gain = ctx.createGain(), start = zero + at;
    const peak = start + Math.min(attack, length * .45);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(.0002, level), peak);
    gain.gain.exponentialRampToValueAtTime(.0001, start + length);
    gain.connect(buses[bus]);
    return gain;
  }
  // Holds its level, then lets go. For motors, room tone and long chords.
  function sustain(at, length, level, bus, edge = .25) {
    const gain = ctx.createGain(), start = zero + at, fade = Math.min(edge, length / 3);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + fade);
    gain.gain.setValueAtTime(level, start + length - fade);
    gain.gain.linearRampToValueAtTime(0, start + length);
    gain.connect(buses[bus]);
    return gain;
  }
  function filter(type, hz, q, out) {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    node.connect(out);
    return node;
  }
  function osc(type, hz, at, length, out, to = hz, detune = 0) {
    const node = ctx.createOscillator();
    node.type = type;
    node.detune.value = detune;
    node.frequency.setValueAtTime(hz, zero + at);
    if (to !== hz) node.frequency.exponentialRampToValueAtTime(to, zero + at + length);
    play(node, out, zero + at);
    node.stop(zero + at + length + .02);
    return node;
  }
  function noise(at, length, out) {
    const node = ctx.createBufferSource();
    node.buffer = hiss;
    node.loop = true;
    play(node, out, zero + at, Math.random());
    node.stop(zero + at + length + .02);
  }
  function hush(at, length, level, type, hz, q, to = hz, attack = .01) {
    const band = filter(type, hz, q, envelope(at, length, level, attack, "sfx"));
    if (to !== hz) band.frequency.exponentialRampToValueAtTime(to, zero + at + length);
    noise(at, length, band);
  }
  // Chords ring past their shot, so the next one rises underneath.
  function chord(notes, at, shot, level, type, cut, bus, edge) {
    const length = shot + edge * .8;
    const out = filter("lowpass", cut, .4, sustain(at, length, level, bus, edge));
    for (const n of notes) for (const detune of [-7, 6]) osc(type, midi(n), at, length, out, midi(n), detune);
  }

  const kit = {
    pizz(at, notes, gap, level = .07) {
      for (const [n, i] of indexed(notes)) {
        if (!n) continue;
        const out = envelope(at + i * gap, .42, level, .004, "music");
        osc("triangle", midi(n), at + i * gap, .42, out);
        osc("sine", midi(n + 12), at + i * gap, .14, envelope(at + i * gap, .14, level * .5, .003, "music"));
      }
    },
    bass(at, notes, gap) {
      for (const [n, i] of indexed(notes)) if (n) osc("triangle", midi(n), at + i * gap, gap * .85, filter("lowpass", 420, .5, envelope(at + i * gap, gap * .85, .11, .012, "music")));
    },
    strings: (at, notes, length, level) => chord(notes, at, length, level, "sawtooth", 1500, "music", .45),
    organ: (at, notes, length, level) => { chord(notes, at, length, level, "sine", 4000, "music", .12); chord(notes.map(n => n + 12), at, length, level * .5, "triangle", 2200, "music", .12); },
    brass(at, notes, length, level = .06) {
      const out = filter("lowpass", 480, .9, envelope(at, length + .25, level, .045, "music"));
      out.frequency.setValueAtTime(480, zero + at);
      out.frequency.exponentialRampToValueAtTime(2100, zero + at + .09);
      out.frequency.exponentialRampToValueAtTime(700, zero + at + length);
      for (const n of notes) for (const detune of [-5, 5]) osc("sawtooth", midi(n), at, length + .25, out, midi(n), detune);
    },
    cello(at, notes, gap) {
      for (const [n, i] of indexed(notes)) {
        const start = at + i * gap * .96, out = filter("lowpass", 900, .8, sustain(start, gap, .07, "music", .14));
        const bow = osc("sawtooth", midi(n), start, gap, out);
        const wobble = ctx.createGain();
        wobble.gain.value = midi(n) * .007;
        osc("sine", 5.2, start, gap, wobble);
        wobble.connect(bow.frequency);
      }
    },
    // A4, C5, B4, E4. The attendant is somewhere in the building.
    whistle(at, far = 1.6) {
      for (const [n, i] of indexed([81, 84, 83, 76])) {
        const start = at + i * .3, out = sustain(start, i === 3 ? .62 : .3, .05 / far, "music", .05);
        osc("sine", midi(n) * .985, start, i === 3 ? .62 : .3, out, midi(n));
      }
    },
    timp(at, n, level = .3) { osc("sine", midi(n) * 1.5, at, .75, envelope(at, .75, level, .004, "music"), midi(n)); },
    bell(at, n, level) { for (const [ratio, amount] of [[1, 1], [2.76, .3], [5.4, .12]]) osc("sine", midi(n) * ratio, at, 1.1 / ratio ** .4, envelope(at, 1.1 / ratio ** .4, level * amount, .003, "sfx")); },
    beep(at) { osc("square", 908, at, .2, filter("lowpass", 1600, .5, sustain(at, .2, .022, "sfx", .01))); },
    buzz(at, length) { osc("sawtooth", 311, at, length, filter("lowpass", 1500, 1, sustain(at, length, .045, "sfx", .01))); },
    thud(at, level) { osc("sine", 118, at, .32, envelope(at, .32, level, .003, "sfx"), 38); hush(at, .12, level * .4, "lowpass", 900, .5, 180, .002); },
    clank(at, level) { for (const hz of [523, 1187, 1873, 2741]) osc("triangle", hz, at, .26, envelope(at, .26, level * 180 / hz, .002, "sfx"), hz * .985); hush(at, .03, level * .5, "highpass", 2600, .5, 2600, .001); },
    puff(at, length, level) { hush(at, length, level, "bandpass", 1700, .5, 520, length * .12); },
    whoosh(at, length, level) { hush(at, length, level, "bandpass", 340, 1.2, 1500, length * .5); },
    rip(at, length, level) { for (let i = 0, t = 0; t < length; i++, t += .028) hush(at + t, .05, level * (.6 + .4 * Math.sin(i * 7)), "bandpass", 2100 + t / length * 2300, 1.1, 2100 + t / length * 2300, .004); },
    squeak(at, level) { const out = filter("bandpass", 1900, 5, envelope(at, .17, .11 * level, .03, "sfx")); osc("sawtooth", 1240, at, .17, out, 1980); },
    skid(at, length) { const out = filter("bandpass", 2300, 4, envelope(at, length, .1, .02, "sfx")); osc("sawtooth", 1480, at, length, out, 890); hush(at, length, .09, "bandpass", 2600, 2, 1500, .02); },
    rolling(at, length, level = 1) { noise(at, length, filter("bandpass", 260, .9, sustain(at, length, .075 * level, "sfx", .3))); },
    rattle(at, length) { for (let t = 0; t < length; t += .07) kit.clank(at + t + Math.random() * .03, .05 * (1 - t / length)); },
    engine(at, length, hz, to) { const out = filter("lowpass", 260, .8, sustain(at, length, .11, "sfx", .3)); osc("sawtooth", hz, at, length, out, to); osc("square", hz / 2, at, length, out, to / 2, 9); },
    motor(at, length, level = .07, to = 1.25) { const out = filter("lowpass", 900, .8, sustain(at, length, level, "sfx", .12)); osc("sawtooth", 92, at, length, out, 92 * to); osc("sawtooth", 139, at, length, out, 139 * to); },
    crowd(at, length, level) { noise(at, length, filter("bandpass", 720, .7, sustain(at, length, level, "sfx", .5))); },
    room(length, level) { noise(0, length, filter("lowpass", 420, .3, sustain(0, length + .2, level, "sfx"))); },
    hum(length) { const out = sustain(0, length + .2, .011, "sfx"); osc("sine", 120, 0, length + .2, out); osc("triangle", 240, 0, length + .2, out); kit.room(length, .014); },
    cable(length) { const out = filter("lowpass", 240, .7, sustain(0, length + .2, .06, "sfx")); osc("sawtooth", 57, 0, length + .2, out); osc("sawtooth", 58.3, 0, length + .2, out); kit.room(length, .02); },
    ticks(length, level = .06) { for (let t = .1; t < length; t += .5) hush(t, .035, level, "bandpass", t % 1 < .5 ? 2900 : 2300, 5, 2300, .001); },
    thunder(at, length) { hush(at, .16, .4, "highpass", 1100, .3, 1100, .002); hush(at, length, .6, "lowpass", 900, .4, 70, .02); osc("sine", 62, at, 1.4, envelope(at, 1.4, .4, .02, "sfx"), 29); },
  };

  return {
    cue(id, length, at = ctx.currentTime) {
      if (ctx.state !== "running") return;
      zero = at;
      CUES[id]?.(kit, length, context);
    },
    voice(buffer, offset = 0, at = ctx.currentTime) {
      if (!buffer || offset >= buffer.duration || ctx.state !== "running") return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      play(source, groups.voice, at, offset);
      duck.gain.setTargetAtTime(.42, at, .06);
      duck.gain.setTargetAtTime(1, at + buffer.duration - offset, .16);
    },
    stop() {
      unsubscribe();
      mix.gain.setTargetAtTime(0, ctx.currentTime, .014);
      for (const source of active) source.stop(ctx.currentTime + .07);
      setTimeout(() => limit.disconnect(), 100);
    },
  };
}
