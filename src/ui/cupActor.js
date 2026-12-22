// One performer. Staging picks a mark, an attitude and an expression. Springs
// carry the weight from one pose to the next while the wheels stay planted.
import * as T from "three";
import { createGaryArmor, createGaryTransporter } from "../modes/garyVisuals.js";
import { createCupActor, replacesCargo } from "../carts/cupCast.js";
import { bindStageFace } from "../carts/cartFace.js";
import { updateCartVisuals } from "../carts/cart.js";
import { syncPreviewBasketOnCart, removeThemedBasketFromCart } from "../effects/basketVisuals.js";
import { preparePreviewCartGltf, disposePreviewCartGltf } from "./cartPreviewGltf.js";

// Mixes of the five mouth shapes in the cart model. An empty mix is the smile.
const FACES = {
  smile: {}, smug: { charge: .75 }, teeth: { charge: 1 }, laugh: { boost: 1 }, grin: { boost: .7 },
  shock: { hop: 1 }, worry: { hit: 1 }, frown: { fall: 1 }, flat: { fall: .5 },
  sulk: { fall: .72, hit: .08 }, glare: { charge: .3, fall: .7 },
};
// The open mouth each attitude speaks with.
const TALK = {
  smile: { boost: .9 }, smug: { boost: .85 }, laugh: { boost: 1 }, grin: { boost: 1 }, teeth: { charge: .5, boost: .5 },
  shock: { hop: 1 }, worry: { hop: .85 }, frown: { hop: .9 }, flat: { hop: .75 }, sulk: { hop: .7 }, glare: { hop: .8, charge: .2 },
};
const SHAPES = ["charge", "boost", "hop", "hit", "fall"];
const PIVOT = new T.Matrix4().makeTranslation(0, -.52, 0);
const UNPIVOT = PIVOT.clone().invert();

/** Spring stiffness and damping per channel. The heavy basket trails the turn. */
const CHANNELS = { yaw: [120, 15], pitch: [150, 13], roll: [140, 12], lift: [260, 17], drop: [230, 21], tilt: [170, 15] };

