// Puts a Chapter 1 shot on screen. The set comes from cupDock, performances
// from cupActor, blocking from cupStaging and the picture from cupLens.
import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { createCupDock } from "../levels/cupDock.js";
import { loadPlayerCustomization } from "../carts/customization.js";
import { CART_COLORS } from "../config.js";
import { loadPreviewCartGltf, disposePreviewCartGltf } from "./cartPreviewGltf.js";
import { createPerformer } from "./cupActor.js";
import { createCupLens } from "./cupLens.js";
import { MOODS, STAGING } from "./cupStaging.js";

// Shots are composed for a wide frame. Narrower windows keep this much width.
const SAFE_ASPECT = 1.72;

function looks(imitation) {
  const player = loadPlayerCustomization();
  return {
    player,
    karen: { hex: 0xb53151, pattern: "diamond", sunglassesStyle: "goldMirror" },
    wayne: { hex: CART_COLORS.neonOrange.hex, pattern: "stripes", sunglassesStyle: "silverMirror" },
    gary: { hex: CART_COLORS.green.hex, pattern: "classic", sunglassesStyle: "goldMirror" },
    kevin: {
      hex: imitation >= 1 ? player.hex : CART_COLORS.blue.hex,
      pattern: imitation >= 2 ? player.pattern : "checker",
      sunglassesStyle: imitation >= 3 ? player.sunglassesStyle : "blueMirror",
      basketId: imitation >= 4 ? player.basketId : null,
    },
  };
}

function softSpot() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext("2d");
  const spot = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  spot.addColorStop(0, "#fff");
  spot.addColorStop(.57, "#ffffffa6");
  spot.addColorStop(1, "#ffffff00");
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, 96, 96);
  return new T.CanvasTexture(canvas);
}

// Softboxes and neon tubes for the paint, chrome and lenses to pick up.
function studioReflections(renderer) {
  const room = new T.Scene();
  room.background = new T.Color(0x0a0814);
  const panels = [
    [0xfff0d8, 9, 0, 6, 2, 7, .1, 3], [0x36dfff, 10, -7, 2.4, -1, .1, 4.6, 1], [0xff48a8, 10, 7, 2.2, -2, .1, 4.6, 1],
    [0xffb868, 4, 5, 1.6, 6, 3, 2.4, .1], [0x8f86ff, 2.4, -5, 2, 6, 3, 3, .1], [0xffffff, 6, -2, 4.6, 7, 3.6, .5, .1],
    [0x4a4060, 1, 0, -2, 0, 20, .1, 20], [0xffa550, 2.6, 0, 1, -8, 13, .7, .1],
  ];
  for (const [color, level, x, y, z, w, h, d] of panels) {
    const panel = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(level) }));
    panel.position.set(x, y, z);
    room.add(panel);
  }
  const generator = new T.PMREMGenerator(renderer);
  const env = generator.fromScene(room, .03);
  generator.dispose();
  room.traverse(obj => {
    if (!(obj instanceof T.Mesh)) return;
    obj.geometry.dispose();
    obj.material.dispose();
  });
  return env;
}

const CASTS = {
  opening: ["player", "karen", "kevin"], travel: ["player", "wayne", "karen", "kevin"], identity: ["player", "kevin"],
  gary: ["gary", "player"], refrigeration: ["gary", "player"], loss: ["gary", "player"], victory: ["gary", "player"],
};

/**
 * @param {HTMLCanvasElement} canvas
 * @param {"opening"|"travel"|"gary"|"loss"|"victory"|"refrigeration"|"identity"} scene
 * @param {{levelId?:string, matchIndex?:number, losses?:number, phase?:number, complaints:number, imitation:number,
 *  reducedMotion:boolean, steady:boolean, flashes:boolean, tier?:string, bloom?:boolean}} context
 */
