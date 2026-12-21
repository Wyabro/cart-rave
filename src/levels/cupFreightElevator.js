// Dedicated miniature soundstage for the Match 4 Night Shift freight elevator
// scene. No gameplay geometry, lights, or cameras are shared with the arena.
import * as THREE from "three";

const ELEVATOR_WIDTH = 5.4;
const ELEVATOR_HEIGHT = 4.2;
const ELEVATOR_DEPTH = 5.2;
const DOOR_OPENING_WIDTH = 3.2;
const DOOR_HEIGHT = 3.15;

/**
 * Create a 2D canvas + context when available; returns null in headless Node
 * environments without a 2D canvas implementation.
 * @param {number} width
 * @param {number} height
 */
function createCanvas2D(width, height) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return null;
  return { canvas, ctx };
}

/**
 * Fallback deterministic DataTexture for headless Node/Vitest environments.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @param {boolean} [isColor=true]
 */
function makeFallbackTexture(r, g, b, isColor = true) {
  const data = new Uint8Array([r, g, b, 255, r, g, b, 255, r, g, b, 255, r, g, b, 255]);
  const tex = new THREE.DataTexture(data, 2, 2);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deterministic PRNG for procedural wear & scuffs.
 * @param {number} seed
 */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

/**
 * Procedural worn industrial steel wall textures (albedo + roughness).
 */
function createSteelWallTextures() {
  const surface = createCanvas2D(512, 512);
  const roughSurface = createCanvas2D(256, 256);
  if (!surface || !roughSurface) {
    return {
      map: makeFallbackTexture(78, 86, 98, true),
      roughnessMap: makeFallbackTexture(168, 168, 168, false),
    };
  }
  const rng = makeRng(4011);
  const { canvas, ctx } = surface;
  ctx.fillStyle = "#48515e";
  ctx.fillRect(0, 0, 512, 512);

  // Brushed horizontal grain
  for (let y = 0; y < 512; y += 2) {
    const shade = 68 + Math.floor(rng() * 16);
    ctx.fillStyle = `rgb(${shade}, ${shade + 7}, ${shade + 16})`;
    ctx.fillRect(0, y, 512, 2);
  }

  // Vertical panel seams and rivets
  for (let x = 0; x < 512; x += 128) {
    ctx.fillStyle = "#262c36";
    ctx.fillRect(x, 0, 4, 512);
    ctx.fillStyle = "#667180";
    ctx.fillRect(x + 4, 0, 2, 512);
    for (let ry = 24; ry < 512; ry += 48) {
      ctx.fillStyle = "#2d3440";
      ctx.beginPath();
      ctx.arc(x + 14, ry, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#7c8899";
      ctx.beginPath();
      ctx.arc(x + 13, ry - 1, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Scuffs & grime near baseboard
  const grime = ctx.createLinearGradient(0, 380, 0, 512);
  grime.addColorStop(0, "rgba(22, 24, 30, 0)");
  grime.addColorStop(1, "rgba(18, 20, 26, 0.65)");
  ctx.fillStyle = grime;
  ctx.fillRect(0, 380, 512, 132);

  for (let i = 0; i < 42; i++) {
    const sx = rng() * 480;
    const sy = rng() * 480;
    const sw = 12 + rng() * 46;
    ctx.fillStyle = i % 3 === 0 ? "rgba(170, 182, 198, 0.22)" : "rgba(24, 28, 34, 0.32)";
    ctx.fillRect(sx, sy, sw, 1.5 + rng() * 2.5);
  }

  // Roughness map (scuffs are shinier/darker, grime is rougher/brighter)
  const { canvas: rCanvas, ctx: rCtx } = roughSurface;
  rCtx.fillStyle = "#a8a8a8";
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 36; i++) {
    rCtx.fillStyle = i % 2 === 0 ? "#6a6a6a" : "#d4d4d4";
    rCtx.fillRect(rng() * 240, rng() * 240, 8 + rng() * 26, 2 + rng() * 3);
  }
  const rGrime = rCtx.createLinearGradient(0, 180, 0, 256);
  rGrime.addColorStop(0, "rgba(230,230,230,0)");
  rGrime.addColorStop(1, "rgba(235,235,235,0.85)");
  rCtx.fillStyle = rGrime;
  rCtx.fillRect(0, 180, 256, 76);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  return { map, roughnessMap };
}

/**
 * Procedural ribbed industrial floor plate textures (albedo + roughness).
 */
function createRibbedFloorTextures() {
  const surface = createCanvas2D(512, 512);
  const roughSurface = createCanvas2D(256, 256);
  if (!surface || !roughSurface) {
    return {
      map: makeFallbackTexture(56, 60, 68, true),
      roughnessMap: makeFallbackTexture(140, 140, 140, false),
    };
  }
  const rng = makeRng(8080);
  const { canvas, ctx } = surface;
  ctx.fillStyle = "#343942";
  ctx.fillRect(0, 0, 512, 512);

  // Ribbed diamond tread pattern
  for (let y = 0; y < 512; y += 32) {
    for (let x = 0; x < 512; x += 32) {
      const alt = ((x + y) / 32) % 2 === 0;
      ctx.save();
      ctx.translate(x + 16, y + 16);
      ctx.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
      ctx.fillStyle = "#535b68";
      ctx.fillRect(-10, -2.5, 20, 5);
      ctx.fillStyle = "#22262e";
      ctx.fillRect(-10, 2.5, 20, 2);
      ctx.restore();
    }
  }

  // Cart wheel wear tracks in center
  ctx.fillStyle = "rgba(155, 168, 186, 0.14)";
  ctx.fillRect(110, 0, 56, 512);
  ctx.fillRect(346, 0, 56, 512);

  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = rng() > 0.5 ? "rgba(180,192,205,0.16)" : "rgba(18,20,24,0.3)";
    ctx.fillRect(rng() * 500, rng() * 500, 6 + rng() * 20, 2);
  }

  const { canvas: rCanvas, ctx: rCtx } = roughSurface;
  rCtx.fillStyle = "#969696";
  rCtx.fillRect(0, 0, 256, 256);
  rCtx.fillStyle = "#626262";
  rCtx.fillRect(55, 0, 28, 256);
  rCtx.fillRect(173, 0, 28, 256);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  return { map, roughnessMap };
}

/**
 * Procedural hazard stripe texture for door sill & header.
 */
function createHazardTexture() {
  const surface = createCanvas2D(512, 64);
  if (!surface) return makeFallbackTexture(230, 178, 36, true);
  const { canvas, ctx } = surface;
  ctx.fillStyle = "#eab224";
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = "#1b1d24";
  for (let x = -64; x < 576; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 24, 64);
    ctx.lineTo(x + 52, 0);
    ctx.lineTo(x + 28, 0);
    ctx.closePath();
    ctx.fill();
  }
  // Subtle grime overlay
  ctx.fillStyle = "rgba(20, 18, 24, 0.16)";
  ctx.fillRect(0, 0, 512, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Procedural polished drab corporate corridor floor texture.
 */
function createCorridorFloorTexture() {
  const surface = createCanvas2D(256, 256);
  if (!surface) return makeFallbackTexture(138, 136, 128, true);
  const { canvas, ctx } = surface;
  ctx.fillStyle = "#8f8d84";
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = "#6e6c64";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  return tex;
}

/**
 * Procedural sign texture (for corporate restricted corridor & panel labels).
 * @param {string[]} lines
 * @param {string} bg
 * @param {string} fg
 * @param {string} [accent]
 */
function createSignTexture(lines, bg = "#d8d4c8", fg = "#1b1d24", accent = "#b32622") {
  const surface = createCanvas2D(1536, 576);
  if (!surface) return makeFallbackTexture(216, 212, 200, true);
  const { canvas, ctx } = surface;
  ctx.scale(3,3);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 26);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const rowH = 136 / Math.max(1, lines.length);
  lines.forEach((line, idx) => {
    ctx.font = `900 ${Math.round(rowH * 0.56)}px Arial, sans-serif`;
    ctx.fillText(line, 256, 40 + (idx + 0.5) * rowH, 460);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dynamic LED floor indicator display texture + updater.
 */
function createFloorDisplay() {
  const surface = createCanvas2D(256, 128);
  let lastLabel = "";
  const tex = surface
    ? new THREE.CanvasTexture(surface.canvas)
    : makeFallbackTexture(255, 168, 42, true);
  if (surface) tex.colorSpace = THREE.SRGBColorSpace;

  /**
   * @param {string} label
   */
  function draw(label) {
    const next = String(label ?? "B1");
    if (next === lastLabel) return;
    lastLabel = next;
    if (!surface) return;
    const { ctx } = surface;
    ctx.fillStyle = "#101218";
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = "#333946";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 120);

    // Subtle LED matrix grid
    ctx.fillStyle = "rgba(255, 150, 32, 0.08)";
    for (let y = 16; y < 116; y += 12) {
      ctx.fillRect(14, y, 228, 2);
    }

    const restricted = next === "R" || next === "???" || next === "PH";
    ctx.fillStyle = restricted ? "#ff4238" : "#ffae2b";
    ctx.font = "900 72px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(next, 128, 68, 220);
    tex.needsUpdate = true;
  }

  draw("B1");
  return { texture: tex, setFloor: draw };
}

/**
 * Build the Match 4 Night Shift freight elevator 3D set.
 * @param {{ reducedMotion?: boolean }} [options]
 */
export function buildCupFreightElevator(options = {}) {
  const reducedMotion = Boolean(options.reducedMotion);
  const root = new THREE.Group();
  root.name = "CupFreightElevatorRoot";

  const steelTex = createSteelWallTextures();
  const floorTex = createRibbedFloorTextures();
  const hazardTex = createHazardTexture();
  const corridorFloorTex = createCorridorFloorTexture();
  const floorDisplay = createFloorDisplay();

  const steelWallMat = new THREE.MeshStandardMaterial({
    map: steelTex.map,
    roughnessMap: steelTex.roughnessMap,
    roughness: 0.68,
    metalness: 0.56,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x20242d,
    roughness: 0.62,
    metalness: 0.65,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex.map,
    roughnessMap: floorTex.roughnessMap,
    roughness: 0.64,
    metalness: 0.62,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.58,
    metalness: 0.22,
  });
  const cageDoorMat = new THREE.MeshStandardMaterial({
    map: steelTex.map,
    roughnessMap: steelTex.roughnessMap,
    color: 0x9aa4b4,
    roughness: 0.58,
    metalness: 0.68,
  });

  // --- Elevator Cab ---
  const cab = new THREE.Group();
  cab.name = "ElevatorCab";
  root.add(cab);

  const halfW = ELEVATOR_WIDTH / 2;
  const halfD = ELEVATOR_DEPTH / 2;

  // Floor & ceiling
  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(ELEVATOR_WIDTH, 0.16, ELEVATOR_DEPTH),
    floorMat
  );
  floorMesh.position.set(0, -0.08, 0);
  floorMesh.receiveShadow = true;
  cab.add(floorMesh);

  const ceilingMesh = new THREE.Mesh(
    new THREE.BoxGeometry(ELEVATOR_WIDTH, 0.16, ELEVATOR_DEPTH),
    darkTrimMat
  );
  ceilingMesh.position.set(0, ELEVATOR_HEIGHT + 0.08, 0);
  cab.add(ceilingMesh);

  // Back wall (+Z) and side walls (-X, +X)
  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(ELEVATOR_WIDTH, ELEVATOR_HEIGHT, 0.16),
    steelWallMat
  );
  backWall.position.set(0, ELEVATOR_HEIGHT / 2, halfD + 0.08);
  cab.add(backWall);

  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, ELEVATOR_HEIGHT, ELEVATOR_DEPTH),
      steelWallMat
    );
    wall.position.set(side * (halfW + 0.08), ELEVATOR_HEIGHT / 2, 0);
    cab.add(wall);

    // Industrial bumper rail along side walls
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.18, ELEVATOR_DEPTH - 0.4),
      darkTrimMat
    );
    rail.position.set(side * (halfW - 0.06), 0.72, 0);
    cab.add(rail);
  }

  // Front wall jambs framing the sliding doors (at -Z)
  const jambW = (ELEVATOR_WIDTH - DOOR_OPENING_WIDTH) / 2;
  for (const side of [-1, 1]) {
    const jamb = new THREE.Mesh(
      new THREE.BoxGeometry(jambW, ELEVATOR_HEIGHT, 0.22),
      steelWallMat
    );
    jamb.position.set(side * (DOOR_OPENING_WIDTH / 2 + jambW / 2), ELEVATOR_HEIGHT / 2, -halfD);
    cab.add(jamb);
  }

  // Header above door opening
  const headerH = ELEVATOR_HEIGHT - DOOR_HEIGHT;
  const header = new THREE.Mesh(
    new THREE.BoxGeometry(DOOR_OPENING_WIDTH, headerH, 0.24),
    steelWallMat
  );
  header.position.set(0, DOOR_HEIGHT + headerH / 2, -halfD);
  cab.add(header);

  // Door track & hazard stripes (sill + header)
  const topTrack = new THREE.Mesh(
    new THREE.BoxGeometry(ELEVATOR_WIDTH - 0.2, 0.12, 0.28),
    darkTrimMat
  );
  topTrack.position.set(0, DOOR_HEIGHT + 0.06, -halfD + 0.04);
  cab.add(topTrack);

  const sillHazard = new THREE.Mesh(
    new THREE.BoxGeometry(DOOR_OPENING_WIDTH + 0.3, 0.03, 0.34),
    hazardMat
  );
  sillHazard.position.set(0, 0.015, -halfD + 0.14);
  cab.add(sillHazard);

  const headerHazard = new THREE.Mesh(
    new THREE.BoxGeometry(DOOR_OPENING_WIDTH, 0.14, 0.06),
    hazardMat
  );
  headerHazard.position.set(0, DOOR_HEIGHT + 0.14, -halfD + 0.14);
  cab.add(headerHazard);

  // --- Animated Floor Indicator Display ---
  const displayHousing = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.56, 0.12),
    darkTrimMat
  );
  displayHousing.position.set(0, DOOR_HEIGHT + 0.62, -halfD + 0.14);
  cab.add(displayHousing);

  const displayMat = new THREE.MeshBasicMaterial({ map: floorDisplay.texture });
  const displayScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.44), displayMat);
  displayScreen.position.set(0, DOOR_HEIGHT + 0.62, -halfD + 0.21);
  cab.add(displayScreen);

  // --- Dual Sliding Cage / Freight Doors ---
  const doorsGroup = new THREE.Group();
  doorsGroup.name = "ElevatorDoors";
  doorsGroup.position.set(0, 0, -halfD - 0.04);
  cab.add(doorsGroup);

  const leafW = DOOR_OPENING_WIDTH / 2;
  /** @param {number} side */
  function buildDoorLeaf(side) {
    const leaf = new THREE.Group();
    leaf.name = side < 0 ? "DoorLeafLeft" : "DoorLeafRight";
    const closedX = side * (leafW / 2);
    leaf.position.set(closedX, 0, 0);

    // Lower solid steel kickplate
    const kickplate = new THREE.Mesh(
      new THREE.BoxGeometry(leafW - 0.02, DOOR_HEIGHT * 0.44, 0.08),
      cageDoorMat
    );
    kickplate.position.set(0, DOOR_HEIGHT * 0.22, 0);
    leaf.add(kickplate);

    // Upper frame rails
    const topRail = new THREE.Mesh(
      new THREE.BoxGeometry(leafW - 0.02, 0.16, 0.09),
      darkTrimMat
    );
    topRail.position.set(0, DOOR_HEIGHT - 0.08, 0);
    leaf.add(topRail);

    const midRail = new THREE.Mesh(
      new THREE.BoxGeometry(leafW - 0.02, 0.12, 0.09),
      darkTrimMat
    );
    midRail.position.set(0, DOOR_HEIGHT * 0.44, 0);
    leaf.add(midRail);

    // Vertical cage slats in upper half so corridor silhouette reads through
    const slatCount = 5;
    for (let i = 0; i < slatCount; i++) {
      const sx = -leafW / 2 + 0.14 + (i / (slatCount - 1)) * (leafW - 0.28);
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, DOOR_HEIGHT * 0.52, 0.05),
        darkTrimMat
      );
      slat.position.set(sx, DOOR_HEIGHT * 0.72, 0);
      leaf.add(slat);
    }

    doorsGroup.add(leaf);
    return { leaf, closedX, openX: closedX + side * (leafW - 0.08) };
  }

  const leftDoor = buildDoorLeaf(-1);
  const rightDoor = buildDoorLeaf(1);

  // --- Wall-Mounted Emergency Assistance & Close-Door Button Panel ---
  const panelGroup = new THREE.Group();
  panelGroup.name = "ElevatorControlPanel";
  panelGroup.position.set(DOOR_OPENING_WIDTH / 2 + jambW * 0.46, 1.38, -halfD + 0.14);
  cab.add(panelGroup);

  const panelPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.88, 0.08),
    darkTrimMat
  );
  panelGroup.add(panelPlate);

  const emergencyMat = new THREE.MeshStandardMaterial({
    color: 0xd62828,
    emissive: 0xff2218,
    emissiveIntensity: 0.15,
    roughness: 0.32,
    metalness: 0.15,
  });
  const emergencyButton = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.095, 0.07, 16),
    emergencyMat
  );
  emergencyButton.rotation.x = Math.PI / 2;
  emergencyButton.position.set(0, 0.18, 0.05);
  panelGroup.add(emergencyButton);

  const closeButtonMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b4,
    emissive: 0xffc845,
    emissiveIntensity: 0.05,
    roughness: 0.38,
    metalness: 0.4,
  });
  const closeButton = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.11, 0.05),
    closeButtonMat
  );
  closeButton.position.set(0, -0.16, 0.05);
  panelGroup.add(closeButton);

  // --- Overhead Fluorescent Bar ---
  const fluorescentMat = new THREE.MeshStandardMaterial({
    color: 0xeaf4ff,
    emissive: 0xd8ecff,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const fluorescentHousing = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.12, 0.42),
    darkTrimMat
  );
  fluorescentHousing.position.set(0, ELEVATOR_HEIGHT - 0.06, 0);
  cab.add(fluorescentHousing);

  const fluorescentTube = new THREE.Mesh(
    new THREE.BoxGeometry(2.42, 0.06, 0.24),
    fluorescentMat
  );
  fluorescentTube.position.set(0, ELEVATOR_HEIGHT - 0.12, 0);
  cab.add(fluorescentTube);

  // --- Restricted Corporate Floor Corridor (beyond -Z doors) ---
  const corridor = new THREE.Group();
  corridor.name = "RestrictedCorporateCorridor";
  corridor.position.set(0, 0, -halfD - 0.22);
  root.add(corridor);

  const corridorFloorMat = new THREE.MeshStandardMaterial({
    map: corridorFloorTex,
    roughness: 0.34,
    metalness: 0.08,
  });
  const corridorWallMat = new THREE.MeshStandardMaterial({
    color: 0x868a84,
    roughness: 0.78,
    metalness: 0.05,
  });

  const corrFloor = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 0.14, 6.2),
    corridorFloorMat
  );
  corrFloor.position.set(0, -0.07, -3.1);
  corridor.add(corrFloor);

  const corrBackWall = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 4.2, 0.16),
    corridorWallMat
  );
  corrBackWall.position.set(0, 2.1, -6.1);
  corridor.add(corrBackWall);

  const corrCeiling = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 0.14, 6.2),
    corridorWallMat
  );
  corrCeiling.position.set(0, 4.15, -3.1);
  corridor.add(corrCeiling);

  // Corridor restricted signage
  const signTex = createSignTexture(
    ["RESTRICTED", "AUTHORIZED PERSONNEL ONLY"],
    "#e5e0d2",
    "#1c1e24",
    "#b82520"
  );
  const corrSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 1.18),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  corrSign.position.set(0, 3.29, -5.98);
  corridor.add(corrSign);

  // Corridor overhead fluorescent strip
  const corrStripMat = new THREE.MeshStandardMaterial({
    color: 0xf4f7ec,
    emissive: 0xe6f0d8,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const corrStrip = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 0.26), corrStripMat);
  corrStrip.position.set(0, 4.02, -2.8);
  corridor.add(corrStrip);

  // Derg spot mark & mop prop in corridor
  const dergSpot = new THREE.Group();
  dergSpot.name = "DergCorridorSpot";
  dergSpot.position.set(0, 0, -2.35);
  corridor.add(dergSpot);

  const mopGroup = new THREE.Group();
  mopGroup.name = "DergMopProp";
  mopGroup.position.set(0.78, 0, 0.15);
  dergSpot.add(mopGroup);

  const mopHandleMat = new THREE.MeshStandardMaterial({
    color: 0xa47b4e,
    roughness: 0.72,
    metalness: 0.05,
  });
  const mopHeadMat = new THREE.MeshStandardMaterial({
    color: 0xd7d2c4,
    roughness: 0.92,
    metalness: 0.0,
  });
  const mopHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.85, 10),
    mopHandleMat
  );
  mopHandle.position.set(0, 0.96, 0);
  mopHandle.rotation.z = 0.08;
  mopGroup.add(mopHandle);

  const mopHead = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.22, 0.18, 12),
    mopHeadMat
  );
  mopHead.position.set(-0.07, 0.09, 0);
  mopGroup.add(mopHead);

  const bucketMat = new THREE.MeshStandardMaterial({
    color: 0xe2b724,
    roughness: 0.45,
    metalness: 0.08,
  });
  const mopBucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.19, 0.36, 14),
    bucketMat
  );
  mopBucket.position.set(-0.52, 0.18, -0.18);
  dergSpot.add(mopBucket);

  // --- Lighting Rig ---
  const overheadLight = new THREE.PointLight(0xd9ecff, 2.2, 12, 1.5);
  overheadLight.position.set(0, ELEVATOR_HEIGHT - 0.35, 0.1);
  cab.add(overheadLight);

  const rimLight = new THREE.DirectionalLight(0x6fa6ff, 0.85);
  rimLight.position.set(-3.2, 3.6, 3.8);
  root.add(rimLight);

  const emergencyLight = new THREE.PointLight(0xff281c, 0, 4.5, 2);
  emergencyLight.position.set(
    panelGroup.position.x - 0.15,
    panelGroup.position.y + 0.15,
    panelGroup.position.z + 0.22
  );
  cab.add(emergencyLight);

  const corridorLight = new THREE.PointLight(0xeef5dc, 1.5, 10, 1.4);
  corridorLight.position.set(0, 3.6, -2.8);
  corridor.add(corridorLight);

  const lightningLight = new THREE.DirectionalLight(0xdcebff, 0);
  lightningLight.position.set(2.5, 7.0, -4.0);
  root.add(lightningLight);

  // --- State Setters ---
  let doorOpen = 0;

  /** @param {number} t */
  function setDoorOpen(t) {
    doorOpen = Math.max(0, Math.min(1, Number(t) || 0));
    leftDoor.leaf.position.x = leftDoor.closedX + (leftDoor.openX - leftDoor.closedX) * doorOpen;
    rightDoor.leaf.position.x = rightDoor.closedX + (rightDoor.openX - rightDoor.closedX) * doorOpen;
  }

  /** @param {string} label */
  function setFloor(label) {
    floorDisplay.setFloor(label);
  }

  /** @param {boolean} on */
  function setEmergencyLit(on) {
    const active = Boolean(on);
    emergencyMat.emissiveIntensity = active ? 2.4 : 0.15;
    emergencyLight.intensity = active ? 1.45 : 0;
  }

  /** @param {boolean} on */
  function setCloseButtonLit(on) {
    closeButtonMat.emissiveIntensity = on ? 1.8 : 0.05;
  }

  /** @param {number} strength */
  function setLightning(strength) {
    const clamped = Math.max(0, Math.min(1, Number(strength) || 0));
    const effective = reducedMotion ? 0 : clamped;
    lightningLight.intensity = effective * 5.2;
  }

  /**
   * Apply a sampled elevator state from cupElevatorShots.js.
   * @param {{
   *   doorOpen?: number,
   *   floorLabel?: string,
   *   emergencyLit?: boolean,
   *   closeButtonLit?: boolean,
   *   flicker?: number,
   *   lightning?: number,
   *   cabShakeY?: number,
   *   reducedMotion?: boolean,
   * }} state
   */
  function update(state) {
    if (!state) return;
    if (state.doorOpen !== undefined) setDoorOpen(state.doorOpen);
    if (state.floorLabel !== undefined) setFloor(state.floorLabel);
    if (state.emergencyLit !== undefined) setEmergencyLit(state.emergencyLit);
    if (state.closeButtonLit !== undefined) setCloseButtonLit(state.closeButtonLit);
    if (state.lightning !== undefined) {
      const strength = state.reducedMotion ? 0 : state.lightning;
      setLightning(strength);
    }
    const flicker = state.flicker !== undefined ? Math.max(0.15, Math.min(1.2, state.flicker)) : 1;
    const effectiveFlicker = (reducedMotion || state.reducedMotion) ? Math.max(0.85, flicker) : flicker;
    overheadLight.intensity = 2.2 * effectiveFlicker;
    fluorescentMat.emissiveIntensity = 1.8 * effectiveFlicker;
    cab.position.y = (reducedMotion || state.reducedMotion) ? 0 : (state.cabShakeY || 0);
  }

  function dispose() {
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();

    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry) geometries.add(obj.geometry);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          materials.add(mat);
          for (const key of ["map", "roughnessMap", "bumpMap", "normalMap", "emissiveMap"]) {
            if (mat[key]) textures.add(mat[key]);
          }
        }
      }
    });

    for (const tex of textures) tex.dispose?.();
    for (const mat of materials) mat.dispose?.();
    for (const geo of geometries) geo.dispose?.();
  }

  return {
    root,
    cab,
    backWall,
    doors: { group: doorsGroup, left: leftDoor.leaf, right: rightDoor.leaf },
    corridor: { group: corridor, dergSpot, mop: mopGroup, bucket: mopBucket },
    panel: { group: panelGroup, emergencyButton, closeButton },
    lights: { overhead: overheadLight, rim: rimLight, emergency: emergencyLight, corridor: corridorLight, lightning: lightningLight },
    update,
    setDoorOpen,
    setFloor,
    setEmergencyLit,
    setCloseButtonLit,
    setLightning,
    dispose,
  };
}
