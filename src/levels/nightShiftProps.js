// Props for the Chapter 2 scenes. Each builder returns a pose function driven
// only by the scene state, so seeking never leaves anything behind.
import * as T from "three";
import { produceHardware } from "./dennisProps.js";
import { lettering } from "./produceProps.js";
import { plaque } from "./zeroToleranceProps.js";
import { loadStockProp } from "./stockProps.js";
import { prefetchPreviewCartGltf } from "../ui/cartPreviewGltf.js";
import { buildCartReturn } from "./cartReturn.js";
import { createGaryPeel } from "../modes/garyPeel.js";
import { createNightRig, createSecurityCamera } from "../modes/earlRig.js";
import { breakRoomRecording, breakRoomStill, prepareSecurityFrames, recording, securityCart } from "./securityCamera.js";

const DIM = "#2c8a5d", BACK = "#081c14";

// Queue once per model in the current cut, before shadow setup and warmup.
function stock(kit, kind, place) {
  kit.pending.push(loadStockProp(kind, kit.own, kit.signal).then(model => {
    if (!kit.signal.aborted) place(model);
  }));
}

function sheet(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  return c;
}

// Keep the printed roster's ink stamp separate from the surveillance imagery.
function filmCart(g, x, y, s, color) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = g.strokeStyle = color;
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(-104, -84); g.lineTo(104, -84); g.lineTo(84, 40); g.lineTo(-84, 40);
  g.closePath();
  g.stroke();
  g.lineWidth = 4;
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i*35, -84); g.lineTo(i*29, 40); g.stroke(); }
  for (const v of [-50, -10]) { g.beginPath(); g.moveTo(-98, v); g.lineTo(98, v); g.stroke(); }
  g.fillStyle = "#06150f";
  for (const side of [-1, 1]) { g.beginPath(); g.ellipse(side*38, -30, 36, 26, 0, 0, Math.PI*2); g.fill(); g.lineWidth = 7; g.stroke(); }
  g.fillStyle = color;
  g.fillRect(-118, -98, 236, 13);
  for (const side of [-1, 1]) { g.fillRect(side*68-6, 40, 12, 26); g.beginPath(); g.arc(side*68, 78, 23, 0, Math.PI*2); g.fill(); }
  g.restore();
}

const screens = {};
function footage(clock) {
  return (g, W, H, atlas) => breakRoomRecording(g, W, H, atlas, clock);
}
// Three enhancements. Each one keeps fewer squares than the last.
function enhanced(cells, zoom) {
  return (g, W, H, atlas) => {
    const clear = sheet(W, H, (k, w, h) => breakRoomStill(k, w, h, atlas, "8:16"));
    const small = sheet(cells, Math.round(cells*.62), (k, w, h) => {
      const sw = W/zoom, sh = H/zoom;
      k.drawImage(clear, W/2-sw/2, 475-sh/2, sw, sh, 0, 0, w, h);
    });
    g.imageSmoothingEnabled = false;
    g.drawImage(small, 0, 0, W, H);
    g.fillStyle = "#081c14";
    g.fillRect(0, H-112, W, 112);
    g.fillStyle = "#c9ffe2";
    g.font = "900 54px monospace";
    g.textAlign = "center";
    g.fillText("ENHANCED  ×" + zoom*4, W/2, H-40);
  };
}
screens.footage0 = footage("8:16");
screens.footage1 = enhanced(84, 2);
screens.footage2 = enhanced(26, 3);
screens.footage3 = enhanced(7, 4);
["8:00", "8:05", "8:11", "8:16"].forEach((clock, i) => { screens["still"+i] = footage(clock); });
screens.lunch = (g, W, H, atlas) => {
  enhanced(34, 3)(g, W, H, atlas);
  // Something yellow, just out of focus, beside his front wheel.
  const cell = W/34;
  const blob = [[21,14],[22,14],[23,13],[24,13],[25,12],[22,15],[23,14],[24,14],[25,13],[26,12],[21,15]];
  for (const [i, [x, y]] of blob.entries()) { g.fillStyle = i%3 ? "#ffd21f" : "#e0a512"; g.fillRect(x*cell, y*cell, cell+1, cell+1); }
  g.strokeStyle = "#ff4433";
  g.lineWidth = 13;
  g.beginPath(); g.ellipse(23.9*cell, 14.1*cell, 5*cell, 3.5*cell, -.2, 0, Math.PI*2); g.stroke();
  g.fillStyle = BACK;
  g.fillRect(0, H-112, W, 112);
  g.fillStyle = "#ffd5cf";
  g.font = "900 54px monospace";
  g.fillText("UNIDENTIFIED PRODUCE", W/2, H-40);
};
// The one thing left in the corridor is also the subject of Karen's notice.
function peelPrint(g, x, y, size) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  g.fillStyle = "#ffce28";
  g.strokeStyle = "#261d18";
  g.lineJoin = "round";
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(-11,-18);
  g.quadraticCurveTo(-4,-64, -36,-79);
  g.lineTo(-22,-92);
  g.quadraticCurveTo(17,-74, 15,-20);
  g.bezierCurveTo(40,-2, 82,7, 130,-12);
  g.quadraticCurveTo(111,47, 33,24);
  g.quadraticCurveTo(42,62, 88,72);
  g.quadraticCurveTo(6,99, -16,24);
  g.quadraticCurveTo(-118,57, -136,4);
  g.quadraticCurveTo(-76,18, -11,-18);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-34,-81); g.lineTo(-24,-91);
  g.lineWidth = 14;
  g.stroke();
  g.restore();
}

function corridor(label, count, full) {
  return (g, W, H, atlas) => {
    g.fillStyle = BACK;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "#1f6b47";
    g.lineWidth = 6;
    for (const k of [0, .28, .5, .66]) g.strokeRect(W*k*.5, 110+H*k*.31, W*(1-k), (H-230)*(1-k*.92));
    g.fillStyle = "#0b2c1e";
    g.fillRect(W*.36, 340, W*.28, 170);
    g.fillStyle = DIM;
    g.font = "900 40px Arial, sans-serif";
    g.textAlign = "center";
    g.fillText("RECYCLING", W/2, 326);
    if (full) {
      // Rear views converge on the same door, ordered far to near.
      for (const [view, x, floor, size] of [[2,682,460,116],[1,541,510,158],[2,805,589,193],[1,458,650,229]]) {
        securityCart(g, atlas, view, x, floor, size);
      }
    } else {
      // The only thing that ever left.
      peelPrint(g, 650, 570, .6);
    }
    recording(g, W, H, label, "00:00–06:00");
    g.fillStyle = full ? "#123f2b" : "#5a1712";
    g.fillRect(54, H-112, W-108, 78);
    g.fillStyle = full ? "#c9ffe2" : "#ffd5cf";
    g.textAlign = "center";
    g.font = "900 54px monospace";
    g.fillText(count, W/2, H-54);
  };
}
screens.entry = corridor("RECYCLING ENTRY", "CARTS IN  12", true);
screens.exit = corridor("RECYCLING EXIT", "CARTS OUT  0", false);

