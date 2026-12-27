import * as T from "three";
import { createLens } from "./cinematicLens.js";
import { voiceCenter, shotAspect } from "./shotTiming.js";
import { bakeWeight, faceAt, loudness } from "../ui/cupActing.js";
import { looks } from "../ui/cupLooks.js";
import { dress } from "./expressionCast.js";
import { footprint } from "../ui/cupOpeningShots.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { buildNightRoof, dressChapter2Actor, lightNightRoof } from "./nightRoof.js";
import { directZeroTolerance, zeroToleranceBeats } from "../ui/zeroToleranceShots.js";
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
  const lens = pass >= 5 ? own(createLens(renderer, "zeroTolerance")) : null;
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
  const { floor, doors, disposeRoof } = buildNightRoof(kit);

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
  const gregRig = buildGregRig(kit, cast.greg, pass);
  const earlRig = buildEarlRig(kit, cast.earl, pass);
  if (pass > 1) {
    box(cast.player.body, 0, 0.23, 0.96, 1.21, 0.27, 0.058, 0x162945);
    plaque(kit, cast.player.body, 0, 0.23, 0.994, 1.16, 0.23, [cupPlayerName()], "#162945", "#ffedb7", 0, 0.15);
  }

  // Lighting & atmosphere per pass.
  world.background = new T.Color(pass <= 2 ? 0x202634 : 0x0b1630);
  if (pass === 2 || pass === 3) world.overrideMaterial = own(new T.MeshStandardMaterial({ color: 0x8a8a8a }));
  const { spotlight, strobeLight, skyAt } = lightNightRoof(kit, renderer);

  const ready = pass === 1 ? Promise.resolve() : Promise.all([
    ...kit.pending,
    dress("karen", cast.karen, outfits.karen, context, abort.signal),
    dress("kevin", cast.kevin, outfits.kevin, context, abort.signal),
    dress("player", cast.player, outfits.player, context, abort.signal),
    dressChapter2Actor(cast.greg, 0x20242e, "classic", "goldMirror", abort.signal),
    dressChapter2Actor(cast.earl, 0x162b54, "stripes", "silverMirror", abort.signal),
  ]).then(() => {
    if (abort.signal.aborted) return;
    world.traverse(o => {
      if (o instanceof T.Mesh && o !== floor && !o.userData.noShadow && !o.material.transparent) {
        o.castShadow = o.receiveShadow = true;
      }
    });
  });

  /** Pure world poses [x, z, yaw, pitch] at state `s`. */
  function posesAt(s) {
    const gregX = s.peek - 5.15 * s.retreat + 0.36 * s.bgPeek;
    const gregZ = -2.35 + 0.45 * s.retreat;
    const gregYaw = Math.PI + 0.22 * s.panic + 0.24 * s.retreat - 0.18 * s.bgPeek;

    const karenX = 0.72 + 0.63 * s.crewOut;
    const karenZ = -7.35 + 2.55 * s.karenIn + 1.55 * s.crewOut;

    const playerX = -0.92 - 0.72 * s.crewOut;
    const playerZ = -7.55 + 2.35 * s.karenIn + 3.15 * s.crewOut;
    const playerYaw = Math.PI - 0.32 * s.crewOut + 0.46 * s.playerTurn;

    const kevinX = -0.12 + 0.28 * s.crewOut - 0.92 * s.kevinHide;
    const kevinZ = -9.05 + 2.15 * s.karenIn + 4.25 * s.crewOut - 0.7 * s.kevinHide;
    const kevinYaw = Math.PI - 0.34 * s.earlRoll + 0.28 * s.kevinHide;

    const earlX = 6.35 - 3.3 * s.earlRoll - 0.6 * s.earlClose;
    const earlZ = -0.85 + 1.3 * s.earlRoll - 0.6 * s.earlClose;
    const earlYaw = Math.PI / 2 - 0.58 * s.earlRoll;

    return {
      greg: [gregX, gregZ, gregYaw, 0.04 * Math.abs(s.panic)],
      earl: [earlX, earlZ, earlYaw, 0.03 * s.earlClose],
      karen: [karenX, karenZ, Math.PI - 0.12 * s.crewOut, 0],
      kevin: [kevinX, kevinZ, kevinYaw, 0],
      player: [playerX, playerZ, playerYaw, 0],
    };
  }

  const weight = context.reducedMotion || pass < 2 ? null : bakeWeight(t => posesAt(motion.renderAt(t)), 24);

  function renderAt(t, shot = null, elapsed = 0) {
    const s = motion.renderAt(t);
    const poses = posesAt(s);
    const samples = shot?.voice?.getChannelData(0);
    const center = samples ? voiceCenter(shot, elapsed) : null;
    const speaker = shot?.line?.split("_")[1]?.toLowerCase();

    Object.keys(poses).forEach((id, i) => {
      const [x, z, yaw, pitch] = poses[id];
      const actor = cast[id];
      const heard = center !== null && speaker === id;
      const [tip, roll] = weight ? weight(id, s.t) : [0, 0];
      const breath = weight ? Math.sin(s.t * 1.9 + i * 1.6) : 0;
      const nod = heard && weight ? Math.min(0.034, 0.17 * loudness(samples, center, 7200, 24)) : 0;
      actor.base.position.set(x, 0, z);
      actor.base.rotation.y = yaw;
      actor.body.rotation.x = -pitch - tip - nod - 0.0035 * breath;
      actor.body.rotation.z = roll;
      actor.body.position.y = 1 + 0.005 * breath;

      const travel = id === "greg" ? -5.15 * s.retreat
        : id === "earl" ? 3.85 * s.earlRoll + 0.65 * s.earlClose
          : id === "karen" ? 1.65 * s.karenIn + 2.55 * s.crewOut
            : id === "kevin" ? 1.15 * s.karenIn + 3.85 * s.crewOut
              : 1.45 * s.karenIn + 2.95 * s.crewOut;
      const steer = id === "greg" ? 0.55 * s.panic : 0;
      const glance = id === "player" && s.t >= 6.8 && s.t < 9.4 ? 0.28
        : id === "kevin" && s.t >= 13.1 ? -0.38
          : 0;
      const adjust = id === "karen" && s.t >= 6.5 && s.t < 9.4 ? -0.055 : 0;
      const talk = heard ? Math.min(1, 9 * loudness(samples, center, 2400, 6)) : 0;
      actor.apply?.({ travel, steer, glance, adjust }, faceAt("zeroTolerance", id, s.t, talk));
      if (actor.gaze) {
        actor.gaze.setDirection(new T.Vector3(Math.sin(glance), 0, -1).normalize());
      }
    });

    // Elevator doors slide open symmetrically behind Greg.
    doors.forEach((door, i) => {
      door.position.x = (i ? 1 : -1) * (0.86 + 1.68 * s.door);
    });

    // Traffic cone sits right in front of Greg — and gets dragged sideways when he retreats!
    cone.position.set(-5.15 * s.retreat, 0, -1.08 + 0.45 * s.retreat);
    cone.rotation.z = steady ? 0 : 0.055 * Math.sin(s.retreat * Math.PI * 3) * (s.retreat > 0 && s.retreat < 1 ? 1 : 0);

    // Searchlight sweeps the deck in Beat 1, then locks dead onto Kevin from Beat 5 onward.
    if (pass >= 3) {
      const [kx, kz] = poses.kevin;
      const sweepX = -3.8 + 7.6 * Math.sin(s.sweep * Math.PI);
      const sweepZ = -3.4 + 2.1 * Math.cos(s.sweep * Math.PI);
      const tx = s.spotLock > 0 ? sweepX + (kx - sweepX) * s.spotLock : sweepX;
      const tz = s.spotLock > 0 ? sweepZ + (kz - sweepZ) * s.spotLock : sweepZ;
      spotlight.target.position.set(tx, 0.9, tz);
      spotlight.intensity = s.t < 3.2 ? 52 : s.t >= 13.0 ? 84 * s.spotLock : 18;
      strobeLight.intensity = s.t >= 20.8 ? 28 * s.alarm : 0;
    }

    const rigState = { ...s, still: steady, steady };
    skyAt(steady ? 0 : s.t);
    gregRig.pose(rigState);
    earlRig.pose(rigState);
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

    if (lens) lens.draw(world, camera, s);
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
