// Fixed campaign data. Each chapter owns five matches, one local rival, one
// boss and five stamps. Runtime and saves refer to a chapter by number only.
// The local Checkout Rush prototype supports Cart Rave only.
export const PRODUCE_PROBLEMS = /** @type {const} */ ([
  { levelId: "backrooms", rules: "classic" },
  { levelId: "backrooms", rules: "blueLightSpecial" },
  { levelId: "classicRecord", rules: "checkoutRush" },
  { levelId: "rooftop", rules: "classic" },
  { levelId: "backrooms", rules: "blueLightSpecial" },
]);
// Three nights at home. The other two follow the red vehicle.
// Lockdown moves the light four times and adds two corners of the roof
// that the first Blue Light match never uses. At 19 m the 8 m ring clears
// the 10 m suction area by a metre, even at the nearest point.
const LOCKDOWN_PATROL = /** @type {const} */ ([[0, 19], [-16, -27], [0, -19], [16, 27], [0, 19]]);
export const UNAUTHORIZED_BREAK = /** @type {const} */ ([
  { levelId: "rooftop", rules: "classic" },
  { levelId: "rooftop", rules: "blueLightSpecial" },
  { levelId: "zanzibar", rules: "classic" },
  { levelId: "classicRecord", rules: "checkoutRush" },
  { levelId: "rooftop", rules: "blueLightSpecial", patrol: LOCKDOWN_PATROL },
]);

/**
 * `scenes` holds the introduction of each match. `trick` names the saved flag
 * for beating the boss with their own equipment.
 */
export const CHAPTERS = /** @type {const} */ ({
  1: {
    number: 1, title: "Produce Problems", home: "backrooms", homeName: "The Storerooms", schedule: PRODUCE_PROBLEMS,
    rival: "wayne", rivalName: "Wayne", boss: "gary", bossName: "Gary", trick: "bananaKO",
    marks: ["complaint", "home", "away"],
    scenes: ["principle", "award", "road", "travel", "refreshments"],
    intro: "gary", transform: "refrigeration", loss: "loss", victory: "victory",
    stamps: [["clean", "Win all 3 phases in one attempt."], ["banana", "Knock Gary out with his banana."]],
  },
  2: {
    number: 2, title: "Unauthorized Break", home: "rooftop", homeName: "Night Shift", schedule: UNAUTHORIZED_BREAK,
    rival: "greg", rivalName: "Greg", boss: "earl", bossName: "Officer Earl", trick: "ownCamera",
    marks: ["cover", "classic", "blueLightSpecial", "checkoutRush"],
    scenes: ["enhance", "binder", "motionSensor", "stakeout", "lockdown"],
    intro: "arrest", transform: "codeBrown", loss: "earlLoss", victory: "earlVictory",
    stamps: [["record", "Win all 3 phases without setting off an alarm."], ["property", "Make Earl drive through his own camera."]],
  },
});

/** @typedef {1 | 2} ChapterNumber */
export const chapterOf = number => CHAPTERS[/** @type {ChapterNumber} */ (number)] ?? CHAPTERS[1];
