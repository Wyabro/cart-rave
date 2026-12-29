import * as T from "three";
import { createLens } from "./cinematicLens.js";
import { voiceCenter, shotAspect } from "./shotTiming.js";
import { bakeWeight, faceAt, loudness } from "../ui/cupActing.js";
import { looks } from "../ui/cupLooks.js";
import { dressCineActor } from "./threatCast.js";
import { createNightThreatLighting } from "./nightThreatLighting.js";
import { dress } from "./expressionCast.js";
import { footprint } from "../ui/cupOpeningShots.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { buildNightRoof, dressChapter2Actor, lightNightRoof } from "./nightRoof.js";
import { checkpointPoses, directZeroTolerance, zeroToleranceBeats, zeroToleranceLength } from "../ui/zeroToleranceShots.js";
import { buildTrafficCone, buildGregRig, buildEarlRig, buildCheckpointProps, plaque } from "./zeroToleranceProps.js";

export function createZeroTolerance(canvas, context = {}, pass = 8) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: pass < 8 });
  const world = new T.Scene();
  const camera = new T.PerspectiveCamera(38, 1, 0.05, 140);
  const abort = new AbortController();
  const resources = new Set();
  function own(item) {
    resources.add(item);
    return item;
  }
  const cube = own(new T.BoxGeometry());
  const steady = !!(context.steady || context.reducedMotion);
  const flashes = !steady && context.flashes !== false;
  const finished = pass >= 5;
  const lens = finished ? own(createLens(renderer, "zeroTolerance")) : null;
  const motion = directZeroTolerance(steady, flashes);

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

  const kit = { world, own, group, box, pass, signal: abort.signal, pending: [] };
  const { floor, doors, disposeRoof, fluorescents } = buildNightRoof(kit, finished);

  // Checkpoint props, booth, barrier arm, and distant Night Shift skyline.
  const checkpoint = buildCheckpointProps(kit, pass);
  const cone = buildTrafficCone(kit, world);

  // Actors: Greg, Officer Earl, Karen, Kevin, Player.
  const outfits = looks(context.imitation ?? 5);
  const cast = {};
  const blockoutColors = {
    greg: 0x242a34,
    earl: 0x1a386b,
    karen: 0xb53151,
    kevin: outfits.kevin.hex,
    player: outfits.player.hex,
  };
  for (const [id, color] of Object.entries(blockoutColors)) {
    const base = group(world);
    const body = group(base, 0, 1, 0);
    cast[id] = { base, body };
    if (pass === 1) {
      box(body, 0, -0.02, 0.04, footprint.width, 1.0, 2.02, color);
      box(body, 0, 0.72, 0.88, footprint.width * 0.88, 0.48, 0.24, color);
      for (const x of [-0.733, 0.733]) {
        for (const z of [-0.568, 0.53]) box(base, x, 0.316, z, 0.23, 0.632, 0.632, 0x222633);
      }
      const gaze = own(new T.ArrowHelper(new T.Vector3(0, 0, -1), new T.Vector3(0, 0.68, 0), 1.8, 0xffff00, 0.36, 0.28));
      body.add(gaze);
      cast[id].gaze = gaze;
    }
  }

  // Attach Greg & Earl's custom Chapter 2 hero rigs + Player's rear menu-name tag.
  const gregRig = buildGregRig(kit, cast.greg, pass, false, "checkpoint");
  const earlRig = finished ? null : buildEarlRig(kit, cast.earl, pass);
  if (pass > 1) {
    box(cast.player.body, 0, 0.23, 0.96, 1.21, 0.27, 0.058, 0x162945);
    plaque(kit, cast.player.body, 0, 0.23, 0.994, 1.16, 0.23, [cupPlayerName()], "#162945", "#ffedb7", 0, 0.15);
  }

  // Lighting & atmosphere per pass.
  world.background = new T.Color(pass <= 2 ? 0x202634 : 0x0b1630);
  if (pass === 2 || pass === 3) world.overrideMaterial = own(new T.MeshStandardMaterial({ color: 0x8a8a8a }));
  const previewLights = finished ? null : lightNightRoof(kit, renderer);
  const updateLighting = finished
    ? createNightThreatLighting(kit, renderer, fluorescents, steady, cast.earl.base)
    : null;

  const ready = pass === 1 ? Promise.resolve() : Promise.all([
    ...kit.pending,
    ...(finished ? Object.keys(cast).map(id => dressCineActor(id,cast[id],outfits[id] ?? {},
      {...context,gregDisguise:"external"},abort.signal)) : [
    dress("karen", cast.karen, outfits.karen, context, abort.signal),
    dress("kevin", cast.kevin, outfits.kevin, context, abort.signal),
    dress("player", cast.player, outfits.player, context, abort.signal),
    dressChapter2Actor(cast.greg, 0x20242e, "classic", "goldMirror", abort.signal),
    dressChapter2Actor(cast.earl, 0x162b54, "stripes", "silverMirror", abort.signal),
    ]),
  ]).then(() => {
    if (abort.signal.aborted) return;
    world.traverse(o => {
      if (o instanceof T.Mesh && o !== floor && !o.userData.noShadow && !o.material.transparent) {
        o.castShadow = o.receiveShadow = true;
      }
    });
  });

  const weight = context.reducedMotion || pass < 2 ? null
    : bakeWeight(t => checkpointPoses(motion.renderAt(t)), zeroToleranceLength);

  function renderAt(t, shot = null, elapsed = 0) {
    const s = motion.renderAt(t);
    const lock = s.id === "lockdown";
    const poseState = { t:s.t, still:steady, calm:!flashes, antenna:s.antenna, alarm:lock ? s.alarm : 0 };
    const poses = checkpointPoses(s);
    const samples = shot?.voice?.getChannelData(0);
    const center = samples ? voiceCenter(shot, elapsed) : null;
    const speaker = shot?.line?.split("_")[1]?.toLowerCase();
    const speech = center === null ? 0 : Math.min(1, 6.5*loudness(samples, center, 1650, 6));

    Object.keys(poses).forEach(id => {
      const [x, z, yaw, pitch] = poses[id];
      const actor = cast[id];
      const heard = center !== null && speaker === id;
      const [tip, roll] = weight ? weight(id, s.t) : [0, 0];
      const nod = heard && weight ? Math.min(0.014, 0.08 * loudness(samples, center, 7200, 24)) : 0;
      actor.base.position.set(x, 0, z);
      actor.base.rotation.y = yaw;
      actor.body.rotation.x = -pitch - tip - nod;
      // Peek round the cone on the suspension. The wheels stay planted.
      const peek = id === "greg" && weight ? s.peek + .28*s.bgPeek : 0;
      actor.body.rotation.z = roll + .29*peek;
      actor.body.position.x = -.49*peek;
      const duck = id === "greg" && weight ? .06*(1 - s.stache) - .14*s.peek : 0;
      actor.body.position.y = 1 - duck;

      // Follow the aisle, including the reverse when Kevin ducks behind the player.
      const travel = id === "greg" ? s.travel
        : id === "earl" ? 3.4*s.earlRoll + .72*s.earlClose
          : id === "karen" ? 2.28*s.karenIn + 1.4*s.crewOut + 2*s.karenRight
            : id === "kevin" ? 8.66*s.kevinOut - Math.hypot(2.55*s.kevinHide, 1.36*s.kevinHide**3)
              : 2.61*s.queue + 5.58*s.playerOut + 1.31*s.playerLeft;
      const steer = id === "greg" ? .72*s.panic - .48*Math.sin(2*Math.PI*s.retreat)
        : id === "player" ? -.53*s.playerAim : id === "karen" ? .36*s.karenTurn : 0;
      const glance = id === "greg" ? -.95*s.peek + .43*s.panic - .31*s.bgPeek
        : id === "kevin" ? -.4*s.faceEarl + .76*s.gulp + .42*s.kevinHide
          : id === "player" ? -.32*(s.earlRoll - s.playerTurn)
            : id === "earl" ? .24*s.warn : 0;
      const adjust = id === "karen" ? -.052*(s.karenIn-s.crewOut) : id === "kevin" ? .058*s.gulp : 0;
      actor.apply?.({ ...poseState, travel, steer, glance, adjust }, faceAt("zeroTolerance", id, s.t, heard ? speech : 0));
      if (actor.gaze) {
        actor.gaze.setDirection(new T.Vector3(Math.sin(glance), 0, -1).normalize());
      }
    });

    // Elevator doors slide open symmetrically behind Greg.
    doors.forEach((door, i) => {
      door.position.x = (i ? 1 : -1) * (0.86 + 1.68 * s.door);
    });

    // The cone follows the bumper while Greg turns, then stays put for his last peek.
    cone.position.set(s.cone[0], 0, s.cone[1]);
    cone.rotation.z = steady ? 0 : 0.046 * Math.sin(s.retreat * Math.PI * 3) * (1-s.retreat) * (s.retreat > 0 && s.retreat < 1 ? 1 : 0);

    // Searchlight sweeps the deck in Beat 1, then locks dead onto Kevin from Beat 5 onward.
    if (pass >= 3) {
      const [kx, kz] = poses.kevin;
      const sweepX = -3.8 + 7.6 * Math.sin(s.sweep * Math.PI);
      const sweepZ = -3.4 + 2.1 * Math.cos(s.sweep * Math.PI);
      const tx = s.spotLock > 0 ? sweepX + (kx - sweepX) * s.spotLock : sweepX;
      const tz = s.spotLock > 0 ? sweepZ + (kz - sweepZ) * s.spotLock : sweepZ;
      const power = s.id === "checkpoint" ? 52 : 18 + 66 * s.spotLock;
      if (updateLighting) {
        updateLighting({...poseState, searchTarget:[tx,.9,tz], searchPower:power, red:lock ? 1 : 0});
      } else {
        previewLights.spotlight.target.position.set(tx, .9, tz);
        previewLights.spotlight.intensity = power;
        previewLights.strobeLight.intensity = lock ? 28*s.alarm : 0;
      }
    }

    const rigState = { ...s, still: steady, steady, beacon: s.id === "lockdown", sweep: s.earlRoll < 1 };
    previewLights?.skyAt(steady ? 0 : s.t);
    gregRig.pose(rigState);
    // Let the lip lift the loose felt without covering up the syllable.
    gregRig.mustache.position.y += .052 + (speaker === "greg" && !steady ? .03*speech : 0);
    earlRig?.pose(rigState);
    checkpoint.pose(rigState);

    const [x, y, z, a, b, d, fov] = s.camera;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    camera.aspect = shotAspect(w, h, camera.aspect);
    camera.fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.max(1, 1.47 / camera.aspect)) * 180 / Math.PI;
    camera.position.set(x, y, z);
    camera.lookAt(a, b, d);
    camera.updateProjectionMatrix();

    if (lens) lens.draw(world, camera, {...s,still:steady,calm:!flashes});
    else renderer.render(world, camera);

    let clearance = Infinity;
    if (pass === 6) {
      const bounds = new T.Box3();
      world.traverseVisible(o => {
        if (!(o instanceof T.Mesh) || o.userData.backdrop) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        bounds.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
        clearance = Math.min(clearance, bounds.distanceToPoint(camera.position));
      });
    }
    return { ...s, poses, clearance, aspect: camera.aspect, fov: camera.fov };
  }

  async function warm(shots, signal, deadline = Infinity) {
    const until = Math.min(deadline, performance.now() + 6000);
    for (const shot of shots) {
      for (const part of [0, 0.5, 0.98]) {
        if (signal?.aborted || performance.now() >= until) return;
        renderAt(shot.startSec + (shot.pictureDuration ?? shot.duration) * part);
        await new Promise(done => setTimeout(done));
      }
    }
  }

  return {
    ready,
    warm,
    renderAt,
    render(shot, t) {
      const duration = shot.pictureDuration ?? zeroToleranceBeats.find(b => b.id === shot.id).duration;
      renderAt(shot.startSec + Math.min(t, duration - 0.00001), shot, t);
    },
    dispose() {
      abort.abort();
      motion.dispose();
      disposeRoof();
      for (const a of Object.values(cast)) a.dispose?.();
      for (const r of resources) r.dispose();
      renderer.resetState();
      renderer.dispose();
      renderer.forceContextLoss?.();
    },
  };
}
