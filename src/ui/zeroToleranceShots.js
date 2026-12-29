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
  beat("checkpoint", 0, 2),
  beat("undercover", 2, 3, "UB01_GREG_01", .2),
  beat("blocked", 5, 2.7, "UB01_KAREN_01", .18),
  beat("compromised", 7.7, 3.5, "UB01_GREG_02", .32),
  beat("searchlight", 11.2, 3.3, "UB01_EARL_01", .52),
  beat("sixteen", 14.5, 5, "UB01_EARL_02", .16),
  beat("lockdown", 19.5, 3, "", 0, "CHAPTER 2 · UNAUTHORIZED BREAK"),
];
const end = zeroToleranceBeats.at(-1);
export const zeroToleranceLength = end.startSec + end.duration;

export function sampleZeroTolerance(t) {
  t = Math.max(0, Math.min(zeroToleranceLength, t));
  const b = zeroToleranceBeats.findLast(item => item.startSec <= t);
  return { t, id: b.id, elapsed: t - b.startSec };
}

// Greg steers a pair of quarter circles, pushing his cover with his bumper.
// The cone moves along the outside of each turn. Its base stays on the roof.
function escapeRoute(progress) {
  const radius = .85, straight = 3.1, arc = Math.PI * radius / 2;
  const travel = (2*arc + straight) * progress;
  const enter = Math.min(arc, travel) / radius;
  const exit = Math.max(0, travel - arc - straight) / radius;
  const x = -radius*(1 - Math.cos(enter) + Math.sin(exit)) - Math.min(straight, Math.max(0, travel-arc));
  const z = -2.22 + radius*(Math.sin(enter) + 1 - Math.cos(exit));
  return { x, z, yaw: Math.PI - enter + exit, travel };
}

/** Cart centres, heading and basket pitch in the checkpoint set. */
export function checkpointPoses(s) {
  const { x, z, yaw } = escapeRoute(s.retreat);
  // The doorway is narrower than two carts. Start the other two in the back
  // row, then let each cart through the opening before turning to its mark.
  return {
    greg: [x, z, yaw + .17*s.panic - .16*s.bgPeek, .055*Math.abs(s.panic)],
    karen: [.18 + 2.16*s.karenRight, -7 + 2.28*s.karenIn + 1.51*s.crewOut, Math.PI + s.karenTurn, .05*s.scold],
    player: [-1 + .58*s.queue**4 - 2.04*s.playerLeft, -9.62 + 2.54*s.queue + 5.92*s.playerOut, Math.PI - s.playerAim + .38*s.earlRoll - .33*s.playerTurn, 0],
    kevin: [1.13 - 1.33*s.kevinOut - 1.36*s.kevinHide**3, -10 + 8.56*s.kevinOut - 2.55*s.kevinHide, Math.PI + .49*s.faceEarl - .13*s.kevinHide, -.065*s.gulp],
    earl: [6.35 - 3.3*s.earlRoll - .6*s.earlClose, -.55 + .8*s.earlRoll - .4*s.earlClose, Math.PI/2 + .2*s.earlRoll - .78*s.earlTurn, .03*s.earlClose + .04*s.warn],
  };
}

