import { describe, expect, it } from "vitest";
import {
  ELEVATOR_DESTINATION,
  ELEVATOR_DIALOGUE,
  ELEVATOR_TITLE_CARD,
  buildElevatorTimeline,
  getElevatorAudioCues,
  sampleElevatorState,
} from "../../src/ui/cupElevatorShots.js";
import { buildCupFreightElevator } from "../../src/levels/cupFreightElevator.js";

describe("cupElevatorShots", () => {
  it("preserves the exact approved dialogue lines and beat order", () => {
    const timeline = buildElevatorTimeline();
    const spoken = timeline.beats
      .filter((b) => b.lineId)
      .map((b) => ({ speaker: b.speaker, text: b.text }));

    expect(spoken).toEqual([
      { speaker: "WAYNE", text: "Nobody touch anything." },
      { speaker: "KAREN", text: "I'd like to speak to whoever authorized this transportation." },
      { speaker: "KEVIN", text: "We have completely different styles." },
      { speaker: "KEVIN", text: "Stop doing that." },
      { speaker: "WAYNE", text: "You didn't see that." },
    ]);

    expect(ELEVATOR_DIALOGUE.KEVIN_008.text).toBe("We have completely different styles.");
    const titleBeat = timeline.beats[timeline.beats.length - 1];
    const titleSample = sampleElevatorState(timeline, titleBeat.startSec + 0.5);
    expect(titleSample.titleCard.visible).toBe(true);
    expect(titleSample.titleCard.text).toBe(ELEVATOR_TITLE_CARD);
    expect(titleSample.titleCard.text).toBe("NIGHT SHIFT");
  });

  it("passes live player customization and Kevin imitation progress through without hardcoding", () => {
    const playerLook = {
      basketId: "groceries",
      paintId: "chrome_teal",
      colorHex: 0x27ebe0,
      glassesId: "star_shades",
      patternId: "checker",
    };

    const lowTimeline = buildElevatorTimeline({ imitationStep: 0, playerLook });
    expect(lowTimeline.kevinLook.matchesPaint).toBe(false);
    expect(lowTimeline.kevinLook.matchesGlasses).toBe(false);
    expect(lowTimeline.kevinLook.paintId).toBeNull();
    expect(lowTimeline.kevinLook.glassesId).toBeNull();

    const paintOnlyTimeline = buildElevatorTimeline({ imitationStep: 1, playerLook });
    expect(paintOnlyTimeline.kevinLook.matchesPaint).toBe(true);
    expect(paintOnlyTimeline.kevinLook.paintId).toBe("chrome_teal");
    expect(paintOnlyTimeline.kevinLook.matchesGlasses).toBe(false);
    expect(paintOnlyTimeline.kevinLook.glassesId).toBeNull();

    const second = buildElevatorTimeline({ imitationStep: 2, playerLook });
    expect(buildElevatorTimeline({ imitationStep: 4, playerLook }).kevinLook.basketId).toBe("groceries");
    expect(second.kevinLook.patternId).toBe("checker");
    expect(second.kevinLook.glassesId).toBeNull();
    const fullImitationTimeline = buildElevatorTimeline({ imitationStep: 3, playerLook });
    expect(fullImitationTimeline.kevinLook.matchesPaint).toBe(true);
    expect(fullImitationTimeline.kevinLook.matchesGlasses).toBe(true);
    expect(fullImitationTimeline.kevinLook.paintId).toBe("chrome_teal");
    expect(fullImitationTimeline.kevinLook.glassesId).toBe("star_shades");

    const kevinBeat = fullImitationTimeline.beats.find((b) => b.id === "kevin_style");
    const sampled = sampleElevatorState(fullImitationTimeline, kevinBeat.startSec + 0.6);
    expect(sampled.actors.player.look).toEqual(playerLook);
    expect(sampled.actors.kevin.look.paintId).toBe("chrome_teal");
    expect(sampled.actors.kevin.look.glassesId).toBe("star_shades");
  });

  it("includes a frozen silent beat when Derg appears in the corridor with a mop", () => {
    const timeline = buildElevatorTimeline();
    const dergBeat = timeline.beats.find((b) => b.id === "derg_reveal");
    expect(dergBeat).toBeDefined();
    expect(dergBeat.silentBeat).toBe(true);
    expect(dergBeat.lineId).toBe("");

    const sample = sampleElevatorState(timeline, dergBeat.startSec + dergBeat.duration * 0.5);
    expect(sample.silentBeat).toBe(true);
    expect(sample.subtitle.text).toBe("");
    expect(sample.elevator.doorOpen).toBeGreaterThan(0.8);
    expect(sample.actors.derg.visible).toBe(true);
    expect(sample.actors.derg.look).toEqual({ prop: "mop" });
    expect(sample.actors.player.frozen).toBe(true);
    expect(sample.actors.wayne.frozen).toBe(true);
    expect(sample.actors.karen.frozen).toBe(true);
    expect(sample.actors.kevin.frozen).toBe(true);
    expect(sample.actors.derg.frozen).toBe(true);
  });

  it("enforces reduced-motion safety with no lightning strobe and gentler camera deltas", () => {
    const normal = buildElevatorTimeline({ reducedMotion: false });
    const reduced = buildElevatorTimeline({ reducedMotion: true });

    const roofNormal = normal.beats.find((b) => b.id === "rooftop_title");
    const roofReduced = reduced.beats.find((b) => b.id === "rooftop_title");

    // Sample across the lightning strike window
    let maxNormalLightning = 0;
    let maxReducedLightning = 0;
    for (let dt = 0; dt <= 1.0; dt += 0.05) {
      maxNormalLightning = Math.max(
        maxNormalLightning,
        sampleElevatorState(normal, roofNormal.startSec + dt).lighting.lightning
      );
      maxReducedLightning = Math.max(
        maxReducedLightning,
        sampleElevatorState(reduced, roofReduced.startSec + dt).lighting.lightning
      );
    }
    expect(maxNormalLightning).toBeGreaterThan(0.8);
    expect(maxReducedLightning).toBe(0);

    // Gentler camera delta on enter beat
    const enterNormalStart = sampleElevatorState(normal, 0);
    const enterNormalEnd = sampleElevatorState(normal, normal.beats[0].duration - 0.01);
    const enterReducedStart = sampleElevatorState(reduced, 0);
    const enterReducedEnd = sampleElevatorState(reduced, reduced.beats[0].duration - 0.01);

    const normalDeltaZ = Math.abs(enterNormalEnd.camera.position[2] - enterNormalStart.camera.position[2]);
    const reducedDeltaZ = Math.abs(enterReducedEnd.camera.position[2] - enterReducedStart.camera.position[2]);
    expect(reducedDeltaZ).toBeLessThan(normalDeltaZ);
  });

  it("keeps every in-cab camera inside the back wall", () => {
    const timeline = buildElevatorTimeline();
    const out = sampleElevatorState(timeline, 0);
    for (let t=0; t<timeline.beats.at(-1).startSec; t+=.03) {
      sampleElevatorState(timeline,t,out);
      expect(out.camera.position[2]).toBeLessThan(2.6);
    }
  });

  it("keeps lightning and flicker off independently from motion", () => {
    const timeline = buildElevatorTimeline({ impactFlashesEnabled: false });
    const out = sampleElevatorState(timeline, 0);
    const mop = out.actors.derg.look;
    for (let t=0; t<timeline.duration; t+=.05) {
      sampleElevatorState(timeline,t,out);
      expect(out.elevator.lightning).toBe(0);
      expect(out.elevator.flicker).toBe(1);
      expect(out.actors.derg.look).toBe(mop);
    }
  });

  it("provides a strictly shorter replay variant preserving skip and destination contract", () => {
    const full = buildElevatorTimeline({ replay: false });
    const replay = buildElevatorTimeline({ replay: true });

    expect(replay.duration).toBe(1.6);
    expect(replay.beats.length).toBeLessThan(full.beats.length);
    expect(replay.skippable).toBe(true);
    expect(replay.destination).toBe(ELEVATOR_DESTINATION);

    const cues = getElevatorAudioCues(full);
    expect(cues.some((c) => c.type === "voice" && c.id === "WAYNE_ELEV_001")).toBe(true);
    expect(cues.some((c) => c.type === "music" && c.id === "music_rooftop_lightning_drop")).toBe(true);
  });

  it("reuses the caller-provided out object without allocating a new root", () => {
    const timeline = buildElevatorTimeline();
    const out = sampleElevatorState(timeline, 0);
    const second = sampleElevatorState(timeline, 5.2, out);
    expect(second).toBe(out);
    expect(second.beatId).toBe("karen_emergency");
  });
});