function glow(mesh, color, level) {
  mesh.material.emissive.setHex(color);
  mesh.material.emissiveIntensity = level;
  return mesh;
}

// A sprung switch at the height of Earl's steel plate. The three lamps
// latch with the zoom steps and stay lit when the tube starts to fall.
function enhanceSwitch(kit, desk) {
  const { pad, pin, screw, steel, ink, brass } = produceHardware(kit);
  const panel = kit.group(desk, 1.55, .71, .39);
  pad(panel, 0, 0, 0, .73, .48, .09, .03, steel);
  pad(panel, 0, 0, .051, .68, .43, .055, .02, ink);
  for (const x of [-.31, .31]) for (const y of [-.18, .18]) screw(panel, x, y, .08, .015);
  const lamps = [-1, 0, 1].map(i => {
    pin(panel, i*.14, .158, .081, .037, .012, steel);
    return glow(pin(panel, i*.14, .158, .092, .029, .018, 0x174236), 0x3dffae, 0);
  });
  const cap = kit.group(panel);
  pad(cap, 0, -.03, -.09, .51, .22, .14, .025, 0x812919);
  pad(cap, 0, -.03, -.028, .55, .246, .052, .023, brass);
  plaque(kit, cap, 0, -.03, 0, .51, .2, ["ENHANCE"], "#ffb733", "#180f13", 0, .48);
  return s => {
    const press = T.MathUtils.clamp(((s.ram ?? 0) - .94)/.06, 0, 1);
    cap.position.z = .22 - .07*press;
    lamps.forEach((lamp, i) => { lamp.material.emissiveIntensity = s.picture > i+.5 ? 1.5 : 0; });
  };
}

// Two ends of a sliding linkage, in the coordinate space of its parent.
// The barrel, piston and eye stay joined when a plate or tray changes angle.
function strut(kit, parent, x, y, z, radius) {
  const { disc, steel, ink, brass } = produceHardware(kit);
  const stem = kit.group(parent, x, y, z);
  const axis = new T.Vector3(0, 1, 0), travel = new T.Vector3();
  const piston = disc(stem, .5, radius, 1, steel);
  const barrel = disc(stem, .25, radius*1.6, .5, ink);
  const collar = disc(stem, .5, radius*1.67, radius, brass);
  return tip => {
    const length = travel.subVectors(tip, stem.position).length();
    stem.quaternion.setFromUnitVectors(axis, travel.normalize());
    piston.scale.y = barrel.scale.y = length;
    piston.position.y = collar.position.y = length*.5;
    barrel.position.y = length*.25;
  };
}

/** Earl's review desk. The large tube carries the footage and its own animation. */
function monitor(kit, cast, id) {
  const { world, group, box, own } = kit, { pad, disc, pipe, pin, steel, ink, red } = produceHardware(kit);
  const desk = group(world, 0, 0, -4.35);
  pad(desk, 0, .5, 0, 3.5, 1, .74, .04, 0x1b2c4a);
  pad(desk, 0, 1.03, 0, 3.7, .08, .9, .025, steel);
  for (const x of [-1.2, 0, 1.2]) { pad(desk, x, .52, .38, 1.04, .72, .03, .012, 0x263c63); pad(desk, x, .74, .41, .3, .04, .04, .01, steel); }
  const press = id === "enhance" && enhanceSwitch(kit, desk);
  // The housing rocks on its foot, then the stand gives way at the desk lip.
  const tube = group(desk, -.62, 1.07, 0);
  pad(tube, .62, 1.23, -.06, 3.3, 2.16, .5, .07, 0x2a3547);
  pad(tube, .62, 1.23, .18, 3.06, 1.94, .05, .03, ink);
  pad(tube, .62, .07, 0, 1.3, .2, .5, .03, ink);
  if (press) {
    // The back becomes the top of the set after the last impact.
    pad(tube, .62, 1.08, -.32, 1.64, 1.18, .09, .04, ink);
    for (let i=0; i<10; i++) box(tube, -.03+i*.144, 1.25, -.37, .067, .56, .02, 0x090f18);
    plaque(kit, tube, .62, .7, -.369, 1.1, .24, ["PROPERTY OF SECURITY"], "#b5c0bb", "#122638", Math.PI, .04);
  }
  stock(kit, "monitor", model => {
    const panel = model?.children.find(mesh => mesh.material.name.endsWith("_screen_a"));
    if (panel) {
      // Both side feeds idle on one green raster. The moving footage stays on the tube.
      const map = lettering(sheet(256, 144, (g, w, h) => {
        g.fillStyle = "#134833";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#185d42";
        for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
        g.strokeStyle = DIM;
        g.strokeRect(12, 12, w-24, h-24);
        g.fillStyle = DIM;
        g.fillRect(w/2-8, h/2-1, 16, 2);
        g.fillRect(w/2-1, h/2-8, 2, 16);
      }), own);
      panel.material = own(new T.MeshBasicMaterial({ map, toneMapped:false }));
    }
    for (const s of [-1, 1]) {
      const small = group(desk, s*2.15, 1.07, .02);
      small.rotation.y = -s*.42;
      if (panel) {
        pad(desk, s*2.14, 1.03, 0, .62, .08, .65, .025, steel);
        pipe(desk, [[s*1.73, .69, 0], [s*2.14, .995, 0]], .04, ink);
        const screen = model.clone();
        screen.scale.set(.96, .7, .31);
        screen.position.y = .35;
        small.add(screen);
        pin(small, .41, .165, .008, .009, .012, red);
        continue;
      }
      pad(small, 0, .36, 0, .84, .68, .52, .045, 0x323f55);
      pad(small, 0, .36, .26, .72, .56, .03, .014, ink);
      glow(box(small, 0, .36, .281, .62, .46, 1, 0x1d5a40, own(new T.PlaneGeometry())), 0x2c8a5d, .6);
      pin(small, .3, .08, .28, .018, .02, red);
    }
  });
  pipe(desk, [[1.5, 1.5, -.2], [1.95, 1.2, -.36], [2.1, .5, -.4], [2, .05, -.3]], .024, ink);
  disc(group(desk, -1.32, 0, .22), 1.13, .06, .12, 0xf4ecd2);
  const textures = {};
  const face = box(tube, .62, 1.23, .211, 2.86, 1.76, 1, 0xffffff, own(new T.PlaneGeometry()));
  face.material = own(new T.MeshBasicMaterial({ toneMapped:false }));
  const spill = new T.PointLight(0x5effb0, 5, 6);
  spill.position.set(0, 2.2, 1.3);
  desk.add(spill);
  return {
    // Draw every picture this scene needs before the first frame.
    prepare(keys) {
      prepareSecurityFrames(kit, atlas => {
        for (const key of keys) {
          const still = sheet(1280, 788, (g, w, h) => {
            screens[key](g, w, h, atlas);
            // The overhead strip reflects in the glass even as the picture
            // degrades. Bake it once so the pixel grid stays still on pause.
            const glass = g.createLinearGradient(0, 0, w*.38, h);
            for (const [at, alpha] of [[0,.14],[.18,.05],[.185,.12],[.22,.12],[.225,.04],[.58,0]]) {
              glass.addColorStop(at, "rgba(177,226,255,"+alpha+")");
            }
            g.fillStyle = glass;
            g.fillRect(0, 0, w, h);
            const shade = g.createRadialGradient(w/2,h/2,h*.37,w/2,h/2,w*.62);
            shade.addColorStop(0, "#07152100");
            shade.addColorStop(1, "#02071094");
            g.fillStyle = shade;
            g.fillRect(0, 0, w, h);
          });
          const map = textures[key] = lettering(still, own);
          // Keep the enlarged squares hard-edged.
          if (key.startsWith("footage") && key !== "footage0") map.magFilter = T.NearestFilter;
        }
      });
    },
    pose(s) {
      if (press) press(s);
      const jolt = s.still ? 0 : (s.jolt ?? 0)*Math.sin(s.t*62);
      const tilt = s.tilt ?? 0;
      const fall = T.MathUtils.clamp((tilt-.13)/.27, 0, 1);
      const rock = Math.min(.13, tilt)*(1-fall);
      const bounce = s.still ? 0 : Math.max(0, tilt-.4);
      tube.rotation.set(fall*Math.PI/2 - bounce*2, 0, rock + .012*jolt);
      tube.position.y = 1.1 + .19*fall + .02*Math.abs(jolt);
      spill.intensity = 5*(1-fall);
      if (textures[s.screen] && face.material.map !== textures[s.screen]) {
        face.material.map = textures[s.screen];
        face.material.needsUpdate = true;
      }
      spill.color.setHex(s.screen === "exit" || s.screen === "lunch" ? 0xffa27a : 0x5effb0);
    },
  };
}

