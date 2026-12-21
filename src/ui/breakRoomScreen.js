import { cupPlayerName } from "../progression/cupPlayerName.js";
import { getCupTraits } from "../progression/shiftCups.js";
import { settingsStore } from "../stores/settingsStore.js";
import { stopMenuAttract, startMenuAttract } from "./menuAttract.js";
import "./styles/breakRoom.css";

const stations = [
  ["clock", "Punch clock", "M12 7v5l4 2 M12 2a10 10 0 1 0 .01 0Z"],
  ["schedule", "Shift schedule", "M4 4h16v17H4z M8 2v4m8-4v4M4 9h16M8 14l3 3 5-5"],
  ["locker", "Locker", "M5 2h14v19H5z M9 6h6M9 9h6M9 14v3 M7 21v1m10-1v1"],
  ["arcade", "Arcade", "M5 3h14l-1 10 3 4-1 4H4l-1-4 3-4ZM6 13h12M8 17h2m5 0h1"],
];
const positions = ["1ST", "2ND", "3RD", "4TH"];

function getRoomProgress(model) {
  const places = model.matches.map(m => m.place).filter(Boolean);
  const next = model.matches.findIndex(m => m.available && !m.place);
  const player = model.rows.findIndex(r => r.id === "player");
  return {
    ...getCupTraits(), places, next, completed: places.length, wins: model.rows[player].wins,
    rank: places.length ? positions[player] : "–", qualified: model.qualified,
    // Gary and the championship endings are separate campaign milestones.
    champion: model.champion === true, secretWin: model.secretWin === true,
    reducedMotion: !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
    flashes: settingsStore.getState().impactFlashesEnabled,
  };
}

