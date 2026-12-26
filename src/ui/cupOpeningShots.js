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
  beat("choice",      62, 6, "staff", [-.42,1.94,-1.04], [1.04,1.34,.42]),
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
      open: t >= 1 && t < 13 };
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
// Pass 02. Absolute marks keep stops and reaction holds independent of fps.
export function sampleMotion(t) {
  const s = sampleState(openingTimeline,t);
  const ease = (a,b) => {
    const u = Math.max(0,Math.min(1,(t-a)/(b-a)));
    return u*u*(3-2*u);
  };
  const pulse = (a,b,c,d) => ease(a,b)-ease(c,d);
  const cut = id => openingTimeline.find(b=>b.id===id);
  const pose = { pitch:0, roll:0, travel:0, steer:0, toe:0, slump:0 };
  if (s.beat.set==="entrance") {
    const pull=ease(11.52,12.48), drift=ease(2.22,4.65), snag=ease(11.6,11.94);
    const z=1.2+.24*(1-ease(1.56,2.5))+4.8*pull;
    const paper=[2.6-2.82*drift-.7*snag, .012+.25*Math.sin(Math.PI*drift)+.584*snag,
      -2.8+3.432*drift+.308*snag+4.8*pull];
    return {...s,...pose,position:[-1.45,0,z],brochure:paper,
      aperture:ease(.36,1.98)-ease(12.02,13.42),
      pitch:.085*pulse(1.25,1.6,2.08,2.6)-.13*pulse(4,4.68,7.9,8.5),
      steer:-.39*pulse(1,1.44,1.83,2.6)+.46*pulse(3.79,4.3,4.81,5.32)
        -.46*pulse(11.23,11.54,11.68,12.06),
      travel:1.44-z, flutter:.36*Math.sin(drift*Math.PI*3)+.52*Math.sin(snag*Math.PI)};
  }
  if (s.beat.set==="tape") {
    const raise=ease(26.66,27.46), exit=ease(28.24,30.84);
    const dx=8.25*exit, y=1.42+.62*raise+.055*pulse(27.2,27.45,27.45,27.72);
    return {...s,...pose, load:t<30.84?[dx,y,-.84]:null, forklift:t>=25&&t<31,
      lift:[2.99+7*(1-ease(25,26.58))+dx,0,-.84],forkY:y-.245,
      glance:pulse(26.56,26.83,30.99,31.23), wobble:pulse(26.66,26.91,27,27.46),
      settle:pulse(18.1,18.51,19.11,19.8), late:pulse(20.13,20.38,20.81,21.68),
      photo:t>=23.2&&t<25||t>=32.1&&t<35, turn:2*(t-55)};
  }
  // The cart starts to leave. A tiny twitch from the printer brings it back.
  const leave=pulse(49.08,50.51,51.04,51.53);
  const hope=pulse(51,51.45,53.71,54.28);
  const down=pulse(47.32,48.46,49.29,50.35)+ease(53.8,54.4)-ease(55,56);
  const check=pulse(63.85,64.4,65.55,66.08);
  const buttonLook=ease(66.86,67.34);
  const yaw=.726-.99*leave+(Math.PI/2-.726)*ease(65.71,66.4)+.075*pulse(66.27,66.47,66.65,67.06);
  // Leave room for the swivel before committing. The leading tread pushes
  // the cap flush with the floor as it rolls over its edge.
  const drive=.73*ease(68.1,68.92)+1.032*ease(70,70.77);
  const position=[1.55+.87*leave-drive,0,1-.25*leave];
  const edge=position[0]+footprint.frontAxle-(-.78+.63);
  const offset=Math.max(0,Math.min(footprint.radius,edge));
  const clearance=footprint.radius-Math.sqrt(footprint.radius**2-offset**2);
  const press=Math.max(0,1-clearance/.15);
  const recheck=pulse(44.8,45.15,45.26,45.54)+pulse(45.58,45.83,46.28,46.63);
  // He tries to hold the smile on the second read. Let it catch halfway,
  // then lose it. The printer gives him one last, much shorter false hope.
  const falter=.5*ease(45.18,45.67)-.12*pulse(45.67,45.84,45.84,46.08)
    +.5*ease(46.08,46.68)-ease(51.04,51.48);
  const letdown=.48*ease(53.71,54.02)+.52*ease(54.09,54.48)-ease(55,56);
  const tilt=.47*pulse(45.07,45.38,45.76,46.3)-.43*pulse(46.2,46.61,46.61,47.15)
    +.4*pulse(51.04,51.36,53.71,54.15)-.45*pulse(54.12,54.44,54.44,54.83);
  const dip=pulse(46.35,46.77,46.77,47.32)+pulse(54.15,54.49,54.49,54.8);
  const printerFace=(t>=41.38&&t<42)||(t>=44.65&&t<50.67)||(t>=51.04&&t<51.78)||(t>=53.6&&t<55);
  const shot=printerFace?cut("alone"):t>=50.67&&t<51.04?cut("thanks"):s.beat;
  const paper=[position[0]+.53*Math.cos(yaw)-.26*Math.sin(yaw),.596,
    position[2]-.53*Math.sin(yaw)-.26*Math.cos(yaw)];
  const feed=[35,36.45,37.9,39.35,40.8,42.18,51.78].reduce((v,a)=>v+ease(a,a+.25),0)+.2*pulse(50.69,50.83,51.77,52.03);
  const paperCut=t>=64.36&&t<65.54;
  const reaction=printerFace||s.beat.id==="choice"&&!paperCut;
  const resolve=t>=65.54&&t<68, wheel=t>=68.92&&t<70.54;
  return {...s,...pose, eye:paperCut?[3.77,1.36,-.58]:resolve?[-1.62,1.34,.33]:wheel?[-.42,.47,3.37]:shot.eye,
    target:paperCut?paper:resolve?[1.15,1.22,.85]:wheel?[-.29,.24,1.74]:shot.target,
    paperCut, reaction, position, yaw, brochure:paper,
    button:[-.78,.09-.097*press,1.733],press,feed,travel:drive-.91*leave,
    cassette:1-ease(13.97,14.78)+ease(73.32,73.78),
    steer:-.6*pulse(48.94,49.18,50.4,51.5)+.55*pulse(65.47,65.81,66.57,67.19)
      -.46*pulse(68.94,69.08,69.14,69.34)+.17*pulse(69.26,69.37,69.4,69.53),
    toe:.61*down+.28*pulse(68.89,69.08,69.24,69.5),
    pitch:.095*pulse(40.96,41.52,42,43)-.151*down-.14*recheck+.148*hope+.19*pulse(61,62.3,63.85,64.4)
      -.2*check-.12*buttonLook+.09*pulse(68.8,68.98,69,69.25)+.18*ease(70.46,70.95),
    roll:.09*recheck+.082*check-.101*leave+.064*pulse(51.08,51.45,51.5,51.87),
    slump:falter+letdown, tilt, lift:.035*hope-.034*down-.045*dip};
}
