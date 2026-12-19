// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { beginCinematicPodium, initCameraFollow } from "../../src/camera.js";
import { CONFIG } from "../../src/config.js";
import { settingsStore } from "../../src/stores/settingsStore.js";
import { createMatchReplay } from "../../src/effects/matchReplay.js";
import { installReplayProgramWarmup } from "../../src/effects/replayStage.js";
import {
  replayRecorder,
  decodeReplay,
  prepareReplay,
  receiveReplay,
  podiumReplay,
} from "../../src/effects/replayTape.js";
import { replayFrame } from "../../src/ui/replayShots.js";
import { playImpactAccent } from "../../src/sfxSynth.js";
import { playSfx, stopSfx } from "../../src/audioManager.js";
import { WS_CONTROL_MAX } from "../../shared/wsMessageLimits.js";

vi.mock("../../src/sfxSynth.js", () => ({ playImpactAccent: vi.fn() }));
vi.mock("../../src/audioManager.js", () => ({ playSfx: vi.fn(() => 5), stopSfx: vi.fn() }));
vi.mock("../../src/effects/groceryPool.js", () => ({ replayGroceries: () => [] }));

const initial = settingsStore.getState();
let scene, camera, carts, replay, text;
const slots = [{ name: "Alice" }, { name: "Bob" }];
const stage = () => scene.getObjectByName("matchReplay");

beforeEach(() => {
  replayRecorder.reset();
  settingsStore.setState({ steadyCamera: false, impactFlashesEnabled: true });
  text = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy(
    {
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      fillText: (value) => text.push(value),
    },
    { get: (obj, prop) => obj[prop] ?? (() => {}) },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 400);
  initCameraFollow(camera, CONFIG.camera);
  beginCinematicPodium(camera, new THREE.Vector3());
  carts = slots.map(() => {
    const mesh = new THREE.Group();
    const fork = new THREE.Group(),
      wheel = new THREE.Group();
    wheel.name = "tire";
    wheel.userData.wheelRollAxis = "z";
    wheel.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()));
    fork.add(wheel);
    mesh.add(fork);
    mesh.userData.cartVisual = { forkPivots: [fork], wheelPivots: [wheel] };
    scene.add(mesh);
    return { mesh };
  });
});

afterEach(() => {
  replay?.dispose();
  replay = null;
  replayRecorder.reset();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  settingsStore.setState(initial);
});

function record({ ko = true, points = 2, double = false } = {}) {
  for (let i = 0; i <= 100; i++) {
    for (let j = 0; j < 2; j++) {
      const mesh = carts[j].mesh;
      mesh.position.set(2 * j, 1, 24 - i * 0.5);
      mesh.rotation.x = i * 0.1;
      mesh.userData.cartVisual.wheelPivots[0].rotation.z = -5 * i;
      mesh.userData.cartVisual.forkPivots[0].rotation.y = i / 200;
    }
    if (double && i === 91) {
      carts[0].mesh.visible = false;
      carts[0].isShattering = true;
    }
    replayRecorder.sample(carts, i * 25);
    if (i === 48) replayRecorder.contact(0, 1, 0.9, 1200);
  }
  if (ko)
    replayRecorder.knockout({ isKill: true, attackerSlotIndex: 0, victimSlotIndex: 1, reward: { total: points } });
}

