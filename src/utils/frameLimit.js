// frameLimit.js — holds the match to the player's frame limit.
import { settingsStore } from "../stores/settingsStore.js";

/**
 * Returns a gate for requestAnimationFrame timestamps: true means run this frame.
 *
 * Due times add up instead of restarting at each frame, so 60 on a 144 Hz monitor averages 60.
 * A frame may run up to 5% early and moves the schedule with it, so a 60 limit never drops
 * frames on a monitor at 60.05 Hz. That margin is also the most the limit can be exceeded by.
 */
export function createFrameLimiter() {
  let due = 0;
  return (/** @type {number} */ now) => {
    const limit = settingsStore.getState().frameLimit;
    if (!limit) return true;
    const interval = 1000 / limit;
    if (now < due - interval * 0.05) return false;
    due = now - due > interval ? now + interval : Math.min(due, now) + interval;
    return true;
  };
}
