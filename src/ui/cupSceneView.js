import {createLens} from "../levels/cinematicLens.js";
import {createZeroTolerance} from "../levels/zeroTolerance.js";
import {createNightShift} from "../levels/nightShift.js";
import {nightSceneFor} from "./nightShiftShots.js";
import {createLate} from "../levels/late.js";
import {createManager} from "../levels/manager.js";
import {createDennis} from "../levels/dennis.js";
import {createRefreshments} from "../levels/refreshments.js";
import {createRoad} from "../levels/roadBay.js";
import {createAward} from "../levels/awardBay.js";
import {createPrinciple} from "../levels/principle.js";
import { gsap } from "gsap";
import { getQualityKnobs } from "../utils/qualityTiers.js";
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {createLift} from "../levels/liftStage.js";
import { createOpeningStage } from "../levels/cupOpening.js";
import { createCupDock } from "../levels/cupDock.js";
import { createCupActor, replacesCargo } from "../carts/cupCast.js";
import { updateCartFace } from "../carts/cartFace.js";
import { updateCartVisuals } from "../carts/cart.js";
import { createExpression } from "../levels/expression.js";
import { looks } from "./cupLooks.js";
import { syncPreviewBasketOnCart, removeThemedBasketFromCart } from "../effects/basketVisuals.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "./cartPreviewGltf.js";

const smooth = T.MathUtils.smoothstep;
const PI = Math.PI;

function softSpot() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext("2d");
  const spot = ctx.createRadialGradient(48,48,0,48,48,48);
  spot.addColorStop(0,"#fff");
  spot.addColorStop(.57,"#ffffffa6");
  spot.addColorStop(1,"#ffffff00");
  ctx.fillStyle = spot;
  ctx.fillRect(0,0,96,96);
  return new T.CanvasTexture(canvas);
}

function makeActor(scene, id, cart, look, context, spot) {
  const hub = new T.Group();
  preparePreviewCartGltf(cart, "rave", look.hex, look.pattern);
  const rig = createCupActor(id, { ...context, isRave: true, uniform: look.uniform });
  if (look.basketId && !replacesCargo(look.uniform)) syncPreviewBasketOnCart(cart, look.basketId);
  cart.add(rig.group);
  const shadow = new T.Mesh(new T.PlaneGeometry(2,2),
    new T.MeshBasicMaterial({ map: spot, color: 0x080413, transparent: true, opacity: .86, depthWrite: false }));
  shadow.scale.set(1.84,2.05,1);
  shadow.rotation.x = -PI / 2;
  shadow.position.y = .021;
  hub.visible = false;
  hub.add(cart,shadow);
  cart.position.y = 1.26;
  scene.add(hub);
  const velocity = new T.Vector3();
  const actor = { mesh: cart, isChargingBoost: false, fallEntryTimeMs: null, ramBoostActiveUntilMs: 0, lastHopAtMs: 0 };
  let mood;
  return {
    hub, cart, actor,
    pose(x,z,angle,scale,emotion = "idle",speed = 0,pitch = 0) {
      hub.visible = true;
      hub.position.set(x,0,z);
      hub.rotation.y = PI + angle;
      hub.scale.setScalar(scale);
      cart.rotation.x = pitch;
      velocity.set(Math.sin(angle)*speed,0,Math.cos(angle)*speed);
      mood = emotion;
    },
    update(dt, time, shot, elapsed, model) {
      if (!hub.visible) return;
      rig.update(dt,time,mood);
      updateCartVisuals(cart,velocity,dt,time*1000);
      // Drive the same mouth and visor shapes as a real match. Keep the
      // reaction readable on silent play and use each take's own amplitude.
      const offset = elapsed - shot.at;
      const speaking = shot.line.startsWith(id.toUpperCase() + "_") && offset >= 0;
      let desired = speaking && Math.sin(offset * 15) > 0;
      if (speaking && shot.voice) {
        const speech = shot.voice.getChannelData(0);
        const begin = Math.floor(offset * shot.voice.sampleRate);
        let peak = 0;
        for (let j=begin;j<Math.min(begin+1250, speech.length);j+=8) peak = Math.max(peak,Math.abs(speech[j]));
        desired = peak > .04;
      }
      actor.fallEntryTimeMs = mood === "loss" && desired ? 1 : null;
      actor.isChargingBoost = mood === "rematch" || mood === "hit";
      actor.ramBoostActiveUntilMs = desired && mood !== "loss" ? time*1000+65 : 0;
      actor.lastRamTimeMs = mood === "loss" ? time*1000 : 0;
      actor.lastHopAtMs = mood === "win" && !speaking ? time*1000 : 0;
      updateCartFace(actor,time*1000,true,model ?? actor);
    },
    dispose() {
      rig.dispose();
      delete cart.userData._themedBasketMountSeq;
      removeThemedBasketFromCart(cart);
      disposePreviewCartGltf(cart);
      shadow.geometry.dispose();
      shadow.material.dispose();
      hub.removeFromParent();
    },
  };
}

