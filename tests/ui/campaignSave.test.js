// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { campaignSaveInfo, loadCampaign, saveCampaign } from "../../src/progression/shiftCups.js";
import { showBreakRoom } from "../../src/ui/breakRoomScreen.js";
import { createBreakRoomView } from "../../src/ui/breakRoomView.js";
import { showSaveNotice } from "../../src/ui/saveNotice.js";

vi.mock("../../src/ui/menuAttract.js", () => ({ startMenuAttract: vi.fn(), stopMenuAttract: vi.fn() }));
vi.mock("../../src/ui/menuSounds.js", () => ({ stopArcadeSound: vi.fn() }));
vi.mock("../../src/ui/breakRoomView.js", () => ({ createBreakRoomView: vi.fn() }));
vi.mock("../../src/progression/shiftCups.js", () => ({
  getCupTraits: () => ({}), campaignSaveInfo: vi.fn(), saveCampaign: vi.fn(), loadCampaign: vi.fn(),
}));

describe("Break Room Save / Load", () => {
  let room, actions, view, info;
  const find = attr => room.querySelector(`[data-${attr}]`);
  const back = () => find('action="back"').click();
  beforeEach(() => {
    document.body.innerHTML = '<dialog id="cr-break-room"></dialog>';
    room = document.getElementById("cr-break-room");
    actions = { play: vi.fn(), boss: vi.fn(), loaded: vi.fn() };
    view = { ready: Promise.resolve(), drive: vi.fn(), dispose: vi.fn(), focus: vi.fn() };
    createBreakRoomView.mockReturnValue(view);
    info = {
      status: "ok", chapter: 2, title: "Unauthorized Break", difficulty: "easy",
      completed: 5, total: 5, boss: "Earl", phase: 2, savedAt: 1700000000000, revision: 7,
      canLoad: true, canSave: true, dirty: false, fileError: false, conflict: false,
    };
    campaignSaveInfo.mockReturnValue(info);
    showBreakRoom({
      matches: [{ place: null, available: true }], rows: [{ id: "player", wins: 0 }], message: "",
    }, "clock", actions);
    find("save-open").click();
  });
  afterEach(() => {
    if (room.hasAttribute("data-saving-menu")) back();
    if (room.open) back();
    room.remove();
    vi.clearAllMocks();
  });

  it("previews the checkpoint without saving, blocks F, and returns focus on Back or cancel", async () => {
    await vi.waitFor(() => expect(find("drive").disabled).toBe(false));
    const opener = find("save-open");
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(find("save-game"));
    expect(room.querySelector("#br-file-title").textContent).toBe(info.title);
    expect(find("save-difficulty").textContent).toBe("Part-Time");
    expect(find("save-progress").textContent).toMatch(/Earl.*Phase 2/);
    expect(room.querySelector("time").textContent).toContain(
      new Date(info.savedAt).toLocaleDateString(undefined, { year: "numeric" }),
    );
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF" }));
    expect(view.drive).not.toHaveBeenCalled();
    back();
    expect(find("save-panel").hidden).toBe(true);
    expect(document.activeElement).toBe(opener);
    opener.click();
    room.dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(room.open).toBe(true);
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(opener);
    expect(saveCampaign).not.toHaveBeenCalled();
    expect(loadCampaign).not.toHaveBeenCalled();
  });

  it("keeps the panel open after a failed file write and confirms a successful retry", () => {
    saveCampaign.mockImplementationOnce(() => {
      info.fileError = true;
      info.canLoad = false;
      return "file-error";
    }).mockImplementationOnce(() => {
      info.fileError = false;
      info.canLoad = true;
      return "saved";
    });
    const save = find("save-game");
    save.click();
    expect(find("save-note").textContent).toMatch(/failed/i);
    expect(document.activeElement).toBe(save);
    back();
    find("save-open").click();
    expect(find("save-note").textContent).toMatch(/local copy/i);
    expect(find("load-game").disabled).toBe(true);
    save.click();
    expect(saveCampaign).toHaveBeenCalledTimes(2);
    expect(find("save-note").textContent).toContain("Game saved");
    expect(find("load-game").disabled).toBe(false);
    expect(room.open).toBe(true);
    expect(actions.loaded).not.toHaveBeenCalled();
  });

  it("prevents Load from discarding an unsaved finish", () => {
    info.dirty = true;
    info.canLoad = false;
    window.dispatchEvent(new Event("storage"));
    expect(find("save-game").disabled).toBe(false);
    expect(find("load-game").disabled).toBe(true);
    find("load-game").click();
    expect(loadCampaign).not.toHaveBeenCalled();
    expect(actions.loaded).not.toHaveBeenCalled();
  });

  it("requires fresh confirmation to discard progress after Back or a newer save", () => {
    Object.assign(info, { dirty: true, conflict: true, canSave: false });
    window.dispatchEvent(new Event("storage"));
    const load = find("load-game");
    load.click();
    expect(load.textContent).toMatch(/discard/i);
    back();
    find("save-open").click();
    load.click();
    expect(loadCampaign).not.toHaveBeenCalled();
    info.revision++;
    window.dispatchEvent(new Event("storage"));
    expect(load.textContent).not.toMatch(/discard/i);
    load.click();
    expect(loadCampaign).not.toHaveBeenCalled();
    loadCampaign.mockReturnValueOnce(true);
    load.click();
    expect(loadCampaign).toHaveBeenCalledExactlyOnceWith(info.revision);
    expect(actions.loaded).toHaveBeenCalledOnce();
  });

  it("only returns to the loaded campaign on success and never launches an attempt", async () => {
    await vi.waitFor(() => expect(find("drive").disabled).toBe(false));
    loadCampaign.mockReturnValueOnce(false).mockReturnValueOnce(true);
    find("load-game").click();
    expect(actions.loaded).not.toHaveBeenCalled();
    expect(room.open).toBe(true);
    find("load-game").click();
    expect(actions.loaded).toHaveBeenCalledOnce();
    expect(room.open).toBe(false);
    expect(view.dispose).toHaveBeenCalledOnce();
    expect(actions.play).not.toHaveBeenCalled();
    expect(actions.boss).not.toHaveBeenCalled();
  });

  it("keeps focus on a safe action when another window advances or invalidates the save", () => {
    info.canSave = false;
    window.dispatchEvent(new Event("storage"));
    expect(find("save-game").disabled).toBe(true);
    expect(document.activeElement).toBe(find("load-game"));
    info.status = "newer";
    info.canLoad = false;
    window.dispatchEvent(new Event("storage"));
    expect(find("load-game").disabled).toBe(true);
    expect(document.activeElement).toBe(find('action="back"'));
    expect(find("save-note").textContent).toMatch(/update/i);
  });
});

describe("Save notice", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("announces saves without taking focus or letting an old timer hide a new write", async () => {
    vi.useFakeTimers();
    const button = document.body.appendChild(document.createElement("button"));
    button.focus();
    showSaveNotice("saved", false);
    await Promise.resolve();
    const notice = document.getElementById("cr-save-status");
    expect(notice.getAttribute("role")).toBe("status");
    expect(notice.textContent).toContain("Autosaved");
    showSaveNotice("saving", true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toContain("Saving");
    showSaveNotice("saved", true);
    await Promise.resolve();
    expect(notice.textContent).toContain("Game saved");
    expect(document.activeElement).toBe(button);
    await vi.advanceTimersByTimeAsync(3000);
    expect(notice.hidden).toBe(true);
    showSaveNotice("file-error", true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toMatch(/failed/i);
    await vi.runAllTimersAsync();
    expect(notice.hidden).toBe(true);
    expect(document.activeElement).toBe(button);
  });
});