/** Gary's new title. The old one is still legible. */
function binder(kit, cast) {
  const { group } = kit, { pad, pin, steel, ink } = produceHardware(kit);
  const holder = group(cast.gary.body, 0, .1, -1.42);
  const arm = strut(kit, cast.gary.body, 0, -.42, -.74, .047);
  const joint = new T.Vector3();
  pin(holder, 0, -.36, .135, .079, .43, steel, "x");
  const cover = group(holder, .51, 0, -.08);
  stock(kit, "binder", model => {
    if (!model) {
      pad(holder, 0, 0, 0, 1.02, .78, .13, .025, 0x20365f);
      pad(holder, 0, 0, -.004, .94, .7, .15, .01, 0xf6f2e4);
      for (const y of [-.24, 0, .24]) pin(holder, .43, y, -.075, .035, .05, steel);
      pad(cover, -.51, 0, 0, 1.02, .78, .03, .014, 0x20365f);
      return;
    }
    // Put the spine along the long edge. Gary's printed title stays on its original mark.
    model.rotation.set(0, Math.PI / 2, -Math.PI / 2, "ZYX");
    model.scale.set(.19, 1.07, .81);
    for (const part of model.children) {
      const mat = part.material;
      if (mat.name.includes("cover")) {
        mat.map = null;
        mat.color.setHex(0x21467e);
        mat.roughness = .74;
        mat.metalness = 0;
      }
      if (mat.name.includes("glass")) {
        mat.transparent = true;
        mat.opacity = .16;
        mat.depthWrite = false;
      }
    }
    holder.add(model);
    // Keep the three metal posts outside the title card on the left of the shot.
    for (const y of [-.24, 0, .24]) pin(holder, .485, y, -.096, .023, .02, steel);
  });
  plaque(kit, cover, -.51, 0, -.018, .92, .66, ["GARY", "MANAGER", "NIGHT TEMP"], "#f6f2e4", "#1c2a44", Math.PI, .16);
  const strike = pad(cover, -.51, -.012, -.022, .66, .024, .004, .001, 0xd8232f);
  strike.rotation.z = .05;
  pad(holder, 0, -.42, .16, .7, .07, .42, .02, ink);
  // Flat like a tray while he drives, then up in front of his face.
  return { pose(s) {
    const k = s.up ?? 0;
    holder.rotation.x = .12 - 1.55*(1-k);
    holder.position.set(0, -.44 + .56*k, -1.68 + .26*k);
    arm(joint.set(0, -.36, .135).applyQuaternion(holder.quaternion).add(holder.position));
  } };
}