export function createCupSceneView(canvas, scene, context) {
  if(scene==="zeroTolerance")return createZeroTolerance(canvas,context);
  const night=nightSceneFor(scene,context);
  if(night)return createNightShift(canvas,night,context);
  if(scene==="late")return createLate(canvas,context);
  if(scene==="travel"&&context.levelId==="rooftop")return createLift(canvas,context);
  if(scene==="gary"&&!context.retry)return createDennis(canvas,context);
  if(["gary","refrigeration","loss","victory"].includes(scene))return createManager(canvas,{...context,showPusher:scene==="victory"});
  if(scene==="refreshments")return createRefreshments(canvas,context);
  if(scene==="road")return createRoad(canvas,context);
  if(scene==="award")return createAward(canvas,context);
  if(scene==="principle")return createPrinciple(canvas,context);
  if(scene==="expression")return createExpression(canvas,context);
  if(scene==="opening")return createOpeningStage(canvas,context);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const world = new T.Scene();
  const { levelId, reducedMotion, steady } = context;
  const stage = createCupDock(levelId);
  const lens = createLens(renderer,"travel");
  world.add(stage.root);
  const camera = new T.PerspectiveCamera(38,1,.06,60);
  const studio = new RoomEnvironment();
  const generator = new T.PMREMGenerator(renderer);
  const env = generator.fromScene(studio,.05);
  studio.dispose();
  generator.dispose();
  world.environment = env.texture;
  world.environmentIntensity = .31;
  world.background = new T.Color(0x372042);
  const fog = new T.Fog(0x3a2345,8,20);
  world.fog = fog;
  const key = new T.DirectionalLight(0xffedce,1.72);
  key.position.set(-4,7,6);
  const rim = new T.PointLight(levelId === "classicRecord" ? 0xff39eb : 0x45dfff,36,14);
  rim.position.set(-1,3.9,-1.41);
  const fill = new T.PointLight(0xff8c3b,28,12);
  fill.position.set(4,2,1);
  world.add(key,rim,fill,new T.HemisphereLight(0xbfdcff,0x704b61,.91));
  const spot = softSpot();
  let fruitShadow;
  if (stage) {
    const contact = new T.Mesh(new T.PlaneGeometry(2.87,1.8),
      new T.MeshBasicMaterial({ map:spot, color:0x10081a, transparent:true, opacity:.82, depthWrite:false }));
    contact.rotation.x = -PI/2;
    contact.position.y = .023;
    stage.p.add(contact);
    if (stage.streetView) {
      const underTruck = contact.clone();
      underTruck.scale.set(3.14,1.77,1);
      stage.streetView.truck.add(underTruck);
    }
  }

  let width = 0, height = 0, finished = false, time = 0;
  const cast = {}, outfits = looks(context.imitation);
  const ids = ["player","wayne","karen","kevin"];
  const ready = Promise.all([stage.ready,...ids.map(async id => {
    const look = outfits[id];
    const cart = await loadPreviewCartGltf("rave",look.sunglassesStyle);
    if (finished) return disposePreviewCartGltf(cart);
    cast[id] = makeActor(world,id,cart,look,context,spot);
  })]);
  const target = new T.Vector3();
  function frame(x,y,z,tx,ty,tz) {
    target.set(tx,ty,tz);
    camera.position.set(x,y,z);
    camera.lookAt(target);
  }
  // Seek with the shot clock. A pause or skip must also stop the light and dolly.
  const cue = { dolly: 0, roll: 0, light: 1.72 };
  let sequence = null;
  let currentShot = null;
  function sampleEntrance(shot, t) {
    if (currentShot !== shot) {
      sequence?.kill();
      currentShot = shot;
      sequence = null;
      key.intensity = 1.72;
      if (!steady && shot.id === "arrival") {
        const start = .22;
        const end = shot.duration;
        Object.assign(cue, { dolly: 0, roll: 0, light: 1.22 });
        sequence = gsap.timeline({ paused: true })
          .addLabel("roll", start)
          .addLabel("light", .12)
          .to(cue, { dolly: 1, duration: shot.duration, ease: "power1.inOut" }, 0)
          .to(cue, { roll: 1, duration: end - start, ease: "power1.inOut" }, "roll")
          .to(cue, { light: 1.72, duration: .55, ease: "sine.inOut" }, "light");
      }
    }
    if (sequence) {
      sequence.totalTime(t, true);
      key.intensity = cue.light;
    }
  }

  function render(shot,t,dt) {
    if (width !== canvas.clientWidth || height !== canvas.clientHeight) {
      width = Math.max(1,canvas.clientWidth);
      height = Math.max(1,canvas.clientHeight);
      camera.aspect = width / height;
      // Widen the vertical field instead of moving the actors into the fog
      // when the display narrows. Retain the sides of a 1.47:1 composition.
      const tangent = Math.tan(T.MathUtils.degToRad(19));
      camera.fov = T.MathUtils.radToDeg(2*Math.atan(tangent*Math.max(1,1.47/camera.aspect)));
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(getQualityKnobs().pixelRatioCap,window.devicePixelRatio,1.45,2000/width));
      renderer.setSize(width,height,false);
    }
    time += dt;
    sampleEntrance(shot, t);
    const q = sequence ? cue.dolly : steady ? .42 : smooth(t,0,shot.duration);
    const { player, karen, kevin, wayne } = cast;
    const { p, door, bay, streetView } = stage;
    const { id } = shot;
    p.visible = true;
    bay.position.z = -2.5;
    door.position.y = 4.81;
    for (const name of ids) cast[name].hub.visible = false;
    if (streetView) streetView.road.visible = id === "dispatch";
    fog.near = id === "dispatch" ? 11 : 8;
    fog.far = id === "dispatch" ? 28 : 20;
    if (id === "dispatch") {
      const progress = reducedMotion ? .5 : t / shot.duration;
      streetView.truck.position.x = -1.59+3.12*progress;
      streetView.lamps.position.x = 4-8*progress;
      streetView.skyline.position.x = 1.18-2.36*progress;
      for (const hub of streetView.wheels) hub.rotation.z = (streetView.lamps.position.x - streetView.truck.position.x) / .52;
      frame(83.2+q,1.46,9.57,80.6-.46*q,1.93,0);
    } else {
      const arrival = id === "arrival";
      const drive = sequence ? cue.roll : smooth(t,arrival ? .22 : .63,shot.duration);
      door.position.y = arrival ? smooth(t,0,.77)*4.82 : 4.82;
      const speaker = shot.line.split("_")[0].toLowerCase();
      p.rotation.y = arrival ? -PI/2 : PI;
      stage.roll(drive * (arrival ? 3.68 : 2.1));
      if (arrival) {
        p.position.set(-2.19,0,-3.3+drive*3.68);
        player.pose(.16,-3.8+drive*5.7,.15,.83,"idle",3.1);
        karen.pose(1.9,-4.4+drive*4.12,.23,.76,"rematch",2.1);
        kevin.pose(-1.14,-5.93+drive*5.72,-.04,.73,"win",2.6);
        wayne.pose(.58,-6.24+drive*4.15,.02,.72,"idle",2.1);
        frame(-1.08+q,1.3,7.77+.43*q,0,1.69,-1.3);
      } else {
        p.position.set(3.69-drive*2.1,0,-1.52);
        player.pose(-1.32,-.09-drive*2.79,2.95,.78,"idle",1.4);
        wayne.pose(speaker === "wayne" ? 0 : 2.72,1.47,-.54,.85,"idle");
        kevin.pose(speaker === "wayne" ? -2.75 : speaker === "kevin" ? .18 : .82,
          speaker === "kevin" ? 1.54 : -.59-drive*2.3,-.33,.8,"win");
        karen.pose(speaker === "karen" ? -2.7 : 1.23,speaker === "karen" ? 1.36 : -.71,.37,.82,"rematch");
        frame(.97-q,2.43,6.8-q*.68,speaker === "karen" ? -1.66 : .08,1.19,.22);
      }
    }
    for (const id of ids) {
      const model = id === "kevin" && context.imitation >= 5 && !shot.line.startsWith("KEVIN") ? player.actor : null;
      cast[id].update(dt, time, shot,t,model);
    }
    lens.draw(world,camera,{t});
  }

  return {
    ready,render,
    pause: undefined,
    dispose() {
      finished = true;
      sequence?.kill();
      for (const actor of Object.values(cast)) actor.dispose();
      lens.dispose();
      spot.dispose();
      env.dispose();
      if (stage.p.parent !== stage.root) stage.root.add(stage.p);
      stage.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
