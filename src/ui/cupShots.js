import {refreshmentBeats,refreshmentLines} from "./refreshmentShots.js";
import {roadBeats,roadLines} from "./roadShots.js";
import {awardBeats,awardLines} from "./awardShots.js";
import {principleBeats,principleLines} from "./principleShots.js";
import { beats, lines } from "./expressionShots.js";
import { openingTimeline } from "./cupOpeningShots.js";
import { cupPlayerName } from "../progression/cupPlayerName.js";
import { buildElevatorTimeline, ELEVATOR_DIALOGUE } from "./cupElevatorShots.js";

// Cue IDs are also the public/sounds/cup filenames. The scene never writes
// standings or decides the next destination. All durations are in seconds.
export const cupLines = {
  ...lines,
  ...principleLines,
  ...awardLines,
  ...roadLines,
  ...refreshmentLines,
  VHS_001: "Here at Cart Clash, our employees aren't just equipment. They're family!",
  VHS_002: "And like any family, we occasionally need to replace members.",
  VHS_003: "Scheduled for recycling? Good news! Win the Cart Clash Cup and earn permanent exemption!",
  KAREN_001: "This cart is still in its packaging.",
  KAREN_003: "I specifically requested an aisle seat.",
  KAREN_014: "I have documented everything.",
  KEVIN_001: "Finally. A worthy rival.",
  ...Object.fromEntries(Object.entries(ELEVATOR_DIALOGUE).map(([id, line]) => [id, line.text])),
  WAYNE_001: "Four carts out. I want four carts back.",
  GARY_001: "That was organic.",
  GARY_002: "You’ll never understand the responsibility of managing fresh produce.",
  GARY_003: "You’re still here?",
  GARY_004: "My shift ended twenty minutes ago.",
  GARY_005: "Attention shoppers. There has been an incident in Produce.",
  GARY_006: "You may address me as Acting Regional Produce Manager.",
  GARY_007: "Second place. How very nearly impressive.",
  GARY_008: "Produce remains under my supervision.",
  GARY_009: "Again? Very well.",
};

const shot = (id, duration, title = "", line = "", at = .35) => ({ id, duration, title, line, at });

export function cupShots(scene, context) {
  const { retry, levelId, complaints, imitation, losses, phase = 1, rank } = context;
  switch (scene) {
    case "refreshments": return refreshmentBeats.map(b=>({...b,pictureDuration:b.duration}));
    case "road": return roadBeats.map(b=>({...b,pictureDuration:b.duration}));
    case "award": return awardBeats.map(b=>({...b,pictureDuration:b.duration}));
    case "principle": return principleBeats.map(b=>({...b,pictureDuration:b.duration}));
    case "expression": return beats.map(b=>({
      ...shot(b.id,b.duration,"",b.lineId,b.lineAt), startSec:b.startSec, expression:true,
    }));
    case "opening": return openingTimeline.map(beat=>({
      ...shot(beat.id,beat.duration,"",beat.lineId??"",beat.lineAt??0),
      ...(beat.tape==null?{}:{tape:beat.tape,pictureDuration:beat.duration}),
      ...(beat.id==="review"?{employee:cupPlayerName()}:{}),
    }));
    case "travel": {
      if (levelId === "rooftop") {
        const timeline = buildElevatorTimeline({
          replay: retry, imitationStep: imitation, reducedMotion: context.steady || context.reducedMotion,
          impactFlashesEnabled: context.flashes,
        });
        return timeline.beats.map(beat => ({
          ...shot(beat.id, beat.duration, beat.id === "rooftop_title" ? "NIGHT SHIFT" : "", beat.lineId, beat.lineAt),
          timeline, beat, startSec:beat.startSec, pictureDuration:beat.duration,
        }));
      }
      const destination =
        levelId === "classicRecord" ? "CART RAVE" : "THE STOREROOMS";
      const arrival = shot("arrival", retry ? 1.6 : 2.55, destination);
      if (retry || !rank) return [arrival];
      const boarding = levelId === "classicRecord" ? shot("boarding", 3.3, "", "KAREN_003")
        : complaints ? shot("boarding", 2.9, "", "KAREN_014")
        : shot("boarding", 4.3, "", "WAYNE_001");
      return levelId === "backrooms" ? [boarding, arrival] : [boarding, shot("dispatch", 1.65), arrival];
    }
    case "gary": return retry
      ? [shot("manager", 2.95, "GARY   /   PHASE " + phase, "GARY_009", .16)]
      : [
          shot("inspection", 2.2, "GARY   /   UNDEFEATED SINCE TUESDAY"),
          shot("manager", 4.6, "", rank === 2 ? "GARY_007" : "GARY_006"),
        ];
    case "refrigeration": return [shot("refrigeration", 5.5, "ACTING REGIONAL MANAGER", "GARY_005", .65)];
    case "loss": {
      const line = losses >= 10 ? "GARY_004" : losses >= 5 ? "GARY_003"
        : losses >= 2 ? "GARY_008" : "GARY_002";
      return [shot("dismissal", losses >= 10 ? 3 : losses >= 5 ? 2 : losses >= 2 ? 3 : 4.9, "", line, .18)];
    }
    case "victory": return [
      shot("banana", 2.55),
      shot("organic", 2.65, "", "GARY_001", .58),
      shot("classified", 3.15),
    ];
    default: return [];
  }
}