export function createPerformer(scene, id, cart, look, context, phase, contact) {
  const hub = new T.Group();
  preparePreviewCartGltf(cart, "rave", look.hex, look.pattern);
  const rig = createCupActor(id, { ...context, isRave: true, uniform: look.uniform });
  if (look.basketId && !replacesCargo(look.uniform)) syncPreviewBasketOnCart(cart, look.basketId);
  cart.add(rig.group);
  const armor = phase === 2 ? createGaryArmor() : null;
  if (armor) cart.add(armor.group);
  const transporter = phase === 3 ? createGaryTransporter() : null;
  if (transporter) cart.add(transporter.group);
  const model = cart.getObjectByName("RaveGltfModel");
  const setFace = bindStageFace(model);
  // The arena material is lit for a cart 20 metres away. This one is a close-up.
  const mouthPart = model.getObjectByName("tripo_part_7");
  if (mouthPart) {
    mouthPart.material = mouthPart.material.clone();
    mouthPart.material.emissiveIntensity = .34;
  }
  const visor = model.getObjectByName("SunglassesVisor");
  const frames = rig.group.getObjectByName("EyewearTrim")?.parent;
  const tie = rig.group.getObjectByName("PerfectTie");
  const shadow = new T.Mesh(new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({ map: contact, color: 0x050208, transparent: true, opacity: .8, depthWrite: false }));
  shadow.scale.set(1.62, 1.8, 1);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .018;
  hub.visible = false;
  hub.add(cart, shadow);
  cart.position.y = 1.26;
  scene.add(hub);

  const now = {}, speed = {}, goal = {};
  for (const key in CHANNELS) now[key] = speed[key] = goal[key] = 0;
  const weights = Object.fromEntries(SHAPES.map(key => [key, 0]));
  const rests = new WeakMap();
  const lean = new T.Matrix4(), inverse = new T.Matrix4(), turn = new T.Quaternion(), euler = new T.Euler(0, 0, 0, "YXZ");
  const mark = new T.Vector3(), last = new T.Vector3(), velocity = new T.Vector3();
  let lastSpeed = 0, voice = 0, age = 0;
  /** @type {any} */
  let part = {};

  function lit(obj) {
    obj.traverse(child => { if (child instanceof T.Mesh && child !== shadow) child.castShadow = child.receiveShadow = true; });
  }
  lit(cart);

  // Turn the basket, cargo, face and outfit together. Leave the forks alone.
  function follow(obj, space) {
    let rest = rests.get(obj);
    if (!rest) {
      obj.updateMatrix();
      rest = obj.matrix.clone();
      rests.set(obj, rest);
      obj.matrixAutoUpdate = false;
      lit(obj); // A basket can finish loading after the first frame.
    }
    obj.matrix.copy(rest).premultiply(space ? lean.clone().multiply(space).premultiply(inverse) : lean);
    obj.matrixWorldNeedsUpdate = true;
  }

  return {
    id, hub, cart, transporter,
    get face() { return part.face; },
    /** Mouth height in the room. Cameras and other actors aim for it. */
    eye(out = new T.Vector3()) {
      const s = hub.scale.x;
      return out.set(hub.position.x + Math.sin(mark.y) * 1.05 * s, hub.position.y + 1.56 * s, hub.position.z + Math.cos(mark.y) * 1.05 * s);
    },
    /**
     * angle 0 faces the camera side of the room (+Z). Angles and leans are in
     * radians, distances in metres. Everything after angle is a target.
     * @param {number} x @param {number} z @param {number} angle
     * @param {{scale?:number, y?:number, yaw?:number, pitch?:number, roll?:number, lift?:number, drop?:number, tilt?:number, tie?:number,
     *  face?:keyof typeof FACES, mood?:string, still?:boolean}} [pose]
     */
    pose(x, z, angle, pose = {}) {
      hub.visible = true;
      hub.position.set(x, pose.y ?? 0, z);
      hub.scale.setScalar(pose.scale ?? .8);
      hub.rotation.y = Math.PI + angle;
      mark.set(x, angle, z);
      part = pose;
      for (const key in CHANNELS) goal[key] = pose[key] ?? 0;
    },
    /** @param {{cut:boolean, dt:number, time:number, mouth:number|null, steady:boolean, mirror?:any}} beat */
    update({ cut, dt, time, mouth, steady, mirror }) {
      if (!hub.visible) return;
      age += dt;
      if (cut || dt <= 0) {
        // Pick the pose up at the cut. Nobody settles into frame.
        last.copy(hub.position);
        velocity.set(0, 0, 0);
        lastSpeed = 0;
        for (const key in CHANNELS) { now[key] = goal[key]; speed[key] = 0; }
      } else {
        velocity.subVectors(hub.position, last).divideScalar(dt);
        velocity.y = 0;
        last.copy(hub.position);
      }
      const forward = velocity.x * Math.sin(mark.y) + velocity.z * Math.cos(mark.y);
      const surge = cut || dt <= 0 ? 0 : T.MathUtils.clamp((forward - lastSpeed) / dt, -9, 9);
      lastSpeed = forward;
      // Braking pitches the basket forward, pulling away sits it back.
      const target = { ...goal, pitch: goal.pitch - surge * .022 };
      const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
      for (const key in CHANNELS) {
        const [k, c] = CHANNELS[key];
        for (let i = 0; i < steps; i++) {
          speed[key] += ((target[key] - now[key]) * k - speed[key] * c) * h;
          now[key] += speed[key] * h;
        }
      }
      const idle = steady || part.still ? 0 : 1;
      const breath = Math.sin(age * 2.1 + id.length * 1.7) * .012 * idle;
      const rolling = Math.min(1, Math.abs(forward) / 3) * idle;
      const rattle = Math.sin(age * 31) * .009 * rolling;

      if (mouth != null) voice += (mouth - voice) * (1 - Math.exp(-34 * dt));
      else voice *= Math.exp(-20 * dt);
      const nod = voice * .05;
      const squash = 1 + breath + rattle + T.MathUtils.clamp(speed.lift * .02, -.06, .06);
      euler.set(-now.pitch - nod, now.yaw, now.roll + rattle * .6);
      turn.setFromEuler(euler);
      lean.compose(new T.Vector3(0, now.lift + breath * .5, 0), turn, new T.Vector3(2 - squash, squash, 2 - squash))
        .premultiply(PIVOT).multiply(UNPIVOT);

      model.updateMatrix();
      inverse.copy(model.matrix).invert();
      for (const child of model.children) if (!child.name.startsWith("RaveGltfForkPivot")) follow(child, model.matrix);
      follow(rig.group);
      if (armor) follow(armor.group);

      const face = mirror ?? part.face ?? "smile";
      const ease = cut ? 1 : 1 - Math.exp(-15 * dt);
      for (const key of SHAPES) {
        const rest = FACES[face][key] ?? 0, open = TALK[face]?.[key] ?? 0;
        const want = rest + (open - rest) * Math.min(1, voice * 1.15);
        weights[key] += (want - weights[key]) * Math.max(ease, voice > .05 ? 1 - Math.exp(-30 * dt) : 0);
      }
      setFace?.(weights);
      if (visor) {
        visor.position.y -= now.drop;
        visor.rotateX(now.tilt);
        if (now.drop > .01) visor.rotateZ(now.drop * 1.2);
      }
      if (frames) {
        frames.position.y = -now.drop * 1.7;
        frames.rotation.set(-now.drop * 1.2, 0, now.tilt);
      }
      rig.update(dt, time, part.mood ?? "idle");
      if (tie && part.tie != null) tie.rotation.z = part.tie;
      updateCartVisuals(cart, velocity, dt, time * 1000);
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
