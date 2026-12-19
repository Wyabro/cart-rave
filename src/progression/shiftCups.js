// Local Solo prototype. A saved attempt can never put a new session into a Cup.
import { ARENA_BY_ID } from "../levels/arenaCatalog.js";
import {
  createCupRun, isValidCupRun, beginCupMatch, abandonCupMatch, finishCupMatch,
  getCupStandings, isCupQualified, setCupDifficulty,
} from "./cupRun.js";
import { createCupMemories, isValidCupMemories, rememberCupResult, getCupReaction } from "./cupMemories.js";
import { loadCupSave, saveCup } from "./cupSave.js";

const NAMES = { player: "You", karen: "Karen", kevin: "Kevin", wayne: "Wayne" };
const MODES = { classic: "Classic", blueLightSpecial: "Blue Light Special", checkoutRush: "Checkout Rush" };
// The local Checkout Rush prototype supports Cart Rave only.
export const PRODUCE_PROBLEMS = /** @type {const} */ ([
  { levelId: "backrooms", rules: "classic" },
  { levelId: "backrooms", rules: "blueLightSpecial" },
  { levelId: "classicRecord", rules: "checkoutRush" },
  { levelId: "rooftop", rules: "classic" },
  { levelId: "backrooms", rules: "blueLightSpecial" },
]);

/** @typedef {{run: import("./cupRun.js").CupRun, memories: import("./cupMemories.js").CupMemories}} Profile */
/** @param {any} data @returns {data is Profile} */
export function isCupProfile(data) {
  return isValidCupRun(data?.run) && isValidCupMemories(data?.memories)
    && data.run.results.filter(Boolean).length === data.memories.attempts - data.memories.retries
    && data.run.attempt >= data.memories.attempts + Number(!!data.run.active);
}

/** @type {Profile | null} */
let profile = null;
let message = "";
let dirty = false;
let revision = 0;

// Separate the live session from standings. The result receipt still belongs
// to the Cup after the attempt has been consumed and before leaving the arena.
/** @type {null | {id: string, levelId: string, rules: keyof typeof MODES, difficulty: string, retry: boolean}} */
let live = null;
export const getCupMatch = () => live;

// Keep event IDs only until the accepted podium. Reloading or abandoning a
// round must not create a complaint in the next one.
const pendingComplaints = new Set();

/** A pause-menu restart keeps the same scheduled attempt but resets its round. */
export function resetCupIncidents(attemptId) {
  if (live && attemptId === live.id) pendingComplaints.clear();
}

/** Record attributed host KOs, including zero-point Blue Light ring-outs. */
export function recordCupKO({ attemptId, attackerSlot, victimSlot, playerSlot, slots, eventId }) {
  if (!live || attemptId !== live.id || profile?.run.active?.id !== live.id
    || !Array.isArray(slots) || slots.length !== 4
    || !Number.isInteger(playerSlot) || attackerSlot !== playerSlot || slots[playerSlot]?.kind !== "human"
    || !Number.isInteger(victimSlot) || slots[victimSlot]?.kind !== "npc" || slots[victimSlot].name !== NAMES.karen
    || !(Number.isFinite(eventId) || (typeof eventId === "string" && eventId.trim()))) return false;
  const key = String(eventId);
  if (pendingComplaints.has(key)) return false;
  pendingComplaints.add(key);
  return true;
}

export function getCupTraits() {
  if (!profile && !live) loadProfile();
  // Kevin copies the current outfit, one feature per head-to-head loss.
  return {
    complaints: Math.min(Number.MAX_SAFE_INTEGER, (profile?.memories.complaints ?? 0) + pendingComplaints.size),
    imitation: Math.min(5, profile?.memories.aheadOf.kevin ?? 0),
  };
}

function persist(mergeDifficulty = true) {
  if (saveCup(profile, isCupProfile, revision)) {
    revision++;
    dirty = false;
    return true;
  }
  const disk = loadCupSave(isCupProfile);
  if (disk.revision !== revision && disk.status !== "unavailable") {
    // A second window can set the next difficulty while this match runs.
    // Only merge it if this exact attempt still owns the unfinished round.
    if (mergeDifficulty && live && disk.revision > revision && isCupProfile(disk.data)
      && disk.data.run.active?.id === live.id) {
      revision = disk.revision;
      profile.run = { ...profile.run, difficulty: disk.data.run.difficulty };
      return persist(false);
    }
    dirty = false;
    profile = null;
    message = "Save changed in another window. Loaded the latest standings.";
  } else {
    dirty = true;
    message = "Couldn’t save. Keep this tab open and check storage.";
  }
  return false;
}

