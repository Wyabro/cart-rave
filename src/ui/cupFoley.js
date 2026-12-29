// Each cue adds a surface or a reflection to an existing action. The production
// track carries the primary hit. Keep these in shot time so a held line cannot
// drag effects from the next shot into a pause.
// [onset, length, material, amplitude, start pan, end pan]
const cues = {
  opening: {
    doors: [[.14, 1.48, "air", .062, 0, -.69], [.22, 1.54, "air", .062, 0, .69]],
    cassette: [[.46, .18, "catch", .054, .25], [.65, .35, "roller", .052, .18]],
  },
  expression: { compare: [[.65, .14, "catch", .037, -.52], [1.08, .14, "catch", .037, .52]] },
  principle: { retirement: [[.37, .46, "paper", .062, -.45, .14]], whitewalls: [[.59, .49, "frame", .062, -.28]] },
  award: { recognition: [[.49, .96, "roller", .067, .41, -.2]], overtime: [[2.68, .2, "catch", .034, -.27]] },
  road: { boarding: [[.67, 2.54, "roller", .064, -.66, .48]], dispatch: [[.71, .57, "frame", .083, .18]] },
  lift: { elevator_jolt: [[.07, .67, "frame", .095, -.24], [.47, .36, "catch", .054, .49]],
    rooftop_title: [[.29, 2.32, "air", .083, -.48, .44]] },
  refreshments: { policy: [[.86, .34, "catch", .038, -.31]], empty: [[.079, .57, "frame", .044, .32]] },
  dennis: { frame: [[.18, .54, "paper", .05, .5, -.23]], snap: [[2.49, .8, "frame", .084, -.12]] },
  manager: {
    refrigeration: [[.46, 2.2, "air", .106, .61, -.48], [2.84, .82, "frame", .092, -.19]],
    inspection: [[.17, .31, "frame", .039, .32]],
    checklist: [[.44, .62, "paper", .06, -.33, .27]],
    shutter: [[.86, .42, "frame", .072, -.19]],
    closing: [[.24, .17, "catch", .047, -.36]],
    manager: [[.76, .39, "frame", .063, .28]],
    classified: [[6.34, .87, "paper", .078, .57, -.12], [9.06, .75, "frame", .09, .24]],
  },
  late: { minute: [[.86, .23, "catch", .046, -.38]], caught: [[.18, .43, "roller", .064, .31, -.36]] },
  zeroTolerance: { searchlight: [[.11, 1.02, "roller", .061, -.56, .52]], lockdown: [[.69, .87, "frame", .098, .19]] },
  enhance: { warranty: [[.71, .68, "frame", .087, .25], [.88, .23, "catch", .054, .48]] },
  binder: { binder: [[.21, .57, "paper", .082, -.48, .28]], pursuit: [[.1, 1.87, "air", .082, .46, -.36]] },
  motionSensor: { squeak: [[.81, .23, "roller", .073, -.49]], rolling: [[.32, .81, "roller", .059, -.42, .54]] },
  stakeout: { shuffle: [[.27, .42, "paper", .063, -.53], [1.18, .43, "paper", .056, .29], [1.97, .21, "paper", .048, .44]] },
  lockdown: { seal: [[.18, .94, "air", .087, -.55, .42], [1.38, .74, "frame", .121, .2], [1.79, .26, "catch", .064, .47]] },
  arrest: { challenge: [[.21, .66, "roller", .072, -.48, .17], [.99, .65, "frame", .079, .08]] },
  arrestAgain: { challenge: [[.31, 1.54, "air", .083, .38, -.32]] },
  codeBrown: { armor: [[.48, .52, "frame", .103, -.25], [.62, .28, "catch", .059, .36]], gate: [[1.58, .55, "roller", .079, -.43, .25]] },
  earlLoss: { escorted: [[.17, 1.06, "roller", .073, .42, -.49], [1.41, .64, "frame", .078, -.3]] },
  earlVictory: { clockOut: [[.21, 1.46, "air", .068, -.41, .21]] },
  paperTrail: { copies: [[.19, .99, "roller", .07, .25], [1.31, .37, "paper", .068, .31, -.46]],
    tug: [[.22, 2.8, "roller", .072, -.61, .43]] },
  nightTravel: { arrival: [[.12, 1.99, "air", .074, -.32, .26]] },
};

export function renderCupFoley(shot, rate) {
  if (!shot || shot.timeline?.replay) return null;
  const scene = shot.night || (shot.timeline ? "lift" : Object.keys(cues).find(key => shot[key] === true));
  const events = cues[scene]?.[shot.id];
  if (!events) return null;
  const end = Math.min(shot.pictureDuration ?? shot.duration, Math.max(...events.map(([at, length]) => at + length)));
  const frames = Math.ceil(end * rate);
  const channels = [new Float32Array(frames), new Float32Array(frames)];
  for (const [at, duration, material, gain, from, to = from] of events) {
    const start = Math.round(at * rate);
    const length = Math.min(frames - start, Math.round(duration * rate));
    let seed = 1729 + start, bass = 0, mid = 0;
    const low = 1 - Math.exp(-2 * Math.PI * 180 / rate);
    const high = 1 - Math.exp(-2 * Math.PI * 1760 / rate);
    const impact = material === "frame" || material === "catch";
    for (let i = 0; i < length; ++i) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      bass += low * (noise - bass);
      mid += high * (noise - mid);
      const u = i / length, time = i / rate, phase = time * 2 * Math.PI;
      const pan = from + (to - from) * u;
      const envelope = impact ? Math.min(1, time * 900) * Math.exp(-6 * u) : Math.sin(u * Math.PI) ** 2;
      let sound;
      if (material === "frame") {
        // Hollow steel and a shorter shell resonance on small speakers.
        sound = .68 * Math.sin(phase * (53 - 9*u)) + .29 * Math.sin(phase * 247) + mid * .4;
      } else if (material === "catch") {
        sound = .53 * (noise - bass) + .41 * Math.sin(phase * 961);
      } else if (material === "paper") {
        sound = (noise - mid) * (.56 + .42 * Math.sin(phase * (23 + 8*u)));
      } else if (material === "roller") {
        sound = (mid - bass) * (.69 + .28 * Math.sin(phase * (39 - 15*u))) + bass;
      } else {
        sound = 1.8 * bass + .21 * mid;
      }
      const sample = sound * gain * envelope * Math.min(1, (length - i - 1) / (rate * .006));
      channels[0][start+i] += sample * Math.sqrt(.5 - .5 * pan);
      channels[1][start+i] += sample * Math.sqrt(.5 + .5 * pan);
    }
  }
  return channels;
}
