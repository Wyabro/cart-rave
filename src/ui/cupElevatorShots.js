// Pure, reusable shot choreography, timing, camera, lighting, subtitle, and
// character-acting plan for the Match 4 Night Shift Freight Elevator scene.
// Never mutates progression/standings or hardcodes player paint/glasses.

export const ELEVATOR_DESTINATION = "rooftop";
export const ELEVATOR_TITLE_CARD = "NIGHT SHIFT";

export const ELEVATOR_DIALOGUE = Object.freeze({
  WAYNE_ELEV_001: Object.freeze({
    speaker: "WAYNE",
    text: "Nobody touch anything.",
  }),
  KAREN_ELEV_001: Object.freeze({
    speaker: "KAREN",
    text: "I'd like to speak to whoever authorized this transportation.",
  }),
  KEVIN_008: Object.freeze({
    speaker: "KEVIN",
    text: "We have completely different styles.",
  }),
  KEVIN_ELEV_002: Object.freeze({
    speaker: "KEVIN",
    text: "Stop doing that.",
  }),
  WAYNE_ELEV_002: Object.freeze({
    speaker: "WAYNE",
    text: "You didn't see that.",
  }),
});

/**
 * Resolve Kevin's live look from the player's current customization and
 * Kevin's imitation progress without hardcoding paint or glasses.
 * @param {number} imitationStep
 * @param {{ paintId?: string|null, colorHex?: number|string|null, glassesId?: string|null, patternId?: string|null, basketId?: string|null }} [playerLook]
 */
function resolveKevinLook(imitationStep, playerLook = {}) {
  const step = Math.max(0, Number.isFinite(imitationStep) ? Math.floor(imitationStep) : 0);
  const matchesPaint = step >= 1 && (playerLook.paintId != null || playerLook.colorHex != null);
  const matchesGlasses = step >= 3 && playerLook.glassesId != null;
  return {
    imitationStep: step,
    matchesPaint,
    matchesGlasses,
    paintId: matchesPaint ? (playerLook.paintId ?? null) : null,
    colorHex: matchesPaint ? (playerLook.colorHex ?? null) : null,
    glassesId: matchesGlasses ? (playerLook.glassesId ?? null) : null,
    basketId: step >= 4 ? playerLook.basketId ?? null : null,
    patternId: step >= 2 ? (playerLook.patternId ?? null) : null,
  };
}

/** @param {number} a @param {number} b @param {number} t */
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** @param {number} t */
function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Full 11-beat Night Shift freight elevator choreography.
 */
