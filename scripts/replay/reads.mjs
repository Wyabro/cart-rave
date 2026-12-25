// Everything a bot decision reads from outside the recorded carts and world. The
// recorder stores each read in order, and playback hands the same values back.
export const reads = { recorded: null, cursor: 0, record: null };

export function observe(kind, fn) {
  if (reads.recorded) {
    const pair = reads.recorded[reads.cursor++];
    if (pair?.[0] !== kind) throw Error("Unexpected NPC read " + kind);
    return pair[1];
  }
  const value = fn?.();
  reads.record?.(kind, value);
  return value;
}

export function draw() {
  return observe("random", Math.random);
}

/**
 * Lets a replay run the bots again. Pass their own functions, already instrumented.
 * Node and Chrome round a sine differently in the last digits, so a check that crosses
 * between them needs a tiny tolerance.
 */
export function replayBots(getAiAxis, resolveNpcChargeHold, tolerance = 0) {
  return {
    tolerance,
    getAiAxis,
    resolveNpcChargeHold,
    begin(frame) {
      reads.recorded = frame.reads;
      reads.cursor = 0;
    },
    end() {
      reads.recorded = null;
      return reads.cursor;
    },
  };
}
