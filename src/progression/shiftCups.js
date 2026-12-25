// Local Solo prototype. A saved attempt can never put a new session into a Cup.
import { rankPodiumSlots } from "../scoring/podiumOrder.js";
import { syncStaffCard, staffCard, STAFF, STAMPS } from "./staff.js";
import { payBosses } from "../stores/wallet.js";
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

const newBoss = () => ({
  starts: 0, phase: 1, losses: 0, wins: 0, active: false, cleanWin: false, bananaKO: false,
});

/** @typedef {ReturnType<typeof newBoss>} Gary */
/** @typedef {{run: import("./cupRun.js").CupRun, memories: import("./cupMemories.js").CupMemories, openingSeen?: boolean, lateSeen?: boolean, gary?: Gary, marks?: {complaint?:boolean,home?:boolean,away?:boolean}}} Profile */
function validBoss(boss, run) {
  if (boss === undefined) return true; // Existing Cup
  if (!boss || run.results.includes(null) || (boss.active && run.active)) return false;
  const { starts, phase, losses, wins, active, cleanWin, bananaKO } = boss;
  return [starts, losses, wins].every(n => Number.isSafeInteger(n) && n >= 0)
    && [active, cleanWin, bananaKO].every(b => typeof b === "boolean")
    && starts > 0 && wins + losses + Number(active) <= starts
    && [1, 2, 3].includes(phase) && (wins > 0 || (!cleanWin && !bananaKO));
}

const bossId = data => data.gary?.active ? `${data.run.runId}:gary:${data.gary.starts}` : null;

/** @param {any} data @returns {data is Profile} */
export function isCupProfile(data) {
  return isValidCupRun(data?.run) && isValidCupMemories(data?.memories)
    && (data.lateSeen === undefined || typeof data.lateSeen === "boolean")
    && (data.openingSeen === undefined || typeof data.openingSeen === "boolean")
    && (data.marks === undefined || (data.marks && typeof data.marks === "object" && !Array.isArray(data.marks)
      && Object.keys(data.marks).every(k => ["complaint", "home", "away"].includes(k) && typeof data.marks[k] === "boolean")))
    && validBoss(data.gary, data.run)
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
/** @type {null | {id: string, levelId: string, rules: keyof typeof MODES, difficulty: string, retry: boolean, matchIndex?: number,
 * boss?: "gary", phase?: number, losses?: number, outcome?: "victory" | "loss", transform?: boolean,
 * stamps?: string[], rewards?: string[]}} */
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
  // Scene 2 gives Kevin the paint. Each head-to-head loss adds one feature.
  return {
    complaints: Math.min(Number.MAX_SAFE_INTEGER, (profile?.memories.complaints ?? 0) + pendingComplaints.size),
    imitation: Math.min(5, 1 + (profile?.memories.aheadOf.kevin ?? 0)),
  };
}

