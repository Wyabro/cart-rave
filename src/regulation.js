import { isRoundTimerExpired } from "./roundClock.js";

// Host only. Run after scoring so the last step can break a tie.
export function checkRegulation(deps, netSlots, roundNowMs, roundDurationMs, enterSuddenDeath) {
  const postFallState = deps.getRoundState();
  if (
    postFallState.phase === "running"
    && !postFallState.isSuddenDeath
    && isRoundTimerExpired(postFallState.startedAtMs, roundDurationMs, roundNowMs)
  ) {
    if (deps.isScoreTied()) {
      const scores = deps.getRoundScores();
      let topScore = -Infinity;
      for (let i = 0; i < 4; i += 1) {
        topScore = Math.max(topScore, Number(scores[i] || 0));
      }
      // * Only enter Sudden Death if at least one tied slot is a human player.
      let hasHumanTied = false;
      for (let i = 0; i < 4; i += 1) {
        const slot = netSlots[i];
        if (Number(scores[i] || 0) === topScore && slot?.kind === "human") {
          hasHumanTied = true;
          break;
        }
      }
      if (hasHumanTied) {
        enterSuddenDeath(scores, topScore);
      } else {
        // * NPC-only tie — resolve normally via standard tiebreaker.
        deps.endRound();
      }
    } else {
      deps.endRound();
    }
  }
}

export function recordTimerResult(state) {
  state.setRoundEndReason("timer");
  state.setRoundWinnerSlotIndex(state.pickTimerWinner(state.getRoundScores()));
}