/** Everything the equipment budget could buy, pointed at one parking space. */
function sensors(kit) {
  const { world, group, box, own, tools } = kit, { pad } = produceHardware(kit);
  const spots = [[-1.95, -2.9], [1.55, -3.1], [-5.3, 1.2], [2.95, 1.05]];
  const units = spots.map(([x, z], i) => {
    const { root, head } = createSecurityCamera(tools.kit);
    root.position.set(x, 0, z);
    root.scale.setScalar(.72 + .06*(i%2));
    world.add(root);
    const lamp = box(head, 0, .29, .05, 1, 1, 1, 0x35ff8a, own(new T.SphereGeometry(.12, 16, 12)));
    const beam = new T.Mesh(own(new T.ConeGeometry(.52, 1, 28, 1, true).translate(0, -.5, 0).rotateX(-Math.PI/2)),
      own(new T.MeshBasicMaterial({ color:0xff3322, transparent:true, opacity:0, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending })));
    beam.userData.noShadow = true;
    world.add(beam);
    return { x, z, root, head, lamp, beam, home: Math.atan2(x, z) + (i%2 ? .8 : -.8) };
  });
  // Flat-packed spares share one carton kit. Keep the printed gag on the front.
  stock(kit, "carton", model => {
    for (const [x, z, y, w, turn] of [[4.6, -1.2, 0, 1.15, .2], [4.7, -1.25, .74, .92, -.15], [3.75, -2.75, 0, .95, -.3]]) {
      const crate = group(world, x, y, z);
      crate.rotation.y = turn;
      if (model) {
        const body = group(crate, 0, .36, 0);
        body.name = "StockCarton";
        body.scale.set(w, .72, .9);
        body.add(model.clone());
      } else {
        pad(crate, 0, .36, 0, w, .72, .9, .02, 0xc98f51);
        pad(crate, 0, .725, 0, w+.01, .012, .13, .003, 0xe8d3a2);
      }
      plaque(kit, crate, 0, .36, .457, w*.8, .4, ["MOTION SENSORS", "QTY 1,000"], "#e9d9b4", "#7a2a1c", 0, .05);
    }
  });
  const from = new T.Vector3(), to = new T.Vector3();
  return { pose(s) {
    // They follow whoever moved last. The operator is not exempt.
    const red = s.red ?? 0, turn = s.accuse ?? 0, kevin = s.poses.kevin, earl = s.poses.earl;
    const kx = kevin[0]+(earl[0]-kevin[0])*turn, kz = kevin[1]+(earl[1]-kevin[1])*turn;
    for (const u of units) {
      // The camera faces local -Z, like the carts.
      const aim = Math.atan2(u.x-kx, u.z-kz) - u.home;
      const swivel = s.swivel ?? 0;
      const yaw = u.home + Math.atan2(Math.sin(aim), Math.cos(aim))*swivel;
      const pitch = Math.atan2(1-u.head.position.y*u.root.scale.y, Math.hypot(u.x-kx,u.z-kz));
      u.head.rotation.set(T.MathUtils.lerp(-.2, pitch, swivel), yaw, 0, "YXZ");
      glow(u.lamp, red ? 0xff2211 : 0x22ff77, red ? 1.2 + 2.2*s.alarm : 1.1);
      u.lamp.material.color.setHex(red ? 0xff3a28 : 0x35ff8a);
      // The beam leaves the glass and sweeps with the housing, including
      // the overshoot when the operator sets off his own alarm.
      u.head.localToWorld(from.set(0, -.01, -.61));
      const length = Math.hypot(u.x-kx, u.z-kz, u.head.position.y*u.root.scale.y-1);
      u.head.localToWorld(to.set(0, -.01, -length/u.root.scale.y));
      u.beam.position.copy(from);
      u.beam.lookAt(to);
      u.beam.scale.set(1, 1, from.distanceTo(to));
      u.beam.material.opacity = red ? .1 + .13*s.alarm : 0;
    }
  } };
}

/** A box, a plant and a sign. In that order of usefulness. */
function hideout(kit) {
  const { world, group, own } = kit, { pad, pipe, part, steel, ink } = produceHardware(kit);
  const box = group(world, 1.98, 0, -2.3);
  // An open sleeve around the wheels. Let the corrugations catch the
  // searchlight and leave a dark, soft edge where the board scrapes along.
  const kraft = lettering(sheet(512, 256, (g, w, h) => {
    g.fillStyle = "#f3f0ea";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#663e1a19";
    for (let x=0; x<w; x+=5) g.fillRect(x, 0, 2, h);
    for (let i=0; i<3800; i++) g.fillRect((i*79)%w, (i*i*23+i*53)%h, 1+i%4, 1);
    const dirt = g.createLinearGradient(0, h*.8, 0, h);
    dirt.addColorStop(0, "#34170800");
    dirt.addColorStop(1, "#341708a8");
    g.fillStyle = dirt;
    g.fillRect(0, 0, w, h);
  }), own);
  const contact = new T.Mesh(own(new T.PlaneGeometry(2.74, 3.2)), own(new T.MeshBasicMaterial({
    transparent: true, depthWrite: false, map: own(new T.CanvasTexture(sheet(128, 128, g => {
      g.fillStyle = "#0205122b";
      for (let i=0; i<15; i++) g.fillRect(i, i, 128-2*i, 128-2*i);
    }))),
  })));
  contact.userData.noShadow = true;
  contact.rotation.x = -Math.PI/2;
  contact.position.y = .01;
  box.add(contact);
  for (const s of [-1, 1]) {
    pad(box, s*1.08, .42, 0, .05, .84, 2.6, .012, 0xb8803f).material.map = kraft;
    pad(box, 0, .42, s*1.31, 2.2, .84, .05, .012, 0xc98f51).material.map = kraft;
    const flap = pad(box, s*1.3, .8, 0, .5, .03, 2.5, .01, 0xd6a263);
    flap.material.map = kraft;
    flap.rotation.z = -s*.5;
  }
  plaque(kit, box, 0, .42, -1.342, 1.7, .5, ["NOT GREG"], "#c98f51", "#21170c", Math.PI, .05);
  const sign = group(world, 5.4, 0, -1.15);
  sign.rotation.y = -.28;
  pad(sign, 0, .75, 0, .08, 1.5, .08, .02, steel);
  pad(sign, 0, .05, 0, .62, .1, .5, .03, ink);
  plaque(kit, sign, 0, 1.5, .045, 1.3, .66, ["PLEASE IGNORE", "THIS AREA"], "#fff3cf", "#8d1f2a", 0, .16);
  const plant = group(world, -.06, 0, .27);
  stock(kit, "plant", model => {
    if (model) {
      model.scale.set(1.08, 1.46, .96);
      model.position.y = .73;
      plant.add(model);
      return;
    }
    part(plant, 0, .24, 0, new T.CylinderGeometry(.3, .22, .48, 24), 0xb25a35);
    part(plant, 0, .47, 0, new T.CylinderGeometry(.33, .33, .08, 24), 0xc76c42);
    const leaf = own(new T.SphereGeometry(1, 14, 10));
    for (let i = 0; i < 13; i++) {
      const a = i*2.4, reach = .22 + .05*(i%4), top = 1.0 + .17*(i%5);
      const x = Math.cos(a)*reach*1.7, z = Math.sin(a)*reach*1.7;
      pipe(plant, [[0, .5, 0], [x*.35, .5+(top-.5)*.65, z*.35], [x, top, z]], .014, 0x2f7a44);
      const blade = kit.box(plant, x, top, z, .2, .045, .1, i%2 ? 0x3dbb62 : 0x2a9850, leaf);
      blade.rotation.set(.3*Math.sin(a), -a, .35);
    }
  });
  return { pose(s) {
    // The box goes where he goes. The plant did not agree to this.
    const [x, z, yaw] = s.poses.greg;
    box.position.set(x, 0, z);
    box.rotation.y = yaw;
    plant.rotation.z = s.still ? 0 : .012*Math.sin(s.t*1.7);
  } };
}

