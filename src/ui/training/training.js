import * as T from "three";
import { CONFIG } from "../../config.js";
import { CART_COLORS } from "../../../shared/palette.js";
import { initRapier, RAPIER } from "../../physics/rapierInstance.js";
import { createRendererAsync, createScene, createComposer, setupSceneEnvironment, updateViewport, applyArcadeColorGrade } from "../../scene.js";
import { loadLevel } from "../../levels/index.js";
import { createCart, resetCartTransientState, disposeCartMeshResources } from "../../entities.js";
import { prefetchRaveGltf, isRaveGltfSourceReady } from "../../carts/cartRaveGltf.js";
import { updateCartVisuals } from "../../carts/cart.js";
import { updateCartContactShadow, disposeContactShadow } from "../../contactShadows.js";
import { runFixedPhysicsStep } from "../../simulation.js";
import { isTouchDevice } from "../../utils.js";
import { setupInput, getAxis, getActiveGamepad, setupTouchControls, setTouchControlsVisible, setInputMode } from "../../input.js";
import { flashBoostActivate, flashBoostCancel } from "../../touchControls.js";
import { updateBlueLightVisuals } from "../../modes/blueLightVisuals.js";
import { updateCheckoutVisuals, clearCheckoutVisuals } from "../../modes/checkoutVisuals.js";
import { STORAGE_KEYS } from "../../utils/storage.js";
import { audioStore } from "../../stores/audioStore.js";
import { settingsStore } from "../../stores/settingsStore.js";
import { advanceLesson, beginLesson, lessons } from "./lessons.js";
import { createCourse } from "./course.js";
import { startCard, guide, endCard, showCoach, showResult } from "./guide.js";
import { coached, closes, createCoachDriver, createCoachScript } from "./coach.js";
import { applyCartPattern } from "../../carts/cartPatterns.js";
import { applyThemeColorToCache, buildCartThemeMaterialCache } from "../../carts/cartThemes.js";
import { setEmissiveTrimMul } from "../../carts/cartRaveGltf.js";
import { loadPlayerCustomization } from "../../carts/customization.js";
import { updateCartFace } from "../../carts/cartFace.js";
import { updateCupActor, disposeCupActor } from "../../carts/cupActors.js";

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("deck"));
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const byId = id => document.getElementById(id);
function leave(solo = false) {
  if (window.frameElement) window.frameElement.dispatchEvent(new Event(solo ? "training-solo" : "training-exit"));
  else location.replace("./");
}

