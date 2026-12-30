// Reuse the running game context. Each cue starts on a shot boundary or its
// dialogue mark. Closing the scene fades this mix without stopping the game.
import { renderCupFoley } from "./cupFoley.js";
import { Howler } from "howler";
import { audioStore } from "../stores/audioStore.js";
import { publicUrl } from "../utils/publicUrl.js";

// Threat stems have speech-keyed ducking printed against the production shot clock.
const threatCut = id => id === "lockdown" || id === "codeBrown";

// A lift ride crosses from warm compressor resonance to exposed roof wind.
const NIGHT_SCORES={night:"sounds/cup/UB02-roof.opus",brown:"sounds/cup/UB02-pressure.opus"};

// Chapter 1 shot flags name scene-length effects beds. Travel and the opening
// use different flags, and an individual manager cut keeps its source marks.
const EFFECT_SCENES = ["expression", "principle", "award", "road", "refreshments", "dennis", "manager", "late"];

export async function prepareCupVoices(shots, signal) {
  const ctx = Howler.ctx;
  if (!ctx || ctx.state === "closed" || signal.aborted) return;
  // Chrome can report unhandled AbortErrors if a skip interrupts arrayBuffer().
  // Cancel pending requests, let active reads finish and release the scene now.
  const pending = new Set();
  let finish;
  const skipped = new Promise(resolve => { finish = resolve; });
  function cancel() {
    finish();
    for (const request of pending) request.abort();
  }
  signal.addEventListener("abort", cancel, { once: true });
  async function recording(path) {
    const request = new AbortController();
    pending.add(request);
    let response;
    try {
      response = await fetch(publicUrl(path), { signal: request.signal });
    } finally {
      pending.delete(request);
    }
    if (signal.aborted) return;
    if (!response.ok) throw Error(String(response.status));
    const bytes = await response.arrayBuffer();
    if (!signal.aborted) return ctx.decodeAudioData(bytes);
  }

  const patrol=shots[0]?.zeroTolerance;
  const threat = threatCut(shots[0]?.night) && shots[0].night;
  const night = threat ? "sounds/cup/" + threat + "-tension.opus" : NIGHT_SCORES[shots[0]?.music?.[0]];
  const lift=shots[0]?.timeline?.destination==="rooftop";
  const opening=shots[0]?.opening;
  const dock=!patrol && !shots[0]?.night && !lift && ["boarding","arrival"].includes(shots[0]?.id);
  const roof = patrol ? "zeroTolerance" : shots[0]?.night;
  const effects = roof ? "UB-" + roof : opening ? "orientation" : lift ? "lift" : EFFECT_SCENES.find(scene => shots[0]?.[scene]);
  const score = night || (lift ? "sounds/cup/PP-lift.opus" : patrol ? NIGHT_SCORES.night
    : shots[0]?.manager ? "sounds/cup/PP-cooling.opus" : effects || dock ? "sounds/cup/PP-room.opus" : null);
  async function stem(path, field, applies) {
    if (!path) return;
    try {
      const buffer = await recording(path);
      if (!signal.aborted) for (const shot of shots) if (applies(shot)) shot[field] = buffer;
    } catch (error) {
      if (!signal.aborted) console.warn("[Shift Cups] Missing " + path, error);
    }
  }
  // Keep the silence at the bite and the room change at the tape splice.
  const stems = [stem(score, "score", shot => opening ? shot.tape != null || shot.id==="confirmed"
    : shot.dennis ? shot.startSec<9 : true)];
  if (threat) {
    stems.push(stem("sounds/cup/" + threat + "-steel.opus", "foley", () => true));
    stems.push(stem("sounds/cup/roof-tail.opus", "roofTail", () => true));
  } else if (effects) stems.push(stem("sounds/cup/" + effects + "-effects.opus", "foley", () => true));
  if (opening) stems.push(stem("sounds/cup/orientation-hall.opus", "hall", shot => shot.id === "confirmed"));
  if (!threat && (effects || dock) && !opening) {
    const tail = lift || roof ? "UB-release" : "PP-release";
    stems.push(stem("sounds/cup/" + tail + ".opus", "roomTail", () => true));
  }
  if(dock){
    let mark=0;
    for(const shot of shots){
      shot.roomMark=mark;
      mark+=shot.duration;
    }
  }
  const voices = shots.map(async shot => {
    if (!shot.line) return;
    try {
      const buffer = await recording("sounds/cup/" + shot.line + ".opus");
      if (signal.aborted) return;
      shot.voice = buffer;
      // Longer deliveries hold the shot. Short takes keep the reaction beat.
      if (effects) shot.pictureDuration ??= shot.duration;
      shot.duration = Math.max(shot.duration, shot.at + buffer.duration + .27);
    } catch (error) {
      if (!signal.aborted) console.warn("[Shift Cups] Subtitles only", shot.line, error);
    }
  });
  try {
    await Promise.race([Promise.all([...stems, ...voices]), skipped]);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export function createCupSceneSound() {
  const ctx = Howler.ctx;
  if (!ctx || ctx.state === "closed") return null;
  const mix = ctx.createGain();
  mix.connect(Howler.masterGain ?? ctx.destination);
  const groups = { voice: ctx.createGain(), music: ctx.createGain(), sfx: ctx.createGain() };
  for (const group of Object.values(groups)) group.connect(mix);
  // A short scattering tail from the SFX bus only. Keep it inaudible during
  // the film and open it only on a natural exit into a ready playable arena.
  const tail = ctx.createDelay ? ctx.createGain() : null;
  const taps = [];
  if (tail) {
    tail.gain.value = 0;
    tail.connect(Howler.masterGain ?? ctx.destination);
    for (const seconds of [.091, .173, .291, .391]) {
      const tap = ctx.createDelay(.4);
      tap.delayTime.value = seconds;
      groups.sfx.connect(tap);
      tap.connect(tail);
      taps.push(tap);
    }
  }
  let exitTail, bridge;
  let stopped = false;
  let pendingCue = null;
  let pendingVoice = null;
  if (ctx.state === "suspended" && typeof document !== "undefined" && !document.hidden && typeof ctx.resume === "function") {
    try { void Promise.resolve(ctx.resume()).catch(() => {}); } catch { /* ignore */ }
  }
  function volumes({ isMuted, voiceVolume, musicVolume, sfxVolume }) {
    if (bridge) bridge.gain.setTargetAtTime(isMuted ? 0 : sfxVolume, ctx.currentTime, .008);
    if (stopped && tail && (isMuted || !sfxVolume)) tail.disconnect();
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
  function stopSource(source, at) {
    try { source.stop(at); } catch { /* A lost context can leave a source inactive. */ }
  }
  function note(hz, duration, level, delay = 0, endHz = hz) {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(endHz, start + duration);
    const envelope = ctx.createGain();
    envelope.connect(groups.sfx);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(level, start + Math.min(duration * .12, .006));
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    play(osc, envelope, start);
    stopSource(osc, start + duration + .01);
  }

  const api = {
    cue(id, offset = 0, shot = null) {
      pendingCue = null;
      pendingVoice = null;
      if (ctx.state !== "running") {
        exitTail = threatCut(shot?.night) ? shot.roofTail : shot?.roomTail;
        pendingCue = { id, offset, shot, atMs: performance.now() };
        return;
      }
      const picture = shot?.pictureDuration ?? shot?.duration;
      // The previous picture can hold for a longer take. Seek each cut from
      // its own mark, including a resume in the middle of a recorded effect.
      const mark = shot?.timeline?.replay ? 24.9 : shot?.startSec ?? shot?.roomMark;
      const segment = (buffer, bus, origin, delay = 0) => {
        const start = Math.max(offset, delay);
        const from = origin + start - delay;
        const length = Math.min(picture - start, (buffer?.duration ?? 0) - from);
        if (!buffer || !(length > 0) || !(from >= 0)) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const at = ctx.currentTime + start - offset;
        const edge = Math.min(.006, length / 2);
        const gain = ctx.createGain();
        gain.connect(bus);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(1, at + edge);
        gain.gain.setValueAtTime(1, at + length - edge);
        gain.gain.linearRampToValueAtTime(0, at + length);
        play(source, gain, at, from);
        stopSource(source, at + length);
      };
      const layers = renderCupFoley(shot, ctx.sampleRate);
      if (layers && offset < layers[0].length / ctx.sampleRate) {
        const detail = ctx.createBuffer(2, layers[0].length, ctx.sampleRate);
        for (let i = 0; i < 2; i++) detail.getChannelData(i).set(layers[i]);
        segment(detail, groups.sfx, 0);
      }
      if (shot?.foley) segment(shot.foley, groups.sfx, mark);
      if (threatCut(shot?.night)) {
        exitTail = shot.roofTail;
        segment(shot.score, groups.music, mark);
        return;
      }
      exitTail = shot?.roomTail;
      if (shot?.score) {
        // Duck against the decoded take, including a mid-word resume. Leave
        // the prop track clear of this automation and let quiet cuts breathe.
        const origin = shot.opening ? shot.tape ?? 27 : (shot.music?.[1] ?? 0) + mark;
        const bus=ctx.createGain();
        bus.connect(groups.music);
        const level = shot.quiet ? .18 : shot.dennis && id==="manager" ? .45 : 1;
        const now=ctx.currentTime;
        bus.gain.setValueAtTime(level,now);
        if(shot.voice){
          const start=now+shot.at-offset;
          const end=start+shot.voice.duration;
          if(end>now){
            bus.gain.setValueAtTime(level,Math.max(now,start-.12));
            bus.gain.linearRampToValueAtTime(.26*level,Math.max(now,start));
            bus.gain.setValueAtTime(.26*level,end);
            bus.gain.linearRampToValueAtTime(level,end+.24);
          }
        }
        segment(shot.score,bus,origin);
      }
      if (shot?.opening) {
        if (shot.hall) segment(shot.hall, groups.voice, 0, 1.65);
        if (id === "transfer") for (let i=0;i<6;i++) {
          if (.22+i >= offset) note(935,.25,.04,.22+i-offset);
        }
        if (id === "register") {
          if (offset <= 2.42) note(880,.53,.079,2.42-offset);
          if (offset <= 2.6) note(1318,.83,.061,2.6-offset);
        }
        return;
      }
      const tone = (at, hz, duration, level, end = hz) => {
        if (at >= offset) note(hz, duration, level*.52, at - offset, end);
      };
      // Preserve the store signals, but soften the electronic edge.
      // Use the old synthesized physical effects only when the track is unavailable.
      const fx = shot?.foley ? () => {} : tone;
      // Seed each transient separately for repeatable seeks and offline mixes.
      const scrape = (at, duration, level, damping) => {
        if (shot?.foley || offset >= at+duration) return;
        const source=ctx.createBufferSource();
        source.buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate);
        const data=source.buffer.getChannelData(0);
        let seed=97+Math.round(at*1000),sample=0;
        for(let i=0;i<data.length;i++){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          sample=damping*sample+(1-damping)*(seed/2147483648-1);
          data[i]=sample*level*Math.sin(Math.PI*i/data.length)**2;
        }
        play(source,groups.sfx,ctx.currentTime+Math.max(0,at-offset),Math.max(0,offset-at));
      };
      if(shot?.night){
        // Keep relays, alarms and electronic clues. Recorded props take over
        // the low thuds and motor noise when their track is available.
        for(const [kind,...sound] of shot.fx) {
          if(kind==="scrape") scrape(...sound);
          else if(sound[1] >= 200) tone(...sound);
          else fx(...sound);
        }
        return;
      }
      if(shot?.zeroTolerance){
        if(id==="checkpoint"){
          scrape(.12,2.4,.055,.94);
          fx(.18,84,2.5,.034,98);
        }
        if(id==="undercover"){
          tone(.05,1480,.055,.085,620);scrape(.04,.08,.09,.35);
          tone(1.22,1046,.52,.072);tone(1.28,1568,.44,.045);
          scrape(1.3,.86,.145,.88);
          fx(2.86,134,.18,.082,48);
        }
        if(id==="blocked"){
          fx(.05,126,.22,.11,44);scrape(.06,.34,.105,.82);
        }
        if(id==="compromised"){
          fx(.10,420,.09,.092,175);scrape(.12,.42,.11,.74);
          tone(.2,1520,.052,.08,660);
          scrape(1.59,1.65,.165,.89);
          for(const at of [1.92,2.24,2.58,2.94])fx(at,168,.075,.054,82);
        }
        if(id==="searchlight"){
          fx(.05,196,.15,.165,48);tone(.08,620,.34,.07,470);
          scrape(.18,1.55,.14,.91);
          fx(1.17,310,.46,.098,1180);
        }
        if(id==="sixteen"){
          tone(.04,1680,.06,.08,820);fx(.06,120,1.4,.036,122);
          scrape(2.8,1.05,.13,.89);
          fx(3,380,.56,.112,1640);
        }
        if(id==="lockdown"){
          scrape(.08,.48,.13,.84);fx(.10,185,.44,.072,94);
          fx(.62,138,.34,.24,34);scrape(.61,.16,.26,.42);
          for(const [i,at] of [.68,1.38,2.08].entries())tone(at,880,.14,.075-i*.012,740);
          tone(1.72,1480,.05,.075,620);scrape(1.71,.07,.085,.35);
        }
        return;
      }
      if(shot?.late){
        if(id==="trophy"){
          fx(.51,124,.19,.13,54);tone(.52,1246,.84,.064);tone(.69,852,.53,.034);
        }
        if(id==="missingPoster")fx(.04,61,2,.027,63);
        if(id==="assignment"){
          scrape(.04,.88,.13,.67);
          for(let i=0;i<12;i++)fx(.05+.07*i,301,.045,.042,189);
          tone(.93,760,.18,.062);
        }
        if(id==="overtimeClock"){
          fx(.98,730,.062,.062,260);fx(1.98,730,.062,.062,260);
          scrape(1.26,.66,.138,.91);
        }
        if(id==="minute"){fx(.83,756,.097,.123,211);fx(.89,174,.134,.093,78);}
        if(id==="caught"){fx(.15,394,.54,.071,783);scrape(.14,.56,.126,.84);fx(.68,156,.085,.13,72);}
        return;
      }
      if(shot?.manager){
        if(id==="refrigeration"){
          fx(.17,115,.28,.17,37);scrape(.42,1.79,.25,.89);
          fx(.8,49,1.94,.12,121);fx(2.79,168,.23,.12,35);
          for(const at of [2.93,3.4])tone(at,1024,.095,.039,949);
        }
        if(id==="inspection")fx(.13,134,.42,.053,81);
        if(id==="checklist"){
          scrape(.42,.39,.2,.62);scrape(.82,.26,.24,.56);fx(1.11,545,.077,.063,184);
        }
        if(id==="shutter"){
          scrape(0,.86,.27,.88);
          for(let i=0;i<8;i++)fx(.088*i,119,.132,.054,56);
          fx(.8,129,.34,.228,31);fx(1.08,358,.139,.066,103);
        }
        if(id==="closing"){
          fx(.14,157,.21,.097,49);
          for(const at of [.19,1.19,2.19])fx(at,718,.054,.045,271);
        }
        if(id==="manager"){scrape(.03,.69,.133,.89);fx(.73,97,.14,.085,61);}
        if(id==="banana"){
          for(const at of [.14,.39,.79,1.27])fx(at,128,.19,.076,57);
          fx(1.45,181,.31,.138,46);scrape(1.45,.17,.113,.72);
        }
        if(id==="classified"){
          scrape(.13,1.47,.137,.74);
          for(let i=0;i<19;i++)fx(.16+i*.076,298,.052,.027,206);
          tone(1.61,671,.16,.064,507);
          fx(4.07,178,.23,.129,39);fx(4.1,1207,.24,.071,1022);
          scrape(6.29,.94,.198,.63);fx(7.24,547,.094,.057,93);
          fx(7.49,87,1.32,.07,141);scrape(8.36,.65,.235,.89);
          fx(8.99,143,.23,.16,41);scrape(8.96,.21,.25,.42);
        }
        return;
      }
      if(shot?.dennis){
        if(id==="approach"){scrape(0,.71,.14,.86);fx(.05,108,.57,.061,58);}
        if(id==="manager"){fx(.29,132,.15,.077,44);scrape(4.08,.19,.106,.42);}
        if(id==="bite"){
          scrape(0,.36,.13,.58);
          for(const at of [1.065,1.91]){
            fx(at,272,.128,.076,106);scrape(at,.12,.12,.31);
            fx(at+.22,194,.09,.039,86);
          }
          fx(2.58,143,.101,.055,238);fx(2.68,222,.166,.06,74);
          scrape(3.6,.27,.115,.56);fx(3.8,126,.159,.085,52);
        }
        if(id==="vacancy"){fx(1.55,744,.31,.049,290);fx(1.93,382,.092,.045,191);}
        if(id==="frame"){scrape(.14,.58,.17,.92);scrape(.23,.57,.164,.54);fx(.77,130,.14,.066,58);}
        if(id==="snap"){
          scrape(.12,.53,.114,.78);
          for(const at of [.91,1.24])fx(at,629,.08,.042,373);
          fx(1.58,104,.83,.118,236);
          for(const at of [2.45,2.495,2.571]){
            scrape(at,.067,.52,.19);fx(at,373,.105,.22,54);
          }
          fx(2.45,96,.43,.26,37);
          fx(2.69,763,.17,.078,479);fx(2.86,642,.14,.06,453);
          scrape(3.5,.91,.19,.88);fx(3.58,196,.55,.069,437);
        }
        if(id==="tuesday"){
          fx(0,95,.67,.175,33);
        }
        return;
      }
      if (shot?.refreshments) {
        if(id==="policy"){
          tone(0,880,.41,.08);tone(.14,659,.39,.064);
          scrape(0,.86,.17,.89);fx(.81,118,.15,.08,42);
        }
        if(id==="service"){
          scrape(1,1.8,.18,.92);
          for(const at of [1.38,1.74,2.05,2.31,2.56]){
            fx(at,138,.085,.062,55);scrape(at,.09,.071,.52);
          }
        }
        if(id==="empty")fx(.035,432,.24,.052,256);
        if(id==="temptation"){
          tone(.4,704,.095,.053,864);
          tone(1.66,1046,.67,.062);tone(1.73,1568,.61,.035);
        }
        if(id==="blue"){
          scrape(.09,1.34,.11,.85);
          tone(.49,432,.41,.071,731);tone(.9,731,.51,.082,432);
        }
        return;
      }
      if (shot?.road) {
        const chirp=at=>{tone(at,988,.107,.13,1319);tone(at+.077,1568,.132,.077,1568);};
        if(id==="manifest"){
          scrape(0,1.12,.137,.87);
          for(let i=0;i<9;i++)fx(.12+i*.096,145,.068,.031,67);
          fx(1.01,89,.27,.119,41);
          for(const at of [2.55,2.71,2.85]){
            fx(at,587,.118,.044,316);scrape(at,.078,.088,.36);
          }
        }
        if(id==="boarding"){
          fx(.28,119,.43,.19,38);scrape(.3,.47,.166,.86);
          fx(.58,269,.54,.052,122);scrape(.62,2.88,.15,.85);
          for(const at of [1.04,1.95,2.6,3.12,3.46])fx(at,216,.065,.057,113);
        }
        if(id==="scan"){
          chirp(0);fx(.18,107,.125,.126,49);scrape(.18,.113,.151,.52);
          fx(.54,94,.126,.158,48);fx(.545,537,.218,.102,382);scrape(.57,.31,.086,.85);
        }
        if(id==="signed"){
          scrape(.08,.14,.18,.4);scrape(.21,.22,.21,.45);fx(.35,212,.114,.058,119);
          fx(1.02,208,.38,.035,326);scrape(2.3,.5,.09,.8);
        }
        if(id==="dispatch"){
          scrape(0,.69,.216,.86);
          fx(.66,153,.24,.21,42);
          // The latch catches, then the engine turns over.
          fx(.735,814,.1,.085,390);fx(.78,236,.158,.115,83);
          fx(.91,47,.58,.126,88);fx(1.01,94,.47,.047,176);
        }
        return;
      }
      if (shot?.award) {
        if(id==="attendance"){scrape(.18,1.46,.14,.96);fx(.32,770,.28,.036,510);}
        if(id==="polish"||id==="overtime"){
          const start=id==="polish"?0:1;
          if(!start)scrape(0,.91,.074,.74);
          else for(let i=1;i<4;i++)scrape(i*.92-start,.91,.074,.74);
          if(start)fx(2.64,482,.14,.044,858);
        }
        if(id==="recognition"){fx(.02,195,.13,.072,305);scrape(.44,1.08,.16,.89);}
        if(id==="portrait"){
          scrape(.64,1.13,.105,.96);
        }
        return;
      }
      if (shot?.principle) {
        if(id==="whitewalls"){scrape(0,1.44,.22,.91);fx(.54,114,.18,.13,40);}
        if(id==="retirement")scrape(.33,.47,.086,.55);
        if(id==="thisWeek")scrape(.12,.79,.105,.93);
        if(id==="unspecified"){
          scrape(1.31,.48,.085,.8);
          for(let i=0;i<5;i++)fx(1.34+i*.063,198+36*i,.073,.111,592-i*43);
        }
        if(id==="apology"){fx(.39,196,.094,.08,89);fx(.53,658,.29,.112,1473);}
        return;
      }
      if (shot?.expression) {
        if (shot.foley) return;
        // The refrigerator runs through the silent welcome. Resume at the same phase.
        const hum=ctx.createBufferSource();
        hum.buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
        const wave=hum.buffer.getChannelData(0);
        for(let i=0;i<wave.length;i++){
          const a=2*Math.PI*60*i/ctx.sampleRate;
          wave[i]=.019*Math.sin(a)+.006*Math.sin(2*a);
        }
        hum.loop=true;
        play(hum,groups.sfx,ctx.currentTime,offset%1);
        stopSource(hum, ctx.currentTime + Math.max(0, shot.duration - offset));
        const straw=at=>{
          scrape(at,.37,.052,.87);
          [212,458,286,383,155,518].forEach((hz,i)=>{
            fx(at+[0,.086,.13,.22,.26,.345][i],hz,.085,.145,hz*1.83);
          });
        };
        if(id==="argument")fx(0,136,.21,.07,59);
        if(id==="defense"){scrape(1.21,.76,.09,.87);fx(1.86,845,.12,.043,1100);}
        if(id==="welcome"){straw(1.61);fx(2.52,730,.28,.047,488);}
        if(id==="inspection"){scrape(.19,.36,.18,.41);fx(.54,232,.1,.08,88);}
        if(id==="parallel")fx(.36,495,.29,.028,329);
        if(id==="compare"){
          fx(.62,324,.16,.035,246);
          fx(1.05,324,.16,.035,246);
        }
        if(id==="coffee"){scrape(.06,.36,.17,.45);straw(.02);straw(1.58);}
        return;
      }
      if(shot?.timeline){
        if(id==="enter"){
          scrape(0,2.23,.131,.9);scrape(1.96,.82,.146,.88);fx(2.72,128,.21,.145,46);
        }
        if(id==="karen_emergency"){
          fx(.36,146,.135,.134,54);tone(.41,783,.134,.082);tone(.55,1047,.236,.063);
        }
        if(id==="kevin_style")scrape(.01,.78,.12,.83);
        if(id==="glasses_sync")for(const at of [.171,.731]){
          tone(at,1572,.092,.049,2016);tone(at+.185,706,.065,.062,422);
        }
        if(id==="elevator_jolt"){
          fx(0,146,.46,.24,30);scrape(.05,.54,.23,.83);fx(.39,221,.31,.089,72);
        }
        if(id==="derg_reveal")scrape(0,1.04,.12,.94);
        if(id==="derg_close"){
          fx(.42,545,.103,.081,302);scrape(.7,1.24,.16,.91);fx(1.91,116,.19,.141,56);
        }
        if(id==="wayne_denial")fx(.03,49,2.2,.043,80);
        if(id==="rooftop_title"){fx(.23,102,1.45,.25,32);scrape(.257,1.5,.36,.97);}
        return;
      }
      if (id === "dispatch" && offset < .05) note(56, 1.85, .24, 0, 103);
      if (id === "arrival") {
        if (offset < .05) note(90, 1.2, .25, 0, 33);
        if (offset <= .1) note(908, .14, .05, .1 - offset);
        if (offset <= .7) note(908, .14, .05, .7 - offset);
      }
    },
    voice(buffer, offset = 0) {
      pendingVoice = null;
      if (!buffer || offset >= buffer.duration) return;
      if (ctx.state !== "running") {
        pendingVoice = { buffer, offset, atMs: performance.now() };
        return;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      play(source, groups.voice, ctx.currentTime, offset);
    },
    stop(handoff = false) {
      if (stopped) return;
      stopped = true;
      pendingCue = null;
      pendingVoice = null;
      ctx.removeEventListener?.("statechange", onStateChange);
      const now = ctx.currentTime;
      const { isMuted, sfxVolume } = audioStore.getState();
      // Only a natural live transition carries the room tone into the arena.
      const carry = handoff && !isMuted && sfxVolume > 0 && ctx.state === "running";
      const decay = carry && !exitTail && tail;
      if (carry && exitTail) {
        const source = ctx.createBufferSource();
        source.buffer = exitTail;
        bridge = ctx.createGain();
        bridge.gain.value = sfxVolume;
        source.connect(bridge);
        bridge.connect(Howler.masterGain ?? ctx.destination);
        source.onended = () => {
          bridge.disconnect();
          unsubscribe();
        };
        source.start(now);
      }
      if (decay) {
        tail.gain.setValueAtTime(0, now);
        tail.gain.linearRampToValueAtTime(.115, now + .008);
        tail.gain.exponentialRampToValueAtTime(.0001, now + .4);
      } else if (!bridge) unsubscribe();
      mix.gain.setTargetAtTime(0, now, .014);
      for (const source of active) stopSource(source, now + .07);
      setTimeout(() => {
        if (decay) unsubscribe();
        mix.disconnect();
        tail?.disconnect();
        for (const tap of taps) tap.disconnect();
      }, decay ? 425 : 100);
    },
  };
  function onStateChange() {
    if (stopped || ctx.state !== "running") return;
    const nowMs = performance.now();
    const cue = pendingCue;
    const voice = pendingVoice;
    pendingCue = null;
    pendingVoice = null;
    if (cue) api.cue(cue.id, cue.offset + Math.max(0, (nowMs - cue.atMs) / 1000), cue.shot);
    if (voice) api.voice(voice.buffer, voice.offset + Math.max(0, (nowMs - voice.atMs) / 1000));
  }
  ctx.addEventListener?.("statechange", onStateChange);
  return api;
}