/** A drooping brush and a waxed handlebar. Both are two pieces of cut felt. */
function disguise(kit, cast, id) {
  const { group, own } = kit;
  function pair(curled) {
    const pivot = group(cast.greg.body, 0, .062, -1.09);
    const lobe = new T.Shape();
    lobe.moveTo(-.008, -.002);
    if (curled) {
      lobe.bezierCurveTo(.065, .132, .215, -.002, .326, .005);
      lobe.bezierCurveTo(.49, .022, .385, .147, .355, .084);
      lobe.bezierCurveTo(.366, .2, .525, .154, .493, .022);
      lobe.bezierCurveTo(.442, -.158, .17, -.107, .03, -.034);
    } else {
      lobe.bezierCurveTo(.092, .117, .342, .069, .408, -.128);
      lobe.lineTo(.343, -.098);
      lobe.lineTo(.363, -.138);
      lobe.bezierCurveTo(.218, -.077, .107, -.084, .006, -.021);
    }
    lobe.closePath();
    const geo = own(new T.ExtrudeGeometry(lobe, {
      depth: .043, bevelThickness: .018, bevelSize: .009, bevelSegments: 4, curveSegments: 16,
    }));
    const cloth = own(new T.MeshStandardMaterial({ color: curled ? 0x9f421c : 0x512916, roughness: .79 }));
    const trim = own(new T.MeshStandardMaterial({ color: curled ? 0xe78943 : 0x99502a, roughness: .85 }));
    for (const side of [-1, 1]) {
      const tuft = new T.Mesh(geo, cloth);
      tuft.scale.x = side;
      pivot.add(tuft);
      // Raised thread follows the sweep of the felt, with pointed ends.
      for (let i = 0; i < 3; i++) {
        const y = .031 - .025*i;
        const thread = new T.Shape();
        thread.moveTo(.037, y);
        const tip = curled ? -.023 - .021*i : -.064 - .025*i;
        thread.bezierCurveTo(.135, y+.04, .23, tip+.027, .33, tip);
        thread.bezierCurveTo(.23, tip+.006, .135, y+.023, .037, y);
        const stitch = new T.Mesh(own(new T.ShapeGeometry(thread)), trim);
        stitch.rotation.y = Math.PI;
        stitch.position.z = -.019;
        tuft.add(stitch);
      }
    }
    return pivot;
  }
  const backup = pair(true);
  // Once he swaps, Greg wears the handlebar through the arrest and verdict.
  const lip = s => .094 + .03*(s.gregSpeech ?? 0);
  if (id !== "stakeout") return { pose(s) { backup.position.y = lip(s); } };
  const original = pair(false);
  return { pose(s) {
    const { drop, swap } = s;
    original.visible = drop < 1;
    original.position.set(.065*drop, lip(s) - .55*drop*drop, -1.09 - .11*drop);
    original.rotation.z = s.still ? 0 : -.95*drop;
    backup.visible = swap > 0;
    backup.position.set(0, lip(s) - .51*(1-swap), -1.09 - .11*(1-swap));
    backup.rotation.z = s.still ? 0 : .32*(1-swap);
  } };
}

/** Side opening faces the incoming train. The front wall masks carts once inside. */
function returnDoor(kit) {
  const { group, world } = kit, { pad, steel, ink } = produceHardware(kit);
  const bay = group(world, -3.8, 0, -4.54);
  bay.name = "Cart return bay";
  pad(bay, -1.13, 1.48, .94, 4.7, 2.96, .14, .04, ink);
  pad(bay, -1.13, 2.94, 0, 4.7, .17, 1.98, .035, steel);
  pad(bay, 1.21, 2.61, 0, .14, .64, 1.94, .035, 0x224851);
  for (const side of [-1, 1]) {
    pad(bay, 1.21, 1.16, side*.91, .14, 2.32, .13, .025, steel);
    for (let i=0; i<4; i++) pad(bay, 1.21, .14+i*.28, side*.91, .15, .15, .14, .018, 0xffbf25);
  }
  plaque(kit, bay, -.03, 2.56, 1.02, 2.26, .61, ["← CARTS IN"], "#0b422d", "#d6ffad", 0, .55);
  const strip = pad(bay, 1.29, 2.34, 0, .02, .045, 1.72, .01, 0x71f694);
  glow(strip, 0x71f694, 1.6);
}

