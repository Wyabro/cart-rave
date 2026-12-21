import { getQualityKnobs } from "../utils/qualityTiers.js";
import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildCupFreightElevator } from "../levels/cupFreightElevator.js";
import { sampleElevatorState } from "./cupElevatorShots.js";
import { createCupDock } from "../levels/cupDock.js";
import { createGaryArmor, createGaryTransporter } from "../modes/garyVisuals.js";
import { createCupActor, replacesCargo } from "../carts/cupCast.js";
import { updateCartFace } from "../carts/cartFace.js";
import { updateCartVisuals } from "../carts/cart.js";
import { loadPlayerCustomization } from "../carts/customization.js";
import { syncPreviewBasketOnCart, removeThemedBasketFromCart } from "../effects/basketVisuals.js";
import { CART_COLORS } from "../config.js";
import { loadPreviewCartGltf, preparePreviewCartGltf, disposePreviewCartGltf } from "./cartPreviewGltf.js";

const smooth = T.MathUtils.smoothstep;
const PI = Math.PI;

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
  const spot = ctx.createRadialGradient(48,48,0,48,48,48);
  spot.addColorStop(0,"#fff");
  spot.addColorStop(.57,"#ffffffa6");
  spot.addColorStop(1,"#ffffff00");
  ctx.fillStyle = spot;
  ctx.fillRect(0,0,96,96);
  return new T.CanvasTexture(canvas);
}

