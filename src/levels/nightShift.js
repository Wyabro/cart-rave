// Stage for the Chapter 2 scenes after the opening. The direction in
// nightShiftShots.js supplies every position, so this file only dresses the
// roof, moves the cast and draws.
import * as T from "three";
import { createNightThreatLighting } from "./nightThreatLighting.js";
import { createLens } from "./cinematicLens.js";
import { voiceCenter, shotAspect } from "./shotTiming.js";
import { bakeWeight, faceAt, loudness } from "../ui/cupActing.js";
import { looks } from "../ui/cupLooks.js";
import { dressCineActor } from "./threatCast.js";
import { dress } from "./expressionCast.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { buildNightRoof, dressChapter2Actor, lightNightRoof } from "./nightRoof.js";
import { directNight, nightSceneProps, nightScenes } from "../ui/nightShiftShots.js";
import { buildTrafficCone, buildGregRig, buildEarlRig, buildCheckpointProps, plaque } from "./zeroToleranceProps.js";
import { nightProps } from "./nightShiftProps.js";
import { createEarlKit } from "../modes/earlRig.js";

const RATE = 60;

/** Wheel roll and caster angle for the whole cut, solved before the first frame. */
function bakeWheels(poses, duration) {
  const count = Math.ceil(duration*RATE)+1, tracks = {};
  let last = null;
  for (let i = 0; i < count; i++) {
    const now = poses(i/RATE);
    for (const [id, [x, z, yaw]] of Object.entries(now)) {
      const track = tracks[id] ??= new Float32Array(count*3);
      const before = last?.[id];
      if (!i || !before) continue;
      const dx = x-before[0], dz = z-before[1], step = Math.hypot(dx, dz);
      const delta = yaw-before[2];
      const turn = step < .25 && Math.abs(delta) < .35 ? delta : 0;
      const prev = 3*(i-1);
      let roll = 0, steer = track[prev+1]*.9;
      // A jump between shots is a cut. The wheels did not travel it.
      if (step > .0005 && step < .25) {
        const ahead = -dx*Math.sin(yaw)-dz*Math.cos(yaw), side = dx*Math.cos(yaw)-dz*Math.sin(yaw);
        const sign = ahead < 0 ? -1 : 1;
        roll = step*sign;
        const want = Math.max(-.7, Math.min(.7, -Math.atan2(side*sign, Math.abs(ahead))));
        steer = track[prev+1]+(want-track[prev+1])*.2;
      } else if (turn) {
        steer += .1*Math.max(-.7, Math.min(.7, turn*RATE*.48));
      }
      track[3*i] = track[prev]+roll;
      track[3*i+1] = steer;
      track[3*i+2] = track[prev+2]+turn;
    }
    last = now;
  }
  return (id, t) => {
    const i = Math.max(0, Math.min(count-1, Math.round(t*RATE)));
    return [tracks[id][3*i], tracks[id][3*i+1], tracks[id][3*i+2]];
  };
}

