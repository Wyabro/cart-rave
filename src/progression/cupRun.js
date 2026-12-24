// One Cup. Store one result per scheduled match, independent of cart slots.
// Karen and Kevin enter every Cup. The fourth seat belongs to the local rival.
const LOCALS = ["wayne", "greg"];
const driversOf = run => ["player", "karen", "kevin", run.rival ?? LOCALS[0]];
const POINTS = [10, 7, 4, 1];
const DIFFICULTIES = ["easy", "medium", "hard"];
const MATCH_COUNT = 5;

/** @typedef {{order: string[], scores: number[]}} CupResult */
/**
 * @typedef {object} CupRun
 * @property {string} runId
 * @property {string} difficulty
 * @property {number} attempt Number of starts, including abandoned attempts.
 * @property {{id: string, matchIndex: number} | null} active
 * @property {(CupResult | null)[]} results
 * @property {string} [rival] Local rival. Absent in Chapter 1.
 */

function validResult(result, drivers) {
  const order = result?.order;
  const scores = result?.scores;
  return Array.isArray(order) && order.length === drivers.length
    && drivers.every(id => order.includes(id))
    && Array.isArray(scores) && scores.length === drivers.length
    && drivers.every((_, i) => Number.isSafeInteger(scores[i]) && scores[i] >= 0);
}

function canStart(results, matchIndex) {
  return Number.isInteger(matchIndex) && matchIndex >= 0 && matchIndex < MATCH_COUNT
    && (matchIndex === 0 || results[matchIndex - 1] !== null);
}

/** @param {any} value Parsed save data. @returns {value is CupRun} */
export function isValidCupRun(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { runId, difficulty, results, attempt, active, rival } = value;
  if (rival !== undefined && !LOCALS.includes(rival)) return false;
  const drivers = driversOf(value);
  if (typeof runId !== "string" || !runId.trim() || !DIFFICULTIES.includes(difficulty)
    || !Number.isSafeInteger(attempt) || attempt < 0
    || !Array.isArray(results) || results.length !== MATCH_COUNT) return false;

  let completed = 0;
  for (let i = 0; i < MATCH_COUNT; i++) {
    if (results[i] === null) continue;
    if (i !== completed || !validResult(results[i], drivers)) return false;
    completed++;
  }
  if (active === null) return attempt >= completed;
  return attempt > completed && active?.id === `${runId}:${attempt}`
    && canStart(results, active.matchIndex);
}

/** @param {string} runId Unique to this campaign start. @returns {CupRun | null} */
export function createCupRun(runId, difficulty = "medium", rival = LOCALS[0]) {
  const run = {
    runId, difficulty, attempt: 0, active: null, results: Array(MATCH_COUNT).fill(null),
    ...(rival !== LOCALS[0] && { rival }),
  };
  return isValidCupRun(run) ? run : null;
}

/** @param {CupRun} run @param {number} matchIndex Zero-based schedule position. */
export function beginCupMatch(run, matchIndex) {
  if (!isValidCupRun(run) || run.active || !canStart(run.results, matchIndex)
    || run.attempt === Number.MAX_SAFE_INTEGER) return run;
  const attempt = run.attempt + 1;
  return { ...run, attempt, active: { id: `${run.runId}:${attempt}`, matchIndex } };
}

/** @param {CupRun} run */
export function abandonCupMatch(run) {
  return isValidCupRun(run) && run.active ? { ...run, active: null } : run;
}

/** @param {CupRun} run @param {string} difficulty */
export function setCupDifficulty(run, difficulty) {
  if (!isValidCupRun(run) || run.active || run.difficulty === difficulty
    || !DIFFICULTIES.includes(difficulty)) return run;
  return { ...run, difficulty };
}

/**
 * Keep the given podium order. The Sudden Death winner can have a lower score.
 * A valid retry always closes the attempt, even when the old result stands.
 * @param {CupRun} run
 * @param {CupResult & {id: string}} report
 */
export function finishCupMatch(run, report) {
  if (!isValidCupRun(run) || !run.active || report?.id !== run.active.id || !validResult(report, driversOf(run))) return run;
  const index = run.active.matchIndex;
  const best = run.results[index];
  if (best && best.order.indexOf("player") <= report.order.indexOf("player")) return abandonCupMatch(run);
  const results = run.results.slice();
  results[index] = { order: report.order.slice(), scores: report.scores.slice() };
  return { ...run, active: null, results };
}

/** @param {CupRun} run */
export function getCupStandings(run) {
  const matches = run.results.filter(Boolean);
  const rows = driversOf(run).map(id => {
    let points = 0;
    let wins = 0;
    for (const match of matches) {
      const place = match.order.indexOf(id);
      points += POINTS[place];
      if (place === 0) wins++;
    }
    return { id, points, wins };
  });

  // A strict four-place podium always breaks a remaining tie. Replaying an
  // older match does not make it the last match in the schedule.
  const last = matches.at(-1)?.order;
  return rows.sort((a, b) => b.points - a.points || b.wins - a.wins
    || (last ? last.indexOf(a.id) - last.indexOf(b.id) : 0));
}

/** @param {CupRun} run */
export function isCupQualified(run) {
  return isValidCupRun(run) && !run.results.includes(null)
    && getCupStandings(run).slice(0, 2).some(row => row.id === "player");
}
