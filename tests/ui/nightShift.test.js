// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { directNight, nightScenes, nightSceneFor, nightSceneProps, nightShiftLines, nightShots } from "../../src/ui/nightShiftShots.js";
import { cupShots, cupLines } from "../../src/ui/cupShots.js";
import { cupCinematics } from "../../src/ui/cupCinematics.js";
import { layoutBeats } from "../../src/ui/sceneBeats.js";
import { faceAt, moods } from "../../src/ui/cupActing.js";
import { CHAPTERS } from "../../src/progression/cupChapters.js";
import { prepareCupVoices } from "../../src/ui/cupSceneSound.js";
import * as THREE from "three";
import { createNightShiftRoofMaterial } from "../../src/levels/nightShiftMaterials.js";
import { buildNightRoof } from "../../src/levels/nightRoof.js";

vi.mock("howler", () => ({
  Howler: { ctx: { state: "running", decodeAudioData: async duration => ({ duration }) } },
}));

const ids = Object.keys(nightScenes);

describe("Chapter 2 scenes", () => {
  it("has a cut for every cue the chapter can ask for", () => {
    const { scenes, intro, transform, loss, victory } = CHAPTERS[2];
    for (const cue of [...scenes, intro, transform, loss, victory, "paperTrail"]) {
      expect(cupShots(cue, { chapter: 2 }).length, cue).toBeGreaterThan(1);
    }
    // Chapter 1 keeps its own travel cut.
    expect(nightSceneFor("travel", { levelId: "backrooms" })).toBeNull();
    expect(nightSceneFor("travel", { chapter: 2 })).toBe("nightTravel");
  });

  it("keeps Greg's replacement moustache after Stakeout, including retries", () => {
    const swap = CHAPTERS[2].scenes.indexOf("stakeout");
    expect(swap).toBe(3);
    for (const matchIndex of CHAPTERS[2].scenes.keys()) {
      expect(nightSceneProps("nightTravel", { matchIndex }).includes("disguise")).toBe(matchIndex >= swap);
    }
    for (const id of ["stakeout", "lockdown", "arrest", "codeBrown", "earlVictory"]) {
      expect(nightSceneProps(id), id).toContain("disguise");
    }
  });

  it.each(ids)("%s draws the same frame forward, backward and fresh", id => {
    for (const steady of [false, true]) {
      const dir = directNight(id, steady, !steady);
      const marks = dir.shots.flatMap(s => [
        s.startSec, s.startSec + s.duration/2, s.startSec + s.duration - .001,
        ...(s.insert ?? []).slice(0, 2).flatMap(at => [s.startSec + at - .001, s.startSec + at + .001]),
      ]);
      const samples = marks.map(dir.renderAt);
      for (const sample of samples.reverse()) {
        expect(dir.renderAt(sample.t)).toEqual(sample);
        const fresh = directNight(id, steady, !steady);
        expect(fresh.renderAt(sample.t)).toEqual(sample);
        fresh.dispose();
      }
      if (steady) for (const shot of dir.shots) {
        // A sound cue may carry a hard cut. Check each camera independently,
        // including the inside of each insert and both sides of the edit.
        const [start, end, detail] = shot.insert ?? [shot.duration, shot.duration];
        for (const [from, to, camera] of [[0, start, shot.camera], [start, end, detail], [end, shot.duration, shot.camera]]) {
          if (to === from) continue;
          for (const at of [from+.001, (from+to)/2, to-.001]) {
            expect(dir.renderAt(shot.startSec+at).camera).toEqual(camera);
          }
        }
        expect([0, .5]).toContain(dir.renderAt(shot.startSec + .5).alarm);
      }
      dir.dispose();
    }
  });

  it("makes contact on all three Enhance clicks and shows the second from the side", () => {
    const dir = directNight("enhance");
    try {
      for (const t of [2.8, 4.95, 6.08]) {
        const { poses, ram } = dir.renderAt(t);
        const [x, z, yaw] = poses.earl;
        expect(ram).toBe(1);
        expect(x-.99*Math.sin(yaw)).toBeCloseTo(1.55);
        expect(z-.99*Math.cos(yaw)).toBeCloseTo(-3.81);
        expect(dir.renderAt(t-.2).ram).toBeLessThan(0);
      }
      const detail = dir.renderAt(4.95);
      expect(detail.id).toBe("worse");
      expect(detail.camera[1]).toBeLessThan(1);
      expect(dir.renderAt(5.35).camera[1]).toBeGreaterThan(2);
    } finally { dir.dispose(); }
  });

  it("clears the desk before the tube falls and cuts to Kevin and Earl before they land", () => {
    const dir = directNight("enhance");
    try {
      const cut = dir.shots.find(s => s.id === "warranty").startSec;
      const hit = dir.renderAt(cut + .65), recoil = dir.renderAt(cut + .84);
      expect(hit.tilt).toBeGreaterThan(.4);
      expect(hit.poses.earl[1]).toBeGreaterThan(-.55);
      expect(hit.camera[2]).toBeGreaterThan(0);
      expect(recoil.camera[2]).toBeLessThan(-2);
      expect(recoil.poses.kevin[4]).toBeGreaterThan(0);
      expect(recoil.poses.earl[4]).toBe(0);
    } finally { dir.dispose(); }
  });

  it("keeps the deployment grounded and the player's dismissal reaction on camera", () => {
    const earl = directNight("codeBrown"), loss = directNight("earlLoss");
    try {
      const deployment = earl.renderAt(4.51);
      expect(deployment.poses.earl[8] ?? 0).toBe(0);
      expect(deployment.camera[4]).toBeLessThan(2.1);
      const reaction = loss.renderAt(1.61);
      expect(reaction.camera[2]).toBeLessThan(reaction.poses.player[1]);
      expect(reaction.poses.player[4]).toBeGreaterThan(0);
    } finally { earl.dispose(); loss.dispose(); }
  });

  it("holds the completed move and keeps focus on the last roster entry", () => {
    const dir = directNight("paperTrail");
    try {
      const cut = dir.shots.find(s => s.id === "tug").startSec;
      const end = dir.renderAt(cut-.05);
      expect(end.id).toBe("roster");
      expect(end.camera).toEqual(dir.renderAt(cut-.72).camera);
      expect(end.camera[4]).toBeLessThan(1.3);
      expect(end.focus[0]).toBeCloseTo(Math.abs(end.camera[2]-end.camera[5]));
    } finally { dir.dispose(); }
  });

  it("turns Earl and Greg toward one another after the crew leaves", () => {
    const dir = directNight("earlVictory");
    try {
      const { poses } = dir.renderAt(dir.length-.3);
      expect(poses.earl[0]).toBeLessThan(poses.greg[0]);
      expect(poses.earl[2]).toBeGreaterThan(Math.PI+.3);
      expect(poses.greg[2]).toBeLessThan(Math.PI-.3);
    } finally { dir.dispose(); }
  });

  it.each(ids)("%s keeps its cast apart, inside the roof and out of the lens", id => {
    const dir = directNight(id), { cast } = nightScenes[id];
    for (let t = 0; t < dir.length; t += .05) {
      const { poses, camera } = dir.renderAt(t);
      expect(Object.keys(poses).sort()).toEqual([...cast].sort());
      const spots = Object.entries(poses);
      for (const [name, pose] of spots) {
        expect(pose.every(Number.isFinite), name).toBe(true);
        // A cart is about two meters tall. The monitor shot looks over Kevin.
        if (camera[1] < 2.2) expect(Math.hypot(pose[0]-camera[0], pose[1]-camera[2]), `${name} at ${t.toFixed(2)}`).toBeGreaterThan(1.05);
      }
      for (let i = 0; i < spots.length; i++) for (let j = i+1; j < spots.length; j++) {
        const [a, b] = [spots[i][1], spots[j][1]];
        expect(Math.hypot(a[0]-b[0], a[1]-b[1]), `${spots[i][0]} and ${spots[j][0]} at ${t.toFixed(2)}`).toBeGreaterThan(1.3);
      }
    }
    dir.dispose();
  });

  it("drops the disguise into the box, holds the bare face, then fits a different one", async () => {
    const { nightProps } = await import("../../src/levels/nightShiftProps.js");
    const body = new THREE.Group(), owned = new Set();
    const kit = {
      own(item) { owned.add(item); return item; },
      group(parent, x, y, z) {
        const pivot = new THREE.Group();
        pivot.position.set(x, y, z);
        parent.add(pivot);
        return pivot;
      },
    };
    const ctx = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect() {}, beginPath() {}, moveTo() {}, quadraticCurveTo() {}, stroke() {},
    });
    const prop = nightProps.disguise(kit, { greg: { body } });
    ctx.mockRestore();
    for (const still of [false, true]) {
      const dir = directNight("stakeout", still, !still, still);
      function visible(time) {
        prop.pose({ ...dir.renderAt(time), still });
        return body.children.filter(part => part.visible);
      }
      try {
        expect(dir.length).toBeCloseTo(17);
        const [first] = visible(8.3);
        const start = first.position.y;
        expect(visible(8.89)[0].position.y).toBeLessThan(start - .2);
        expect(visible(9.05)).toHaveLength(0);
        expect(visible(10.27)).toHaveLength(0);
        const fitted = visible(11.31);
        expect(fitted).toHaveLength(1);
        expect(fitted[0]).not.toBe(first);
        expect(fitted[0].position.y).toBeCloseTo(start);
        expect(visible(15.6)).toEqual(fitted);
        expect(visible(6)).toEqual([first]);
      } finally { dir.dispose(); }
    }
    for (const item of owned) item.dispose();
  });

  it("trips the contactor, kills both lamps and powers the warning circuit before the barrier drops", () => {
    for (const steady of [true, false]) {
      const dir = directNight("lockdown", steady, !steady, steady);
      try {
        const read = dir.renderAt;
        expect(read(10.32)).toMatchObject({ trip: 0, powerLoss: 0, red: 0 });
        expect(read(10.58)).toMatchObject({ trip: 1, powerLoss: .54, red: 0 });
        expect(read(10.79)).toMatchObject({ trip: 1, powerLoss: 1, red: 0 });
        expect(read(11)).toMatchObject({ powerLoss: 1, red: 1, barrier: 0 });
        if (steady) expect(read(13).alarm).toBe(.5);
        expect(read(10.32)).toMatchObject({ trip: 0, powerLoss: 0, red: 0 });
      } finally { dir.dispose(); }
    }
  });

  it("shows Greg approaching before the gate shuts and hits the rail on all three cues", () => {
    const dir = directNight("lockdown");
    try {
      expect(dir.length).toBeCloseTo(16.1);
      const early = dir.renderAt(10.55), late = dir.renderAt(12.51);
      expect(early.barrier).toBe(0);
      expect(late.barrier).toBe(1);
      expect(early.poses.greg[1]).toBeGreaterThan(late.poses.greg[1]);
      const shot = dir.shots.find(s => s.id === "wrongSide");
      const taps = shot.fx.filter(([kind]) => kind === "tone");
      expect(taps).toHaveLength(3);
      for (const [, at] of taps) {
        const { poses } = dir.renderAt(shot.startSec + at);
        // The face sits 1.1 m ahead of the axle centre. Rail centre is at Z = 1.85.
        expect(poses.greg[1] - 1.1).toBeCloseTo(1.85 + .04, 1);
      }
    } finally { dir.dispose(); }
  });

  it("gives every line a voice file, a speaker on stage and a place in the script", () => {
    const script = readFileSync("docs/planning/unauthorized-break-screenplay.md", "utf8");
    const used = new Set();
    for (const id of ids) for (const shot of nightShots(id)) {
      if (!shot.line) continue;
      used.add(shot.line);
      expect(cupLines[shot.line]).toBe(nightShiftLines[shot.line]);
      expect(nightScenes[id].cast).toContain(shot.line.split("_")[1].toLowerCase());
      expect(readFileSync(`public/sounds/cup/${shot.line}.opus`).toString("ascii", 0, 4)).toBe("OggS");
      expect(script).toContain(nightShiftLines[shot.line]);
      // One breath. Nobody makes a speech.
      expect(nightShiftLines[shot.line].split(/\s+/).length).toBeLessThanOrEqual(10);
    }
    expect([...used].sort()).toEqual(Object.keys(nightShiftLines).sort());
    for (const id of ids) for (const name of nightScenes[id].cast) expect((nightScenes[id].faces ?? moods[id])?.[name], `${id} ${name}`).toBeTruthy();
    for (const cue of ["night", "brown", "code"]) expect(existsSync(`public/sounds/cup/UB02-${cue}.opus`)).toBe(true);
  });

  it("moves the rest of the scene when one beat gets longer", () => {
    const plan = take => layoutBeats([
      ["ask", { camera: [], line: ["A", 1, take], hold: 1 }, end => ({ moves: { gary: [["nod", end+.5, .1]] } })],
      ["react", { camera: [], seconds: 2 }, () => ({ tracks: { back: [[.5, 1, 1]] }, faces: { kevin: [[.2, "shock", .1]] } })],
    ]);
    const short = plan(1), long = plan(2.5);
    expect([short.beats[0].duration, long.beats[0].duration]).toEqual([3, 4.5]);
    expect([short.moves.gary[0][1], long.moves.gary[0][1]]).toEqual([2.5, 4]);
    expect([short.tracks.back[0], long.tracks.back[0]]).toEqual([[3.5, 1, 1], [5, 1, 1]]);
    expect([short.faces.kevin[0][0], long.faces.kevin[0][0]]).toEqual([3.2, 4.7]);
  });

  it("names the destination, the phase and the shorter rematch", () => {
    const title = context => cupShots("travel", { chapter: 2, ...context })[0].title;
    expect(title({ levelId: "zanzibar" })).toBe("SUNDIAL STATION");
    expect(title({ levelId: "rooftop" })).toBe("NIGHT SHIFT");
    expect(cupShots("arrest", { phase: 1 }).at(-1).title).toContain("PHASE 1");
    const again = cupShots("arrest", { retry: true, phase: 2 });
    expect(again).toHaveLength(2);
    expect(again.at(-1).title).toContain("PHASE 2");
  });

  it("offers a replay only after the scene has been earned", () => {
    const shelf = extra => cupCinematics({ chapter: 2, rows: [], matches: [], ...extra }).map(s => s.cue);
    expect(shelf({})).toEqual(["zeroTolerance"]);
    expect(shelf({ matches: [{ place: 2, mode: "Classic" }, { place: null }] })).toEqual(["zeroTolerance", "enhance"]);
    const earl = { starts: 1, phase: 1, wins: 1, losses: 1 };
    expect(shelf({ earl })).toEqual(["zeroTolerance", "arrest", "codeBrown", "earlLoss", "earlVictory", "paperTrail"]);
    expect(shelf({ earl, showAftermath: true })).not.toContain("paperTrail");
  });

  it("holds the picture for a long take and shares one score", async () => {
    const asked = [];
    vi.stubGlobal("fetch", async url => { asked.push(url); return { ok: true, arrayBuffer: async () => 5 }; });
    try {
      const shots = cupShots("binder", {});
      await prepareCupVoices(shots, new AbortController().signal);
      expect(asked.filter(url => url.includes("UB02-roof.opus"))).toHaveLength(1);
      expect(shots.every(s => s.score)).toBe(true);
      expect(shots[0].duration).toBeCloseTo(1.1 + 5 + .27, 5);
      expect(shots[0].pictureDuration).toBeCloseTo(2.7, 5);
    } finally { vi.unstubAllGlobals(); }
  });

  it("allocates only roof textures for nightRoof pass >= 4 and disposes them cleanly", () => {
    const canvasCreateSpy = vi.spyOn(document, "createElement");
    const roofOnly = createNightShiftRoofMaterial(false);
    expect(canvasCreateSpy).not.toHaveBeenCalled();
    expect(roofOnly.textures).toHaveLength(3);
    expect(roofOnly.material.map).toBe(roofOnly.textures[0]);
    const matDispose = vi.spyOn(roofOnly.material, "dispose");
    const texDisposes = roofOnly.textures.map((t) => vi.spyOn(t, "dispose"));
    roofOnly.dispose();
    expect(matDispose).toHaveBeenCalledTimes(1);
    for (const s of texDisposes) expect(s).toHaveBeenCalledTimes(1);
    canvasCreateSpy.mockRestore();

    const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      /** @type {any} */ (new Proxy({}, {
        get: (_, key) => {
          if (key === "createImageData") return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
          if (key === "createLinearGradient" || key === "createRadialGradient") {
            return () => ({ addColorStop() {} });
          }
          if (key === "measureText") return () => ({ width: 10 });
          return () => {};
        },
        set: () => true,
      })),
    );
    try {
      const nightRoofSrc = readFileSync("src/levels/nightRoof.js", "utf8");
      expect(nightRoofSrc).toContain("createNightShiftRoofMaterial");
      expect(nightRoofSrc).not.toContain("createNightShiftMaterialBundle");

      const world = new THREE.Scene();
      const owned = [];
      const own = (item) => (owned.push(item), item);
      const group = (parent, x, y, z) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        parent.add(g);
        return g;
      };
      const box = (parent, x, y, z, w, h, d, color, geo) => {
        const m = new THREE.Mesh(
          geo ?? own(new THREE.BoxGeometry(w, h, d)),
          own(new THREE.MeshStandardMaterial({ color })),
        );
        m.position.set(x, y, z);
        parent.add(m);
        return m;
      };
      const { floor, disposeRoof } = buildNightRoof({ world, own, group, box, pass: 4 });
      const floorMat = /** @type {THREE.MeshPhysicalMaterial} */ (floor.material);
      expect(floorMat.map).toBeInstanceOf(THREE.DataTexture);
      expect(floorMat.roughnessMap).toBeInstanceOf(THREE.DataTexture);
      expect(floorMat.normalMap).toBeInstanceOf(THREE.DataTexture);

      const floorMatDispose = vi.spyOn(floorMat, "dispose");
      const mapDispose = vi.spyOn(floorMat.map, "dispose");
      const roughDispose = vi.spyOn(floorMat.roughnessMap, "dispose");
      const normDispose = vi.spyOn(floorMat.normalMap, "dispose");

      disposeRoof();
      expect(floorMatDispose).toHaveBeenCalledTimes(1);
      expect(mapDispose).toHaveBeenCalledTimes(1);
      expect(roughDispose).toHaveBeenCalledTimes(1);
      expect(normDispose).toHaveBeenCalledTimes(1);

      for (const item of owned) item.dispose?.();
    } finally {
      ctxSpy.mockRestore();
    }
  });

  it("calls renderer.forceContextLoss on dispose for nightShift and zeroTolerance and respects steady/still on Earl rig", async () => {
    const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      /** @type {any} */ (new Proxy({}, {
        get: (_, key) => {
          if (key === "createImageData") return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
          if (key === "createLinearGradient" || key === "createRadialGradient") {
            return () => ({ addColorStop() {} });
          }
          if (key === "measureText") return () => ({ width: 10 });
          return () => {};
        },
        set: () => true,
      })),
    );
    const renderers = [];
    vi.resetModules();
    vi.doMock("three", async (importOriginal) => {
      const actual = await importOriginal();
      class MockWebGLRenderer {
        constructor({ canvas } = {}) {
          this.domElement = canvas ?? { width: 1280, height: 720 };
          this.shadowMap = { enabled: false, type: 0 };
          this.outputColorSpace = actual.SRGBColorSpace;
          this.toneMapping = actual.NoToneMapping;
          this.toneMappingExposure = 1;
          this.callOrder = [];
          this.setSize = vi.fn();
          this.setRenderTarget = vi.fn();
          this.render = vi.fn();
          this.resetState = vi.fn(() => this.callOrder.push("resetState"));
          this.dispose = vi.fn(() => this.callOrder.push("dispose"));
          this.forceContextLoss = vi.fn(() => this.callOrder.push("forceContextLoss"));
          renderers.push(this);
        }
      }
      class MockPMREMGenerator {
        fromScene() { return { texture: { dispose: vi.fn() }, dispose: vi.fn() }; }
        dispose() {}
      }
      return { ...actual, WebGLRenderer: MockWebGLRenderer, PMREMGenerator: MockPMREMGenerator };
    });
    vi.doMock("../../src/levels/threatCast.js", () => ({
      dressCineActor: vi.fn(async () => {}),
    }));
    vi.doMock("../../src/levels/expressionCast.js", () => ({
      dress: vi.fn(async () => {}),
    }));
    vi.doMock("../../src/ui/cartPreviewGltf.js", () => ({
      prefetchPreviewCartGltf: vi.fn(async () => new THREE.Group()),
    }));
    const pending = [];
    const loadStockProp = vi.fn((kind, own, signal) => new Promise(resolve => {
      pending.push({ kind, signal, resolve });
    }));
    vi.doMock("../../src/levels/stockProps.js", () => ({ loadStockProp }));
    vi.doMock("../../src/levels/nightRoof.js", async (importOriginal) => ({
      ...(await importOriginal()),
      dressChapter2Actor: vi.fn(async () => {}),
    }));
    try {
      const { createNightShift } = await import("../../src/levels/nightShift.js");
      const { createZeroTolerance } = await import("../../src/levels/zeroTolerance.js");
      const { buildEarlRig } = await import("../../src/levels/zeroToleranceProps.js");

      const canvas1 = document.createElement("canvas");
      const ns = createNightShift(canvas1, "motionSensor", { reducedMotion: true });
      expect(pending.map(p => p.kind).sort()).toEqual(["carton", "cone"]);
      const ready = vi.fn();
      ns.ready.then(ready);
      pending[0].resolve(null);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(ready).not.toHaveBeenCalled();
      pending[1].resolve(null);
      await ns.ready;
      ns.dispose();
      expect(pending.every(p => p.signal.aborted)).toBe(true);
      const nsRenderer = renderers[0];
      expect(nsRenderer.dispose).toHaveBeenCalledTimes(1);
      expect(nsRenderer.forceContextLoss).toHaveBeenCalledTimes(1);
      expect(nsRenderer.callOrder.indexOf("forceContextLoss")).toBeGreaterThan(nsRenderer.callOrder.indexOf("dispose"));

      const canvas2 = document.createElement("canvas");
      const zt = createZeroTolerance(canvas2, { steady: true }, 1);
      await zt.ready;
      expect(loadStockProp).toHaveBeenCalledTimes(2); // No network for blockout.
      zt.dispose();
      const ztRenderer = renderers[1];
      expect(ztRenderer.dispose).toHaveBeenCalledTimes(1);
      expect(ztRenderer.forceContextLoss).toHaveBeenCalledTimes(1);
      expect(ztRenderer.callOrder.indexOf("forceContextLoss")).toBeGreaterThan(ztRenderer.callOrder.indexOf("dispose"));

      // Exit Footage loads both displays from one template and rigs all four
      // axles once. Rewinding the cut must rewind each tire by the same angle.
      pending.length = 0;
      const film = createNightShift(document.createElement("canvas"), "paperTrail", {});
      expect(pending.map(p => p.kind).sort()).toEqual(["cone", "monitor", "printer", "tug"]);
      const truck = new THREE.Group();
      for (let n = 1; n <= 4; n++) {
        const wheel = new THREE.Mesh(new THREE.BoxGeometry(.25, .25, .15).translate(.2, -.375, .35));
        wheel.name = "Axle" + n;
        truck.add(wheel);
      }
      for (const request of pending) request.resolve(request.kind === "tug" ? truck : null);
      await film.ready;
      const angles = () => truck.children.map(wheel => wheel.rotation.z);
      const tug = nightShots("paperTrail").find(shot => shot.id === "tug").startSec;
      film.renderAt(tug+1.74);
      const first = angles();
      const start = truck.parent.position.x;
      film.renderAt(tug+2.14);
      expect(truck.parent.position.x).toBeLessThan(start);
      expect(angles().every((a, i) => Number.isFinite(a) && a > first[i])).toBe(true);
      film.renderAt(tug+1.74);
      expect(angles()).toEqual(first);
      film.dispose();
      expect(pending.every(p => p.signal.aborted)).toBe(true);

      // Verify Earl's antenna whip and lamp sweep are suppressed when still/steady is set.
      const world = new THREE.Scene();
      const own = (item) => item;
      const group = (parent, x = 0, y = 0, z = 0) => {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        parent.add(g);
        return g;
      };
      const box = (parent, x, y, z, w, h, d, color, geo) => {
        const m = new THREE.Mesh(geo ?? new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color }));
        m.position.set(x, y, z);
        parent.add(m);
        return m;
      };
      const actor = { body: group(world) };
      const earlRig = buildEarlRig({ world, own, group, box, pass: 8 }, actor, 8);
      earlRig.pose({ t: 19.25, antenna: 1, alarm: 0, sweep: true, still: false, steady: false });
      expect(earlRig.lampHead.rotation.y).not.toBeCloseTo(0.08, 4);
      earlRig.pose({ t: 19.25, antenna: 1, alarm: 0, sweep: true, still: true, steady: true });
      expect(earlRig.lampHead.rotation.y).toBeCloseTo(0.08, 6);
      const stage3 = actor.body.children[0].children.find(c => c.position.x < -0.5 && c.position.z > 0.5)?.children[1]?.children[1]?.children[1];
      expect(stage3).toBeTruthy();
      expect(stage3.rotation.z).toBe(0);
    } finally {
      vi.doUnmock("three");
      vi.doUnmock("../../src/levels/expressionCast.js");
      vi.doUnmock("../../src/levels/threatCast.js");
      vi.doUnmock("../../src/ui/cartPreviewGltf.js");
      vi.doUnmock("../../src/levels/stockProps.js");
      vi.doUnmock("../../src/levels/nightRoof.js");
      vi.resetModules();
      ctxSpy.mockRestore();
    }
  });
});
it("keeps the threat cuts grounded through every exported frame and speech extreme", () => {
  for (const scene of Object.keys(nightScenes)) for (const still of [false,true]) {
    const dir = directNight(scene, still, !still, still);
    try {
      for (let frame=0; frame<dir.length*24; frame++) {
        const t=frame/24, {poses}=dir.renderAt(t);
        for (const [id, pose] of Object.entries(poses)) {
          if (id==="earl" || id==="greg") {
            expect(pose[4] ?? 0).toBe(0);
            expect(pose[8] ?? 0).toBe(0);
          }
          for (const talk of [0,1]) {
            const face=faceAt(scene,id,t,talk);
            expect(face.hit).toBe(0);
            expect(face.hop).toBeLessThanOrEqual(["earl","gary","greg"].includes(id) ? 0 : .08);
          }
        }
      }
    } finally { dir.dispose(); }
  }
});
