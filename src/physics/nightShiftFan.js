/** Round-clock milliseconds, shared by the host, roof visuals and bots. */
export const FAN_PERIOD_MS = 14_000;
export const FAN_PULL_START_MS = 10_000;
const FAN_WARNING_START_MS = 12_500;
export const FAN_BLAST_START_MS = 13_500;
export const FAN_PULL_RADIUS = 10;

/** @param {number} elapsedMs */
export function getFanPhase(elapsedMs) {
  const t = elapsedMs % FAN_PERIOD_MS;
  if (t >= FAN_BLAST_START_MS) return "blast";
  if (t >= FAN_WARNING_START_MS) return "warning";
  if (t >= FAN_PULL_START_MS) return "pull";
  return "idle";
}

/** Acceleration in m/s² before the one-metre falloff at the intake. */
export function fanPullAcceleration(phase) {
  return phase === "warning" ? 98 : phase === "pull" ? 72 : 0;
}