const FULL_BEATS = [
  {
    id: "enter",
    duration: 2.8,
    floorLabel: "B1",
    lineId: "",
    lineAt: 0,
    audioCue: "music_orchestral_build",
    cameraFrom: { pos: [0, 2.25, 2.47], target: [0, 0.68, -0.44], fov: 61 },
    cameraTo: { pos: [0, 2.25, 2.37], target: [0, 0.68, -0.44], fov: 60 },
    mood: "industrial_build",
  },
  {
    id: "wayne_warning",
    duration: 2.2,
    floorLabel: "01",
    lineId: "WAYNE_ELEV_001",
    lineAt: 0.2,
    audioCue: "sfx_elevator_hum",
    cameraFrom: { pos: [-1.58, 1.15, 1.82], target: [-1.42, 0.74, -0.6], fov: 40 },
    cameraTo: { pos: [-1.58, 1.15, 1.72], target: [-1.42, 0.74, -0.6], fov: 39 },
    mood: "tense",
  },
  {
    id: "karen_emergency",
    duration: 3.4,
    floorLabel: "02",
    lineId: "KAREN_ELEV_001",
    lineAt: 0.35,
    audioCue: "sfx_emergency_button_press",
    cameraFrom: { pos: [1.89, 1.48, 1.87], target: [1.6, 0.74, -1.34], fov: 39 },
    cameraTo: { pos: [1.89, 1.48, 1.77], target: [1.6, 0.74, -1.34], fov: 38 },
    mood: "alert",
  },
  {
    id: "kevin_style",
    duration: 3.1,
    floorLabel: "03",
    lineId: "KEVIN_008",
    lineAt: 0.45,
    audioCue: "sfx_cart_roll_beside",
    cameraFrom: { pos: [0.1, 1.22, 2.45], target: [0.24, 0.66, 0.26], fov: 49 },
    cameraTo: { pos: [0.1, 1.22, 2.35], target: [0.24, 0.66, 0.26], fov: 48 },
    mood: "rivalry",
  },
  {
    id: "glasses_sync",
    duration: 2.6,
    floorLabel: "04",
    lineId: "",
    lineAt: 0,
    audioCue: "sfx_glasses_adjust",
    cameraFrom: { pos: [0.15, 0.94, 2.43], target: [0.17, 0.66, 0.32], fov: 46 },
    cameraTo: { pos: [0.15, 0.94, 2.33], target: [0.17, 0.66, 0.32], fov: 45 },
    mood: "deadpan",
  },
  {
    id: "kevin_stop",
    duration: 2.1,
    floorLabel: "05",
    lineId: "KEVIN_ELEV_002",
    lineAt: 0.25,
    audioCue: "sfx_kevin_scoff",
    cameraFrom: { pos: [0.64, 0.91, 2.26], target: [0.76, 0.66, 0.46], fov: 38 },
    cameraTo: { pos: [0.64, 0.91, 2.16], target: [0.76, 0.66, 0.46], fov: 37 },
    mood: "deadpan",
  },
  {
    id: "elevator_jolt",
    duration: 1.8,
    floorLabel: "R",
    lineId: "",
    lineAt: 0,
    audioCue: "sfx_elevator_brake_jolt",
    cameraFrom: { pos: [0, 1.72, 2.45], target: [0, 0.71, -0.36], fov: 57 },
    cameraTo: { pos: [0, 1.72, 2.35], target: [0, 0.71, -0.36], fov: 56 },
    mood: "jolt",
  },
  {
    id: "derg_reveal",
    duration: 2.6,
    floorLabel: "R",
    lineId: "",
    lineAt: 0,
    silentBeat: true,
    audioCue: "sfx_doors_open_silence",
    cameraFrom: { pos: [0, 1.22, -0.98], target: [0, 0.65, -4.9], fov: 33 },
    cameraTo: { pos: [0, 1.22, -1.08], target: [0, 0.65, -4.9], fov: 32 },
    mood: "corridor_freeze",
  },
  {
    id: "derg_close",
    duration: 2.0,
    floorLabel: "R",
    lineId: "",
    lineAt: 0,
    audioCue: "sfx_doors_close_button",
    cameraFrom: { pos: [-0.54, 1.33, -0.95], target: [0.42, 0.65, -3.88], fov: 46 },
    cameraTo: { pos: [-0.54, 1.33, -1.05], target: [0.42, 0.65, -3.88], fov: 45 },
    mood: "corridor_close",
  },
  {
    id: "wayne_denial",
    duration: 2.3,
    floorLabel: "PH",
    lineId: "WAYNE_ELEV_002",
    lineAt: 0.3,
    audioCue: "sfx_elevator_resume",
    cameraFrom: { pos: [-1.48, 0.87, 1.49], target: [-1.35, 0.66, -0.63], fov: 36 },
    cameraTo: { pos: [-1.48, 0.87, 1.39], target: [-1.35, 0.66, -0.63], fov: 35 },
    mood: "denial",
  },
  {
    id: "rooftop_title",
    duration: 2.7,
    floorLabel: "PH",
    lineId: "",
    lineAt: 0,
    audioCue: "music_rooftop_lightning_drop",
    cameraFrom: { pos: [0.0, 2.6, 5.2], target: [0.0, 1.4, -2.0], fov: 50 },
    cameraTo: { pos: [0.0, 2.9, 4.4], target: [0.0, 1.5, -2.4], fov: 46 },
    mood: "rooftop_storm",
  },
];

const MOP = Object.freeze({ prop: "mop" });

/**
 * Build the Match 4 Night Shift freight elevator timeline.
 * @param {{
 *   imitationStep?: number,
 *   playerLook?: { paintId?: string|null, colorHex?: number|string|null, glassesId?: string|null, patternId?: string|null, basketId?: string|null },
 *   impactFlashesEnabled?: boolean,
 *   replay?: boolean,
 *   reducedMotion?: boolean,
 * }} [options]
 */
