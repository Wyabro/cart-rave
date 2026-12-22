// Building blocks for the Chapter 1 sets. Every surface carries its own worn
// texture. Still parts are merged per surface, so a full set costs a few draws.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const SIZE = 256;

/** Deterministic, so a set looks the same on every visit. */
function random(seed) {
  let n = seed;
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let r = Math.imul(n ^ (n >>> 15), 1 | n);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Paint tone (map) and gloss (roughnessMap) together. A scuff changes both.
function wornMaps(kind) {
  const rnd = random(kind.length * 977 + kind.charCodeAt(0));
  const layers = [0, 1].map(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    return canvas;
  });
  const [tone, gloss] = layers.map(canvas => canvas.getContext("2d"));
  const base = { concrete: [205, 168], asphalt: [196, 150], steel: [214, 104], paint: [232, 130], card: [222, 232], rubber: [205, 205] }[kind];
  [tone, gloss].forEach((c, i) => {
    c.fillStyle = `rgb(${base[i]},${base[i]},${base[i]})`;
    c.fillRect(0, 0, SIZE, SIZE);
  });
  const blot = (c, x, y, r, dark, alpha) => {
    // Wrap at the edges, or the tile shows a seam.
    for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) {
      if (x + dx + r < 0 || x + dx - r > SIZE || y + dy + r < 0 || y + dy - r > SIZE) continue;
      const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, `rgba(${dark},${dark},${dark},${alpha})`);
      g.addColorStop(1, `rgba(${dark},${dark},${dark},0)`);
      c.fillStyle = g;
      c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  };
  const ground = kind === "concrete" || kind === "asphalt";
  for (let i = 0; i < (ground ? 70 : 26); i++) {
    const x = rnd() * SIZE, y = rnd() * SIZE, r = 12 + rnd() * 52;
    blot(tone, x, y, r, rnd() < .5 ? 90 : 255, .16);
    // Damp patches on the ground catch the practical lights.
    blot(gloss, x, y, r, ground && rnd() < .55 ? 24 : 245, ground ? .5 : .2);
  }
  for (let i = 0; i < 2600; i++) {
    const v = rnd() < .5 ? 60 : 255;
    tone.fillStyle = `rgba(${v},${v},${v},${.05 + rnd() * .13})`;
    tone.fillRect(rnd() * SIZE, rnd() * SIZE, 1 + rnd() * 1.6, 1 + rnd() * 1.6);
  }
  if (kind === "card") {
    for (let x = 0; x < SIZE; x += 4) {
      tone.fillStyle = "rgba(90,60,30,.09)";
      tone.fillRect(x, 0, 1.4, SIZE);
    }
  }
  for (let i = 0; i < (kind === "card" ? 9 : 34); i++) {
    const x = rnd() * SIZE, y = rnd() * SIZE, a = kind === "steel" ? (rnd() - .5) * .3 : rnd() * 6.3, l = 6 + rnd() * 46;
    [tone, gloss].forEach((c, j) => {
      const v = j ? 226 : rnd() < .5 ? 70 : 255;
      c.strokeStyle = `rgba(${v},${v},${v},.34)`;
      c.lineWidth = .5 + rnd();
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
    });
  }
  return layers.map((canvas, i) => {
    const map = new T.CanvasTexture(canvas);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    if (!i) map.colorSpace = T.SRGBColorSpace;
    return map;
  });
}

const METAL = { concrete: .02, asphalt: .04, steel: .78, paint: .22, card: 0, rubber: .02 };

