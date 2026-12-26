"use strict";

/** Windows doesn't count controller input as activity, so the screen can sleep mid-match. */
const AWAKE_MS = 120_000;

/** Holds the screen on until two minutes after the last controller input. */
function createKeepAwake(powerSaveBlocker) {
  let id = null;
  let timer = null;

  function stop() {
    clearTimeout(timer);
    timer = null;
    if (id !== null) powerSaveBlocker.stop(id);
    id = null;
  }

  return {
    ping() {
      if (id === null) id = powerSaveBlocker.start("prevent-display-sleep");
      clearTimeout(timer);
      timer = setTimeout(stop, AWAKE_MS);
      timer.unref?.();
    },
    stop,
  };
}

module.exports = { createKeepAwake, AWAKE_MS };
