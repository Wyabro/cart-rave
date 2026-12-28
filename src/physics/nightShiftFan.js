/** Round-clock milliseconds, shared by the host, roof visuals and bots. */
export const FAN_PERIOD_MS = 14_000;
export const FAN_PULL_RADIUS = 10;

/** @param {number} elapsedMs */
export function getFanPhase(elapsedMs) {
  const t = elapsedMs % FAN_PERIOD_MS;
  if (t >= 13_500) return "blast";
  if (t >= 12_500) return "warning";
  if (t >= 10_000) return "pull";
  return "idle";
}
