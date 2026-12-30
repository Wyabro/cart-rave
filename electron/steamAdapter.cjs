"use strict";

const DISABLED = Object.freeze({
  available: false,
  initialized: false,
  appId: null,
  steamId: null,
  personaName: null,
  overlayEnabled: false,
  reason: "steamworks-not-linked",
});

// The packaged main process only includes electron/ and dist/. Keep this check
// in sync with shared/roomCodes.js, also applied by the renderer on arrival.
function roomCode(raw) {
  if (typeof raw !== "string" || !/^[a-zA-Z0-9]{2,16}$/.test(raw)) return null;
  if (/^(solo|testdrive|quickplay)/i.test(raw)) return null;
  return raw.toUpperCase();
}

const PREFIX = "--cc-invite=";
const failure = (reason) => ({ ok: false, reason });

/**
 * Native provider contract for the Steam build. init(onInvite) returns a
 * synchronous status and optional GetLaunchCommandLine value. Forward the
 * GameRichPresenceJoinRequested_t connect string to onInvite. The provider
 * runs callbacks and owns native cleanup. Its actions return true on success.
 * Nothing in renderer IPC can install a provider or supply a command line.
 */
function createSteamAdapter({ provider = null, notifyInvite = () => {} } = {}) {
  let status = DISABLED;
  let pending = null;
  let active = false;

  // Accept one room argument only, never a URL, party override or shell command.
  function receive(command) {
    if (typeof command !== "string" || !command.startsWith(PREFIX)) return false;
    const code = roomCode(command.slice(PREFIX.length));
    if (!code) return false;
    pending = code;
    notifyInvite();
    return true;
  }

  function receiveArgs(argv) {
    const invites = argv.filter((arg) => typeof arg === "string" && arg.startsWith(PREFIX));
    return invites.length === 1 && receive(invites[0]);
  }

  function init() {
    if (!provider || active) return;
    active = true;
    try {
      const state = provider.init((command) => active && receive(command));
      if (!state?.available || !state.initialized) throw new Error("Steam is unavailable");
      status = {
        available: true,
        initialized: true,
        appId: Number.isSafeInteger(state.appId) ? state.appId : null,
        steamId: typeof state.steamId === "string" ? state.steamId : null,
        personaName: typeof state.personaName === "string" ? state.personaName : null,
        overlayEnabled: state.overlayEnabled === true && typeof provider.openInviteOverlay === "function",
      };
      receive(state.launchCommand);
    } catch {
      shutdown();
      status = { ...DISABLED, reason: "steamworks-unavailable" };
    }
  }

  function shutdown() {
    if (active) {
      active = false;
      try { provider.shutdown(); } catch { /* SDK cleanup must never block quit. */ }
    }
    status = DISABLED;
    pending = null;
  }

  async function invoke(action, argument) {
    try {
      return await provider[action](argument) === true ? { ok: true } : failure("steam-declined");
    } catch {
      return failure("steam-unavailable");
    }
  }

  return {
    init,
    shutdown,
    receiveArgs,
    getStatus: () => ({ ...status }),
    // Native networking is main-process only. Never expose provider handles via IPC.
    networkProvider: () => status.initialized && typeof status.steamId === "string"
      && status.steamId.length > 0 && status.steamId === provider?.network?.localId
      ? provider.network : null,
    takeInvite() {
      const code = pending;
      pending = null;
      return code;
    },
    openInviteOverlay(raw) {
      if (!status.initialized) return failure(status.reason);
      if (!status.overlayEnabled) return failure("overlay-disabled");
      const code = roomCode(raw);
      if (!code) return failure("invalid-room");
      return invoke("openInviteOverlay", PREFIX + code);
    },
    setRichPresence(patch) {
      if (!status.initialized) return failure(status.reason);
      // Only the main process may construct the Steam connect string.
      if (typeof patch?.status !== "string" || patch.status.length > 64 ||
          Object.keys(patch).length !== 1 || /[\x00-\x1f]/.test(patch.status)) {
        return failure("invalid-presence");
      }
      return invoke("setRichPresence", { status: patch.status });
    },
  };
}

module.exports = { createSteamAdapter };
