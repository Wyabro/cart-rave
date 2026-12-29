// The pre-pause position is diagnostic only. Debugger.enable and pause can
// take several sends. Start both hold checks at the confirmed quiet sample.
export function measureHostHold(before, quiet, samples) {
  const fail = detail => ({ pass: false, detail });
  const host = state => state?.carts?.find(c => c?.connId === before?.hostId);
  const initial = host(before);
  const base = host(quiet);
  if (!before?.hostId || !initial || !base || !Number.isInteger(base.slot) ||
      !Number.isFinite(before.latestSnapSeq) || !Number.isFinite(quiet.latestSnapSeq)) {
    return fail("missing host or snapshot at the freeze boundary");
  }
  if (!Number.isFinite(quiet.snapshotSilenceMs) || !Number.isFinite(quiet.holdAfterSnapGapMs) ||
      quiet.snapshotSilenceMs <= quiet.holdAfterSnapGapMs) {
    return fail(`guest clock reports ${quiet.snapshotSilenceMs}ms of silence after a quiet second`);
  }
  const lastFrame = samples.at(-1)?.loopFrames;
  if (!Number.isFinite(quiet.loopFrames) || !Number.isFinite(lastFrame) || lastFrame <= quiet.loopFrames) {
    return fail("guest loop did not advance during the freeze");
  }
  let body = 0;
  let rendered = 0;
  for (const state of [before, quiet, ...samples]) {
    const cart = host(state);
    if (!cart || cart.slot !== base.slot || state.hostId !== before.hostId ||
        ![cart.x, cart.z, cart.renderX, cart.renderZ, cart.snapX, cart.snapZ].every(Number.isFinite)) {
      return fail("missing or invalid host pose during the freeze check");
    }
    if (state === before) continue;
    if (state.latestSnapSeq !== quiet.latestSnapSeq) return fail("snapshot changed during the hold");
    body = Math.max(body, Math.hypot(cart.x - base.x, cart.z - base.z));
    rendered = Math.max(rendered, Math.hypot(cart.renderX - base.renderX, cart.renderZ - base.renderZ));
  }
  const queued = Math.hypot(base.snapX - initial.snapX, base.snapZ - initial.snapZ);
  return {
    pass: body < 2 && rendered < 2,
    detail: `seq ${before.latestSnapSeq} → ${quiet.latestSnapSeq}, host updates moved ${queued.toFixed(2)}m before hold`
      + `, silence ${Math.round(quiet.snapshotSilenceMs)}ms, max drift body ${body.toFixed(2)}m, rendered ${rendered.toFixed(2)}m`,
  };
}
