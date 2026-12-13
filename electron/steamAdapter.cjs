"use strict";

/**
 * steamAdapter.cjs — Isolated Steamworks boundary for Electron main process.
 *
 * Keeps all Steam calls completely separate from game code, simulation, netcode,
 * and Electron window plumbing. Until Steamworks onboarding (STEAM-01) and native
 * SDK linking (Milestone 5), this module acts as a safe, explicit stub so desktop
 * packaging can be verified without a Steam client or AppID.
 */

const state = {
  available: false,
  initialized: false,
  appId: null,
  steamId: null,
  personaName: null,
  overlayEnabled: false,
  reason: "steamworks-not-linked",
};

function init() {
  // Future Milestone 5: dynamically load steamworks.js / native addon here.
  return getStatus();
}

function shutdown() {
  state.initialized = false;
}

function getStatus() {
  return { ...state };
}

/**
 * @param {string} _roomCode
 * @returns {{ ok: boolean, reason: string }}
 */
function openInviteOverlay(_roomCode) {
  return { ok: false, reason: state.reason };
}

/**
 * @param {Record<string, string>} _patch
 * @returns {{ ok: boolean, reason: string }}
 */
function setRichPresence(_patch) {
  return { ok: false, reason: state.reason };
}

module.exports = {
  init,
  shutdown,
  getStatus,
  openInviteOverlay,
  setRichPresence,
};
