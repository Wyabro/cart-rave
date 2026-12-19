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
  overlay.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:27000",
    "display:flex",
    "align-items:center",
    "justify-content:center",
    "padding:24px",
    "background:rgba(5, 0, 12, 0.84)",
    "backdrop-filter:blur(8px)",
    "font-family:var(--cr-font-body, system-ui, -apple-system, sans-serif)",
    "color:#f6f4ff",
  ].join(";");

  const card = document.createElement("div");
  card.style.cssText = [
    "width:min(460px, 100%)",
    "background:linear-gradient(180deg, rgba(24,14,42,0.98) 0%, rgba(12,7,24,0.98) 100%)",
    "border:2px solid #00f0ff",
    "border-radius:16px",
    "box-shadow:0 20px 60px rgba(0, 0, 0, 0.65), 0 0 28px rgba(0, 240, 255, 0.22)",
    "padding:28px 26px 24px",
    "text-align:left",
  ].join(";");

  const kicker = document.createElement("div");
  kicker.textContent = desktop ? "DESKTOP CLIENT OUTDATED" : "NEW BUILD LIVE";
  kicker.style.cssText = [
    "font-size:12px",
    "font-weight:800",
    "letter-spacing:0.14em",
    "color:#00f0ff",
    "margin-bottom:8px",
  ].join(";");

  const title = document.createElement("h2");
  title.id = "cr-update-prompt-title";
  title.textContent = "UPDATE REQUIRED";
  title.style.cssText = [
    "margin:0 0 12px",
    "font-size:28px",
    "line-height:1.1",
    "font-weight:900",
    "letter-spacing:0.04em",
    "color:#ffffff",
  ].join(";");

  const body = document.createElement("p");
  body.textContent = desktop
    ? `This Cart Clash desktop build is older than the live game server${versionTag}. Download the latest build to join online rooms.`
    : `A newer version of Cart Clash is live${versionTag}. Reload to update and join online rooms.`;
  body.style.cssText = [
    "margin:0 0 22px",
    "font-size:15px",
    "line-height:1.5",
    "color:#d8d3f0",
  ].join(";");

  const actions = document.createElement("div");
  actions.style.cssText = [
    "display:flex",
    "flex-wrap:wrap",
    "gap:12px",
    "justify-content:flex-end",
  ].join(";");

  const dismissBtn = document.createElement("button");
  dismissBtn.type = "button";
  dismissBtn.id = "cr-update-prompt-dismiss";
  dismissBtn.textContent = "CLOSE";
  dismissBtn.style.cssText = [
    "padding:10px 18px",
    "border-radius:10px",
    "border:1px solid rgba(255,255,255,0.28)",
    "background:rgba(255,255,255,0.08)",
    "color:#f6f4ff",
    "font-size:14px",
    "font-weight:800",
    "letter-spacing:0.06em",
    "cursor:pointer",
  ].join(";");
  dismissBtn.addEventListener("click", () => hideOutdatedClientPrompt());

  const primaryBtn = document.createElement("button");
  primaryBtn.type = "button";
  primaryBtn.id = "cr-update-prompt-action";
  primaryBtn.textContent = desktop ? "GET LATEST BUILD" : "RELOAD NOW";
  primaryBtn.style.cssText = [
    "padding:10px 20px",
    "border-radius:10px",
    "border:0",
    "background:#00f0ff",
    "color:#061018",
    "font-size:14px",
    "font-weight:900",
    "letter-spacing:0.06em",
    "cursor:pointer",
  ].join(";");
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
