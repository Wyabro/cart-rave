import { cupPlayerName } from "../progression/cupPlayerName.js";
import { cupCinematics } from "./cupCinematics.js";
import { setupCampaignSave } from "./campaignSave.js";
import { raiseSaveNotice } from "./saveNotice.js";
import { getCupTraits } from "../progression/shiftCups.js";
import { settingsStore } from "../stores/settingsStore.js";
import { isTouchDevice } from "../utils.js";
import { stopMenuAttract, startMenuAttract } from "./menuAttract.js";
import { playArcadeSound, playMenuSound, stopArcadeSound } from "./menuSounds.js";
import "./styles/breakRoom.css";

const stations = [
  ["clock", "Punch clock", "M12 7v5l4 2 M12 2a10 10 0 1 0 .01 0Z"],
  ["schedule", "Shift schedule", "M4 4h16v17H4z M8 2v4m8-4v4M4 9h16M8 14l3 3 5-5"],
  ["locker", "Locker", "M5 2h14v19H5z M9 6h6M9 9h6M9 14v3 M7 21v1m10-1v1"],
  ["arcade", "Arcade", "M5 3h14l-1 10 3 4-1 4H4l-1-4 3-4ZM6 13h12M8 17h2m5 0h1"],
];
const positions = ["1ST", "2ND", "3RD", "4TH"];

function getRoomProgress(model) {
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const places = model.matches.map(m => m.place).filter(Boolean);
  const next = model.matches.findIndex(m => m.available && !m.place);
  const player = model.rows.findIndex(r => r.id === "player");
  return {
    ...getCupTraits(), places, next, completed: places.length, wins: model.rows[player].wins,
    rank: places.length ? positions[player] : "–", qualified: model.qualified,
    dennisMissing: (model.gary?.starts ?? 0) > 0,
    garyDefeated: (model.gary?.wins ?? 0) > 0,
    chapter: model.chapter ?? 1, earlDefeated: (model.earl?.wins ?? 0) > 0,
    // Gary and the championship endings are separate campaign milestones.
    champion: model.champion === true, secretWin: model.secretWin === true,
    // The same room and drive stay mounted when the system preference changes.
    get reducedMotion() { return !!motion?.matches; },
    flashes: settingsStore.getState().impactFlashesEnabled,
  };
}

