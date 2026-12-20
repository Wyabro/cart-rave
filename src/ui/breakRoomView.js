import { getQualityKnobs } from "../utils/qualityTiers.js";
// The break room is a local menu scene. It owns no match, simulation or rewards.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildBreakRoom } from "../levels/breakRoom.js";
import { createBreakRoomDrive } from "../progression/breakRoomDrive.js";
import { createCupActor, replacesCargo } from "../carts/cupCast.js";
import { loadPlayerCustomization } from "../carts/customization.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "./cartPreviewGltf.js";
import { syncPreviewBasketOnCart, removeThemedBasketFromCart } from "../effects/basketVisuals.js";
import { updateCartVisuals } from "../carts/cart.js";
import { getActiveGamepad } from "../input.js";
import { CART_COLORS } from "../config.js";

const anchors = { clock: -5.9, schedule: -3.1, locker: 3.1, arcade: 5.9 };
const deadZone = n => Math.abs(n) > .18 ? n : 0;

function addCart(scene, cart, look, id, reducedMotion) {
  preparePreviewCartGltf(cart, "rave", look.hex, look.pattern);
  const actor = createCupActor(id, { isRave: true, reducedMotion, uniform: look.uniform });
  if (id === "player" && !replacesCargo(look.uniform)) syncPreviewBasketOnCart(cart, look.basketId);
  cart.add(actor.group);
  const hub = new THREE.Group();
  cart.position.y = 1.26;
  hub.add(cart);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 24),
    new THREE.MeshBasicMaterial({ color: 0x150d20, transparent: true, opacity: .48, depthWrite: false }),
  );
  shadow.scale.set(1.08, 1.35, 1);
  shadow.position.y = .018;
  shadow.rotation.x = -Math.PI / 2;
  hub.add(shadow);
  scene.add(hub);
  return {
    hub, actor, cart,
    dispose() {
      hub.removeFromParent();
      shadow.geometry.dispose();
      shadow.material.dispose();
      actor.dispose();
      // Invalidate the preview basket callback if the player left during asset loading.
      delete cart.userData._themedBasketMountSeq;
      removeThemedBasketFromCart(cart);
      disposePreviewCartGltf(cart);
    },
  };
}

