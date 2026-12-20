/**
 * updatePrompt.js — Actionable "Update Required" modal for outdated desktop or browser clients.
 *
 * Triggered when the signaling server reports a newer `PROTOCOL_VERSION` (either via
 * `MSG.joinRejected` with `reason: "outdated_client"` or `msg.v > PROTOCOL_VERSION`).
 * Keyboard (Escape / Enter) and gamepad-nav friendly (`#cr-update-prompt` is scoped
 * in `gamepadNav.js`).
 */

import { PUBLIC_INVITE_ORIGIN } from "../config.js";
import { isDesktopRuntime } from "../utils/desktopBridge.js";

const OVERLAY_ID = "cr-update-prompt";

/** @type {((e: KeyboardEvent) => void) | null} */
let _keyHandler = null;
/** @type {HTMLElement | null} */
let _opener = null;

/**
 * Dismisses the update prompt if currently visible.
 */
export function hideOutdatedClientPrompt() {
  if (typeof document === "undefined") return;
  document.getElementById(OVERLAY_ID)?.remove();
  if (_keyHandler && typeof window !== "undefined") {
    window.removeEventListener("keydown", _keyHandler, true);
    _keyHandler = null;
  }
  const opener = _opener;
  _opener = null;
  if (opener?.isConnected) opener.focus({ preventScroll: true });
}

/**
 * Displays the Update Required modal.
 *
 * @param {{ clientVersion?: number | null, serverVersion?: number | null }} [info]
 */
export function showOutdatedClientPrompt(info = {}) {
  if (typeof document === "undefined") return;
  hideOutdatedClientPrompt();

  _opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const desktop = isDesktopRuntime();
  const clientV = typeof info?.clientVersion === "number" ? info.clientVersion : null;
  const serverV = typeof info?.serverVersion === "number" ? info.serverVersion : null;
  const versionTag =
    clientV != null && serverV != null
      ? ` (client v${clientV}, server v${serverV})`
      : serverV != null
        ? ` (server v${serverV})`
        : "";

  const overlay = document.createElement("div");
  overlay.id = OVERLAY_ID;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "cr-update-prompt-title");

  const card = document.createElement("div");

  const kicker = document.createElement("div");
  kicker.textContent = desktop ? "DESKTOP CLIENT OUTDATED" : "NEW BUILD LIVE";

  const title = document.createElement("h2");
  title.id = "cr-update-prompt-title";
  title.textContent = "UPDATE REQUIRED";

  const body = document.createElement("p");
  body.textContent = desktop
    ? `This Cart Clash desktop build is older than the live game server${versionTag}. Download the latest build to join online rooms.`
    : `A newer version of Cart Clash is live${versionTag}. Reload to update and join online rooms.`;

  const actions = document.createElement("div");

  const dismissBtn = document.createElement("button");
  dismissBtn.type = "button";
  dismissBtn.id = "cr-update-prompt-dismiss";
  dismissBtn.textContent = "CLOSE";
  dismissBtn.addEventListener("click", () => hideOutdatedClientPrompt());

  const primaryBtn = document.createElement("button");
  primaryBtn.type = "button";
  primaryBtn.id = "cr-update-prompt-action";
  primaryBtn.textContent = desktop ? "GET LATEST BUILD" : "RELOAD NOW";
  primaryBtn.addEventListener("click", () => {
    if (desktop) {
      // Electron's setWindowOpenHandler opens https:// links in the OS default browser.
      window.open(PUBLIC_INVITE_ORIGIN, "_blank", "noopener,noreferrer");
    } else {
      window.location.reload();
    }
  });

  actions.appendChild(dismissBtn);
  actions.appendChild(primaryBtn);
  card.className = "notice-panel";
  kicker.className = "notice-kicker";
  actions.className = "notice-actions";
  card.appendChild(kicker);
  card.appendChild(title);
  card.appendChild(body);
  card.appendChild(actions);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  primaryBtn.focus();

  _keyHandler = (e) => {
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      // With two buttons, both directions move to the other button.
      (document.activeElement === primaryBtn ? dismissBtn : primaryBtn).focus();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      hideOutdatedClientPrompt();
    }
  };
  window.addEventListener("keydown", _keyHandler, true);
}