export function showBreakRoom(model, focus, actions) {
  const room = /** @type {HTMLDialogElement} */ (document.getElementById("cr-break-room"));
  if (!room || room.open) return;
  const progress = getRoomProgress(model);
  const { completed, next, qualified } = progress;
  const captions = [
    next >= 0 ? `Play match ${next + 1}` : !qualified ? "View standings"
      : model.gary.phase > 1 ? `Gary · Phase ${model.gary.phase}` : model.gary.wins ? "Rematch Gary" : "Challenge Gary",
    "Standings & retries", "Customize cart", "Endless Shift · Locked",
  ];
  room.innerHTML = `
    <div class="br-view"><canvas aria-label="Employee break room"></canvas></div>
    <header>
      <div><span class="br-employee"></span> <span class="br-chapter">01 / PRODUCE PROBLEMS</span>
      <h2 id="cr-room-title">EMPLOYEE BREAK ROOM</h2></div>
      <div class="br-record"><span>${completed}/5 <small>PLAYED</small></span>
      <span>${progress.rank} <small>PLACE</small></span></div>
    </header>
    <div class="br-info" role="status"></div>
    <nav aria-label="Break room destinations">
      ${stations.map(([id, title, path], i) => `<button type="button" data-station="${id}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>
        <span><strong>${title}</strong><small>${captions[i]}</small></span>
      </button>`).join("")}
    </nav>
    <footer>
      <button type="button" data-action="back">← BACK</button>
      <span class="br-help">SELECT A STATION</span>
      <button type="button" data-drive disabled>FREE DRIVE ↗</button>
    </footer>
    <div class="br-touch" aria-hidden="true">
      <span data-key="KeyA">◀</span><span data-key="KeyD">▶</span>
      <span data-key="KeyS">▼</span><span data-key="KeyW">▲</span>
    </div>`;
  room.querySelector(".br-employee").textContent = cupPlayerName();
  const back = room.querySelector('[data-action="back"]');
  const drive = /** @type {HTMLButtonElement} */ (room.querySelector("[data-drive]"));
  const status = room.querySelector(".br-info");
  const help = room.querySelector(".br-help");
  let view = null;
  let active = true;
  let driving = false;
  let unavailable = false;
  let selected = focus;
  const listeners = new AbortController();
  const { signal } = listeners;
  const getButton = id => /** @type {HTMLButtonElement} */ (room.querySelector(`[data-station="${id}"]`));
  function close() {
    if (!active) return;
    active = false;
    listeners.abort();
    view?.dispose();
    view = null;
    room.removeAttribute("data-driving");
    room.close();
    room.replaceChildren();
    window.CartRave?.setRoomVisible?.(false);
    startMenuAttract();
  }

  function select(id) {
    if (driving) return;
    selected = id;
    status.textContent = id === "arcade" ? "Win the championship to unlock Endless Shift."
      : unavailable ? "Free drive unavailable. Use the stations below." : model.message;
    view?.focus(id);
  }
  function activate(id) {
    if (id === "arcade") {
      if (driving) toggleDrive(false);
      getButton(id).focus();
      status.textContent = "OUT OF ORDER · Win the championship to unlock Endless Shift.";
      return;
    }
    close();
    if (id === "locker") actions.locker();
    else if (id === "clock" && next >= 0) actions.play(next);
    else if (id === "clock" && model.gary?.available) actions.boss();
    else actions.schedule();
  }
  function toggleDrive(on) {
    if (!view || drive.disabled || driving === on) return;
    driving = on;
    room.toggleAttribute("data-driving", on);
    view.drive(on);
    status.textContent = "";
    back.textContent = on ? "← PARK" : "← BACK";
    help.textContent = on ? "WASD / STICK   ·   SPACE / A BOOST   ·   ESC / B PARK" : "SELECT A STATION";
    if (on) /** @type {HTMLButtonElement} */ (back).focus();
    else getButton(selected).focus();
  }
  function goBack() {
    if (driving) toggleDrive(false);
    else close();
  }
  back.addEventListener("click", goBack);
  drive.onclick = () => toggleDrive(true);
  for (const [id] of stations) {
    const button = getButton(id);
    button.onfocus = () => select(id);
    // A newly mounted button can appear under a stationary pointer when the locker closes.
    button.onpointermove = e => {
      if (e.pointerType === "mouse" && (e.movementX || e.movementY)) button.focus({ preventScroll: true });
    };
    button.onclick = () => activate(id);
  }
  room.addEventListener("cancel", e => { e.preventDefault(); goBack(); }, { signal });
  room.addEventListener("close", () => { if (!room.open) close(); }, { signal });
  window.addEventListener("keydown", e => {
    if (e.code === "KeyF" && !e.repeat) {
      e.preventDefault();
      toggleDrive(!driving);
    }
    if (driving && ["Enter", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      view.key(e.code, true);
    }
  }, { capture: true, signal });
  window.addEventListener("keyup", e => view?.key(e.code, false), { capture: true, signal });
  window.addEventListener("blur", () => view?.clearKeys(), { signal });
  room.querySelectorAll(".br-touch span").forEach((/** @type {HTMLElement} */ el) => {
    el.onpointerdown = e => {
      el.setPointerCapture(e.pointerId);
      view?.key(el.dataset.key, true);
    };
    el.onlostpointercapture = () => view?.key(el.dataset.key, false);
  });
  stopMenuAttract();
  window.CartRave?.setRoomVisible?.(true);
  room.showModal();
  getButton(focus).focus();
  status.textContent = "CLOCKING IN…";
  import("./breakRoomView.js").then(({ createBreakRoomView }) => {
    if (!active) return;
    view = createBreakRoomView(room.querySelector("canvas"), progress, {
      notice: text => { if (driving) status.textContent = text; },
      select: id => getButton(id)?.focus(),
      activate,
    });
    select(selected);
    return view.ready.then(() => { if (active) drive.disabled = false; });
  }).catch(error => {
    console.error("[Shift Cups] Unable to load the break room", error);
    unavailable = true;
    if (active) select(selected);
  });
}