describe("buildCupFreightElevator", () => {
  it("constructs the 3D set, updates door/floor/emergency/lightning state, and disposes cleanly in Node", () => {
    const set = buildCupFreightElevator({ reducedMotion: false });
    expect(set.root).toBeDefined();
    expect(set.doors.left).toBeDefined();
    expect(set.doors.right).toBeDefined();
    expect(set.corridor.mop).toBeDefined();

    const closedLeftX = set.doors.left.position.x;
    const closedRightX = set.doors.right.position.x;

    set.setDoorOpen(1);
    expect(set.doors.left.position.x).toBeLessThan(closedLeftX);
    expect(set.doors.right.position.x).toBeGreaterThan(closedRightX);

    set.setFloor("R");
    set.setEmergencyLit(true);
    expect(set.lights.emergency.intensity).toBeGreaterThan(0);

    set.setLightning(1);
    expect(set.lights.lightning.intensity).toBeGreaterThan(0);

    set.update({ doorOpen: 0, floorLabel: "PH", emergencyLit: false, lightning: 0, flicker: 0.8 });
    expect(set.doors.left.position.x).toBeCloseTo(closedLeftX, 5);
    expect(set.lights.emergency.intensity).toBe(0);
    expect(set.lights.lightning.intensity).toBe(0);

    expect(() => set.dispose()).not.toThrow();
  });
});