export function createBreakRoomView(canvas, progress, actions) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const room = buildBreakRoom(progress);
  const { scene } = room;
  const camera = new THREE.PerspectiveCamera(46, 1, .12, 60);
  const controls = new Set();
  let lastFrame = performance.now();
  const velocity = new THREE.Vector3();
  const target = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 4.8);
  const point = new THREE.Vector3();
  const pointer = new THREE.Vector2();
  const equipment = loadPlayerCustomization();
  let drive = createBreakRoomDrive(scene, progress);
  let player, gary, env;
  let driveSession = 0;
  let driving = false, disposed = false, loadingGary = false;
  let selected = "clock", elapsed = 0, raf = 0, message = "";
  let width = 0, height = 0, activeButton = false;
  const pose = { x: 0, y: 4.1, z: 10.5, tx: 0, ty: 1.25, tz: -2.5, fov: 46 };

  async function loadCart(id, session = driveSession) {
    const look = id === "player" ? equipment : {
      hex: CART_COLORS.green.hex, pattern: "classic", sunglassesStyle: "goldMirror",
    };
    const cart = await loadPreviewCartGltf("rave", look.sunglassesStyle);
    if (disposed || (id === "gary" && (!driving || session !== driveSession))) {
      disposePreviewCartGltf(cart);
      return;
    }
    if (!env) {
      // GLTF chrome and mirrored glasses need their own environment in this context.
      const studio = new RoomEnvironment();
      const generator = new THREE.PMREMGenerator(renderer);
      env = generator.fromScene(studio, .04);
      studio.dispose();
      generator.dispose();
      scene.environment = env.texture;
      scene.environmentIntensity = .3;
    }
    const actor = addCart(scene, cart, look, id, progress.reducedMotion);
    if (id === "player") player = actor;
    else {
      gary = actor;
      gary.hub.position.set(-5, .01, .15);
      gary.hub.scale.setScalar(.285);
      gary.hub.rotation.y = -2.35;
    }
  }
  const ready = loadCart("player");

  function stationAt(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    if (!ray.ray.intersectPlane(plane, point) || point.y < .08 || point.y > 3.65) return null;
    return Object.keys(anchors).find(id => Math.abs(anchors[id] - point.x) < 1.22);
  }

  canvas.onpointermove = e => {
    if (driving) return;
    const id = stationAt(e);
    canvas.style.cursor = id ? "pointer" : "";
    if (id && e.pointerType === "mouse" && (e.movementX || e.movementY)) actions.select(id);
  };
  canvas.onclick = e => {
    if (driving) return;
    const id = stationAt(e);
    if (id) actions.activate(id);
  };

  function frame(now = performance.now()) {
    if (disposed) return;
    const dt = THREE.MathUtils.clamp((now - lastFrame) / 1000, 0, .075);
    lastFrame = now;
    elapsed += dt;
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) {
      width = Math.max(1, canvas.clientWidth);
      height = Math.max(1, canvas.clientHeight);
      camera.aspect = width / height;
      renderer.setPixelRatio(Math.min(getQualityKnobs().pixelRatioCap, devicePixelRatio, 1.5, 2000 / width));
      renderer.setSize(width, height, false);
    }
    const pad = driving ? getActiveGamepad() : null;
    const button = i => pad?.buttons[i]?.pressed;
    const key = (a, b, i) => Number(controls.has(a) || controls.has(b) || !!button(i));
    const state = drive.step(dt, driving ? {
      steer: key("KeyD","ArrowRight",15) - key("KeyA","ArrowLeft",14) || deadZone(pad?.axes[0] || 0),
      throttle: key("KeyW","ArrowUp",12) - key("KeyS","ArrowDown",13)
        || (pad?.buttons[7]?.value || 0) - (pad?.buttons[6]?.value || 0) || -deadZone(pad?.axes[1] || 0),
      boost: controls.has("Space") || !!button(0),
    } : {});
    let nearby;
    if (driving && state.z < -3.05) nearby = Object.keys(anchors).find(id => Math.abs(anchors[id] - state.x) < 1.25);
    const nextMessage = state.notice || (nearby ? "ENTER / X · " + nearby.toUpperCase() : "");
    if (message !== nextMessage) {
      message = nextMessage;
      actions.notice(message);
    }
    const interact = controls.has("Enter") || !!button(2);
    if (nearby && interact && !activeButton) {
      actions.activate(nearby);
      if (disposed) return;
    }
    activeButton = interact;
    if (state.miniGary && !loadingGary) {
      loadingGary = true;
      loadCart("gary").catch(error => console.error("[Break room] vending cart", error));
    }
    if (player) {
      player.hub.position.set(state.x, .01, driving ? state.z : .85);
      player.hub.rotation.y = driving ? state.yaw : 2.56;
      player.hub.scale.setScalar(driving ? .49 : .66);
      velocity.set(-Math.sin(state.yaw) * state.speed, 0, -Math.cos(state.yaw) * state.speed);
      updateCartVisuals(player.cart, velocity, dt, elapsed * 1000);
      player.actor.update(dt, elapsed, "idle");
    }
    if (gary) {
      const mini = drive.mini;
      gary.hub.position.set(mini.x, .01 + mini.y, mini.z);
      gary.hub.rotation.y = mini.yaw;
      gary.actor.update(dt, elapsed, "idle");
    }
    room.update(dt, elapsed);

    const shift = anchors[selected] || 0;
    const lerp = progress.reducedMotion || elapsed < .01 ? 1 : 1 - Math.exp(-dt * 10);
    const narrow = Math.max(0, 1.65 / camera.aspect - 1);
    const portrait = THREE.MathUtils.clamp((1 - camera.aspect) * 2, 0, 1);
    // Move the camera a short distance on focus. Activating a control skips travel.
    const follow = driving ? (camera.aspect < 1 ? .9 : .46) : 0;
    const x = driving ? state.x * follow : shift * .065;
    const z = driving ? 10.9 + state.z * .66 + portrait * 1.3 : 10.5 + narrow * 5.15;
    const y = driving ? 4.85 : 4.1 + Math.min(.38, narrow * .4);
    const tx = driving ? state.x * follow : shift * (.057 + portrait * .34);
    const tz = driving ? state.z * .67 - .65 : -2.5;
    pose.x += (x - pose.x) * lerp;
    pose.y += (y - pose.y) * lerp;
    pose.z += (z - pose.z) * lerp;
    pose.tx += (tx - pose.tx) * lerp;
    pose.ty += ((driving ? .85 : 1.25 - portrait * 1.22) - pose.ty) * lerp;
    pose.tz += (tz - pose.tz) * lerp;
    pose.fov += ((driving ? 55 + portrait * 6 : 46) - pose.fov) * lerp;
    camera.position.set(pose.x, pose.y, pose.z);
    camera.lookAt(target.set(pose.tx, pose.ty, pose.tz));
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  frame();
  return {
    ready,
    focus(id) { selected = id; },
    drive(on) {
      driving = on;
      room.setDriving();
      controls.clear();
      if (!on) {
        driveSession++;
        drive.dispose();
        drive = createBreakRoomDrive(scene, progress);
        gary?.dispose();
        gary = null;
        loadingGary = false;
      }
    },
    key(code, down) { if (down) controls.add(code); else controls.delete(code); },
    clearKeys() { controls.clear(); },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      player?.dispose();
      gary?.dispose();
      env?.dispose();
      drive.dispose();
      room.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