/** The recycling tug. It has been in every shot of every store. */
function tug(kit, cast, id) {
  const { world, group, own } = kit, { pad, pin, disc, part, pipe, steel, ink } = produceHardware(kit);
  if (id === "stakeout") returnDoor(kit);
  const root = group(world, 0, 0, id === "paperTrail" ? 5.5 : -4.75), paint = 0xd3202c;
  root.name = "Recycling tug";
  const wheels = [];
  stock(kit, "tug", model => {
    const tires = model?.children.filter(part => /^Axle[1-4]$/.test(part.name));
    if (tires?.length === 4) {
      // The compact cab keeps the C01's four separate wheels. Re-centre each
      // baked axle so a reverse seek places it at exactly the same angle.
      model.position.y = .98;
      for (const mesh of model.children) mesh.geometry.scale(1.9, 1.96, 1);
      for (const tire of tires) {
        tire.geometry.computeBoundingBox();
        tire.geometry.boundingBox.getCenter(tire.position);
        tire.geometry.translate(-tire.position.x, -tire.position.y, -tire.position.z);
        wheels.push([tire, tire.geometry.boundingBox.max.y]);
      }
      root.add(model);
      pad(root, -.84, .53, 0, .22, .42, .64, .03, paint);
      pad(root, -.93, .44, 0, .1, .16, .72, .03, steel);
      return;
    }
    pad(root, 0, .52, 0, 1.75, .5, .82, .1, paint);
    pad(root, -.62, .86, 0, .56, .34, .74, .08, paint);
    pad(root, .42, .82, 0, .48, .1, .66, .04, ink);
    pad(root, .64, 1.05, 0, .1, .46, .66, .04, ink);
    pad(root, -.9, .44, 0, .1, .34, .86, .03, steel);
    for (const [x, z] of [[-.3, .35], [-.3, -.35], [.78, .35], [.78, -.35]]) pad(root, x, 1.38, z, .045, 1.05, .045, .01, ink);
    pad(root, .24, 1.92, 0, 1.3, .08, .84, .03, paint);
    pipe(root, [[-.34, .98, 0], [-.22, 1.12, 0], [-.1, 1.2, 0]], .025, ink);
    pin(root, -.08, 1.21, 0, .17, .03, ink, "x");
    for (const x of [-.55, .55]) for (const z of [-.42, .42]) wheel(root, x, z, .27);
  });
  const beacon = part(group(root, .24, 2.03, 0), 0, 0, 0, new T.CylinderGeometry(.075, .1, .15, 20), 0xff9d18);
  const lamps = [-.27, .27].map(z => pin(root, -.91, .68, z, .085, .04, 0xfff3cf, "x"));
  for (const lamp of lamps) glow(lamp, 0xffe9b0, 1.8);
  function wheel(parent, x, z, r) {
    const hub = group(parent, x, r, z);
    pin(hub, 0, 0, 0, r, .17, 0x181c24);
    pin(hub, 0, 0, z > 0 ? .09 : -.09, r*.5, .02, steel);
    pad(hub, 0, 0, z > 0 ? .105 : -.105, r*.82, .05, .012, .004, ink);
    wheels.push([hub, r]);
  }
  function coveredTrailer() {
    const cart = group(root, 2.35, 0, 0);
    pad(root, 1.18, .34, 0, .62, .06, .08, .02, steel);
    pad(cart, 0, .42, 0, 1.8, .1, .9, .02, ink);
    for (const x of [-.62, .62]) for (const z of [-.42, .42]) wheel(cart, x, z, .21);
    // A sheet over something with a handle and four wheels.
    const cover = own(new T.SphereGeometry(1, 40, 24));
    const at = cover.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), z = at.getZ(i), n = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
      const k = 1/(n*.62 + .38), a = Math.atan2(z, x);
      at.setXYZ(i, x*k*.82, y*k*(.52 + .1*Math.max(0, x)) + (y < 0 ? .035*Math.sin(a*9) : .02*Math.sin(x*7+z*5)), z*k*.44*(1 + .05*Math.sin(a*9)*(y < 0 ? 1 : .2)));
    }
    cover.computeVertexNormals();
    kit.box(cart, 0, 1.0, 0, 1, 1, 1, 0x5d6b80, cover).material.roughness = .92;
    pipe(cart, [[.74, 1.35, -.34], [.95, 1.5, -.3], [.95, 1.5, .3], [.74, 1.35, .34]], .035, steel);
    for (const s of [-1, 1]) plaque(kit, cart, 0, .92, s*.478, 1.02, .28, ["RECYCLING"], "#0f3b26", "#c9ffe2", s < 0 ? Math.PI : 0, .22);
    disc(cart, .48, .03, .02, steel);
  }

  // Same twelve empty carts in both cuts of the recycling run. The
  // handles face the tow bar. Keep the covered trailer for older cart files.
  let train;
  async function attachTrain() {
    const lineup = ["green","blue","pink","yellow","neonOrange","blue",
      "green","yellow","pink","blue","neonOrange","green"];
    const first = 1.74, pitch = .84, last = first + pitch*(lineup.length-1);
    try {
      const [source, { MeshoptSimplifier }] = await Promise.all([
        prefetchPreviewCartGltf("rave"), import("meshoptimizer/simplifier"),
      ]);
      await MeshoptSimplifier.ready;
      if (kit.signal.aborted) return;
      train = buildCartReturn(source, MeshoptSimplifier, { lineup, first, pitch, scale: .9, floor: 0 });
    } catch (error) {
      if (kit.signal.aborted) return;
      console.warn("[Night Shift] using the covered recycling trailer", error);
    }
    if (!train) return coveredTrailer();
    own(train);
    root.add(train.root);
    // The hitch connects to a narrow spine just below the baskets.
    pad(root, 1.19, .34, 0, .86, .09, .12, .02, steel);
    pin(root, 1.16, .34, 0, .079, .2, ink);
    pin(root, 1.16, .34, 0, .042, .21, steel);
    pad(root, (last+1.56)/2, .34, 0, last-1.56, .06, .085, .014, steel);
    const side = id === "paperTrail" ? -1 : 1;
    plaque(kit, root, first, .74, side*.294, .68, .18, ["RECYCLING"], "#0f3b26", "#c9ffe2", side < 0 ? Math.PI : 0);

    // One soft contact map for the whole tow. The sun shadow alone leaves
    // daylight under the tires on the reverse camera in Exit Footage.
    const map = sheet(1024, 128, (g, w, h) => {
      g.scale(w/13, h/1.6);
      g.translate(1.3, .8);
      const shade = (x, z, a, b, alpha) => {
        g.save();
        g.translate(x, z);
        g.scale(a, b);
        const fade = g.createRadialGradient(0,0,0,0,0,1);
        fade.addColorStop(0, "rgba(2,4,13,"+alpha+")");
        fade.addColorStop(1, "rgba(2,4,13,0)");
        g.fillStyle = fade;
        g.fillRect(-1,-1,2,2);
        g.restore();
      };
      shade(0, 0, 1.2, .8, .94);
      for (let i=0; i<lineup.length; i++) shade(first+i*pitch, 0, .74, .5, .7);
      const tires = train.root.getObjectByName("Return wheels");
      const matrix = new T.Matrix4();
      for (let i=0; i<tires.count; i++) {
        tires.getMatrixAt(i,matrix);
        shade(matrix.elements[12], matrix.elements[14], .22, .135, .95);
      }
    });
    const contact = new T.Mesh(own(new T.PlaneGeometry(13, 1.6)), own(new T.MeshBasicMaterial({
      map: own(new T.CanvasTexture(map)), transparent: true, depthWrite: false,
    })));
    contact.position.set(5.2, .019, 0);
    contact.rotation.x = -Math.PI/2;
    contact.userData.noShadow = true;
    root.add(contact);
  }
  kit.pending.push(attachTrain());
  return { pose(s) {
    const k = s.tug ?? 0;
    // Leave time for the last cart to cross the frame on the original cue.
    const x = id === "stakeout" ? 3.35 - (train ? 18.65 : 10)*k*(.73+.27*k)
      : train ? 6 - 21*k : 9.5 - 15*k;
    root.visible = k > 0 && k < 1.001;
    if (root.visible) train?.roll(x);
    root.position.x = x;
    for (const [hub, r] of wheels) hub.rotation.z = -x/r;
    glow(beacon, 0xff8a10, s.calm ? 1 : .5 + 1.8*Math.max(0, Math.sin(s.t*7)));
  } };
}