const sounds = new Map();
function play(name) {
  const { isMuted, sfxVolume } = audioStore.getState();
  if (isMuted || !sfxVolume) return;
  if (!sounds.has(name)) sounds.set(name, new Audio("./sounds/" + name + ".opus"));
  const audio = sounds.get(name);
  audio.volume = Math.min(1, sfxVolume * .7);
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

function paint(cart, hex, pattern) {
  cart.cartColor = hex;
  cart.cartPatternId = pattern;
  applyCartPattern(cart.mesh, pattern, hex, { allowFoil: true, allowWebGpuTsl: true });
  cart._materialCache = buildCartThemeMaterialCache(cart.mesh);
  setEmissiveTrimMul(cart._materialCache, pattern, cart.mesh);
  applyThemeColorToCache(cart._materialCache, "rave", hex);
}

/** Kevin comes back from the fall on one wheel that doesn't match. */
function createWheelSwap(cart) {
  const wheel = /** @type {T.Mesh | undefined} */ (cart.mesh.getObjectByName("tripo_part_1"));
  const original = wheel && !Array.isArray(wheel.material) ? wheel.material : null;
  /** @type {T.MeshStandardMaterial | null} */
  let spare = null;
  return {
    set(mismatched) {
      if (!wheel || !original) return;
      if (mismatched && !spare) {
        spare = /** @type {T.MeshStandardMaterial} */ (original.clone());
        spare.color.setHex(CART_COLORS.neonOrange.hex);
      }
      wheel.material = mismatched ? spare : original;
    },
    dispose() {
      if (wheel && original) wheel.material = original;
      spare?.dispose();
      spare = null;
    },
  };
}

function place(cart, x, z, yaw) {
  resetCartTransientState(cart);
  cart.body.setTranslation({ x, y: .5, z }, true);
  cart.body.setRotation({ x: 0, y: Math.sin(yaw/2), z: 0, w: Math.cos(yaw/2) }, true);
  cart.lastRamTimeMs = 0;
  cart.lastHopAtMs = -Infinity;
}

async function start() {
  const scene = createScene();
  const camera = new T.PerspectiveCamera(59, innerWidth / innerHeight, .1, 1000);
  let unloaded = false;
  let disposed = false;
  let frameId = 0;
  let renderer, world, eventQueue, level, composer, course, wheelSwap, carts, bot, resize;
  addEventListener("pagehide", event => {
    cancelAnimationFrame(frameId);
    sounds.forEach(sound => sound.pause());
    if (event.persisted) return;
    unloaded = true;
    if (disposed) return;
    disposed = true;
    if (resize) removeEventListener("resize", resize);
    if (bot) disposeCupActor(bot);
    clearCheckoutVisuals();
    if (course) course.dispose();
    if (wheelSwap) wheelSwap.dispose();
    if (carts) {
      for (const cart of carts) {
        if (cart.mesh) {
          scene.remove(cart.mesh);
          disposeCartMeshResources(cart.mesh, cart._materialCache);
        }
        if (cart.contactShadow) {
          scene.remove(cart.contactShadow);
          disposeContactShadow(cart.contactShadow);
        }
      }
    }
    if (level) level.dispose();
    composer?.dispose?.();
    scene.environment?.dispose?.();
    eventQueue?.free();
    world?.free();
    renderer?.dispose();
  });

  [renderer] = await Promise.all([createRendererAsync(canvas), initRapier(), prefetchRaveGltf()]);
  if (unloaded) {
    renderer.dispose();
    return;
  }
  if (!isRaveGltfSourceReady()) throw Error("Cart model unavailable");
  setupSceneEnvironment(renderer, scene);
  world = new RAPIER.World({ x: 0, y: CONFIG.gravity, z: 0 });
  const dt = world.timestep = CONFIG.fixedTimeStep;
  eventQueue = new RAPIER.EventQueue(true);
  level = await loadLevel("zanzibar", scene, world, CONFIG);
  if (unloaded) {
    level.dispose();
    scene.environment?.dispose?.();
    eventQueue.free();
    world.free();
    renderer.dispose();
    return;
  }
  const comp = createComposer(renderer, scene, camera);
  composer = comp.composer;
  const { bloomPass, arcadePass, fxaaPass } = comp;
  applyArcadeColorGrade(arcadePass, "zanzibar");
  resize = () => updateViewport(renderer, camera, composer, arcadePass, fxaaPass, bloomPass);
  resize();
  addEventListener("resize", resize);

  course = createCourse(scene);
  const remoteInputs = new Map();
  const look = loadPlayerCustomization();
  // Kevin arrives in his own paint and copies the player's after the ram lesson.
  const kevinHex = look.hex === CART_COLORS.blue.hex ? CART_COLORS.green.hex : CART_COLORS.blue.hex;
  carts = [look.hex, kevinHex].map((color, slotIndex) => createCart({
    scene, world, color, slotIndex, themeId: "rave", label: slotIndex ? "KEVIN" : "YOU",
    sunglassesStyle: slotIndex ? "blueMirror" : look.sunglassesStyle,
    spawn: { x: 14, y: .5, z: 18 - slotIndex * 22 }, spawnYaw: 0,
  }));
  const [player, botCart] = carts;
  bot = botCart;
  wheelSwap = createWheelSwap(bot);
  player.humanDriver = true;
  paint(player, look.hex, look.pattern);
  let script = createCoachScript();
  const driver = createCoachDriver(bot);
  const kevinSlot = { kind: "npc", name: "Kevin" }, running = { phase: "running" };
  let copying = null;
  const passed = new Set();
  let state, active, outcome, resultTime, finished, hop, now = 2000, accumulator = 0;
  const chase = new T.Vector3(), aim = new T.Vector3(), heading = new T.Euler(0, 0, 0, "YXZ");
  const velocity = new T.Vector3();
  let cameraYaw = 0, reveal = 0;

  function reset(index, recover = false) {
    if (!recover) state = beginLesson(index);
    state.hit = state.charging = state.tooQuick = false;
    if (recover && index === 0) state.cleared = Math.min(state.cleared, 2);
    if (touch) setTouchControlsVisible(true);
    outcome = null;
    finished = false;
    hop = false;
    accumulator = 0;
    cameraYaw = 0;
    reveal = recover ? 0 : 1;
    const axis = getAxis();
    state.waiting = Math.abs(axis.forward) > .05 || Math.abs(axis.turn) > .05 || axis.boostHeld;
    const kevin = coached(index);
    active = kevin ? carts : [player];
    bot.body.setEnabled(kevin);
    bot.mesh.visible = kevin;
    if (bot.contactShadow) bot.contactShadow.visible = kevin;
    place(player, state.x, state.z, 0);
    if (kevin) {
      if (copying !== index > 3) {
        copying = index > 3;
        paint(bot, copying ? look.hex : kevinHex, copying ? look.pattern : "checker");
        wheelSwap.set(copying);
      }
      const mark = driver.begin(state, now);
      place(bot, mark.x, mark.z, mark.yaw);
    }
    script.begin(index, now, { ramPassed: passed.has(3) });
    showCoach(script.line);
    clearCheckoutVisuals();
    course.reset(state);
    startCard(state, passed);
    canvas.focus();
  }
  function retry() {
    if (!finished) return reset(state.index);
    const first = lessons.findIndex((_, i) => !passed.has(i));
    if (first < 0) {
      passed.clear();
      script = createCoachScript();
    }
    reset(Math.max(0, first));
  }
  function skip() {
    if (finished) return;
    if (state.index + 1 < lessons.length) return reset(state.index + 1);
    finished = true;
    setTouchControlsVisible(false);
    showCoach("");
    endCard(passed);
  }
  function practice() { if (finished) reset(lessons.length); }
  function requestHop() { if (!finished && !outcome) hop = true; }
  // Parent input already polls the same pad. Only keyboard events need
  // forwarding, otherwise a single controller press toggles mute twice.
  setupInput(canvas, () => leave(), () => {}, requestHop, () => {});
  addEventListener("storage", event => {
    if (event.key !== STORAGE_KEYS.muted) return;
    const isMuted = event.newValue === "true";
    audioStore.setState({ isMuted });
    if (isMuted) sounds.forEach(sound => sound.pause());
  });
  const touch = isTouchDevice();
  document.documentElement.classList.toggle("is-touch", touch);
  if (touch) {
    setInputMode("touch");
    setupTouchControls({ onHop: requestHop });
  }
  byId("again").onclick = byId("repeat").onclick = retry;
  byId("next").onclick = skip;
  byId("practice").onclick = practice;
  byId("solo").onclick = () => leave(true);
  addEventListener("keydown", event => {
    if (event.repeat || event.target instanceof HTMLButtonElement) return;
    if (event.code === "KeyM") window.frameElement?.dispatchEvent(new Event("training-mute"));
    if (event.code === "KeyP") practice();
    if (event.code === "KeyR") retry();
    if (event.code === "KeyN") skip();
    if (event.code === "Enter" && finished) leave(true);
  });
  let previous = getActiveGamepad()?.buttons.map(b => b.pressed) ?? [];
  function shortcuts() {
    const buttons = getActiveGamepad()?.buttons;
    if (!buttons) return;
    const pressed = i => buttons[i]?.pressed && !previous[i];
    if (pressed(2)) retry();
    else if (finished && pressed(3)) practice();
    else if (finished && pressed(0)) leave(true);
    else if (finished && pressed(1)) leave();
    else if (pressed(5)) skip();
    previous = buttons.map(b => b.pressed);
  }

  function step(axis) {
    now += dt * 1000;
    if (state.waiting) {
      state.waiting = Math.abs(axis.forward) > .05 || Math.abs(axis.turn) > .05 || axis.boostHeld;
      hop = false;
      return;
    }
    const pos = player.body.translation();
    const ground = level.aiHazards.podiumFloorY(pos.x, pos.z);
    if (hop && pos.y < ground + .65 && now - player.lastHopAtMs >= CONFIG.cart.hop.cooldownMs) {
      player.lastHopAtMs = now;
      player.hopAwaitingLand = true;
      player.hopAirborne = false;
      player.body.applyImpulse({ x: 0, y: CONFIG.cart.hop.impulse, z: 0 }, true);
      play("Hop");
    }
    hop = false;

    // Feed a local input sample to this private world. No match lifecycle,
    // scoring store, transport, or campaign progression runs in training.
    const move = coached(state.index) && driver.update(player, now, dt);
    if (move) play(move);
    const boosting = player.ramBoostActiveUntilMs > now;
    runFixedPhysicsStep({
      world, eventQueue, remoteInputs, allCarts: active, localCart: player, isHost: true, dt, now,
      callbacks: { onBoostCancel: flashBoostCancel },
      localInputOverride: { throttle: axis.forward, steer: axis.turn, nitro: axis.boostHeld },
    });
    if (!boosting && player.ramBoostActiveUntilMs > now) {
      play("Boost");
      flashBoostActivate();
    }
    const hit = state.hit;
    const pickups = state.rush?.slots[0].load ?? state.cleared;
    outcome = advanceLesson(state, player, bot, now, dt);
    if (state.hit && !hit) play("cart-crash");
    script.update(state.index, outcome === "passed", now);
    showCoach(script.line);
    if ((state.rush?.slots[0].load ?? state.cleared) > pickups && !outcome) play("stamp-ready");
    if (outcome) {
      resultTime = now;
      if (outcome === "passed") {
        passed.add(state.index);
        play(state.index === 5 ? "unlock" : "stamp-chapter");
      }
      guide(state, axis, player, now);
      showResult(state.index, outcome);
    }
  }

  function draw(delta) {
    for (const cart of active) {
      const pos = cart.body.translation();
      cart.mesh.position.set(pos.x, pos.y + CONFIG.cart.visualOffset, pos.z);
      cart.mesh.quaternion.copy(cart.body.rotation());
      velocity.copy(cart.body.linvel());
      updateCartVisuals(cart.mesh, velocity, outcome ? 0 : delta, now);
      updateCartFace(cart, now, true);
      if (cart.contactShadow) updateCartContactShadow(cart.contactShadow, {
        x: pos.x, z: pos.z, heightAboveFloor: pos.y,
        yaw: heading.setFromQuaternion(cart.mesh.quaternion).y,
      });
    }
    if (active.includes(bot)) {
      updateCupActor(bot, kevinSlot, 1, running, { imitation: copying ? 2 : 0 }, false, now, delta, reduced.matches);
    }
    const yaw = heading.setFromQuaternion(player.mesh.quaternion).y;
    cameraYaw += Math.atan2(Math.sin(yaw - cameraYaw), Math.cos(yaw - cameraYaw)) * (1 - Math.exp(-10 * delta));
    const p = player.mesh.position;
    // Settle onto the driving line as each lesson opens, with no input lock.
    const steady = reduced.matches || settingsStore.getState().steadyCamera;
    reveal = steady ? 0 : reveal * Math.exp(-5 * delta);
    const distance = (camera.aspect < 1 ? 10 : 7.1) + 1.5 * reveal;
    chase.set(Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
    camera.position.copy(p).addScaledVector(chase, distance);
    camera.position.y = 4.15 + (p.y - 1.2) * .3 + 1.1 * reveal;
    aim.copy(p).addScaledVector(chase, -4);
    aim.y = 1.1 + (p.y - 1.2) * .2;
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    level.update(now);
    level.updateCameraVisibility(camera);
    course.update(state);
    updateCheckoutVisuals(state.rush, scene, 0, reduced.matches, camera.position);
    updateBlueLightVisuals(state.zone, scene, now, CONFIG.modes.blueLightSpecial.radiusM, level.aiHazards.podiumFloorY, camera.position);
    composer.render(delta);
  }

  let last = performance.now();
  function frame(time) {
    const delta = Math.max(0, Math.min((time - last) / 1000, .1));
    last = time;
    shortcuts();
    if (!finished && !document.hidden) {
      const axis = getAxis();
      if (outcome) {
        now += delta * 1000;
        if (outcome === "passed") {
          if (now - resultTime > (closes(state.index) ? 2300 : 1450)) skip();
        } else if (now - resultTime > 550) reset(state.index, true);
      } else {
        accumulator += delta;
        while (accumulator >= dt && !outcome) {
          step(axis);
          accumulator -= dt;
        }
        if (!outcome) guide(state, axis, player, now);
      }
      draw(delta);
    }
    frameId = requestAnimationFrame(frame);
  }
  reset(0);
  draw(0);
  byId("loading").hidden = true;
  document.querySelector("main").hidden = false;
  frameId = requestAnimationFrame(frame);
  addEventListener("pageshow", event => {
    if (!event.persisted) return;
    last = performance.now();
    frameId = requestAnimationFrame(frame);
  });
}

start().catch(error => {
  console.error(error);
  byId("loading").textContent = "Could not load training. Return to the menu and try again.";
});
