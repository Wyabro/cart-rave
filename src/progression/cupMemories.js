// Each chapter remembers every completed attempt, even when the standings keep
// an earlier finish. Save only a cue ID so the game controls the dialogue.
const lines = {
  karen: ["Karen", "Complaint resolved. In my favor."],
  kevin: ["Kevin", "This win goes out to both my fans."],
  wayne: ["Wayne", "First place. Top shelf."],
  paint: ["Kevin", "Same paint. Different sponsors."],
  pattern: ["Kevin", "You copied my pattern, too?"],
  complaint: ["Karen", "I have documented everything."],
  copycat: ["Kevin", "We have completely different styles."],
  binder: ["Karen", "I'm going to need a bigger binder."],
  recount: ["Wayne", "One point. I counted twice."],
  correction: ["Wayne", "You moved up. Hand me the eraser."],
  retake: ["Kevin", "My sponsors love a second take."],
  paperwork: ["Karen", "Another copy for the file."],
  repeat: ["Karen", "This is becoming a pattern."],
  // Unauthorized Break. Greg takes Wayne's seat and the overnight desk is listening.
  nightKaren: ["Karen", "I'd like that entered into evidence."],
  nightKevin: ["Kevin", "I won that on my break."],
  greg: ["Greg", "Nobody saw that. Perfect."],
  exposed: ["Greg", "I was undercover. As a loser."],
  tailed: ["Greg", "I lost the suspect. He's in first place."],
  photo: ["Greg", "One point. It's all on camera."],
  breaktime: ["Kevin", "Do losses count toward my break?"],
  copies: ["Karen", "I'm making two copies."],
  footage: ["Greg", "Let the record show I meant to do that."],
  reopened: ["Karen", "So we're reopening the case."],
  rerun: ["Greg", "Subject has returned to the scene."],
};

const filings = [
  "I have documented everything.",
  "Your appeal was denied at impact.",
  "I laminated the skid marks.",
  "The binder now has its own cart.",
];
const nightFilings = [
  "Security has a copy.",
  "I'd like to press charges.",
  "This one has footage.",
  "The binder has a guard now.",
];

// Earlier version 1 saves already track Kevin's losses but have no KO history.
/** @typedef {{attempts: number, retries: number, complaints?: number, aheadOf: Record<string, number>, reactionId: keyof typeof lines | null}} CupMemories */

/** @returns {CupMemories} */
export function createCupMemories(local = "wayne") {
  return { attempts: 0, retries: 0, complaints: 0, aheadOf: { karen: 0, kevin: 0, [local]: 0 }, reactionId: null };
}

const localOf = memories => Object.hasOwn(memories.aheadOf, "greg") ? "greg" : "wayne";

/** @param {unknown} value @returns {value is CupMemories} */
export function isValidCupMemories(value) {
  const m = /** @type {CupMemories} */ (value);
  if (!m || !m.aheadOf || !Number.isSafeInteger(m.attempts) || m.attempts < 0) return false;
  const { karen, kevin, [localOf(m)]: local } = m.aheadOf;
  if (![m.retries, karen, kevin, local].every(n => Number.isSafeInteger(n) && n >= 0 && n <= m.attempts)) return false;
  const { complaints = 0 } = m;
  if (!Number.isSafeInteger(complaints) || complaints < 0) return false;
  if (m.attempts === 0) return m.reactionId === null && complaints === 0;
  const rounds = m.attempts - m.retries;
  return rounds >= 1 && rounds <= 5 && typeof m.reactionId === "string" && Object.hasOwn(lines, m.reactionId);
}

/**
 * The Cup runner validates each attempt ID and supplies the four finishers
 * in final order. A higher place does not prove a KO or a stolen lead.
 * @param {CupMemories} memories
 * @param {{matchIndex: number, order: readonly string[], scores: readonly number[], improved: boolean, retry: boolean, karenKOs?: number}} result
 * @returns {CupMemories}
 */
export function rememberCupResult(memories, result) {
  if (!isValidCupMemories(memories) || !result || memories.attempts === Number.MAX_SAFE_INTEGER) return memories;
  const local = localOf(memories);
  const { matchIndex, order, scores, retry, improved, karenKOs = 0 } = result;
  const completed = memories.attempts - memories.retries;
  if (!Number.isInteger(matchIndex) || matchIndex < 0 || matchIndex >= 5 ||
      !Number.isSafeInteger(karenKOs) || karenKOs < 0 ||
      (retry ? matchIndex >= completed : matchIndex !== completed) ||
      !Array.isArray(order) || order.length !== 4 || !Array.isArray(scores) || scores.length !== 4 ||
      !["player", "karen", "kevin", local].every((id, i) => order.includes(id) && Number.isFinite(scores[i]))) {
    return memories;
  }

  const player = order.indexOf("player");
  const aheadOf = {
    karen: memories.aheadOf.karen + Number(player < order.indexOf("karen")),
    kevin: memories.aheadOf.kevin + Number(player < order.indexOf("kevin")),
    [local]: memories.aheadOf[local] + Number(player < order.indexOf(local)),
  };
  const retries = memories.retries + (retry ? 1 : 0);
  const complaints = Math.min(Number.MAX_SAFE_INTEGER, (memories.complaints ?? 0) + karenKOs);
  /** @type {CupMemories["reactionId"]} */
  let reactionId;
  if (local === "greg") {
    if (karenKOs) reactionId = "complaint";
    else if (retry && improved) reactionId = "reopened";
    else if (retry) reactionId = retries % 2 ? "rerun" : "copies";
    else if (player <= 1 && scores[0] - scores[1] === 1) reactionId = "photo";
    else if (player > 0) reactionId = /** @type {"nightKaren" | "nightKevin" | "greg"} */ (
      { karen: "nightKaren", kevin: "nightKevin", greg: "greg" }[order[0]]);
    else reactionId = /** @type {const} */ (["tailed", "breaktime", "exposed", "footage", "copies"])[matchIndex];
    return { attempts: memories.attempts + 1, retries, complaints, aheadOf, reactionId };
  }
  if (karenKOs) reactionId = "complaint";
  else if (retry && improved) reactionId = "correction";
  else if (retry) reactionId = retries > 1 ? "paperwork" : "retake";
  else if (player <= 1 && scores[0] - scores[1] === 1) reactionId = "recount";
  else if (player < order.indexOf("kevin") && aheadOf.kevin === 2) reactionId = "pattern";
  else if (player > 0) reactionId = /** @type {"karen" | "kevin" | "wayne"} */ (order[0]);
  else if (aheadOf.kevin === 1) reactionId = "paint";
  else if (aheadOf.karen === 5) reactionId = "binder";
  else reactionId = "copycat";
  if (!karenKOs && reactionId === memories.reactionId) reactionId = "repeat";
  return { attempts: memories.attempts + 1, retries, complaints, aheadOf, reactionId };
}

/** @param {CupMemories} memories @param {number} [earlier] Complaints filed in earlier chapters. */
export function getCupReaction(memories, earlier = 0) {
  if (!isValidCupMemories(memories) || !memories.reactionId) return null;
  const [speaker, text] = lines[memories.reactionId];
  if (memories.reactionId === "complaint" && memories.complaints) {
    // The count carries on from the last chapter.
    const n = memories.complaints + earlier;
    const list = localOf(memories) === "greg" ? nightFilings : filings;
    return { speaker, text: `Complaint #${n}. ${list[(n - 1) % list.length]}` };
  }
  return { speaker, text };
}