/** Exhibit B, in the largest bag the store sells. */
import { buildCineLockdownProps } from "./threatEvidence.js";
function evidence(kit, cast, id) {
  if (id === "lockdown") {
    const pouch = buildCineLockdownProps(kit);
    const trip = buildTripPanel(kit);
    return { pose(s) {
      pouch.rotation.z = s.still ? 0 : .016*Math.sin(s.t*1.35);
      pouch.rotation.x = s.still ? 0 : .005*Math.cos(s.t*.92);
      trip(s);
    } };
  }
  const { world, group, own } = kit, { pad, pipe, disc, steel, ink } = produceHardware(kit);
  const [x, z] = id === "paperTrail" ? [-5.6, -.85] : [-.15, -1.1];
  const stand = group(world, x, 0, z);
  disc(stand, .03, .34, .06, ink);
  disc(stand, .95, .03, 1.84, steel);
  pipe(stand, [[0, 1.86, 0], [0, 2.02, .06], [0, 2.02, .2], [0, 1.89, .27]], .025, steel);
  const bag = group(stand, 0, 1.92, .27);
  pad(bag, 0, -.015, 0, .13, .115, .085, .012, ink);
  const peel = createGaryPeel();
  own(peel.geometry);
  own(peel.material);
  peel.scale.setScalar(.25);
  peel.position.set(.02, -.5, -.03);
  peel.rotation.set(1.15, .3, 0);
  bag.add(peel);
  const film = pad(bag, 0, -.46, 0, .82, .76, .15, .05, 0xcfeaff);
  Object.assign(film.material, { transparent:true, opacity:.21, roughness:.18, metalness:.1, depthWrite:false });
  film.userData.noShadow = true;
  for (const side of [-1, 1]) {
    pad(bag, side*.4, -.45, .055, .018, .75, .02, .006, 0x97b7cf);
  }
  pad(bag, 0, -.824, .055, .81, .024, .02, .005, 0x97b7cf);
  pad(bag, 0, -.05, 0, .84, .09, .05, .015, 0xd8232f);
  plaque(kit, bag, 0, -.77, .084, .7, .17, ["EVIDENCE  B"], "#fff7e6", "#b3202b", 0, .14);

  return { pose(s) {
    bag.rotation.z = s.still ? 0 : .013*Math.sin(s.t*1.6);

  } };
}

// Use the existing gate motor housing. Its line indicator dies first, then
// the two inspection tubes. The lever reads with flashes disabled.
function buildTripPanel(kit) {
  const { world, group, box } = kit;
  const { pad, pin, steel, ink } = produceHardware(kit);
  const panel = group(world, 3.85, .6, 2.13);
  pad(panel, 0, 0, 0, .39, .49, .083, .015, ink);
  pad(panel, 0, 0, .044, .35, .45, .02, .008, steel);
  plaque(kit, panel, 0, .15, .057, .3, .09, ["GATE  05"], "#182432", "#dce4df");
  pad(panel, -.05, -.047, .06, .15, .25, .02, .01, ink);
  const lever = group(panel, -.05, -.047, .08);
  pad(lever, 0, 0, .063, .055, .055, .16, .008, steel);
  pad(lever, 0, 0, .141, .17, .045, .052, .01, 0xb32619);
  const line = glow(pin(panel, .102, .04, .061, .028, .022, 0x183424), 0x7fffb1, 2);
  const fault = glow(pin(panel, .102, -.093, .061, .028, .022, 0x521614), 0xff250d, 0);
  // The arm travels from x=3.85 to x=-.62. Sleeve the end and seat it
  // against the fixed rubber stop instead of letting the arm swing through.
  const stop = group(world, -.52, 0, 1.85);
  pad(stop, 0, .06, 0, .4, .12, .39, .021, ink);
  pad(stop, 0, .52, 0, .17, .87, .22, .016, 0xe6aa2d);
  pad(stop, 0, .961, 0, .22, .068, .24, .012, ink);
  for (const y of [.32, .58, .84]) box(stop, 0, y, 0, .176, .085, .227, ink);
  const hood = group(world, -.15, 3.8, -.83);
  pad(hood, 0, 0, 0, 1.47, .12, .47, .024, ink);
  pad(hood, 0, .18, -2.42, .085, .25, 5.17, .016, steel);
  const tubes = [-.13, .13].map(z => glow(pad(hood, 0, -.066, z, 1.3, .043, .095, .018, 0xcce7fc), 0xd4ebff, 2));
  const panelLight = new T.PointLight(0xeef5ff, 1, .9, 1.6);
  panelLight.position.set(.17, .12, .38);
  panel.add(panelLight);
  hood.traverse(o => { o.userData.noShadow = true; });
  return s => {
    panelLight.color.setHex(s.red ? 0xff1424 : 0xeef5ff);
    panelLight.intensity = .68*(1-s.powerLoss)+1.35*s.red;
    lever.rotation.x = -.76 + 1.52*s.trip;
    line.material.emissiveIntensity = 2*(1-s.trip);
    fault.material.emissiveIntensity = 2.8*s.red;
    tubes[0].material.emissiveIntensity = 2*Math.max(0, 1-2*s.powerLoss);
    tubes[1].material.emissiveIntensity = 2*Math.min(1, 2-2*s.powerLoss);
  };
}

