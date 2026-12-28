"use strict";

const { uptime } = require("node:os");

// Use system uptime in seconds so clock corrections cannot cause a handoff.
// An unresponsive main process can miss either or both OS power events.
function bindSteamPower(monitor, network, { now = uptime, provider } = {}) {
  let lastTick = now();
  let suspendedAt = null;
  let lastResume = -Infinity;

  function suspend() {
    if (suspendedAt !== null) return;
    suspendedAt = now();
    network.suspend();
  }

  function resume() {
    const time = now();
    if (suspendedAt === null) {
      // The OS can deliver resume just after the fallback timer fired.
      if (time - lastResume < 5) return;
      network.suspend();
    }
    suspendedAt = null;
    lastResume = lastTick = time;
    network.resume();
  }

  monitor.on("suspend", suspend);
  monitor.on("resume", resume);
  // The native Steam callback can arrive without an OS event under Proton.
  const unsubscribe = provider?.onResume?.(resume);
  const timer = setInterval(() => {
    const time = now();
    if (time - (suspendedAt ?? lastTick) >= 30) resume();
    lastTick = time;
  }, 2000);
  timer.unref?.();

  return () => {
    clearInterval(timer);
    unsubscribe?.();
    monitor.removeListener("suspend", suspend);
    monitor.removeListener("resume", resume);
  };
}

module.exports = { bindSteamPower };