function makeActor(scene, id, cart, look, context, phase, spot) {
  const hub = new T.Group();
  preparePreviewCartGltf(cart, "rave", look.hex, look.pattern);
  const rig = createCupActor(id, { ...context, isRave: true, uniform: look.uniform });
  if (look.basketId && !replacesCargo(look.uniform)) syncPreviewBasketOnCart(cart, look.basketId);
  cart.add(rig.group);
  const armor = phase === 2 ? createGaryArmor() : null;
  if (armor) cart.add(armor.group);
  const transporter = phase === 3 ? createGaryTransporter() : null;
  if (transporter) cart.add(transporter.group);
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
    hub, cart, actor, transporter,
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
      armor?.dispose();
      transporter?.dispose();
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
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const world = new T.Scene();
  const { levelId, reducedMotion, steady, flashes } = context;
  const boss = scene !== "opening" && scene !== "travel";
  const temperature = scene === "refrigeration";
  const stage = createCupDock(scene, levelId);
  world.add(stage.root);
  const elevator = scene === "travel" && levelId === "rooftop" && !context.retry
    ? buildCupFreightElevator({ reducedMotion: steady }) : null;
  if (elevator) world.add(elevator.root);
  let sample;
  const camera = new T.PerspectiveCamera(38,1,.06,60);
  const studio = new RoomEnvironment();
  const generator = new T.PMREMGenerator(renderer);
  const env = generator.fromScene(studio,.05);
  studio.dispose();
  generator.dispose();
  world.environment = env.texture;
  world.environmentIntensity = .31;
  const cold = levelId === "rooftop" || temperature;
  world.background = new T.Color(cold ? 0x101a42 : 0x372042);
  const fog = new T.Fog(cold ? 0x213257 : 0x3a2345,8,20);
  world.fog = fog;
  const key = new T.DirectionalLight(0xffedce,1.72);
  key.position.set(-4,7,6);
  const rim = new T.PointLight(temperature ? 0xe72121 : levelId === "classicRecord" ? 0xff39eb : 0x45dfff,36,14);
  rim.position.set(-1,3.9,-1.41);
  const fill = new T.PointLight(cold ? 0x7ab4ff : 0xff8c3b,28,12);
  fill.position.set(4,2,1);
  world.add(key,rim,fill,new T.HemisphereLight(0xbfdcff,0x704b61,.91));
  const spot = softSpot();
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
  let fruitShadow;
  if (stage.evidence) {
    fruitShadow = contact.clone();
    fruitShadow.scale.set(.54,.35,1);
    stage.evidence.fruit.add(fruitShadow);
  }
  const steam = [];
  if (temperature) {
    const coldMist = new T.SpriteMaterial({map:spot,color:0x96dfff,transparent:true,opacity:.2,depthWrite:false});
    for (let i=0; i<22; i++) {
      const sprite = new T.Sprite(coldMist);
      steam.push(sprite);
      world.add(sprite);
    }
  }

  let width = 0, height = 0, finished = false, time = 0;
  const cast = {}, outfits = looks(context.imitation);
  const ids = boss ? ["gary"] : scene === "opening" ? ["player","karen","kevin"] : ["player","wayne","karen","kevin"];
  const ready = Promise.all(ids.map(async id => {
    const look = outfits[id];
    const cart = await loadPreviewCartGltf("rave",look.sunglassesStyle);
    if (finished) return disposePreviewCartGltf(cart);
    const phase = temperature ? 3 : boss && scene !== "victory" ? context.phase : 1;
    cast[id] = makeActor(world,id,cart,look,context,phase,spot);
  }));
  const target = new T.Vector3();
  function frame(x,y,z,tx,ty,tz) {
    target.set(tx,ty,tz);
    camera.position.set(x,y,z);
    camera.lookAt(target);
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
    const q = steady ? .42 : smooth(t,0,shot.duration);
    const { player, karen, kevin, wayne, gary } = cast;
    const { p, tool, door, props, evidence, bay, streetView } = stage;
    const { id } = shot;
    p.visible = true;
    tool.visible = false;
    bay.position.z = -2.5;
    door.position.y = 4.81;
    for (const name of ids) cast[name].hub.visible = false;
    if (streetView) streetView.road.visible = id === "dispatch";
    fog.near = id === "dispatch" ? 11 : 8;
    fog.far = id === "dispatch" ? 28 : 20;
    if (shot.timeline) {
      const beat = shot.beat;
      sample = sampleElevatorState(shot.timeline, beat.startSec + Math.min(t, beat.duration - .0001), sample);
      const arrival = id === "rooftop_title";
      stage.root.visible = arrival;
      if (elevator) elevator.root.visible = !arrival;
      if (!arrival && elevator) {
        elevator.update(sample.elevator);
        const d = sample.actors.derg;
        if (p.parent !== world) world.add(p);
        p.visible = d.visible;
        p.position.fromArray(d.position);
        p.scale.setScalar(.72);
        const mark = elevator.corridor.dergSpot;
        mark.visible = d.visible;
        mark.position.set(d.position[0], 0, d.position[2] - elevator.corridor.group.position.z);
        for (const name of ids) {
          const a = sample.actors[name];
          const mood = a.expression === "hit" ? "hit" : a.expression === "smug" ? "win" : "idle";
          cast[name].pose(a.position[0], a.position[2], a.yaw, .48, mood, a.frozen ? 0 : a.wheelSpin, -.12*a.glassesAdjust);
          cast[name].hub.position.y = a.suspensionY + sample.elevator.cabShakeY;
        }
        camera.position.fromArray(sample.camera.position);
        camera.lookAt(target.fromArray(sample.camera.target));
      } else {
        if (p.parent !== stage.root) stage.root.add(p);
        p.visible = false;
        const drive = smooth(t,0,shot.duration);
        door.position.y = smooth(t,0,.77)*4.82;
        player.pose(0,-3.8+drive*5.7,.15,.83,"idle",3.1);
        karen.pose(1.9,-4.4+drive*4.12,.23,.76,"rematch",2.1);
        kevin.pose(-1.4,-5.93+drive*5.72,-.04,.73,"win",2.6);
        wayne.pose(.58,-6.24+drive*4.15,.02,.72,"idle",2.1);
        key.intensity = 1.72 + sample.lighting.lightning * 3;
        frame(-1.08+q,1.3,7.77+.43*q,0,1.69,-1.3);
      }
      const half = T.MathUtils.degToRad(arrival ? 19 : sample.camera.fov / 2);
      camera.fov = T.MathUtils.radToDeg(2*Math.atan(Math.tan(half)*Math.max(1,1.47/camera.aspect)));
      camera.updateProjectionMatrix();
    } else if (id === "dispatch") {
      const progress = reducedMotion ? .5 : t / shot.duration;
      streetView.truck.position.x = props ? 2.4-3.22*smooth(progress,0,1) : -1.59+3.12*progress;
      streetView.lamps.position.x = props ? 0 : 4-8*progress;
      streetView.skyline.position.x = props ? 0 : 1.18-2.36*progress;
      for (const hub of streetView.wheels) hub.rotation.z = (streetView.lamps.position.x - streetView.truck.position.x) / .52;
      frame(83.2+q,1.46,9.57,80.6-.46*q,1.93,0);
    } else if (props) {
      const { carton, front, flaps, film, arch, confetti } = props;
      const unpack = id === "delivery" ? 0 : id === "assembly" ? smooth(t,.04,.91) : 1;
      const registered = !["delivery","assembly","repair","badge"].includes(id);
      carton.visible = !registered && id !== "badge";
      carton.position.z = id === "delivery" ? -4.95 + 3.1*smooth(t,1,2.1) : -1.85;
      front.rotation.x = unpack * PI*.497;
      flaps.forEach((side,i) => { side.rotation.z = unpack*(i===0 ? 1 : -1)*PI*.497; });
      arch.visible = registered;
      arch.children[1].visible = id !== "orientation" || t > 1.12;
      confetti.visible = registered && flashes && id === "orientation" && t >= 1.12;
      if (confetti.visible) confetti.children.forEach((piece,i) => {
        const a = t-1.12;
        piece.position.set((i%2 ? 1 : -1)*(2.45-a*(1+i%13*.22)),2.4+a*(3.3+i%17*.2)-6*a*a,(i%16)*.21);
        piece.rotation.set(i+a*8,a*7+i,i*1.5);
      });
      const peel = smooth(t,1.48,2.2);
      film.visible = id === "assembly" && peel < 1;
      film.rotation.z = peel*.48;
      film.position.set(peel*1.22,1.36+peel*1.4,-.77+peel*.54);
      const fit = id === "assembly" ? smooth(t,.71,1.47) : 1;
      for (const [i,pivot] of (player.cart.userData.cartVisual?.forkPivots || []).entries()) {
        pivot.scale.setScalar(Math.max(.001,Math.min(1,fit*1.8-i*.26)));
      }
      if (id === "delivery") {
        bay.position.z = -4.4+smooth(t,0,.83)*1.9;
        door.position.y = smooth(t,.54,1.25)*4.81;
        p.position.set(-4.8+smooth(t,.4,2.76)*2.75,0,-.3);
        frame(2.34-2*q,2.25-q*.63,7.26-q*4,0,1.39,-1.5+1.1*q);
      } else if (id === "assembly" || id === "repair") {
        player.pose(0,-1.85,0,.82,id === "repair" ? "rematch" : "idle");
        player.hub.position.y = .24*(1-fit);
        p.position.set(id === "repair" ? -2.32 : -3.16+smooth(t,.62,2.1)*.84,0,-1.21);
        tool.visible = id === "repair";
        tool.rotation.z = .38 - .7 * Math.sin(PI*smooth(t,.61,1.45));
        if (id === "repair") frame(-1.37,.93,1.74,-1.08,.55,-1.17);
        else frame(1.8-q*.65,2.06,3.68-q*.8,-.47,1.12,-1.92);
      } else if (id === "badge") {
        const snap = smooth(t,.23,.68);
        player.pose(0,.23,0,.82);
        const tag = player.cart.getObjectByName("EmployeeBadge");
        if (tag) tag.position.z = 1.31+.84*(1-snap);
        p.position.set(-1.36,0,-1.81);
        frame(-1.07+.34*q,1.86,-3.42,0,1.7,-.84);
      } else {
        const push = id === "orientation" ? smooth(t,0,1.88) : 1;
        p.position.set(-.17+smooth(t,1.2,2.5)*4.35,0,-2.45);
        player.pose(0,-1.06+push*2.37,id==="objection" ? -.5 : id==="rival" ? .54 : -.12,.76,
          id === "orientation" && t > 1.12 ? "win" : "idle",push < 1 ? 1.4 : 0);
        karen.pose(-2.31,1.48,.49,.89,"rematch");
        kevin.pose(2.31,1.48,-.41,.89,"win");
        if (id === "orientation") frame(.62,1.82,8.64-.68*q,0,1.52,.16);
        else if (id === "objection") frame(.48,1.87,5.87,-1.41,1.35,1.41);
        else frame(-.23,1.71,5.88,1.36,1.32,1.41);
      }
    } else if (scene === "travel") {
      const arrival = id === "arrival";
      const drive = smooth(t,arrival ? .22 : .63,shot.duration);
      door.position.y = arrival ? smooth(t,0,.77)*4.82 : 4.82;
      const speaker = shot.line.split("_")[0].toLowerCase();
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
    } else {
      door.position.y = id === "inspection" ? 4.8*smooth(t,.12,1.73) : 0;
      p.position.set((id==="classified" ? -1 : 1)*(4.37-1.49*q),0,-.93);
      const deploy = temperature ? smooth(t,.54,1.8) : 1;
      if (temperature) {
        key.intensity = .79;
        fill.intensity = 36;
        rim.intensity = flashes ? 99 + Math.sin(t*3)*37 : 96;
        steam.forEach((sprite,i) => {
          const life = ((reducedMotion ? 0 : t*.59) + i*.37) % 1;
          const size = .24 + life*2.24;
          sprite.position.set((i%2 ? -1 : 1)*(1.04+life*2.7),.26+life*.85,.47+(i%4)*.42);
          sprite.scale.set(size,size*.59,1);
          sprite.material.opacity = .19*deploy;
        });
      }
      gary.pose(0,id==="inspection" ? -4.42+smooth(t,1.14,2.18)*1.16 : .12,
        id==="organic" ? -.26 : id==="dismissal" ? .26 : -.063,1.26,
        evidence ? "loss" : id === "dismissal" ? "win" : "rematch",id==="inspection" ? 1.1 : 0,
        id==="organic" ? .065*smooth(t,.08,.61) : 0);
      gary.transporter?.update(time,deploy,reducedMotion);
      if (id === "inspection") frame(.67,.61,5.26-q*1.52,0,1.47,-2.95);
      else if (temperature) frame(-2.97+q*4.76,1.17,6.51+q*1.1,0,1.95,0);
      else if (evidence) {
        const { fruit, folder } = evidence;
        const roll = id === "banana" ? smooth(t,.02,1.88) : 1;
        const x = -4.45+roll*3.49;
        fruit.position.set(x,.111+.115*Math.abs(Math.sin(roll*PI*4)),2.63-roll*1.21);
        fruit.rotation.set(0,.27+roll*PI*2,.04);
        fruitShadow.position.y = .017-fruit.position.y;
        folder.visible = id === "classified";
        folder.position.set(-.09,-1.64+3.48*smooth(t,.08,.76),2.69);
        folder.rotation.z = -.073;
        if (id === "banana") frame(steady ? -2.6 : x-.83,.48,steady ? 8 : 4.83,steady ? -2.6 : x,.42,1.92);
        else if (id === "classified") frame(0,1.98,7.35,0,1.73,1.84);
        else frame(-1.89,2.04,6.72-q*.62,-.29,1.9,.46);
      } else frame(.72-.64*q,1.48,7.52-1.1*q,0,1.91,.14);
    }
    for (const id of ids) {
      const model = id === "kevin" && context.imitation >= 5 && !shot.line.startsWith("KEVIN") ? player.actor : null;
      cast[id].update(sample?.silentBeat ? 0 : dt, sample?.silentBeat ? shot.beat.startSec : time, shot,t,model);
    }
    renderer.render(world,camera);
  }

  return {
    ready,render,
    dispose() {
      finished = true;
      for (const actor of Object.values(cast)) actor.dispose();
      steam[0]?.material.dispose();
      spot.dispose();
      env.dispose();
      if (stage.p.parent !== stage.root) stage.root.add(stage.p);
      elevator?.dispose();
      stage.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