export function createSetKit() {
  const surfaces = new Map();
  const signs = [];
  const rgb = new T.Color();

  function material(surface) {
    if (!surfaces.has(surface)) {
      if (surface === "lit") surfaces.set(surface, new T.MeshBasicMaterial({ vertexColors: true, fog: false }));
      else {
        const [map, roughnessMap] = wornMaps(surface);
        surfaces.set(surface, new T.MeshStandardMaterial({
          map, roughnessMap, vertexColors: true, roughness: 1, metalness: METAL[surface],
        }));
      }
    }
    return surfaces.get(surface);
  }

  /**
   * Project the texture along each face normal in metres. Wear keeps one scale
   * on a wall and on a crate.
   * @param {T.Object3D} parent @param {T.BufferGeometry} geometry @param {number} color @param {string} surface
   * @param {number} x @param {number} y @param {number} z @param {number[]} [rot] @param {number} [glow]
   */
  function place(parent, geometry, color, surface, x, y, z, [rx = 0, ry = 0, rz = 0] = [], glow = 1) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    const ox = x * .37 + z * .19, oy = y * .41 + x * .11;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      const u = ax > ay && ax > az ? p.getZ(i) : p.getX(i);
      const v = ay > ax && ay > az ? p.getZ(i) : p.getY(i);
      uv.setXY(i, u * .42 + ox, v * .42 + oy);
    }
    rgb.setHex(color).multiplyScalar(surface === "lit" ? glow : 1);
    const data = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) rgb.toArray(data, i * 3);
    g.setAttribute("color", new T.BufferAttribute(data, 3));
    const mesh = new T.Mesh(g, material(surface));
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.userData.still = true;
    parent.add(mesh);
    return mesh;
  }

  const kit = {
    group(parent, x = 0, y = 0, z = 0) {
      const obj = new T.Group();
      obj.position.set(x, y, z);
      parent.add(obj);
      return obj;
    },
    box(parent, color, x, y, z, w, h, d, { surf = "paint", r = 0, rot = [] } = {}) {
      return place(parent, r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)) : new T.BoxGeometry(w, h, d),
        color, surf, x, y, z, rot);
    },
    glow(parent, color, x, y, z, w, h, d, level = 2, rot = undefined) {
      return place(parent, new T.BoxGeometry(w, h, d), color, "lit", x, y, z, rot, level);
    },
    /** A cylinder with its axis on Z. Pass rot to turn it. */
    disk(parent, color, x, y, z, r, d, { surf = "paint", rot = [Math.PI / 2, 0, 0], glow = 0, sides = 24, top = r } = {}) {
      return place(parent, new T.CylinderGeometry(top, r, d, sides), color, glow ? "lit" : surf, x, y, z, rot, glow || 1);
    },
    ball(parent, color, x, y, z, r, { surf = "paint", glow = 0, squash = 1 } = {}) {
      return place(parent, new T.SphereGeometry(r, 12, 8).scale(1, squash, 1), color, glow ? "lit" : surf, x, y, z, undefined, glow || 1);
    },
    tube(parent, color, r, points, { surf = "rubber", glow = 0, segments = 24 } = {}) {
      const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
      return place(parent, new T.TubeGeometry(path, segments, r, 7), color, glow ? "lit" : surf, 0, 0, 0, undefined, glow || 1);
    },
    /**
     * Printed sign. Lines are strings or [text, color, size].
     * A lit sign is a light source. Others take the light in the room.
     */
    sign(parent, x, y, z, w, h, lines, { bg = "#ffce35", fg = "#171121", lit = 0, border = true, rot = [0, 0, 0] } = {}) {
      const canvas = document.createElement("canvas");
      canvas.width = 1024;
      canvas.height = Math.round(1024 * h / w);
      const map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      const mat = lit ? new T.MeshBasicMaterial({ map, color: new T.Color().setScalar(lit) })
        : new T.MeshStandardMaterial({ map, roughness: .62 });
      const paint = () => {
        const c = canvas.getContext("2d");
        c.fillStyle = bg;
        c.fillRect(0, 0, 1024, canvas.height);
        if (border) {
          c.strokeStyle = fg;
          c.lineWidth = 8;
          c.strokeRect(16, 16, 992, canvas.height - 32);
        }
        const rows = lines.map(line => typeof line === "string" ? [line] : line);
        const total = rows.reduce((sum, row) => sum + (row[2] ?? 1), 0);
        const room = canvas.height - (border ? 64 : 24);
        let top = (canvas.height - room) / 2;
        c.textAlign = "center";
        c.textBaseline = "middle";
        for (const [text, color = fg, size = 1] of rows) {
          const height = room * size / total;
          c.fillStyle = color;
          c.font = `${height * .74}px "Bungee", "Arial Black", Arial`;
          c.fillText(text, 512, top + height * .54, 930);
          top += height;
        }
        if (!lit) {
          // Handling marks. Keep them off the letters' edges.
          const rnd = random(lines.length * 31 + canvas.height);
          for (let i = 0; i < 46; i++) {
            c.fillStyle = `rgba(20,12,30,${rnd() * .12})`;
            c.fillRect(rnd() * 1024, rnd() * canvas.height, 4 + rnd() * 90, 1 + rnd() * 4);
          }
        }
        map.needsUpdate = true;
      };
      paint();
      signs.push(paint);
      const mesh = new T.Mesh(new T.PlaneGeometry(w, h), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(mesh);
      return mesh;
    },
    /** Additive light shaft, wide end down. */
    shaft(parent, color, x, y, z, r, h, opacity = .1, rot = [0, 0, 0]) {
      const canvas = document.createElement("canvas");
      canvas.width = 4;
      canvas.height = 128;
      const c = canvas.getContext("2d");
      const g = c.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#fff");
      g.addColorStop(.4, "#777");
      g.addColorStop(1, "#000");
      c.fillStyle = g;
      c.fillRect(0, 0, 4, 128);
      const mesh = new T.Mesh(new T.CylinderGeometry(r * .16, r, h, 28, 1, true), new T.MeshBasicMaterial({
        color, alphaMap: new T.CanvasTexture(canvas), transparent: true, opacity, depthWrite: false,
        side: T.DoubleSide, blending: T.AdditiveBlending, fog: false,
      }));
      mesh.position.set(x, y, z);
      mesh.rotation.set(rot[0], rot[1], rot[2]);
      parent.add(mesh);
      return mesh;
    },
    /** Merge the still parts that sit directly in each group below root. */
    bake(root) {
      const groups = [];
      root.traverse(obj => { if (!(obj instanceof T.Mesh)) groups.push(obj); });
      for (const parent of groups) {
        const batches = new Map();
        for (const mesh of [...parent.children]) {
          if (!(mesh instanceof T.Mesh) || !mesh.userData.still) continue;
          mesh.updateMatrix();
          mesh.geometry.applyMatrix4(mesh.matrix);
          mesh.removeFromParent();
          if (!batches.has(mesh.material)) batches.set(mesh.material, []);
          batches.get(mesh.material).push(mesh.geometry);
        }
        for (const [mat, parts] of batches) {
          const merged = new T.Mesh(mergeGeometries(parts), mat);
          for (const g of parts) g.dispose();
          merged.receiveShadow = mat instanceof T.MeshStandardMaterial;
          parent.add(merged);
        }
      }
    },
    random,
    /** Signs paint once with a fallback face, then again with the game's. */
    repaintSigns() { for (const paint of signs) paint(); },
  };
  return kit;
}

export function disposeSet(root) {
  const resources = new Set();
  root.traverse(obj => {
    if (!(obj instanceof T.Mesh || obj instanceof T.Sprite)) return;
    resources.add(obj.geometry);
    for (const mat of [obj.material].flat()) {
      resources.add(mat);
      for (const key of ["map", "roughnessMap", "alphaMap"]) if (mat[key]) resources.add(mat[key]);
    }
  });
  for (const resource of resources) resource.dispose();
}
