// Observe a verified replay without altering inputs, body methods or simulation state.
// pendingRam is consumed before world.step. A new one at the end belongs to the next tick.
export function observeSpeeds(runStep, threshold) {
  const rows = [];
  const active = new Map();
  let step = 0;

  function run(args) {
    step++;
    const samples = args.allCarts.map((cart) => {
      const v = cart.body.linvel();
      const ram = cart.pendingRam;
      return {
        before: Math.hypot(v.x, v.z),
        queuedImpulse: ram ? Math.hypot(ram.impulse.x, ram.impulse.z) / Math.max(1, ram.totalSteps) : 0,
      };
    });
    runStep(args);
    args.allCarts.forEach((cart, index) => {
      const v = cart.body.linvel();
      const speed = Math.hypot(v.x, v.z);
      if (speed < threshold) {
        active.delete(cart);
        return;
      }
      let row = active.get(cart);
      if (!row) {
        row = {
          step, slot: cart.slotIndex, driver: args.npcs.includes(cart) ? "bot" : "player",
          ...samples[index], after: speed, peak: speed, ticks: 0,
        };
        rows.push(row);
        active.set(cart, row);
      }
      row.peak = Math.max(row.peak, speed);
      row.ticks++;
    });
  }

  function report() {
    console.log(`Recorded ${rows.length} horizontal speed episodes ≥ ${threshold} m/s over ${step} steps.`);
    const round = (n) => Number(n.toFixed(2));
    console.table(rows.map(({ before, queuedImpulse, after, peak, ...row }) => ({
      ...row, before: round(before), queuedImpulse: round(queuedImpulse), after: round(after), peak: round(peak),
    })));
  }
  return { run, report };
}