export function buildElevatorTimeline(options = {}) {
  const replay = Boolean(options.replay);
  const reducedMotion = Boolean(options.reducedMotion);
  const playerLook = {
    paintId: options.playerLook?.paintId ?? null,
    colorHex: options.playerLook?.colorHex ?? null,
    glassesId: options.playerLook?.glassesId ?? null,
    basketId: options.playerLook?.basketId ?? null,
    patternId: options.playerLook?.patternId ?? null,
  };
  const kevinLook = resolveKevinLook(options.imitationStep ?? 0, playerLook);

  const sourceBeats = replay
    ? FULL_BEATS.slice(-1)
    : FULL_BEATS;

  let cursor = 0;
  const beats = sourceBeats.map((b, index) => {
    const duration = replay ? 1.6 : b.duration;
    const startSec = cursor;
    const endSec = cursor + duration;
    cursor = endSec;
    const dialogue = b.lineId ? ELEVATOR_DIALOGUE[b.lineId] : null;
    return {
      ...b,
      index,
      duration,
      startSec,
      endSec,
      speaker: dialogue?.speaker ?? "",
      text: dialogue?.text ?? "",
      silentBeat: Boolean(b.silentBeat),
    };
  });

  return {
    flashes: !reducedMotion && options.impactFlashesEnabled !== false,
    sceneId: "night_shift_freight_elevator",
    destination: ELEVATOR_DESTINATION,
    skippable: true,
    replay,
    reducedMotion,
    duration: cursor,
    playerLook,
    kevinLook,
    beats,
  };
}

/**
 * Return structured audio cues for the elevator timeline.
 * @param {ReturnType<typeof buildElevatorTimeline>} [timeline]
 */
export function getElevatorAudioCues(timeline = buildElevatorTimeline()) {
  const cues = [];
  for (const beat of timeline.beats) {
    if (beat.audioCue) {
      cues.push({
        id: beat.audioCue,
        beatId: beat.id,
        atSec: beat.startSec,
        type: beat.audioCue.startsWith("music_") ? "music" : "sfx",
        silent: beat.silentBeat,
      });
    }
    if (beat.lineId) {
      cues.push({
        id: beat.lineId,
        beatId: beat.id,
        atSec: beat.startSec + beat.lineAt,
        type: "voice",
        speaker: beat.speaker,
        text: beat.text,
      });
    }
  }
  return cues;
}

/**
 * Create a reusable output container for zero-allocation sampling.
 */
function createSampleOut() {
  const makeActor = () => ({
    position: [0, 0, 0],
    yaw: 0,
    glassesAdjust: 0,
    expression: "neutral",
    suspensionY: 0,
    wheelSpin: 0,
    frozen: false,
    visible: true,
    look: null,
  });
  return {
    timeSec: 0,
    duration: 0,
    beatId: "",
    beatIndex: 0,
    beatProgress: 0,
    done: false,
    skippable: true,
    destination: ELEVATOR_DESTINATION,
    silentBeat: false,
    camera: { position: [0, 0, 0], target: [0, 0, 0], fov: 45 },
    lighting: { flicker: 1, lightning: 0, mood: "" },
    elevator: {
      doorOpen: 0,
      floorLabel: "B1",
      emergencyLit: false,
      closeButtonLit: false,
      cabShakeY: 0,
      lightning: 0,
      flicker: 1,
      reducedMotion: false,
    },
    subtitle: { speaker: "", text: "", lineId: "" },
    audioCue: "",
    actors: {
      player: makeActor(),
      wayne: makeActor(),
      karen: makeActor(),
      kevin: makeActor(),
      derg: makeActor(),
    },
    titleCard: { visible: false, text: "", subtext: "" },
  };
}

/**
 * Sample the elevator choreography at `timeSec`.
 * Pass an optional `out` object to avoid per-frame allocations.
 * @param {ReturnType<typeof buildElevatorTimeline>} timeline
 * @param {number} timeSec
 * @param {ReturnType<typeof createSampleOut>} [out]
 */