function loadProfile() {
  if (live) return;
  if (dirty) {
    if (persist()) message = "";
    if (profile) return;
  }
  const { data, status, revision: savedRevision } = loadCupSave(isCupProfile);
  if (profile && revision === savedRevision && (status === "ok" || status === "empty")) return;
  if (profile) message = "";
  profile = null;
  revision = savedRevision;
  if (isCupProfile(data)) {
    profile = data;
    if (data.run.active) message = "Unfinished match. Starting a match here replaces that attempt.";
    if (status === "recovered") message = "Recovered your last valid save.";
    return;
  }
  if (status === "newer" || status === "unavailable") {
    message = status === "newer" ? "Update the game to open this save." : "Enable local storage to play Shift Cups.";
    return;
  }
  if (status === "invalid") message = "Couldn’t read either save. Playing starts a new Cup.";
  profile = { run: createCupRun(crypto.randomUUID()), memories: createCupMemories() };
}

export function getCupScreenModel() {
  loadProfile();
  const run = profile?.run ?? createCupRun("preview");
  return {
    message, difficulty: run.difficulty, qualified: isCupQualified(run),
    reaction: profile ? getCupReaction(profile.memories) : null,
    rows: getCupStandings(run).map(row => ({ ...row, label: NAMES[row.id] })),
    matches: PRODUCE_PROBLEMS.map(({ levelId, rules }, i) => ({
      arena: ARENA_BY_ID[levelId].displayName, mode: MODES[rules],
      place: run.results[i] ? run.results[i].order.indexOf("player") + 1 : null,
      available: !!profile && !live && (i === 0 || !!run.results[i - 1]),
    })),
  };
}

export function changeCupDifficulty(difficulty) {
  if (!profile || live) return;
  const saved = profile.run;
  const run = setCupDifficulty(abandonCupMatch(saved), difficulty);
  if (run.difficulty === saved.difficulty) return;
  message = "";
  profile = { ...profile, run: { ...run, active: saved.active } };
  persist();
}

export function launchCupMatch(index) {
  if (!profile || live) return null;
  const run = beginCupMatch(abandonCupMatch(profile.run), index);
  if (!run.active) return null;
  const previous = profile;
  profile = { ...profile, run };
  message = "";
  if (!persist()) {
    if (profile) profile = previous;
    return null;
  }
  live = { id: run.active.id, difficulty: run.difficulty, retry: !!run.results[index], ...PRODUCE_PROBLEMS[index] };
  return live;
}

export function leaveCupMatch() {
  if (!live) return;
  pendingComplaints.clear();
  if (profile && (profile.run.active || dirty)) {
    profile.run = abandonCupMatch(profile.run);
    if (persist()) message = "";
  }
  live = null;
}

// Use the exact same order for the receipt and championship. Sudden Death can
// put a lower-scoring survivor first. Other score ties retain the podium order.
export function rankPodiumSlots(winner, scores) {
  return [0, 1, 2, 3].sort((a, b) =>
    Number(b === winner) - Number(a === winner) || Number(scores[b] ?? 0) - Number(scores[a] ?? 0) || a - b);
}

/** Only call from the accepted Solo podium. Never infer a Cup from URL or saved state. */
export function recordCupPodium({ attemptId, mode, levelId, slots, playerSlot, winner, scores }) {
  if (!live || attemptId !== live.id || profile?.run.active?.id !== live.id || mode !== "solo" || levelId !== live.levelId
    || slots?.[playerSlot]?.kind !== "human" || playerSlot < 0 || playerSlot >= 4) return;
  const ranked = rankPodiumSlots(winner, scores);
  const order = ranked.map(i => {
    if (i === playerSlot) return "player";
    const slot = slots[i];
    return slot?.kind === "npc" ? slot.name?.toLowerCase() : null;
  });
  if (winner === "draw") {
    message = "Draw. Replay this match to set a finish.";
    pendingComplaints.clear();
    profile.run = abandonCupMatch(profile.run);
    persist();
    return;
  }
  if (!ranked.includes(winner)) return;
  const raw = ranked.map(i => scores[i]);
  const { run, memories } = profile;
  const { matchIndex, id } = run.active;
  const next = finishCupMatch(run, { id, order, scores: raw });
  if (next === run) return;
  const retry = !!run.results[matchIndex];
  const improved = next.results[matchIndex] !== run.results[matchIndex];
  const updated = rememberCupResult(memories, {
    matchIndex, order, scores: raw, improved, retry, karenKOs: pendingComplaints.size,
  });
  pendingComplaints.clear();
  profile = { run: next, memories: updated };
  message = retry ? (improved ? "New best finish. Standings updated." : "Previous best kept.") : "";
  persist();
}
