// Cue IDs are also the public/sounds/cup filenames. The scene never writes
// standings or decides the next destination. All durations are in seconds.
// Staging for each shot ID lives in cupStaging.js.
export const cupLines = {
  KAREN_001: "This cart is still in its packaging.",
  KAREN_003: "I specifically requested an aisle seat.",
  KAREN_004: "I saw that light first.",
  KAREN_005: "Beginner’s luck is against store policy.",
  KAREN_006: "That is going in the binder.",
  KAREN_008: "I’d like to speak to whoever authorized this transportation.",
  KAREN_009: "I do not need to speak to the manager.",
  KEVIN_001: "Finally. A worthy rival.",
  KEVIN_008: "We have completely different styles.",
  KEVIN_009: "Stop doing that.",
  KEVIN_010: "I’ve had this color since I saw you with it.",
  KEVIN_011: "That’s identity theft.",
  WAYNE_001: "Four carts out. I want four carts back.",
  WAYNE_002: "Three carts back.",
  WAYNE_003: "Ma’am. It is all aisle.",
  WAYNE_005: "Nobody touch anything.",
  WAYNE_006: "You didn’t see that.",
  WAYNE_007: "Quiet. That’s the manager’s aisle.",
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

const shot = (id, duration, title = "", line = "", at = .35) => ({ id, duration, title, line, at, words: cupLines[line]?.length });

const DESTINATIONS = { rooftop: "NIGHT SHIFT", classicRecord: "CART RAVE" };

// One story per first visit. Each ends on something the next trip can use.
function travel({ levelId, matchIndex = 0, retry, rank }) {
  const arrival = shot("arrival", retry ? 1.7 : 2.5, DESTINATIONS[levelId] ?? "THE STOREROOMS");
  if (retry) return [arrival];
  if (levelId === "classicRecord") return [
    shot("boarding", 3.4, "", "KAREN_003", .5),
    shot("aisleseat", 3, "", "WAYNE_003", .55),
    shot("brake", 3.4, "", "KAREN_006", 1.55),
    shot("dispatch", 2),
    { ...arrival, duration: 3 },
  ];
  if (levelId === "rooftop") return [
    shot("lift", 3),
    shot("rules", 2.3, "", "WAYNE_005", .4),
    shot("button", 1.7),
    shot("authorized", 3.7, "", "KAREN_008", .3),
    shot("styles", 3.2, "", "KEVIN_008", .75),
    shot("adjust", 4.1),
    shot("stopit", 2.2, "", "KEVIN_009", .55),
    shot("halt", 2.2),
    shot("restricted", 3.1),
    shot("closedoor", 2.6),
    shot("unseen", 2.6, "", "WAYNE_006", .7),
    { ...arrival, duration: 3.2 },
  ];
  if (matchIndex === 1) return [
    shot("bluelight", 3.5),
    shot("claim", 2.7, "", rank === 1 ? "KAREN_005" : "KAREN_004", .4),
    shot("chosen", 3.1),
    arrival,
  ];
  if (matchIndex === 4) return [
    shot("whisper", 3.6, "", "WAYNE_007", .8),
    shot("peel", 3.2),
    shot("retreat", 3.7, "", "KAREN_009", .7),
    { ...arrival, title: "THE STOREROOMS   /   LAST ROUND" },
  ];
  return [
    shot("rollcall", 4.4, "", "WAYNE_001", .5),
    shot("astray", 3.3),
    shot("recount", 2.7, "", "WAYNE_002", .8),
    arrival,
  ];
}

function loss(losses) {
  if (losses >= 10) {
    const speech = shot("overtime", 4.2, "", "GARY_004", .7);
    // The long version plays once. Later losses keep the line.
    return losses > 10 ? [speech] : [
      shot("chime", 3.5), shot("lastcarts", 5), shot("knot", 2.4), shot("clock", 2.8), speech, shot("lightsout", 2.6),
    ];
  }
  if (losses >= 5) return [shot("shutter", 3.7, "", "GARY_003", 1.75)];
  if (losses >= 2) return [shot("report", 3.1, "", "GARY_008", .35)];
  return [shot("dismissal", 5, "", "GARY_002", .55)];
}

export function cupShots(scene, context) {
  const { retry, losses, phase = 1, rank } = context;
  switch (scene) {
    case "opening": return [
      shot("dispatch", 2.7),
      shot("delivery", 3.5, "04:58 AM   /   RECEIVING"),
      shot("unbox", 2.7),
      shot("film", 3),
      shot("squeak", 3.3),
      shot("badge", 1.9, "TEMPORARY EMPLOYEE   /   $0.00 A YEAR"),
      shot("push", 2.5),
      shot("orientation", 3.4),
      shot("objection", 3.1, "", "KAREN_001"),
      shot("rival", 3, "", "KEVIN_001", .55),
      shot("firstday", 2.7, "CART #128   /   FIRST DAY ON THE JOB"),
    ];
    case "travel": return travel(context);
    case "gary": return retry
      ? [shot("rematch", 2.95, "GARY   /   PHASE " + phase, "GARY_009", .3)]
      : [
          shot("gate", 3.1),
          shot("tie", 2.3),
          shot("manager", 4.6, "GARY   /   UNDEFEATED SINCE TUESDAY", rank === 2 ? "GARY_007" : "GARY_006", .6),
          shot("standoff", 2.5),
        ];
    case "refrigeration": return [
      shot("blackout", 1.9),
      shot("intercom", 5.2, "", "GARY_005", .5),
      shot("promotion", 2.8, "ACTING REGIONAL MANAGER"),
    ];
    case "loss": return loss(losses);
    case "victory": return [
      shot("banana", 3.1),
      shot("organic", 3.2, "", "GARY_001", 1.05),
      shot("requiem", 2.8),
      shot("classified", 3.3),
      shot("witness", 3.8, "PRODUCE PROBLEMS   /   CASE CLOSED"),
    ];
    case "identity": return [
      shot("board", 2.4),
      shot("mirror", 3.7),
      shot("copy", 3.4),
      shot("caught", 1.8),
      shot("accuse", 3.3, "", "KEVIN_010", .7),
      shot("gasp", 1.3),
      shot("theft", 2.6, "", "KEVIN_011", .45),
      shot("shared", 2.8),
    ];
    default: return [];
  }
}
