import { play, settings } from "./play.mjs";
import { getRoundState } from "../../src/stores/gameStore.js";
import { CONFIG } from "../../src/config.js";
import { RAPIER, getRapierBuild } from "../../src/physics/rapierInstance.js";
import { state, changes, pose, fingerprint, methods, colliderMethods, encode, decode } from "./tape.mjs";
import { reads, replayBots } from "./reads.mjs";
import { getZoneWireState } from "../../src/modes/blueLightSpecial.js";
import { ROUND_DURATION_MS } from "../../shared/roundConstants.js";
import { getCurrentLevelId } from "../../src/levels/levelManager.js";
import { arenaSource } from "../../src/physics/arenaHazards.js";
import { getAiAxis } from "../../src/bots/brain.js";
import { getActiveAiDifficulty } from "../../src/aiDifficulty.js";
import { resolveNpcChargeHold } from "../../src/bots/boost.js";
// A dead recorder keeps the game running, so it must never throw into a bot decision.
reads.record = (kind, value) => {
  if (frame && !api.done)
    guard(() =>
      frame.reads.push([
        kind,
        kind === "peels" && Array.isArray(value)
          ? value.map((peel) => ({ x: peel.x, z: peel.z }))
          : (kind === "zone" || kind === "delivery") && value ? { ...value } : value,
      ]),
    );
};
function hasFunctions(value) {
  return typeof value === "function"
    || (!!value && typeof value === "object" && Object.values(value).some(hasFunctions));
}
let config;
const api = (window.replay01 = {});
const request = window.replayRequest;
const playback = request?.play
  ? JSON.parse(await (await fetch("/replay-input.ccr")).text(), decode)
  : null;
let tape,
  prior,
  inside = false,
  pending = [],
  restore = [],
  frame;