/** @param {string} id A key of `nightScenes`. */
export function createNightShift(canvas, id, context = {}, { preserveDrawingBuffer = false } = {}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer });
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(38, 1, .05, 140);
  const abort = new AbortController();
  const resources = new Set();
  const own = item => { resources.add(item); return item; };
  const cube = own(new T.BoxGeometry());
  const steady = !!(context.steady || context.reducedMotion);
  const flashes = !steady && context.flashes !== false;
  const threat = id === "lockdown" || id === "codeBrown";
  const lens = own(createLens(renderer, "nightShift", threat));
  const motion = directNight(id, steady, flashes, !!context.reducedMotion);
  const scene = nightScenes[id];

  function group(parent, x = 0, y = 0, z = 0) {
    const node = new T.Group();
    node.position.set(x, y, z);
    parent.add(node);
    return node;
  }
  function box(parent, x, y, z, w, h, d, color, geo = cube) {
    const mesh = new T.Mesh(geo, own(new T.MeshStandardMaterial({ color })));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }

  const tools = own(createEarlKit());
  const kit = { world, own, group, box, pass: 8, tools, signal: abort.signal, pending: [] };
  const { floor, doors, fluorescents, disposeRoof } = buildNightRoof(kit, threat);
  const checkpoint = buildCheckpointProps(kit, 8, id === "stakeout");
  buildTrafficCone(kit, world).position.set(-6.6, 0, 3.4);

  const outfits = looks(context.imitation ?? 5);
  /** @type {Record<string,{base:T.Group,body:T.Group,apply?:Function,dispose?:Function}>} */
  const cast = {};
  for (const name of scene.cast) {
    const base = group(world);
    cast[name] = { base, body: group(base, 0, 1, 0) };
  }
  const propNames = nightSceneProps(id, context);
  const greg = threat ? null : cast.greg && buildGregRig(kit, cast.greg, 8, propNames.includes("disguise"));
  const earl = threat ? null : cast.earl && buildEarlRig(kit, cast.earl, 8);
  if (cast.player) {
    box(cast.player.body, 0, .23, .96, 1.21, .27, .058, 0x162945);
    plaque(kit, cast.player.body, 0, .23, .994, 1.16, .23, [cupPlayerName()], "#162945", "#ffedb7", 0, .15);
  }
  const updateLighting = threat
    ? createNightThreatLighting(kit, renderer, fluorescents, steady, cast.earl.base)
    : setupWorkLights();

  function setupWorkLights() {
    world.background = new T.Color(0x0b1630);
    const { spotlight, strobeLight, skyAt } = lightNightRoof(kit, renderer);
    spotlight.target.position.set(.45, 1.1, -.85);
    spotlight.angle = .46;
    spotlight.castShadow = true;
    spotlight.shadow.mapSize.set(1024, 1024);
    spotlight.shadow.normalBias = .018;
    spotlight.shadow.bias = -.00035;
    own(spotlight.shadow);
    spotlight.intensity = 61;
    return s => {
      skyAt(steady ? 0 : s.t);
      strobeLight.intensity = 24*s.alarm;
    };
  }

  const length = motion.length;
  const props = propNames.filter(name => name !== "barrier" && !(threat && name === "disguise")).map(name => {
    const prop = nightProps[name](kit, cast, id);
    if (prop.prepare) {
      const keys = new Set();
      for (let t = 0; t <= length; t += .1) keys.add(motion.renderAt(t).screen);
      prop.prepare([...keys].filter(Boolean));
    }
    return prop;
  });

  const actors = scene.cast.map(name => threat ? dressCineActor(name, cast[name], {}, {...context}, abort.signal) : name === "greg"
    ? dressChapter2Actor(cast.greg, 0x20242e, "classic", "goldMirror", abort.signal)
    : name === "earl" ? dressChapter2Actor(cast.earl, 0x162b54, "stripes", "silverMirror", abort.signal)
      : dress(name, cast[name], outfits[name], context, abort.signal));
  const ready = Promise.all([...kit.pending, ...actors]).then(() => {
    if (abort.signal.aborted) return;
    world.traverse(o => {
      if (o instanceof T.Mesh && o !== floor && !o.userData.noShadow && !o.material.transparent) {
        o.castShadow = o.receiveShadow = true;
      }
    });
  });

  const posesAt = t => motion.renderAt(t).poses;
  const weight = context.reducedMotion ? null : bakeWeight(posesAt, length);
  const wheels = bakeWheels(posesAt, length);

  function renderAt(t, shot = null, elapsed = 0) {
    /** @type {ReturnType<typeof motion.renderAt> & Record<string, any>} */
    const s = { ...motion.renderAt(t), still: !!context.reducedMotion, calm: !flashes };
    const samples = shot?.voice?.getChannelData(0);
    const center = samples ? voiceCenter(shot, elapsed) : null;
    const speaker = shot?.line?.split("_")[1]?.toLowerCase();
    Object.entries(s.poses).forEach(([name, [x, z, yaw, pitch, lift = 0, lean = 0, squash = 0, glance = 0, rear = 0]]) => {
      const actor = cast[name], heard = center !== null && speaker === name;
      const [tip, roll] = weight ? weight(name, s.t) : [0, 0];
      const nod = heard && weight ? Math.min(.034, .17*loudness(samples, center, 7200, 24)) : 0;
      // Only the tube crash and closing gate impart enough force to lift
      // wheels. Ordinary startles load the suspension instead of scaling steel.
      const impact = (id === "enhance" && s.id === "warranty") || id === "earlLoss";
      actor.base.position.set(x, (impact ? .38*lift : 0)+.62*Math.sin(rear), z);
      actor.base.rotation.set(rear, yaw, 0, "YXZ");
      actor.body.rotation.set(-pitch-tip-.6*nod+.14*lift, 0, roll+.45*lean);
      actor.body.position.y = 1+T.MathUtils.clamp(.16*squash, -.035, .012);
      if (id === "codeBrown" && name === "earl" && !steady) {
        // Each latch loads the springs sharply, then bleeds pressure slowly.
        const load = at => {
          const u = Math.max(0, s.t-at);
          return (1-Math.exp(-36*u))*Math.exp(-5*u);
        };
        const pressure = .55*load(2.43)+.62*load(4.26)+load(5.12);
        actor.body.position.y -= .085*pressure;
        actor.body.rotation.x += .072*pressure;
      }
      const [travel, steer, turn] = wheels(name, s.t);
      const talk = heard ? Math.min(1, 9*loudness(samples, center, 2400, 6)) : 0;
      if (name === "greg") s.gregSpeech = steady ? 0 : talk;
      // A small cant reads through mirrored lenses before the basket turns.
      const cant = s.still ? 0 : -.14*glance;
      actor.apply?.(threat ? {...s, travel, steer, glance, turn, blackout:s.powerLoss ?? s.red, antenna:s.open ?? s.red} : { travel, steer, glance, turn }, faceAt(scene.faces ?? id, name, s.t, talk), cant);
    });

    doors.forEach((door, i) => { door.position.x = (i ? 1 : -1)*(.86+1.68*(s.door ?? 0)); });
    // Pass continuous scene time with explicit alarm/sweep flags so lamps never snap at t = 13 s.
    const lampTime = steady ? 0 : s.t;
    updateLighting(s);
    const beacon = Boolean(s.alarm);
    greg?.pose({ t: lampTime, stache: s.stache ?? 0, radio: s.radio ?? 0, still: steady, steady });
    earl?.pose({ t: lampTime, antenna: s.antenna ?? .3, alarm: s.alarm, beacon, sweep: !beacon, still: steady, steady });
    checkpoint.pose({ t: lampTime, barrier: Math.min(1, s.barrier ?? 0), alarm: s.alarm, beacon, still: steady, steady });
    for (const prop of props) prop.pose(s);

    const [x, y, z, a, b, d, fov] = s.camera;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    camera.aspect = shotAspect(w, h, camera.aspect);
    camera.fov = 2*Math.atan(Math.tan(fov*Math.PI/360)*Math.max(1, 1.47/camera.aspect))*180/Math.PI;
    camera.position.set(x, y, z);
    camera.lookAt(a, b, d);
    camera.updateProjectionMatrix();
    lens.draw(world, camera, s);
    return s;
  }

  async function warm(shots, signal, deadline = Infinity) {
    const until = Math.min(deadline, performance.now()+5000);
    for (const shot of shots) for (const part of [0, .5, .98]) {
      if (signal?.aborted || performance.now() >= until) return;
      renderAt(shot.startSec+shot.pictureDuration*part);
      await new Promise(done => setTimeout(done));
    }
  }

  return {
    ready, warm, renderAt,
    render(shot, t) { renderAt(shot.startSec+Math.min(t, shot.pictureDuration-.00001), shot, t); },
    dispose() {
      abort.abort();
      motion.dispose();
      disposeRoof();
      for (const actor of Object.values(cast)) actor.dispose?.();
      for (const item of resources) item.dispose();
      renderer.resetState();
      renderer.dispose();
      renderer.forceContextLoss?.();
    },
  };
}
