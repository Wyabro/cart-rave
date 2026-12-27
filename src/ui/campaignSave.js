import { campaignSaveInfo, saveCampaign, loadCampaign } from "../progression/shiftCups.js";
import { finishPendingSave } from "../progression/progressSave.js";
import "./styles/campaignSave.css";

const difficulty = { easy: "Part-Time", medium: "Full-Time", hard: "Overtime" };
const messages = {
  empty: "No campaign saved yet.",
  recovered: "The latest copy was damaged. Your backup is available.",
  invalid: "Neither copy could be read. Your files are unchanged.",
  newer: "Update the game to open this save.",
  unavailable: "Storage unavailable. Check your storage settings.",
};

/** The file shown is always the last readable campaign, never a preview of unsaved changes. */
export function setupCampaignSave(room, onLoad, signal, onSaved) {
  const open = room.querySelector("[data-save-open]");
  const panel = room.querySelector("[data-save-panel]");
  panel.innerHTML = `
    <div class="br-file">
      <div class="br-ticket">
        <div class="br-ticket-head"><span>Campaign</span><span data-save-difficulty></span></div>
        <h2 id="br-file-title"></h2>
        <div class="br-ticket-progress" data-save-progress></div>
        <div class="br-ticket-stub"><span>Last save</span><time></time></div>
      </div>
      <div class="br-file-actions">
        <button type="button" data-save-game>Save game</button>
        <button type="button" data-load-game>Load game</button>
      </div>
      <p role="status" data-save-note></p>
    </div>`;
  const save = panel.querySelector("[data-save-game]");
  const load = panel.querySelector("[data-load-game]");
  const note = panel.querySelector("[data-save-note]");
  const time = panel.querySelector("time");
  let confirmRevision = null;
  function focusAction() {
    (save.disabled ? load.disabled ? room.querySelector('[data-action="back"]') : load : save).focus();
  }
  function draw(result = "") {
    const info = campaignSaveInfo();
    confirmRevision = null;
    load.textContent = "Load game";
    const hasFile = info.status === "ok" || info.status === "recovered";
    panel.querySelector(".br-ticket-head span").textContent = hasFile ? "Chapter " + info.chapter : "Campaign";
    panel.querySelector("[data-save-difficulty]").textContent = difficulty[info.difficulty] ?? "";
    panel.querySelector("h2").textContent = hasFile ? info.title : "Save game";
    panel.querySelector("[data-save-progress]").textContent = !hasFile ? "" : info.boss
      ? `${info.boss} · Phase ${info.phase}`
      : `${info.completed} of ${info.total} matches played`;
    time.textContent = info.savedAt ? new Date(info.savedAt).toLocaleString(undefined, {
      month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
    }) : "—";
    const focused = document.activeElement;
    save.disabled = !info.canSave;
    load.disabled = !info.canLoad;
    if ((focused === save && save.disabled) || (focused === load && load.disabled)) focusAction();
    const warning = messages[info.status] ?? (info.fileError ? "Local copy only. Try Save game again before quitting."
      : info.conflict ? "Another window saved. Loading will discard your unsaved progress."
      : info.dirty ? "Unsaved progress. Try Save game again."
      : !info.canSave ? "Your save changed. Load the latest progress." : "");
    note.textContent = result || warning || "Autosave uses this same file.";
  }
  save.onclick = () => {
    const state = saveCampaign();
    if (state === "saved") onSaved();
    draw(state === "saved" ? "Game saved." : state === "file-error"
      ? "File write failed. Keep the game open and try again." : "Couldn’t save. Check storage or reload your progress.");
  };
  load.onclick = () => {
    const info = campaignSaveInfo();
    if (info.canLoad && info.conflict && confirmRevision !== info.revision) {
      confirmRevision = info.revision;
      load.textContent = "Discard & load";
      note.textContent = "Discard unsaved progress? Choose Back to keep it.";
      return;
    }
    if (loadCampaign(confirmRevision)) onLoad();
    else draw();
  };
  window.addEventListener("storage", () => { if (!panel.hidden) draw(); }, { signal });
  return {
    get visible() { return !panel.hidden; },
    show() {
      finishPendingSave();
      draw();
      panel.hidden = false;
      room.setAttribute("data-saving-menu", "");
      open.setAttribute("aria-expanded", "true");
      focusAction();
    },
    hide() {
      panel.hidden = true;
      room.removeAttribute("data-saving-menu");
      open.setAttribute("aria-expanded", "false");
      open.focus();
    },
  };
}