export function createCupSceneView(canvas, scene, context) {
  const { tier = "high", bloom = true, reducedMotion, steady } = context;
  const low = tier === "low";
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false });
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = T.PCFShadowMap;
  const lens = createCupLens(renderer, { tier, bloom, grain: !reducedMotion && !low });
  const world = new T.Scene();
  const dock = createCupDock(scene, context);
  world.add(dock.root);
  const camera = new T.PerspectiveCamera(32, 2, .12, 90);
  const env = studioReflections(renderer);
  world.environment = env.texture;
  const fog = new T.Fog(0, 8, 40);
  world.fog = fog;
  const background = new T.Color();
  world.background = background;

  // One fixed rig. Shots move and dim it, so no shader compiles after loading.
  const key = new T.DirectionalLight();
  key.castShadow = !low;
  key.shadow.mapSize.setScalar(tier === "medium" ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: .1, far: 26 });
  key.shadow.normalBias = .035;
  key.shadow.bias = -.0004;
  key.shadow.radius = 3;
  key.target.position.set(0, .6, 0);
  const points = { rimA: new T.PointLight(0, 0, 18), rimB: new T.PointLight(0, 0, 18), fill: new T.PointLight(0, 0, 16), spot: new T.PointLight(0, 0, 12) };
  const hemi = new T.HemisphereLight();
  world.add(key, key.target, hemi, ...Object.values(points));

  const contact = softSpot();
  const under = new T.Mesh(new T.PlaneGeometry(2.7, 1.7),
    new T.MeshBasicMaterial({ map: contact, color: 0x050208, transparent: true, opacity: .8, depthWrite: false }));
  under.rotation.x = -Math.PI / 2;
  under.position.y = .02;
  dock.pusher.p.add(under);
  if (dock.sets.street) {
    const truck = under.clone();
    truck.scale.set(2.7, 1.9, 1);
    dock.sets.street.truck.add(truck);
  }
  let peel;
  if (dock.evidence) {
    peel = under.clone();
    peel.scale.set(.5, .34, 1);
    dock.evidence.fruit.add(peel);
  }
  for (const group of [dock.pusher.p, dock.props?.carton, dock.props?.arch, dock.evidence?.fruit, dock.evidence?.folder, dock.train]) {
    group?.traverse(obj => { if (obj instanceof T.Mesh && !obj.material.transparent) obj.castShadow = true; });
  }

  // The caster that left Match 1 early.
  const spare = new T.Group();
  if (scene === "travel") {
    const rubber = new T.Mesh(new T.TorusGeometry(.2, .1, 10, 28), new T.MeshStandardMaterial({ color: 0x1b1824, roughness: .8 }));
    const hub = new T.Mesh(new T.CylinderGeometry(.13, .13, .14, 5), new T.MeshStandardMaterial({ color: 0xc8cede, roughness: .35, metalness: .8 }));
    hub.rotation.x = Math.PI / 2;
    rubber.castShadow = hub.castShadow = true;
    spare.add(rubber, hub);
    world.add(spare);
  }

  // Cold air from the produce refrigeration.
  const mist = [];
  if (scene === "refrigeration") {
    const material = new T.SpriteMaterial({ map: contact, color: 0x9adfff, transparent: true, depthWrite: false });
    for (let i = 0; i < 30; i++) {
      const sprite = new T.Sprite(material);
      mist.push(sprite);
      world.add(sprite);
    }
  }

  let mirror = null;
  if (scene === "identity") {
    mirror = new Reflector(new T.PlaneGeometry(6.6, 4.8), { textureWidth: low ? 512 : 1280, textureHeight: low ? 384 : 930, clipBias: .003, color: 0x9a9ab8 });
    mirror.position.set(0, 2.42, -5.22);
    world.add(mirror);
  }

  let width = 0, height = 0, finished = false, time = 0, current = null, aspect = 2.35;
  /** @type {Record<string, ReturnType<typeof createPerformer>>} */
  const cast = {};
  // Identity Theft is about the paint. Kevin never arrives in his own.
  const outfits = looks(scene === "identity" ? Math.max(1, context.imitation) : context.imitation);
  const fonts = document.fonts?.load?.('64px "Bungee"', "CART #128").then(() => { if (!finished) dock.repaint(); }).catch(() => {});
  const ready = Promise.all([fonts, ...CASTS[scene].map(async id => {
    const look = outfits[id];
    const cart = await loadPreviewCartGltf("rave", look.sunglassesStyle);
    if (finished) return disposePreviewCartGltf(cart);
    const phase = id !== "gary" ? 1 : scene === "refrigeration" ? 3 : scene === "victory" ? 1 : context.phase;
    cast[id] = createPerformer(world, id, cart, look, context, phase, contact);
  })]).then(() => {
    if (!finished) renderer.compile(world, camera);
  });

  const look = { focus: 5, aperture: 0, exposure: 1, bloom: .2, fade: 1, time: 0, shadows: new T.Color(), tint: new T.Color(1, 1, 1) };
  const target = new T.Vector3(), focus = new T.Vector3();
  let framing;

  /** @type {any} */
  const beat = {
    dock, cast, steady, ctx: context, extras: { spare },
    set(name, changes = {}) {
      const mood = { ...MOODS[name], ...changes };
      dock.show(name === "dawn" ? "dock" : name === "hall" ? "lift" : name);
      const [color, level, x, y, z] = mood.key;
      key.color.setHex(color);
      key.intensity = level;
      key.position.set(x, y, z);
      for (const id of ["rimA", "rimB", "fill"]) {
        const [c, i, px, py, pz] = mood[id];
        points[id].color.setHex(c);
        points[id].intensity = i;
        points[id].position.set(px, py, pz);
      }
      hemi.color.setHex(mood.hemi[0]);
      hemi.groundColor.setHex(mood.hemi[1]);
      hemi.intensity = mood.hemi[2];
      world.environmentIntensity = mood.env;
      background.setHex(mood.bg);
      fog.color.setHex(mood.fog[0]);
      fog.near = mood.fog[1];
      fog.far = mood.fog[2];
      look.exposure = mood.exposure;
      look.shadows.setHex(mood.shadows);
    },
    spot(color, level, x, y, z) {
      points.spot.color.setHex(color);
      points.spot.intensity = level;
      points.spot.position.set(x, y, z);
    },
    /** Fixed framings for Steady Camera. The cut still tells the story. */
    cam(from, at, options = {}) { framing = { from, at, ...options }; },
    reflect(on) { if (mirror) mirror.visible = on; },
    fogs(amount) {
      mist.forEach((sprite, i) => {
        const life = ((reducedMotion ? 0 : time * .24) + i * .37) % 1;
        const side = i % 2 ? -1 : 1;
        sprite.visible = amount > 0;
        sprite.position.set(side * (.9 + life * 3.3), .2 + life * .5, -1.4 + (i % 6) * .62);
        sprite.scale.set(1.2 + life * 3, .7 + life * 1.1, 1);
      });
      if (mist[0]) mist[0].material.opacity = .11 * amount;
    },
  };

  function resize() {
    if (width === canvas.clientWidth && height === canvas.clientHeight) return;
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    aspect = width / height;
    const cap = low ? 1280 : tier === "medium" ? 1600 : 2200;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, low ? 1 : 1.5, cap / width));
    renderer.setSize(width, height, false);
    const size = renderer.getDrawingBufferSize(new T.Vector2());
    lens.setSize(size.x, size.y);
  }

  function reset() {
    for (const actor of Object.values(cast)) {
      actor.hub.visible = false;
      actor.hub.rotation.z = 0;
    }
    const { pusher, props, evidence, train, sets } = dock;
    pusher.p.visible = spare.visible = false;
    if (props) for (const part of [props.carton, props.film, props.arch, props.confetti]) part.visible = false;
    if (evidence) evidence.fruit.visible = evidence.folder.visible = false;
    if (train) train.visible = false;
    if (mirror) mirror.visible = false;
    if (sets.aisle) {
      sets.aisle.gate.visible = false;
      sets.aisle.banks.forEach(bank => { bank.visible = true; });
      if (sets.aisle.blue) sets.aisle.blue.visible = false;
    }
    if (sets.dock) {
      sets.dock.door.position.y = scene === "opening" ? 4.85 : 0;
      sets.dock.town.visible = true;
      if (sets.dock.bay) sets.dock.bay.visible = false;
      if (scene === "identity") sets.dock.door.position.y = 4.85;
    }
    points.spot.intensity = 0;
    if (props && cast.player) cast.player.cart.getObjectByName("Employee128")?.position.setZ(1.31);
    beat.fogs(0);
  }

  /** Move the scene on without drawing it. */
  function advance(shot, t, dt) {
    if (width === 0) resize();
    const cut = current !== shot;
    current = shot;
    time += dt;
    reset();
    Object.assign(beat, { shot, t, d: shot.duration, time });
    STAGING[scene][shot.id](beat);
    const speaker = shot.line ? shot.line.split("_")[0].toLowerCase() : "";
    const offset = t - shot.at;
    for (const [id, actor] of Object.entries(cast)) {
// By now Kevin copies the player's expressions too.
      const mirrored = id === "kevin" && scene === "travel" && context.imitation >= 5 && speaker !== "kevin" ? cast.player?.face : undefined;
      actor.update({ cut, dt, time, steady: reducedMotion, mouth: id === speaker ? speech(shot, offset) : null, mirror: mirrored });
    }

    const { from, at, to = from, look: lookTo = at, fov = 32, focus: subject, ap = 0, roll = 0, shake = 0 } = framing;
    const s = t / shot.duration;
    // Ease into and out of the move. A held camera reads as a frozen one.
    const q = steady ? .5 : s * .55 + (s * s * (3 - 2 * s)) * .45;
    camera.position.fromArray(from.map((v, i) => v + (to[i] - v) * q));
    target.fromArray(at.map((v, i) => v + (lookTo[i] - v) * q));
    if (!steady) {
      const wander = .011;
      camera.position.x += (Math.sin(time * .83) + Math.sin(time * 1.71 + 2)) * wander + Math.sin(time * 61) * shake;
      camera.position.y += (Math.sin(time * 1.07 + 1) + Math.sin(time * 2.13)) * wander * .7 + Math.cos(time * 53) * shake;
    }
    camera.lookAt(target);
    if (!steady && roll) camera.rotateZ(roll);
    const tangent = Math.tan(T.MathUtils.degToRad(fov / 2));
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(tangent * Math.max(1, SAFE_ASPECT / aspect)));
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (typeof subject === "string") cast[subject].eye(focus);
    else focus.fromArray(subject ?? at);
    const distance = -focus.applyMatrix4(camera.matrixWorldInverse).z;
    // Pull focus between marks. Snap on a cut.
    look.focus = cut ? distance : look.focus + (distance - look.focus) * (1 - Math.exp(-9 * dt));
    look.aperture = ap * 7;
    look.time = time;
  }

  function speech(shot, offset) {
    if (offset < 0) return 0;
    if (!shot.voice) {
      // No recording. Mouth the subtitle at a natural pace.
      const length = (shot.words ?? 20) * .062;
      return offset > length ? 0 : Math.max(0, Math.sin(offset * 19) * .7 + Math.sin(offset * 7.3) * .5);
    }
    const data = shot.voice.getChannelData(0);
    const start = Math.floor(offset * shot.voice.sampleRate);
    let peak = 0;
    for (let i = start; i < Math.min(start + 1700, data.length); i += 8) peak = Math.max(peak, Math.abs(data[i]));
    return Math.min(1, Math.max(0, peak * 2.3 - .08));
  }

  return {
    ready, advance,
    render(shot, t, dt, fade = 1) {
      resize();
      advance(shot, t, dt);
      look.fade = fade;
      lens.render(world, camera, look);
    },
    dispose() {
      finished = true;
      for (const actor of Object.values(cast)) actor.dispose();
      mist[0]?.material.dispose();
      spare.traverse(obj => {
        if (!(obj instanceof T.Mesh)) return;
        obj.geometry.dispose();
        obj.material.dispose();
      });
      mirror?.geometry.dispose();
      mirror?.dispose();
      contact.dispose();
      env.dispose();
      key.shadow.map?.dispose();
      dock.dispose();
      lens.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
