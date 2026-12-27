import { gsap } from "gsap";
import { creep } from "./cupActing.js";

export const zeroToleranceLines = {
  UB01_GREG_01: "They still haven't detected my presence.",
  UB01_KAREN_01: "Greg, you're blocking the elevator.",
  UB01_GREG_02: "My cover has been compromised.",
  UB01_EARL_01: "Zero tolerance on the overnight shift.",
  UB01_EARL_02: "Sixteen minutes. The limit was fifteen. This is a security incident.",
};

function beat(id, startSec, duration, line = "", at = 0, title = "") {
  return { id, startSec, duration, pictureDuration: duration, line, at, title, zeroTolerance: true };
}

export const zeroToleranceBeats = [
  beat("checkpoint", 0, 3.2),
  beat("undercover", 3.2, 3.2, "UB01_GREG_01", 0.25),
  beat("blocked", 6.4, 3.0, "UB01_KAREN_01", 0.35),
  beat("compromised", 9.4, 3.6, "UB01_GREG_02", 0.35),
  beat("searchlight", 13.0, 3.8, "UB01_EARL_01", 0.85),
  beat("sixteen", 16.8, 4.0, "UB01_EARL_02", 0.35),
  beat("lockdown", 20.8, 3.2, "", 0, "CHAPTER 2 · UNAUTHORIZED BREAK"),
];

export function sampleZeroTolerance(t) {
  t = Math.max(0, Math.min(24, t));
  const b = zeroToleranceBeats.findLast(item => item.startSec <= t);
  return { t, id: b.id, elapsed: t - b.startSec };
}

