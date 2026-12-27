import "./styles/saveNotice.css";

const copy = {
  saving: "Saving…", saved: "Autosaved", error: "Couldn’t save · Check storage",
  "file-error": "File write failed · Retry Save", loaded: "Game loaded", recovered: "Backup loaded",
};
let dismiss;
let frame;

// A newly opened modal sits above an already visible popover in the top layer.
export function raiseSaveNotice() {
  const notice = document.getElementById("cr-save-status");
  if (!notice?.popover || notice.hidden) return;
  notice.hidePopover();
  notice.showPopover();
}

/** Keep the notice above native dialogs without taking focus or obscuring the reward queue. */
export function showSaveNotice(state, manual) {
  let notice = document.getElementById("cr-save-status");
  if (!notice) {
    notice = document.createElement("div");
    notice.id = "cr-save-status";
    notice.setAttribute("role", "status");
    notice.setAttribute("aria-atomic", "true");
    notice.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 3h14l4 4v14H3z M7 3v6h9V3"/><path class="save-tick" d="m8 15 3 3 5-6"/>
      <path class="save-error" d="M12 12v3m0 3v.1"/>
    </svg><span></span>`;
    document.body.append(notice);
  }
  clearTimeout(dismiss);
  if (frame !== undefined) cancelAnimationFrame(frame);
  notice.dataset.state = state;
  notice.querySelector("span").textContent = manual && state === "saved" ? "Game saved" : copy[state];
  notice.hidden = false;
  if (notice.showPopover) notice.popover = "manual";
  // Start the reading time when the first frame is ready.
  frame = requestAnimationFrame(() => {
    if (!notice.isConnected || notice.hidden) return;
    raiseSaveNotice();
    if (state === "saving") return;
    dismiss = setTimeout(() => {
      if (notice.popover) notice.hidePopover();
      notice.hidden = true;
    }, state === "error" || state === "file-error" ? 6000 : state === "loaded" || state === "recovered" ? 3500 : 1900);
  });
}