/** A photocopier, warm from use. */
function copier(kit) {
  const { world, group, box, own } = kit, { pad, pin, steel, ink } = produceHardware(kit);
  const root = group(world, 3.75, 0, -2.25);
  root.rotation.y = -.5;
  stock(kit, "printer", model => {
    if (model) {
      // Fit the printer below the animated scan bed and its side output slot.
      model.scale.set(1.3, 1.12, 1);
      model.position.y = .56;
      for (const part of model.children) {
        part.material.metalness = 0;
        part.material.roughness = .8;
      }
      root.add(model);
      return;
    }
    pad(root, 0, .52, 0, 1.3, 1.04, .96, .05, 0xcfd6df);
    for (const y of [.24, .52]) { pad(root, 0, y, .486, 1.12, .24, .02, .01, 0xb4bfcc); pad(root, 0, y+.07, .505, .34, .035, .03, .01, ink); }
  });
  pad(root, 0, 1.09, 0, 1.34, .09, 1, .03, 0xe6ebf0);
  box(root, -.1, 1.139, 0, .92, .012, .7, 0x1c2b33);
  // The master lies on the glass. The scan strip shines through the paper.
  const master = box(root, -.1, 1.147, 0, .68, .004, .52, 0xddd7c6);
  master.rotation.y = -.07;
  const bar = glow(box(root, -.5, 1.15, 0, .07, .004, .7, 0xe9ffff), 0xbdf6ff, 0);
  const lid = group(root, 0, 1.15, -.46);
  pad(lid, 0, .03, .46, 1.24, .06, .92, .02, 0xb9c3ce);
  lid.rotation.x = -.62;
  pad(root, .56, 1.17, .3, .2, .05, .3, .015, ink);
  pin(root, .56, 1.2, .3, .03, .02, 0x3dff9a, "x");
  const slot = group(root, -.66, .8, .05);
  pad(slot, -.2, -.05, 0, .42, .03, .62, .01, steel);
  const print = lettering(sheet(800, 620, (g, w, h) => {
    g.fillStyle = "#fff8e3";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#1c2a44";
    g.lineWidth = 10;
    g.strokeRect(18, 18, w-36, h-36);
    g.fillStyle = "#ab1c28";
    g.fillRect(34, 34, w-68, 149);
    g.fillStyle = "#fff8e3";
    g.textAlign = "center";
    g.font = "900 138px Arial, sans-serif";
    g.fillText("WANTED", w/2, 156, w-84);
    peelPrint(g, w/2, 354, 1.6);
    g.fillStyle = "#1c2a44";
    g.font = "900 78px Arial, sans-serif";
    g.fillText("EXHIBIT B", w/2, 577);
  }), own);
  const page = box(slot, 0, 0, 0, .52, .4, 1, 0xffffff, own(new T.PlaneGeometry()));
  page.material.map = print;
  page.rotation.set(-Math.PI/2, 0, -Math.PI/2, "YXZ");
  const light = new T.PointLight(0xc6f8ff, 0, 4);
  light.position.set(0, 1.5, 0);
  root.add(light);
  return { pose(s) {
    const k = s.copy ?? 0, on = k > 0 && k < 1 ? 1 : 0;
    // Out, then back, like every copier ever made.
    bar.position.x = -.5 + .82*(k < .5 ? k*2 : 2-k*2);
    bar.material.emissiveIntensity = 3.2*on;
    light.intensity = s.calm ? 0 : 2*on;
    light.position.x = bar.position.x;
    const feed = s.page ?? 0;
    page.position.x = .22 - .43*feed;
    page.position.y = -.032*feed;
    page.visible = feed > 0;
  } };
}

/** Everybody on the shift has a cart beside their name. Nearly everybody. */
function roster(kit) {
  const { world, group, own } = kit, { pad, steel } = produceHardware(kit);
  const board = group(world, -6.05, 0, -4.35);
  for (const x of [-.85, .85]) pad(board, x, 1.1, -.03, .08, 2.2, .08, .02, steel);
  pad(board, 0, 1.75, 0, 2.1, 1.75, .08, .03, 0x3a2a1d);
  const names = ["KAREN", "KEVIN", "GREG", "GARY", "EARL", "EMPLOYEE 0001"];
  const map = lettering(sheet(1280, 1040, (g, W, H) => {
    g.fillStyle = "#f7f1dc";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#1b2b46";
    g.fillRect(0, 0, W, 170);
    g.fillStyle = "#ffdc7c";
    g.font = "900 96px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("NIGHT SHIFT ROSTER", W/2, 88, W-80);
    names.forEach((name, i) => {
      const y = 245+i*136, missing = i === names.length-1;
      g.strokeStyle = "#c9bd9a";
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(60, y+66); g.lineTo(W-60, y+66); g.stroke();
      g.fillStyle = "#1b2b46";
      g.textAlign = "left";
      g.font = "900 82px Arial, sans-serif";
      g.fillText(name, 90, y+4);
      if (!missing) filmCart(g, 1090, y+2, .5, "#1b2b46");
      else {
        g.strokeStyle = "#c8232f";
        g.lineWidth = 9;
        g.setLineDash([22, 16]);
        g.strokeRect(1012, y-50, 156, 104);
        g.setLineDash([]);
      }
    });
  }), own);
  const face = kit.box(board, 0, 1.75, .045, 1.98, 1.62, 1, 0xffffff, own(new T.PlaneGeometry()));
  face.material.map = map;
  Object.assign(face.material, { emissiveMap: map, emissiveIntensity: .24 });
  face.material.emissive.setHex(0xffffff);
  return { pose() {} };
}

/** The Code Brown kit, at the scale of the cinematic carts. */
function night(kit, cast) {
  const rig = createNightRig(kit.tools.kit), holder = kit.group(cast.earl.body);
  holder.scale.setScalar(.79);
  holder.position.y = 1.26*.79 - 1;
  holder.add(rig.group);
  const { disc, pad, steel, ink, brass } = produceHardware(kit);
  const [left, right, hub] = rig.group.children;
  // Keep the sliding mast behind the surveillance monitor at every height.
  hub.position.z = .49;
  const base = kit.group(rig.group, 0, 0, hub.position.z);
  disc(base, .69, .19, .75, ink);
  disc(base, 1.06, .2, .065, brass);
  const piston = disc(base, 1.05, .102, 1, steel);
  disc(hub, -.13, .14, .1, ink);
  // The two plates ride on the same frame even after the lights buckle.
  const links = [left, right].map((plate, i) => {
    const side = i ? 1 : -1;
    const socket = new T.Vector3();
    pad(plate, -side*.085, -.16, 0, .11, .16, 1.28, .025, steel);
    const front = strut(kit, rig.group, side*.57, .14, -.43, .053);
    const rear = strut(kit, rig.group, side*.57, .14, .55, .053);
    return () => {
      front(socket.set(-side*.1, -.16, -.48).applyQuaternion(plate.quaternion).add(plate.position));
      rear(socket.set(-side*.1, -.16, .5).applyQuaternion(plate.quaternion).add(plate.position));
    };
  });
  // Painted letters over the stencil, sharp enough for the close shot.
  rig.group.children.slice(0, 2).forEach((plate, i) => plaque(kit, plate, i ? .128 : -.128, .13, 0, 1.6, .32,
    ["CODE BROWN"], "#101d3b", "#f4ecd2", i ? Math.PI/2 : -Math.PI/2, .2));
  return { pose(s) {
    rig.pose(s.open ?? 0, s.still ? .4 : .4 + 5*(s.spin ?? 0));
    rig.group.rotation.z = -.16*(s.sag ?? 0);
    piston.scale.y = hub.position.y-1.05;
    piston.position.y = (1.05+hub.position.y)*.5;
    for (const adjust of links) adjust();
  } };
}

export const nightProps = { monitor, binder, sensors, hideout, disguise, tug, evidence, copier, roster, night };