export function showBreakRoom(model, focus, actions, replayId = "") {
  const room = /** @type {HTMLDialogElement} */ (document.getElementById("cr-break-room"));
  if (!room || room.open) return;
  room.toggleAttribute("data-touch", isTouchDevice());
  const progress = getRoomProgress(model);
  const { completed, next, qualified } = progress;
  const boss = model.boss ?? { name: "Gary", ...model.gary };
  const label = `0${model.chapter ?? 1} / ${(model.title ?? "Produce Problems").toUpperCase()}`;
  const others = (model.chapters ?? []).filter(c => c.unlocked && !c.current);
  const captions = [
    next >= 0 ? `Play match ${next + 1}` : !qualified ? "View standings"
      : boss.phase > 1 ? `${boss.name} · Phase ${boss.phase}` : `${boss.wins ? "Rematch" : "Challenge"} ${boss.name}`,
    "Standings & retries", "Customize cart", "Endless Shift · Locked",
  ];
  room.innerHTML = `
    <div class="br-view"><canvas aria-label="Employee break room"></canvas></div>
    <header>
      <div><span class="br-employee"></span> <span class="br-chapter">${label}</span>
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
    <section class="br-library" aria-labelledby="br-library-title" hidden>
      <div class="br-shelf">
        <div class="br-catalog"><span class="br-chapter">${label}</span><span class="br-count"></span></div>
        <h2 id="br-library-title">CINEMATICS</h2>
        <div class="br-tapes"></div>
        <p>Watch again without changing your progress.</p>
      </div>
    </section>
    <section data-save-panel aria-labelledby="br-file-title" hidden></section>
    <footer>
      <button type="button" data-action="back">← BACK</button>
      <button type="button" data-save-open aria-expanded="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h14l4 4v14H3z M7 3v6h9V3 M7 21v-8h10v8"/></svg>
        SAVE / LOAD
      </button>
      <button type="button" data-cinematics aria-expanded="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20v14H2zM6 5v14M18 5v14M2 10h4m12 0h4M2 14h4m12 0h4M10 9l5 3-5 3z"/></svg>
        CINEMATICS
      </button>
      ${others.map(c => `<button type="button" data-chapter="${c.number}">CHAPTER ${c.number} ⇄</button>`).join("")}
      <span class="br-help">WASD / STICK   ·   SPACE / A HOP   ·   SHIFT / RB BOOST   ·   ESC / B PARK</span>
      <button type="button" data-drive disabled>FREE DRIVE ↗</button>
    </footer>
    <div class="br-touch" aria-hidden="true">
      <span data-key="KeyA">◀</span><span data-key="KeyD">▶</span>
      <span data-key="Space">HOP</span><span data-key="ShiftLeft">BOOST</span>
      <span data-key="KeyS">▼</span><span data-key="KeyW">▲</span>
    </div>`;
  room.querySelector(".br-employee").textContent = cupPlayerName();
  const back = room.querySelector('[data-action="back"]');
  const drive = /** @type {HTMLButtonElement} */ (room.querySelector("[data-drive]"));
  const status = room.querySelector(".br-info");
  const cinema = /** @type {HTMLButtonElement} */ (room.querySelector("[data-cinematics]"));
  const library = /** @type {HTMLElement} */ (room.querySelector(".br-library"));
  const tapes = room.querySelector(".br-tapes");
  let view = null;
  let active = true;
  let driving = false;
  let unavailable = false;
  let selected = focus;
  const listeners = new AbortController();
  const { signal } = listeners;
  const file = setupCampaignSave(room, () => {
    close();
    actions.loaded();
  }, signal, () => {
    model.message = "";
    status.textContent = "";
  });
  room.querySelector("[data-save-open]").onclick = () => {
    if (active && !driving && library.hidden) file.show();
  };
  const getButton = id => /** @type {HTMLButtonElement} */ (room.querySelector(`[data-station="${id}"]`));
  function close() {
    if (!active) return;
    active = false;
    stopArcadeSound();
    listeners.abort();
    view?.dispose();
    view = null;
    room.removeAttribute("data-driving");
    room.removeAttribute("data-library");
    room.removeAttribute("data-saving-menu");
    room.removeAttribute("data-touch");
    room.close();
    room.replaceChildren();
    window.CartRave?.setRoomVisible?.(false);
    startMenuAttract();
  }

  function showLibrary(id) {
    if (driving || file.visible) return;
    library.hidden = false;
    room.setAttribute("data-library", "");
    cinema.setAttribute("aria-expanded", "true");
    const scenes = cupCinematics(model);
    tapes.replaceChildren();
    for (const [index, scene] of scenes.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.replay = scene.id;
      button.innerHTML = '<span><small></small><strong></strong></span><span aria-hidden="true">▶</span>';
      button.querySelector("small").textContent = scene.category;
      button.querySelector("strong").textContent = scene.title;
      button.onfocus = () => {
        library.querySelector(".br-count").textContent = `${index + 1} / ${scenes.length}`;
      };
      button.onclick = () => {
        if (!active || library.hidden) return;
        close();
        playMenuSound("playHead");
        actions.replay(scene);
      };
      tapes.append(button);
    }
    const buttons = tapes.querySelectorAll("button");
    buttons[Math.max(0, scenes.findIndex(scene => scene.id === id))].focus();
  }

  function select(id) {
    if (driving) return;
    selected = id;
    status.textContent = id === "arcade" ? "Win the championship to unlock Endless Shift."
      : unavailable ? "Free drive unavailable. Use the stations below." : model.message;
    view?.focus(id);
  }
  function activate(id) {
    if (file.visible) return;
    if (id === "arcade") {
      if (driving) toggleDrive(false);
      getButton(id).focus();
      playArcadeSound();
      status.textContent = "OUT OF ORDER · Win the championship to unlock Endless Shift.";
      return;
    }
    close();
    if (id === "clock" && (next >= 0 || boss.available)) {
      playMenuSound("punchIn");
      if (next >= 0) actions.play(next);
      else actions.boss();
    } else if (id === "locker") actions.locker();
    else actions.schedule();
  }
  function toggleDrive(on) {
    if (file.visible || !library.hidden || !view || drive.disabled || driving === on) return;
    driving = on;
    room.toggleAttribute("data-driving", on);
    view.drive(on);
    status.textContent = "";
    back.textContent = on ? "← PARK" : "← BACK";
    if (on) /** @type {HTMLButtonElement} */ (back).focus();
    else getButton(selected).focus();
  }
  function goBack() {
    if (file.visible) file.hide();
    else if (!library.hidden) {
      library.hidden = true;
      room.removeAttribute("data-library");
      cinema.setAttribute("aria-expanded", "false");
      cinema.focus();
    } else if (driving) toggleDrive(false);
    else close();
  }
  cinema.onclick = () => showLibrary("");
  room.querySelectorAll("[data-chapter]").forEach((/** @type {HTMLButtonElement} */ button) => {
    button.onclick = () => {
      if (driving || !library.hidden || file.visible) return;
      close();
      actions.chapter?.(Number(button.dataset.chapter));
    };
  });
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
    if (!library.hidden && ["ArrowUp", "ArrowDown", "Home", "End"].includes(e.code)) {
      const buttons = Array.from(tapes.querySelectorAll("button"));
      const current = buttons.findIndex(button => button === document.activeElement);
      const next = e.code === "Home" ? 0 : e.code === "End" ? buttons.length - 1
        : current + (e.code === "ArrowDown" ? 1 : -1);
      e.preventDefault();
      e.stopImmediatePropagation();
      buttons[Math.max(0, Math.min(next, buttons.length - 1))].focus();
      return;
    }
    if (e.code === "KeyF" && !e.repeat) {
      e.preventDefault();
      toggleDrive(!driving);
    }
    if (driving && ["Enter", "Space", "ShiftLeft", "ShiftRight", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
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
  raiseSaveNotice();
  if (replayId) showLibrary(replayId);
  else getButton(focus).focus();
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
