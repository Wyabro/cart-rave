// A completed highlight travels once with the reliable podium result. No
// running updates, live inputs or physics state. Leave room in WS_CONTROL_MAX
// for the normal round envelope. The room only checks the outer format.
export const REPLAY_FRAMES = 56;
export const CONTACT_FRAME = 24;
export const REPLAY_BYTES = 8 + REPLAY_FRAMES * 2 * 22;
export function isPodiumReplay(value) {
  return (
    typeof value === "string" && value.length === 4 * Math.ceil(REPLAY_BYTES / 3) && /^[A-Za-z0-9+/]+$/.test(value)
  );
}
