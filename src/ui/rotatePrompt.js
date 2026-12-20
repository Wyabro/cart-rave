// rotatePrompt.js — urges portrait mobile players to rotate to landscape

import { isTouchDevice } from "../utils.js";

/** @type {HTMLElement | null} */
let rootEl = null;
let dismissedSession = false;

function injectStyles() {
  if (document.getElementById("rotate-prompt-style")) return;

  const style = document.createElement("style");
  style.id = "rotate-prompt-style";
  style.textContent = `
    #rotate-prompt {
      position: fixed;
      inset: 0;
      z-index: 27000; /* Top band. Band table: hud.css, next to the #hud rule. */
      display: none;
      align-items: center;
      justify-content: center;
      padding: max(16px, env(safe-area-inset-top, 0px))
        max(16px, env(safe-area-inset-right, 0px))
        max(16px, env(safe-area-inset-bottom, 0px))
        max(16px, env(safe-area-inset-left, 0px));
      background: #03101bd9;
    }
    @media (orientation: landscape) {
      #rotate-prompt { display: none !important; }
    }

    @media (pointer: fine) and (hover: hover) {
      #rotate-prompt { display: none !important; }
    }

  `;
  document.head.appendChild(style);
}

function ensureDom() {
  injectStyles();
  if (rootEl) return rootEl;

  rootEl = document.createElement("div");
  rootEl.id = "rotate-prompt";
  rootEl.setAttribute("role", "dialog");
  rootEl.setAttribute("aria-label", "Rotate your device");

  rootEl.innerHTML = `
    <div class="rp-panel notice-panel">
      <div class="rp-icon-wrap"><div class="rp-phone" aria-hidden="true"></div></div>
      <h2 class="rp-title">ROTATE DEVICE</h2>
      <p class="rp-text">Cart Clash plays best in landscape.<br>Turn your phone sideways for the full arena view.</p>
      <button type="button" class="rp-btn" id="rotate-prompt-dismiss">PLAY IN PORTRAIT</button>
    </div>
  `;

  rootEl.querySelector("#rotate-prompt-dismiss")?.addEventListener("click", () => {
    dismissedSession = true;
    hideRotatePrompt();
  });

  document.body.appendChild(rootEl);

  return rootEl;
}

export function hideRotatePrompt() {
  if (rootEl) rootEl.style.display = "none";
}

/**
 * Shows the rotate prompt on portrait touch devices (once per session unless dismissed).
 */
export function showRotatePromptIfNeeded() {
  // CSS handles both rotation directions while play is active.
  if (!isTouchDevice() || dismissedSession) return;
  const el = ensureDom();
  el.style.display = "flex";
}