function persist(mergeDifficulty = true) {
  if (saveCup(profile, isCupProfile, revision)) {
    revision++;
    dirty = false;
    const fresh = syncStaffCard(profile, PRODUCE_PROBLEMS);
    if (live && fresh.length) {
      live.rewards = fresh;
      const prizes = fresh.map(id => STAFF[id]?.name ?? STAMPS.find(s => s.id === id)?.title);
      message = [message, "Unlocked " + prizes.join(" · ")].filter(Boolean).join(" ");
    }
    const bonus = payBosses(staffCard());
    if (bonus) message = [message, `+${bonus} Clash Points.`].filter(Boolean).join(" ");
    return true;
  }
  const disk = loadCupSave(isCupProfile);
  if (disk.revision !== revision && disk.status !== "unavailable") {
    // A second window can set the next difficulty while this match runs.
    // Only merge it if this exact attempt still owns the unfinished round.
    if (mergeDifficulty && live && disk.revision > revision && isCupProfile(disk.data)
      && (disk.data.run.active?.id === live.id || bossId(disk.data) === live.id)) {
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
    syncStaffCard(data, PRODUCE_PROBLEMS);
    payBosses(staffCard());
    if (data.run.active) message = "Unfinished match. Starting a match here replaces that attempt.";
    if (data.gary?.active) message = "Fight interrupted. Start from phase 1 for the no-retry stamp.";
    if (status === "recovered") message = "Recovered your last valid save.";
    return;
  }
  if (status === "newer" || status === "unavailable") {
    message = status === "newer" ? "Update the game to open this save." : "Enable local storage to play the campaign.";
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
    showLate: !!profile?.gary?.wins && !profile.lateSeen,
    showOpening: !!profile && !profile.openingSeen,
    gary: { ...(profile?.gary ?? newBoss()), available: !!profile && !live && isCupQualified(run) },
    history: profile?.memories.aheadOf ?? {},
    reaction: profile ? getCupReaction(profile.memories) : null,
    rows: getCupStandings(run).map(row => ({ ...row, label: NAMES[row.id] })),
    matches: PRODUCE_PROBLEMS.map(({ levelId, rules }, i) => ({
      arena: ARENA_BY_ID[levelId].displayName, mode: MODES[rules],
      place: run.results[i] ? run.results[i].order.indexOf("player") + 1 : null,
      available: !!profile && !live && (i === 0 || !!run.results[i - 1]),
    })),
  };
}

export function finishCupLate(){
  if(!profile?.gary?.wins||live||profile.lateSeen)return;
  profile.lateSeen=true;
  persist();
}

export function finishCupOpening() {
  if (!profile || live || profile.openingSeen) return;
  profile.openingSeen = true;
  persist();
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
  const gary = profile.gary && { ...profile.gary, active: false };
  return startAttempt({ ...profile, run, gary }, {
    id: run.active.id, matchIndex:index, difficulty: run.difficulty, retry: !!run.results[index], ...PRODUCE_PROBLEMS[index],
  });
}

function startAttempt(next, match) {
  const previous = profile;
  profile = next;
  message = "";
  if (!persist()) {
    if (profile) profile = previous;
    return null;
  }
  live = match;
  return live;
}

export function launchGary(restart = false) {
  if (!profile || live || !isCupQualified(profile.run)) return null;
  const run = abandonCupMatch(profile.run);
  const prior = profile.gary ?? newBoss();
  const gary = { ...prior, active: true, starts: prior.starts + 1, phase: restart ? 1 : prior.phase };
  const next = { ...profile, run, gary };
  return startAttempt(next, {
    id: bossId(next), boss: "gary", phase: gary.phase, losses: prior.losses,
    levelId: "backrooms", rules: "classic", difficulty: run.difficulty, retry: prior.starts > 0,
  });
}

function currentBoss(attemptId) {
  return live?.boss === "gary" && live.id === attemptId && profile && bossId(profile) === attemptId
    ? profile.gary : null;
}

// The launch phase stays fixed for the running fight. Only the saved phase
// advances. A reload, defeat or pause restart can resume from the new phase.
export function recordGaryCheckpoint({ attemptId, phase }) {
  const gary = currentBoss(attemptId);
  if (!gary || phase !== gary.phase + 1 || phase > 3) return;
  gary.phase = phase;
  if (phase === 3) live.transform = true;
  persist();
}

export function restartGaryRound(attemptId) {
  const gary = currentBoss(attemptId);
  if (!gary) return;
  live.phase = gary.phase;
  live.retry = true;
  live.transform = false;
}

export function recordGaryResult({ attemptId, phase, won, bananaKO = false }) {
  const gary = currentBoss(attemptId);
  if (!gary || phase !== gary.phase || typeof won !== "boolean" || (won && phase !== 3)) return;
  gary.active = false;
  live.outcome = won ? "victory" : "loss";
  live.transform = false;
  if (won) {
    gary.wins++;
    gary.phase = 1;
    live.stamps = [];
    if (live.phase === 1 && !gary.cleanWin) {
      gary.cleanWin = true;
      live.stamps.push("clean");
    }
    if (bananaKO === true && !gary.bananaKO) {
      gary.bananaKO = true;
      live.stamps.push("banana");
    }
    message = live.stamps.length ? `Gary defeated. ${live.stamps.length === 1 ? "One new stamp" : "Two new stamps"}!`
      : "Gary defeated. Chapter complete!";
  } else {
    gary.losses++;
    live.phase = phase;
    live.losses = gary.losses;
    message = `Gary wins. Retry phase ${phase} or start the fight again.`;
  }
  persist();
}

export function leaveCupMatch() {
  if (!live) return;
  pendingComplaints.clear();
  if (profile && (profile.run.active || profile.gary?.active || dirty)) {
    profile.run = abandonCupMatch(profile.run);
    if (profile.gary) profile.gary.active = false;
    if (persist()) message = "";
  }
  live = null;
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
  // Use this attempt's order even if standings retain an older, better finish.
  const marks = { ...profile.marks };
  const ahead = id => order.indexOf("player") < order.indexOf(id);
  if (ahead("karen") && pendingComplaints.size) marks.complaint = true;
  if (ahead("wayne")) marks[live.levelId === "backrooms" ? "home" : "away"] = true;
  pendingComplaints.clear();
  profile = { ...profile, run: next, memories: updated, marks };
  message = retry ? (improved ? "New best finish. Standings updated." : "Previous best kept.") : "";
  persist();
}
