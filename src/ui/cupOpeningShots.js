// Scene 1, layout marks only. Seconds are absolute, lineAt is beat-relative.
// Each set has its own origin. +Y is up. A cart at yaw zero faces -Z.
export const OPENING_LENGTH = 75;

// Cart at 0.79 scale, measured in the preview rig including its employee badge.
export const footprint = Object.freeze({
  width: 1.722, height: 1.989, front: -.979, back: 1.094,
  trackHalf: .733, frontAxle: -.568, rearAxle: .53, radius: .316,
});

function beat(id, startSec, duration, set, eye, target, lineId = null, tape = null) {
  return Object.freeze({ id, startSec, duration, set, eye: Object.freeze(eye),
    target: Object.freeze(target), lineId, lineAt: lineId ? 0 : null, tape });
}

export const openingTimeline = Object.freeze([
  beat("sunset",       0, 5, "entrance", [2.4,1.55,6.8], [-.62,1.41,-2]),
  beat("brochure",     5, 6, "entrance", [.45,2.24,1.63], [-.22,.02,.54]),
  beat("doors",       11, 2.5, "entrance", [1.82,2.25,6.62], [-.74,1.35,-.72]),
  beat("cassette",  13.5, 1.5, "staff", [-1.5,2.56,.33], [-1.5,2.17,-2.5]),
  beat("orientation", 15, 3, "tape", [0,2,8], [0,2,0], null, 0),
  beat("family",      18, 7, "tape", [0,2.55,10], [0,1.82,0], "VHS_001", 3),
  beat("transfer",    25, 6, "tape", [0,2.55,10], [0,1.82,0], "VHS_002", 10),
  beat("portrait",    31, 4, "tape", [0,1.25,6.9], [0,.99,.72], null, 16),
  beat("review",      35, 7, "staff", [-1.5,1.07,-.31], [-1.5,1.07,-2.48]),
  beat("notice",      42, 5, "staff", [-.19,1.9,.76], [-1.5,1.19,-2.48]),
  beat("alone",       47, 4, "staff", [-1.54,1.37,-2.19], [1.55,1,1]),
  beat("thanks",      51, 4, "staff", [-1.5,1.07,-.31], [-1.5,1.07,-2.48]),
  beat("offer",       55, 7, "tape", [0,2,7], [0,2,0], "VHS_003", 20),
  beat("choice",      62, 6, "staff", [5.54,2.72,4.54], [-.55,1.74,.45]),
  beat("register",    68, 4, "staff", [-2.48,1.17,5.2], [-.32,.87,1]),
  beat("confirmed",   72, 3, "staff", [-1.5,3.14,2.58], [-1.5,3.36,-2.55]),
]);

// Pass 01 uses discrete marks, with no in-between motion. Direct seeks must
// reconstruct the printout, the cart and the tape without playing earlier shots.
export function sampleState(timeline, t) {
  if (!Number.isFinite(t) || t < 0 || t > OPENING_LENGTH) throw RangeError("Opening time outside 0..75");
  const b = timeline.findLast(item => item.startSec <= t);
  const elapsed = t - b.startSec;
  const state = {
    beat: b, t, elapsed, eye: b.eye, target: b.target, fov: 38,
    tapeSec: b.tape == null ? null : b.tape + elapsed,
  };
  if (b.set === "tape") {
    const load = t < 25 ? [0,1.42,-.84] : t < 31 ? [.56,2.04,-.84] : null;
    return { ...state, load, forklift: t >= 25 && t < 31 };
  }
  if (b.set === "entrance") {
    const caught = t >= 4.5;
    const pulled = t >= 12;
    const position = [-1.45,0,pulled ? 4.7 : 1.2];
    const brochure = pulled ? [-.92,.596,4.44] : caught ? [-.22,.012,.632] : [2.6,.04,-2.8];
    const sun = [0,1.85,-10];
    const gaze = t >= 5 && t < 8.5 ? brochure : sun;
    const horizon = t >= 8.5 && t < 11;
    return { ...state, position, yaw: 0, brochure, sun, gaze,
      eye: horizon ? [-.22,1.49,.9] : b.eye, target: horizon ? sun : b.target,
      open: t >= 1 && t < 13, grip: t >= 11.35 && t < 13 };
  }
  const pressed = t >= 70.5;
  const button = [-.78,pressed ? -.006 : .09,1.733];
  const position = [pressed ? -.212 : 1.55,0,1];
  const receipt = [-1.5,1.02,-2.48];
  const screen = [-1.5,3.65,-2.53];
  const yaw = t < 68 ? .726 : Math.PI/2;
  const brochure = [position[0]+.53*Math.cos(yaw)-.26*Math.sin(yaw),.596,
    position[2]-.53*Math.sin(yaw)-.26*Math.cos(yaw)];
  const gaze = t >= 72 || t < 35 ? screen : t < 62 ? receipt : t < 64 ? screen
    : t < 66 ? brochure : t < 68 ? [-5.96,1.45,.86] : button;
  const reaction = t >= 53.6 && t < 55;
  return { ...state, position, button, brochure, gaze, receipt, screen,
    yaw, pressed,
    eye: reaction ? timeline.find(item => item.id === "alone").eye : b.eye,
    target: reaction ? [position[0],1,position[2]] : b.target,
    rows: t < 35 ? 0 : t < 42 ? Math.min(5,1+Math.floor((t-35)/1.45)) : t < 51 ? 6 : 7 };
}