export function sampleElevatorState(timeline, timeSec, out = createSampleOut()) {
  const t = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);
  const clamped = Math.min(t, timeline.duration);
  const reduced = timeline.reducedMotion;

  let beat = timeline.beats[timeline.beats.length - 1];
  for (let i = 0; i < timeline.beats.length; i++) {
    if (clamped < timeline.beats[i].endSec || i === timeline.beats.length - 1) {
      beat = timeline.beats[i];
      break;
    }
  }

  const localSec = Math.max(0, clamped - beat.startSec);
  const progress = beat.duration > 0 ? Math.min(1, localSec / beat.duration) : 1;
  const eased = smoothstep(progress);

  out.timeSec = clamped;
  out.duration = timeline.duration;
  out.beatId = beat.id;
  out.beatIndex = beat.index;
  out.beatProgress = progress;
  out.done = t >= timeline.duration;
  out.skippable = timeline.skippable;
  out.destination = timeline.destination;
  out.silentBeat = beat.silentBeat;
  out.audioCue = beat.audioCue;

  // Camera interpolation (gentler deltas under reducedMotion)
  const camT = reduced ? eased * 0.25 : eased;
  out.camera.position[0] = lerp(beat.cameraFrom.pos[0], beat.cameraTo.pos[0], camT);
  out.camera.position[1] = lerp(beat.cameraFrom.pos[1], beat.cameraTo.pos[1], camT);
  out.camera.position[2] = lerp(beat.cameraFrom.pos[2], beat.cameraTo.pos[2], camT);
  out.camera.target[0] = lerp(beat.cameraFrom.target[0], beat.cameraTo.target[0], camT);
  out.camera.target[1] = lerp(beat.cameraFrom.target[1], beat.cameraTo.target[1], camT);
  out.camera.target[2] = lerp(beat.cameraFrom.target[2], beat.cameraTo.target[2], camT);
  out.camera.fov = lerp(beat.cameraFrom.fov, beat.cameraTo.fov, camT);

  // Subtitle
  const showLine = Boolean(beat.lineId) && localSec >= beat.lineAt;
  out.subtitle.speaker = showLine ? beat.speaker : "";
  out.subtitle.text = showLine ? beat.text : "";
  out.subtitle.lineId = showLine ? beat.lineId : "";

  // Elevator mechanics & lighting
  let doorOpen = 0;
  if (beat.id === "enter") doorOpen = 1 - smoothstep(Math.min(1, Math.max(0, (progress - .48) / .52)));
  else if (beat.id === "derg_reveal") doorOpen = smoothstep(Math.min(1, progress * 2.4));
  else if (beat.id === "derg_close") doorOpen = 1 - smoothstep(Math.max(0, (progress - 0.35) / 0.65));

  const emergencyLit =
    beat.id === "karen_emergency"
      ? progress >= 0.25
      : beat.id === "kevin_style" ||
        beat.id === "glasses_sync" ||
        beat.id === "kevin_stop" ||
        beat.id === "elevator_jolt" ||
        beat.id === "derg_reveal" ||
        beat.id === "derg_close" ||
        beat.id === "wayne_denial";

  const closeButtonLit = beat.id === "derg_close" && progress >= 0.2 && progress <= 0.65;

  let flicker = 1;
  let cabShakeY = 0;
  if (beat.id === "elevator_jolt" && !reduced) {
    if (timeline.flashes) flicker = 0.45 + 0.55 * Math.abs(Math.sin(localSec * 24));
    cabShakeY = Math.sin(localSec * 38) * Math.exp(-localSec * 2.5) * 0.14;
  }

  let lightning = 0;
  if (beat.id === "rooftop_title" && timeline.flashes) {
    // Double-bolt lightning peak on rooftop cut
    const bolt1 = Math.exp(-Math.pow((localSec - 0.25) / 0.11, 2));
    const bolt2 = 0.75 * Math.exp(-Math.pow((localSec - 0.58) / 0.09, 2));
    lightning = Math.min(1, bolt1 + bolt2);
  }

  out.lighting.flicker = flicker;
  out.lighting.lightning = lightning;
  out.lighting.mood = beat.mood;

  out.elevator.doorOpen = doorOpen;
  out.elevator.floorLabel = beat.floorLabel;
  out.elevator.emergencyLit = emergencyLit;
  out.elevator.closeButtonLit = closeButtonLit;
  out.elevator.cabShakeY = cabShakeY;
  out.elevator.lightning = lightning;
  out.elevator.flicker = flicker;
  out.elevator.reducedMotion = reduced;

  // Title card
  const showTitle = beat.id === "rooftop_title" && localSec >= 0.35;
  out.titleCard.visible = showTitle;
  out.titleCard.text = showTitle ? ELEVATOR_TITLE_CARD : "";
  out.titleCard.subtext = showTitle ? "MATCH 4  /  ROOFTOP" : "";

  // Character acting
  const frozen = beat.id === "derg_reveal";
  const joltBounce = beat.id === "elevator_jolt" && !reduced ? -Math.abs(Math.sin(localSec * 16)) * 0.12 : 0;

  // Player cart
  const p = out.actors.player;
  p.position[0] = -0.47;
  p.position[1] = 0;
  p.position[2] = beat.id === "enter" ? lerp(-2.4, 0.2, eased) : 0.2;
  p.yaw = beat.id === "glasses_sync" ? lerp(0, -0.58, smoothstep(Math.max(0, (progress - 0.45) / 0.55)))
    : beat.id === "kevin_stop" ? -0.58
    : 0;
  p.glassesAdjust = beat.id === "glasses_sync" && progress >= 0.08 && progress <= 0.38
    ? Math.sin(((progress - 0.08) / 0.3) * Math.PI)
    : 0;
  p.expression = frozen ? "shock" : beat.id === "elevator_jolt" ? "hit" : "smile";
  p.suspensionY = joltBounce;
  p.wheelSpin = beat.id === "enter" ? progress * 6 : 0;
  p.frozen = frozen;
  p.visible = beat.id !== "rooftop_title";
  p.look = timeline.playerLook;

  // Wayne cart
  const w = out.actors.wayne;
  w.position[0] = -1.35;
  w.position[1] = 0;
  w.position[2] = beat.id === "enter" ? lerp(-2.8, -0.75, eased) : -0.75;
  w.yaw = beat.id === "wayne_denial" ? 0.25 : 0.08;
  w.glassesAdjust = 0;
  w.expression = frozen ? "shock" : beat.id === "wayne_denial" ? "stern" : "neutral";
  w.suspensionY = joltBounce;
  w.wheelSpin = beat.id === "enter" ? progress * 5.5 : 0;
  w.frozen = frozen;
  w.visible = beat.id !== "rooftop_title";
  w.look = null;

  // Karen cart
  const ka = out.actors.karen;
  ka.position[0] = beat.id === "karen_emergency" ? lerp(1.25, 1.72, smoothstep(Math.min(1, progress * 2.2))) : 1.35;
  ka.position[1] = 0;
  ka.position[2] = beat.id === "enter" ? lerp(-2.6, -1.05, eased) : beat.id === "karen_emergency" ? -1.45 : -1.05;
  ka.yaw = beat.id === "karen_emergency" ? -0.45 : -0.12;
  ka.glassesAdjust = 0;
  ka.expression = frozen ? "shock" : beat.id === "karen_emergency" ? "charge" : "neutral";
  ka.suspensionY = joltBounce;
  ka.wheelSpin = beat.id === "enter" || beat.id === "karen_emergency" ? progress * 4.5 : 0;
  ka.frozen = frozen;
  ka.visible = beat.id !== "rooftop_title";
  ka.look = null;

  // Kevin cart
  const ke = out.actors.kevin;
  ke.position[0] = beat.id === "kevin_style" ? lerp(1.45, 0.79, eased)
    : beat.id === "enter" ? 1.45
    : 0.79;
  ke.position[1] = 0;
  ke.position[2] = beat.id === "enter" ? lerp(-3.0, 0.2, eased) : 0.2;
  ke.yaw = beat.id === "kevin_stop" ? 0.42 : 0.1;
  ke.glassesAdjust = beat.id === "glasses_sync" && progress >= 0.24 && progress <= 0.54
    ? Math.sin(((progress - 0.24) / 0.3) * Math.PI)
    : 0;
  ke.expression = frozen ? "shock" : beat.id === "kevin_stop" ? "annoyed" : "smug";
  ke.suspensionY = joltBounce;
  ke.wheelSpin = beat.id === "enter" || beat.id === "kevin_style" ? progress * 5 : 0;
  ke.frozen = frozen;
  ke.visible = beat.id !== "rooftop_title";
  ke.look = timeline.kevinLook;

  // Derg (corridor attendant with mop)
  const d = out.actors.derg;
  d.position[0] = beat.id === "derg_close" ? lerp(0, .82, smoothstep(Math.min(1, progress * 2))) : 0;
  d.position[1] = 0;
  d.position[2] = beat.id === "derg_close" ? lerp(-4.95, -3.55, smoothstep(Math.min(1, progress * 2))) : -4.95;
  d.yaw = 0;
  d.glassesAdjust = 0;
  d.expression = "blank";
  d.suspensionY = 0;
  d.wheelSpin = beat.id === "derg_close" ? progress * 3 : 0;
  d.frozen = frozen;
  d.visible = beat.id === "derg_reveal" || beat.id === "derg_close";
  d.look = MOP;

  return out;
}