function stop(reason, error) {
  for (const undo of restore) undo();
  restore = [];
  api.reason = reason;
  if (error) api.error = String(error.stack || error);
  api.done = true;
}
function guard(fn) {
  try {
    return fn();
  } catch (error) {
    stop(request.play ? "verification failed" : "capture failed", error);
  }
}
function start(args, carts) {
  if (getCurrentLevelId() !== request.level)
    throw Error("Wrong arena " + getCurrentLevelId());
  config = settings();
  tape = {
    format: 6,
    multiplayer: request.multiplayer,
    level: request.level,
    rules: request.rules,
    build: request.build,
    variant: getRapierBuild(),
    version: RAPIER.version(),
    dt: args.dt,
    startedAtMs: getRoundState().startedAtMs,
    // Loading an arena changes these. The Node runner has no arena to load.
    arena: structuredClone({ record: CONFIG.record, booth: CONFIG.booth, fall: CONFIG.fall, spawnRingRadius: CONFIG.cart.spawnRingRadius }),
    // Numbers only. An arena that also publishes functions needs the browser runner.
    ...(hasFunctions(arenaSource.hazards) ? {} : { hazards: arenaSource.hazards }),
    snapshot: Array.from(args.world.takeSnapshot()),
    roster: carts.map((c) => [c.slotIndex, c.body.handle, c.collider.handle]),
    local: args.localCart?.slotIndex,
    npcs: args.npcs.map((c) => c.slotIndex),
    frames: new Array(Math.min(request.limit, 10000)),
  };
  api.steps = 0;
  prior = carts.map(() => ({}));
  // Only observe mutations made between fixed steps (e.g. hop and respawn).
  for (const c of carts)
    for (const name of methods) {
      const body = c.body,
        original = body[name];
      if (typeof original !== "function") continue;
      const own = Object.hasOwn(body, name);
      body[name] = function (...params) {
        if (!inside)
          guard(() =>
            pending.push([c.slotIndex, name, structuredClone(params)]),
          );
        return original.apply(this, params);
      };
      restore.push(() => {
        if (own) body[name] = original;
        else delete body[name];
      });
    }
  // Props share the Rapier solver. Even a non-cart collision can change contact order.
  const cartHandles = new Set(carts.map((c) => c.body.handle));
  function observeProp(target, key, kind) {
    const original = target[key];
    target[key] = function (...params) {
      guard(() =>
        pending.push([target.handle, key, structuredClone(params), kind]),
      );
      return original.apply(this, params);
    };
    restore.push(() => {
      delete target[key];
    });
  }
  args.world.forEachRigidBody((body) => {
    if (cartHandles.has(body.handle) || body.isFixed()) return;
    for (const key of methods)
      if (typeof body[key] === "function") observeProp(body, key, "prop");
    for (let i = 0; i < body.numColliders(); i++) {
      const collider = body.collider(i);
      for (const key of colliderMethods)
        if (typeof collider[key] === "function") observeProp(collider, key, "shape");
    }
  });
  const begin = performance.now();
  const timer = setInterval(
    () =>
      guard(() => {
        const round = getRoundState();
        api.phase = round.phase;
        api.duration = performance.now() - begin;
        if (round.phase !== "running" || api.duration >= ROUND_DURATION_MS) {
          tape.finalScores = round.scores;
          stop(round.phase === "running" ? "regulation" : round.phase);
        }
      }),
    100,
  );
  restore.push(() => clearInterval(timer));
  api.export = () =>
    JSON.stringify(
      { ...tape, frames: tape.frames.slice(0, api.steps) },
      encode,
    );
}
export function drive(run, args) {
  if (!request) return run(args);
  if (api.done) {
    // Never fall through to a live step after isolated verification.
    if (!request.play) return run(args);
    return;
  }
  if (!args.isHost) {
    if (tape) stop("migration");
    return run(args);
  }
  const beforeCapture = performance.now();
  const round = getRoundState();
  if (round.phase !== "running") {
    if (tape) stop(round.phase);
    return run(args);
  }
  const carts = args.allCarts.filter((c) => c?.body);
  if (request.play) {
    api.source = playback.build;
    if (getCurrentLevelId() !== playback.level) {
      stop("verification failed", new Error("Wrong playback arena"));
      return;
    }
    guard(() =>
      play(
        run,
        args,
        playback,
        api,
        request.ai ? replayBots(getAiAxis, resolveNpcChargeHold) : null,
      ),
    );
    if (!api.error) stop("playback");
    return;
  }
  const cb = args.callbacks;
  const wrapped = guard(() => {
    if (!tape) start(args, carts);
    if (
      carts.length !== prior.length ||
      carts.some(
        (c, i) =>
          c.body.handle !== tape.roster[i][1] ||
          c.slotIndex !== tape.roster[i][0],
      )
    ) {
      stop("roster boundary");
      return;
    }
    frame = {
      now: args.now,
      roundNowMs: args.roundNowMs,
      modifiers: config.map(({ obj, key, base }) =>
        obj[key] === base ? null : obj[key] / base,
      ),
      spills: {},
      spillOps: {},
      spillState: {},
      zone: getZoneWireState(),
      scores: round.scores,
      suddenDeath: round.isSuddenDeath,
      ops: pending,
      reads: [],
      ai: [],
      difficulty: getActiveAiDifficulty(),
      delta: carts.map((c, i) => state(c, prior[i])),
      remote: [],
    };
    if (request.captureInput) api.difficulty = frame.difficulty;
    pending = [];
    return {
      ...args,
      callbacks: {
        ...cb,
        onSpill(c, nowMs) {
          const offset = pending.length;
          // A Spill Bonus also changes the attacker here, inside the step.
          const before = guard(() => carts.map((cart) => state(cart)));
          cb.onSpill(c, nowMs);
          if (before)
            guard(() => (frame.spillState[c.slotIndex] = changes(carts, before)));
          guard(() => (frame.spillOps[c.slotIndex] = pending.splice(offset)));
          guard(() => (frame.spills[c.slotIndex] = c.spillBoostUntilMs));
        },
        onHostObjectiveStep(allCarts, dt) {
          if (!cb.onHostObjectiveStep) return;
          const before = guard(() => allCarts.map((c) => (c ? state(c) : null)));
          cb.onHostObjectiveStep(allCarts, dt);
          if (before)
            guard(() => {
              const patch = changes(allCarts, before);
              if (patch.length) frame.objective = patch;
            });
        },
        getAxis() {
          const axis = cb.getAxis();
          guard(() => {
            frame.axis = { ...axis };
            if (request.captureInput) {
              frame.rawInput = { ...globalThis.replayRaw, time: performance.now(),
                polls: globalThis.replayPolls?.splice(0) ?? [] };
            }
          });
          return axis;
        },
        resolveCartForConn(id) {
          const c = cb.resolveCartForConn(id);
          if (c?.body)
            guard(() => {
              const { throttle, steer, nitro } = args.remoteInputs.get(id);
              frame.remote.push([c.slotIndex, { throttle, steer, nitro }]);
            });
          return c;
        },
        getAiAxis(now, c) {
          const before = guard(() => state(c));
          const axis = cb.getAiAxis(now, c);
          if (before)
            guard(() =>
              frame.ai.push([c.slotIndex, { ...axis }, state(c, before)]),
            );
          return axis;
        },
      },
    };
  });
  if (!wrapped) return run(args);
  const beforeRun = performance.now();
  inside = true;
  try {
    run(wrapped);
  } finally {
    inside = false;
  }
  const afterRun = performance.now();
  if (!api.done)
    guard(() => {
      prior = carts.map((c) => state(c));
      frame.poses = carts.map(pose);
      frame.hash = fingerprint(carts, frame.poses, frame.scores);
      tape.frames[api.steps++] = frame;
      if (api.steps > 1)
        api.bookkeepingMs =
          (api.bookkeepingMs ?? 0) +
          beforeRun -
          beforeCapture +
          performance.now() -
          afterRun;
      if (api.steps >= request.limit) stop("limit");
    });
  frame = null;
}