export function directZeroTolerance(steady = false, flashes = true) {
  const timeline = gsap.timeline({ paused: true });
  for (const b of zeroToleranceBeats) timeline.addLabel(b.id, b.startSec);
  const c = {
    sweep: 0, door: 0, peek: 0, radio: 0, karenIn: 0, queue: 0, scold: 0, crewOut: 0,
    karenRight: 0, karenTurn: 0, playerOut: 0, playerLeft: 0, playerAim: 0,
    kevinOut: 0, faceEarl: 0, gulp: 0, stache: 0, panic: 0, retreat: 0,
    earlRoll: 0, earlTurn: 0, earlClose: 0, warn: 0, antenna: 0, spotLock: 0,
    barrier: 0, kevinHide: 0, playerTurn: 0, bgPeek: 0, strobe: 0, reveal: 0, entrance: 0, clear: 0,
  };
  function track(key, ...steps) {
    let value = c[key];
    for (const [at, duration, next, ease = "sine.inOut"] of steps) {
      timeline.fromTo(c, { [key]: value }, { [key]: next, duration, ease, immediateRender: false }, at);
      value = next;
    }
  }
  track("sweep", [0, 2, 1, "none"]);
  track("reveal", [0, 1.72, 1]);
  // Greg peeks around the cone and misses the doors opening behind him.
  track("peek", [.9, .67, .22], [4.43, .4, 0]);
  track("radio", [2.05, .12, 1], [4.68, .12, 0], [7.9, .12, 1], [9.65, .12, 0], [21.22, .15, 1], [21.9, .15, 0]);
  track("door", [3.22, .82, 1]);
  track("karenIn", [3.83, 1.28, 1, "power1.inOut"]);
  track("queue", [4.31, 1.48, 1]);
  track("scold", [5.85, .19, 1], [6.04, .45, 0]);
  track("stache", [7.78, .22, 1.15, "power2.out"], [8, .18, 1]);
  track("panic", [7.75, .25, .62], [8, .28, -.62], [8.28, .26, .35], [8.54, .35, 0]);
  track("clear", [8.68, .95, 1]);
  track("retreat", [9.29, 1.82, 1, "power1.inOut"]);
  // Release the queue in order while the camera cuts to Earl.
  track("crewOut", [10.3, 1.1, 1]);
  track("karenRight", [10.89, 1.1, 1]);
  track("karenTurn", [10.78, .64, 1.37], [11.58, .61, .05]);
  track("playerOut", [10.82, 2.37, 1]);
  track("playerLeft", [12.06, 1.05, 1]);
  track("playerAim", [11.99, .57, .83], [12.64, .59, 0]);
  track("kevinOut", [11.18, 2.82, 1]);
  track("faceEarl", [13.55, .51, 1]);
  track("spotLock", [13.21, .79, 1]);
  track("earlRoll", [11.32, 1.56, 1, "power1.out"]);
  track("earlTurn", [12.29, .77, 1]);
  track("entrance", [11.31, 2.35, 1]);
  track("antenna", [12.37, .53, .52, "back.out(1.4)"], [17.5, .57, 1, "back.out(1.6)"]);
  track("gulp", [16.05, .12, 1], [16.28, .35, 0]);
  track("earlClose", [17.33, .78, 1]);
  track("warn", [18.52, .2, 1], [18.72, .35, 0]);
  // A mechanical bounce on the arm. Kevin backs away first, then the
  // player looks straight down the lens. Greg tries to listen in.
  track("barrier", [19.58, .52, 1.06, "power3.in"], [20.1, .14, .96], [20.24, .16, 1]);
  track("kevinHide", [20.15, 1.37, 1]);
  track("playerTurn", [20.96, .62, 1]);
  track("bgPeek", [21.19, .48, 1], [21.87, .41, 0]);
  track("strobe", [19.5, 3, 1, "none"]);

  function renderAt(time) {
    const s = sampleZeroTolerance(time);
    timeline.totalTime(s.t, true);
    const { _gsap, ...pose } = /** @type {typeof c & {_gsap?: unknown}} */ (c);
    const t = s.t;
    // Keep Greg and the elevator on the same axis through his first line.
    const reveal = steady ? .77 : c.reveal;
    let camera = [3.15-1.64*reveal,2.42-.86*reveal,5.45-3.39*reveal,
      -.25+.12*reveal,1.32-.19*reveal,-3.15+1.02*reveal,39-reveal];
    let focus = null;

    if (s.id === "checkpoint" || s.id === "undercover") {
      focus = [3.72 + 3.74*(1-reveal) + (steady ? 0 : c.door*1.84), 1.37, 5];
    } else if (s.id === "blocked") {
      camera = [3.15, 1.65, -1.27, .04, 1.17, -4.24, 43];
      focus = [3.7, .92, 5];
    } else if (s.id === "compromised") {
      // Hold through the slip, then widen along Greg's eyeline before he bolts.
      const k = steady ? Number(t>=9.19) : c.clear;
      camera = [1.16+1.79*k,1.49+.91*k,1.33+3.1*k,.09-1.46*k-(steady?.72*k:1.25*c.retreat),
        1.13-.09*k,-2.22+.26*k,31+10*k];
      focus = [2.8+3.7*k,.78+1.5*k,5-4*k];
    } else if (s.id === "searchlight") {
      const rise = steady ? 0 : c.entrance;
      camera = [-.65 + .48*rise, 1.42 - .58*rise, .75 - .31*rise, 3.05, 1.41 + .07*rise, .25, 49];
      focus = [6.88 - 3.7*c.earlRoll, 1.46, 5];
    } else if (s.id === "sixteen" && t < 15.92) {
      camera = [1.52, 1.97, -.94, 2.8, 1.93, -.2, 26];
      focus = [1.48, .35, 5];
    } else if (s.id === "sixteen" && t < 17.3) {
      // He hears the count and checks to see if anyone else noticed.
      camera = [1.54, 1.39, 1.93, -.23, 1.18, -1.4, 37];
      focus = [3.19, .8, 4.5];
    } else if (s.id === "sixteen") {
      camera = [-4.82, 2.03, 2.93, 1.05, 1.5, -.76, 33];
      if (!steady) camera = creep(camera, (t-17.3)/2.2, .08);
      focus = [6.9, 2.35, 4.5];
    } else if (s.id === "lockdown" && t < 20.62) {
      camera = [.25, 1.64, 5.95, 1.55, 1.18, 1.15, 38];
      focus = [5.1, 1.35, 4];
    } else if (s.id === "lockdown") {
      camera = [-2.7, 1.63, 5.3, -2.8, 1.1, -.55, 40];
      // Hold the final frame so the player’s look and Greg’s peek land together.
      focus = [5.8, 1.55, 5];
    }

    const alarm = flashes ? .5 + .5 * Math.sin(c.strobe * Math.PI * 10) : .35;
    const run = escapeRoute(c.retreat);
    const cone = [run.x - 1.28*Math.sin(run.yaw), run.z - 1.28*Math.cos(run.yaw)];
    return { ...s, ...pose, camera, focus, alarm, cone, travel: run.travel, light: 0, sip: 0 };
  }

  return { timeline, renderAt, dispose: () => timeline.kill() };
}