export function directZeroTolerance(steady = false, flashes = true) {
  const timeline = gsap.timeline({ paused: true });
  for (const b of zeroToleranceBeats) timeline.addLabel(b.id, b.startSec);
  const c = {
    sweep: 0,
    door: 0,
    peek: 0,
    radio: 0,
    karenIn: 0,
    crewOut: 0,
    stache: 0,
    panic: 0,
    retreat: 0,
    earlRoll: 0,
    earlClose: 0,
    antenna: 0,
    spotLock: 0,
    barrier: 0,
    kevinHide: 0,
    playerTurn: 0,
    bgPeek: 0,
    strobe: 0,
    reveal: 0,
    entrance: 0,
  };
  function track(key, ...steps) {
    let value = c[key];
    for (const [at, duration, next, ease = "sine.inOut"] of steps) {
      timeline.fromTo(c, { [key]: value }, { [key]: next, duration, ease, immediateRender: false }, at);
      value = next;
    }
  }
  // Sweeping rooftop security beam during opening before locking onto Kevin.
  track("sweep", [0, 3.2, 1, "none"]);
  // Ease past the raised arm, then leave the frame still for the radio click.
  track("reveal", [0, 2.75, 1]);
  // Lower the eye as Earl extends his antenna. Settle before the monitor cut.
  track("entrance", [13.17, 2.68, 1]);
  // Greg peeks around the tiny cone and clicks his walkie-talkie.
  track("peek", [3.35, 0.55, 0.16], [5.75, 0.45, 0]);
  track("radio", [3.4, 0.12, 1], [6.1, 0.12, 0], [9.65, 0.12, 1], [11.2, 0.12, 0], [22.95, 0.15, 1], [23.45, 0.15, 0]);
  // Elevator doors open right behind Greg while he finishes boasting.
  track("door", [4.65, 0.85, 1]);
  // Karen rolls forward to the threshold and brakes sharply.
  track("karenIn", [5.25, 1.35, 1, "power2.out"]);
  // Greg's mustache slips crooked and wheels whip in panic, then he retreats dragging the cone.
  track("stache", [9.52, 0.22, 1.15, "power2.out"], [9.74, 0.18, 1]);
  track("panic", [9.45, 0.25, 0.55], [9.7, 0.28, -0.55], [9.98, 0.26, 0.42], [10.24, 0.35, 0]);
  track("retreat", [11.15, 1.7, 1, "power2.inOut"]);
  // Crew rolls out once Greg clears the doors; searchlight locks onto Kevin.
  track("crewOut", [12.35, 1.55, 1, "power1.out"]);
  track("spotLock", [13.05, 0.45, 1, "power2.out"]);
  // Officer Earl enters from the security booth, extends antenna twice, and closes in.
  track("earlRoll", [13.15, 1.65, 1, "power2.out"]);
  track("earlClose", [18.55, 1.1, 1, "sine.inOut"]);
  track("antenna", [13.95, 0.55, 0.52, "back.out(1.4)"], [18.7, 0.6, 1.0, "back.out(1.6)"]);
  // Barrier slams shut with mechanical bounce; Kevin inches behind Player; Player deadpans to lens.
  track("barrier", [20.9, 0.52, 1.06, "power3.in"], [21.42, 0.14, 0.96], [21.56, 0.16, 1]);
  track("kevinHide", [21.1, 1.25, 1, "sine.inOut"]);
  track("playerTurn", [22.25, 0.72, 1, "sine.inOut"]);
  track("bgPeek", [22.65, 0.42, 1], [23.35, 0.4, 0]);
  track("strobe", [20.8, 3.2, 1, "none"]);

  function renderAt(time) {
    const s = sampleZeroTolerance(time);
    timeline.totalTime(s.t, true);
    const { _gsap, ...pose } = /** @type {typeof c & {_gsap?: unknown}} */ (c);
    const t = s.t;

    // Default establishing wide shot: checkpoint sign, closed elevator, Greg behind lone cone.
    const reveal = steady ? 0 : c.reveal;
    let camera = [3.15 - 1.52*reveal, 2.42 - .72*reveal, 5.45 - 1.08*reveal, -.25 - .38*reveal, 1.32 - .09*reveal, -3.15, 39];
    let focus = null;

    if (t >= 3.2 && t < 6.4) {
      // Medium on Greg behind his tiny cone, framing the elevator opening behind him.
      camera = [0.85, 1.62, 2.88, -0.15, 1.18, -2.45, 39];
      // Transfer focus to the ticket dispenser when the doors part.
      focus = [4.84 + (steady ? 0 : c.door*1.58), 1.35, 5];
    } else if (t >= 6.4 && t < 9.4) {
      // Reverse over Greg's shoulder onto Karen (speaking), Player, and Kevin in the elevator doorway.
      camera = [2.45, 1.78, -1.55, .35, 1.22, -4.95, 42];
      focus = [3.56, 1.12, 5];
    } else if (t >= 9.4 && t < 11.15) {
      // Tight on Greg's shocked face & slipping mustache.
      camera = [.28, 1.29, 1.45, -.04, 1.15, -2.35, 33];
      focus = [3.11, .76, 5];
    } else if (t >= 11.15 && t < 13.0) {
      // Wide retreat shot: Greg drags his traffic cone sideways into the shadows.
      camera = [2.85, 2.18, 3.65, -1.85 - (steady ? 0 : 0.9 * c.retreat), 1.04, -2.25, 40];
      focus = null;
    } else if (t >= 13.0 && t < 16.8) {
      // Officer Earl hero 3/4 front entrance framed against the Night Shift skyline & barrier.
      const rise = steady ? 0 : c.entrance;
      camera = [-.65 + .09*rise, 1.46 - .68*rise, .55 - .89*rise, 3.05, 1.38 + .07*rise, .45, 44];
      focus = [6.88 - 3.3*c.earlRoll, 1.46, 5];
    } else if (t >= 16.8 && t < 18.45) {
      // Close-up straight onto Earl's glowing basket CRT surveillance monitor (08:16 UNAUTHORIZED BREAK).
      camera = [1.52, 1.97, -0.74, 2.8, 1.93, 0.0, 27];
      focus = [1.48, 0.35, 5.0];
    } else if (t >= 18.45 && t < 20.8) {
      // Tense confrontation: Earl + full towering antenna facing Kevin, subtle reaction creep.
      camera = [-2.55, 1.72, 3.45, 1.05, 1.64, -0.65, 43];
      if (!steady) camera = creep(camera, (t - 18.45) / 2.35, 0.09);
      focus = [5.15, 1.45, 4.5];
    } else if (t >= 20.8 && t < 22.25) {
      // Security barrier arm slams across the rooftop exit lane.
      camera = [0.25, 1.64, 5.95, 1.55, 1.18, 1.15, 38];
      focus = [5.1, 1.35, 4.0];
    } else if (t >= 22.25) {
      // Player deadpan stare to camera; Greg peeks around his cone in soft background left.
      camera = [-1.34, 1.42, 2.9, -2.51, 1.1, -2.05, 41];
      if (!steady) camera = creep(camera, (t - 22.25) / 1.75, 0.08);
      focus = [4.55, 1.1, 5.0];
    }

    const alarm = flashes ? 0.5 + 0.5 * Math.sin(c.strobe * Math.PI * 10) : 0.35;
    return {
      ...s,
      ...pose,
      camera,
      focus,
      alarm,
      light: 0,
      sip: 0,
    };
  }

  return { timeline, renderAt, dispose: () => timeline.kill() };
}
