import { getQualityKnobs } from "../utils/qualityTiers.js";
// The break room is a local menu scene. It owns no match, simulation or rewards.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildBreakRoom } from "../levels/breakRoom.js";
import { staffParking, createBreakRoomDrive } from "../progression/breakRoomDrive.js";
import { createCupActor, replacesCargo } from "../carts/cupCast.js";
import { looks } from "./cupLooks.js";
import { complaintForm } from "../effects/complaintForm.js";
import { loadSoup } from "../levels/produceProps.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf, prefetchPreviewCartGltf } from "./cartPreviewGltf.js";
import { syncPreviewBasketOnCart, removeThemedBasketFromCart } from "../effects/basketVisuals.js";
import { updateCartVisuals } from "../carts/cart.js";
import { getActiveGamepad } from "../input.js";
import { playCheckoutBell } from "../sfxSynth.js";
import { createBreakRoomSounds } from "./breakRoomSounds.js";

const anchors = { clock: -5.9, schedule: -3.1, locker: 3.1, arcade: 5.9 };
const deadZone = n => Math.abs(n) > .18 ? n : 0;

function addCart(scene, cart, look, id, progress) {
  preparePreviewCartGltf(cart, "rave", look.hex, look.pattern);
  const actor = createCupActor(id, { isRave: true, reducedMotion:progress.reducedMotion, uniform:look.uniform, imitation:progress.imitation, complaints:progress.complaints });
  if ((id === "player" && !replacesCargo(look.uniform)) || (id === "kevin" && progress.imitation >= 4)) syncPreviewBasketOnCart(cart, look.basketId);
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
  const room = buildBreakRoom(progress, {
    stock: ["vending", "coffee", "cooler", "cup", "bin", "toolcart", "wetfloor", "tug"],
    cartSource: prefetchPreviewCartGltf("rave"),
  });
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
  const outfits = looks(progress.imitation);
  const staff = new Map();
  const toys = [];
  const assets = new Set();
  const abort = new AbortController();
  const sounds = createBreakRoomSounds();
  let drive = createBreakRoomDrive(scene, progress, toys, room, sounds.play);
  let lunches = 0;

  function stock(owner, model, index, x, y, z, h, r) {
    const mesh = new THREE.Group();
    mesh.add(model);
    mesh.position.set(x,y,z);
    mesh.rotation.y = index*.14;
    scene.add(mesh);
    toys.push({owner,mesh,h,r,home:mesh.position.clone(),yaw:mesh.rotation.y,loose:false,vx:0,vy:0,vz:0,spin:0});
  }

  async function stockRoom() {
    if (progress.completed >= 1) {
      const sheet = complaintForm();
      assets.add(sheet.geometry).add(sheet.material).add(sheet.material.map);
      sheet.rotation.x=-Math.PI/2;
      // The pile compresses the curl. Keep the printed face and folded corner.
      sheet.scale.set(.81,.81,.16);
      sheet.material.color.setHex(0xe0d3c5);
      const count = Math.min(12,2+progress.completed+(progress.complaints ?? 0)+(progress.completed>=4?3:0));
      for(let i=0;i<count;i++) stock("karen",sheet.clone(),i,5.76,.06+i*.042,-1.81,.06,.31);
    }
    if (progress.completed >= 3) {
      const can = await loadSoup(item=>assets.add(item),abort.signal);
      if (!can || disposed) return;
      can.position.y=-.17;
      for(let i=0;i<6;i++) stock("wayne",can.clone(),i,3.82+i%3*.3,.17+Math.floor(i/3)*.34,.25,.17,.132);
    }
  }
  let player, gary, env;
  let driveSession = 0;
  let driving = false, disposed = false, loadingGary = false;
  let selected = "clock", elapsed = 0, raf = 0, message = "";
  let width = 0, height = 0, activeButton = false;
  const pose = { x: 0, y: 4.1, z: 10.5, tx: 0, ty: 1.25, tz: -2.5, fov: 46 };

  async function loadCart(id, session = driveSession) {
    // Chapter 2 gives Wayne's space to Gary. The mini Gary toy keeps its own ID.
    const who = id === "wayne" && progress.chapter === 2 ? "gary" : id;
    const look = outfits[who];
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
    const actor = addCart(scene, cart, look, who, progress);
    if (id === "player") player = actor;
    else if (id !== "gary") {
      const space = staffParking.find(s=>s.id===id);
      actor.hub.position.set(space.x,.01,space.z);
      actor.hub.scale.setScalar(.49);
      actor.hub.rotation.y=space.yaw;
      staff.set(id,actor);
    } else {
      gary = actor;
      gary.hub.position.set(-5, .01, .15);
      gary.hub.scale.setScalar(.285);
      gary.hub.rotation.y = -2.35;
      sounds.play("miniGary");
    }
  }
  const ready = Promise.all([
    room.ready,
    loadCart("player"),
    stockRoom().catch(error => console.warn("[Break room] soup unavailable", error)),
    ...staffParking.map(space=>loadCart(space.id)),
  ]);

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
      hop: controls.has("Space") || !!button(0),
      boost: controls.has("ShiftLeft") || controls.has("ShiftRight") || !!button(5),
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
      player.cart.position.y = 1.26 + drive.lift/.49;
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
    for (const space of staffParking) {
      const rival = staff.get(space.id);
      if (!rival) continue;
      const watching = space.id==="kevin" && progress.completed>=4 && !progress.dennisMissing;
      const glance = progress.reducedMotion ? 0 : .075*Math.sin(elapsed*1.7+space.x);
      rival.hub.rotation.y=watching ? 1.1+glance : space.yaw+glance;
      rival.actor.update(dt,elapsed+space.x,"idle");
    }
    // The microwave dings once for each lunch it gives up.
    if (drive.lunchesServed > lunches) playCheckoutBell();
    lunches = drive.lunchesServed;
    const passing = room.update(dt, elapsed, drive.fridgeOpen, drive.lunchOpen);
    if (passing && !canvas.closest("[data-library]")) sounds.play("cartReturn");

    const shift = anchors[selected] || 0;
    const lerp = progress.reducedMotion || elapsed < .01 ? 1 : 1 - Math.exp(-dt * 10);
    const narrow = Math.max(0, 1.65 / camera.aspect - 1);
    const portrait = THREE.MathUtils.clamp((1 - camera.aspect) * 2, 0, 1);
    // Move the camera a short distance on focus. Activating a control skips travel.
    const follow = driving ? (camera.aspect < 1 ? .9 : .46) : 0;
    const x = driving ? state.x * follow : shift * .065;
    const z = driving ? 10.9 + state.z * .66 + portrait * 1.3 : 11.35 + narrow * 5.15;
    const y = driving ? 4.85 : 4.32 + Math.min(.38, narrow * .4);
    const tx = driving ? state.x * follow : shift * (.057 + portrait * .34);
    const tz = driving ? state.z * .67 - .65 : -2.5;
    pose.x += (x - pose.x) * lerp;
    pose.y += (y - pose.y) * lerp;
    pose.z += (z - pose.z) * lerp;
    pose.tx += (tx - pose.tx) * lerp;
    pose.ty += ((driving ? .85 : 1.02 - portrait * 1.22) - pose.ty) * lerp;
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
        for (const toy of toys) {
          toy.mesh.position.copy(toy.home);
          toy.mesh.rotation.set(0,toy.yaw,0);
          toy.loose=false;
        }
        sounds.stopProps();
        drive = createBreakRoomDrive(scene, progress, toys, room, sounds.play);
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
      sounds.dispose();
      abort.abort();
      for (const rival of staff.values()) rival.dispose();
      for (const toy of toys) toy.mesh.removeFromParent();
      for (const asset of assets) asset?.dispose();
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