describe("play of the match", () => {
  it.each([0, 1, 2])("poses the copies from shared shot time in cut %i", cut => {
    const names = ["hit", "charge", "fall", "hop", "boost"];
    const geometry = new THREE.BoxGeometry();
    geometry.morphAttributes.position = names.map(name => {
      const attribute = geometry.attributes.position.clone();
      attribute.name = name;
      return attribute;
    });
    for (const { mesh } of carts) {
      const mouth = new THREE.Mesh(geometry);
      mouth.name = "tripo_part_7";
      const visor = new THREE.Mesh(new THREE.BoxGeometry());
      visor.name = "SunglassesVisor";
      visor.position.y = 2;
      mesh.add(mouth, visor);
    }
    record();
    replay = createMatchReplay(scene, camera, "rooftop", carts, slots, replayRecorder.finish(cut));
    const faces = [];
    stage().traverse(o => { if (o.name === "tripo_part_7") faces.push(o.morphTargetInfluences); });
    const contact = [1600, 1550, 1720][cut];
    replay.update(contact - 700);
    expect(faces[0][1]).toBe(1);
    replay.update(contact - 100);
    expect(faces[0][4]).toBe(1);
    replay.update(contact + 300);
    expect(faces[1][0]).toBe(1);
    replay.update(contact + 1900);
    expect(faces[1][2]).toBe(1);
    replay.update(contact + 300);
    expect(faces[1]).toEqual([1, 0, 0, 0, 0]);
    settingsStore.setState({ steadyCamera: true });
    replay.update(contact + 400);
    expect(faces.flat().every(w => w === 0)).toBe(true);
    for (const { mesh } of carts) {
      expect(mesh.getObjectByName("tripo_part_7").morphTargetInfluences.every(w => w === 0)).toBe(true);
      expect(mesh.getObjectByName("SunglassesVisor").position.y).toBe(2);
    }
  });

  it("rotates once per accepted highlight and ignores duplicate results and rejected attempts", () => {
    record();
    const observed = [];
    for (let i = 0; i < 4; i++) {
      prepareReplay(false);
      const proposed = podiumReplay();
      receiveReplay({ phase: "running" });
      expect(podiumReplay()).toBeNull();
      prepareReplay(false);
      expect(podiumReplay()).toBe(proposed);
      const result = { phase: "podium", replay: proposed };
      receiveReplay(result);
      receiveReplay(result);
      observed.push(decodeReplay(podiumReplay()).cut);
    }
    expect(observed).toEqual([0, 1, 2, 0]);
    prepareReplay(true);
    expect(decodeReplay(podiumReplay()).cut).toBe(1);
  });

  it("encodes the confirmed knockout and keeps complete wheel revolutions", () => {
    record({ double: true });
    const tape = replayRecorder.finish(0);
    expect(tape.length + 512).toBeLessThan(WS_CONTROL_MAX);
    const film = decodeReplay(tape);
    expect(film).toMatchObject({ slots: [0, 1], ko: true, points: 2 });
    expect(film.fall).toBeGreaterThan(0);
    expect(film.tracks[0][24][2]).toBe(0);
    expect(film.tracks[0][24][7]).toBeCloseTo(-240);
    expect(film.tracks[1][24][11]).toBeCloseTo(0.24, 1);
    expect(decodeReplay(tape.slice(1))).toBeNull();
    expect(decodeReplay("A".repeat(tape.length))).toBeNull();
    const bad = atob(tape);
    expect(decodeReplay(btoa(bad.slice(0, 14) + "\0".repeat(4) + bad.slice(18)))).toBeNull();
    replayRecorder.reset();
    expect(replayRecorder.finish(0)).toBeNull();
  });

  it("omits a teleport or invalid pose at contact", () => {
    for (let i = 0; i < 70; i++) {
      if (i === 20) replayRecorder.contact(0, 1, 1, i * 25);
      if (i === 21) carts[0].mesh.position.x = 80;
      if (i === 45) {
        carts[0].mesh.position.x = NaN;
        replayRecorder.contact(0, 1, 1, i * 25);
      }
      replayRecorder.sample(carts, i * 25);
    }
    expect(replayRecorder.finish(0)).toBeNull();
  });

  it.each([0, 1, 2])("plays cut %i through flips and a double KO without moving the live tires", (cut) => {
    record({ double: true });
    replay = createMatchReplay(scene, camera, "rooftop", carts, slots, replayRecorder.finish(cut));
    const wheel = stage().getObjectByName("tire");
    const spins = [];
    let prev = -Infinity;
    for (let i = 0; i <= 180; i++) {
      const frame = replayFrame("abc"[cut], i / 30);
      expect(frame).toBeGreaterThanOrEqual(prev);
      prev = frame;
      replay.update((i * 1000) / 30);
      if (i % 7 === 0) spins.push(wheel.rotation.z);
      expect([...camera.position, ...camera.quaternion, camera.fov].every(Number.isFinite)).toBe(true);
    }
    expect(spins[3]).toBeLessThan(spins[0] - 10);
    expect(carts[0].mesh.getObjectByName("tire").rotation.z).toBe(-500);
    expect(playImpactAccent).toHaveBeenCalledTimes(1);
    expect(playSfx.mock.calls.map(call => call[0])).toEqual(["replay-" + "abc"[cut], "replay-ko"]);
    expect(text.join(" ")).toContain("+2 PTS");
    replay.dispose();
    expect(stopSfx).toHaveBeenCalledWith("replay-" + "abc"[cut], 5);
    expect(stopSfx).toHaveBeenCalledWith("replay-ko", 5);
    expect(stage()).toBeUndefined();
    expect(document.querySelector(".replay-overlay")).toBeNull();
    replay = null;
  });

  it("keeps the hidden grocery material ready across shots without duplicating or disposing it", () => {
    record();
    installReplayProgramWarmup(scene);
    const props = scene.getObjectByName("replayProgramWarmup");
    const material = props.children[0].material;
    const dispose = vi.spyOn(material, "dispose");
    installReplayProgramWarmup(scene);
    expect(scene.getObjectsByProperty("name", props.name)).toHaveLength(1);
    expect(props.visible).toBe(false);
    replay = createMatchReplay(scene, camera, "classicRecord", carts, slots, replayRecorder.finish(2));
    replay.update(1800);
    expect(stage().children.some(child => child.visible && child.material === material)).toBe(true);
    replay.dispose();
    replay = null;
    expect(dispose).not.toHaveBeenCalled();
    expect(props.parent).toBe(scene);
  });

  it("leaves the empty pivots from past respawns out of the replay", () => {
    const root = carts[0].mesh;
    const active = root.children[0];
    const old = new THREE.Group();
    old.name = "tire";
    root.remove(active);
    root.add(old, active);
    record();
    replay = createMatchReplay(scene, camera, "rooftop", carts, slots, replayRecorder.finish(1));
    replay.update(400);
    const wheels = stage().getObjectsByProperty("name", "tire");
    expect(wheels.filter(w => w.children.length && w.rotation.z !== 0)).toHaveLength(2);
    expect(wheels).toHaveLength(2);
    expect(old.parent).toBe(root);
  });

  it("attaches a detached tire to its animated copy without taking the live fragment", () => {
    record();
    const wheel = carts[0].mesh.getObjectByName("tire");
    const part = wheel.children[0];
    part.name = "detached";
    scene.add(part);
    carts[0]._shatterState = {
      parts: [{ mesh: part, mount: wheel, localMatrix: new THREE.Matrix4(), cartMatrix: new THREE.Matrix4() }],
    };
    replay = createMatchReplay(scene, camera, "rooftop", carts, slots, replayRecorder.finish(1));
    replay.update(100);
    const copied = stage().getObjectByName("tire").getObjectByName("detached");
    const angle = copied.parent.rotation.z;
    replay.update(680);
    expect(copied.parent.rotation.z).not.toBe(angle);
    expect(copied.geometry).toBe(part.geometry);
    expect(part.parent).toBe(scene);
    expect(wheel.children).toHaveLength(0);
  });

  it("keeps the steady view fixed and invents no knockout for a ram", () => {
    record({ ko: false });
    settingsStore.setState({ steadyCamera: true, impactFlashesEnabled: false });
    replay = createMatchReplay(scene, camera, "rooftop", carts, slots, replayRecorder.finish(1));
    replay.update(50);
    const start = camera.matrixWorld.clone();
    for (const t of [500, 1550, 2200, 5400]) {
      replay.update(t);
      expect(camera.matrixWorld.equals(start)).toBe(true);
      expect(stage().getObjectByName("cinematicImpactTrails").visible).toBe(false);
    }
    expect(text).toContain("HARD HIT");
    expect(text.join(" ")).not.toMatch(/KNOCKOUT|PTS/);
  });
});
