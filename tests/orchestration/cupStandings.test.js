// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { createMenuPlayEntry } from "../../src/orchestration/menuPlayEntry.js";
import { startMenuAttract } from "../../src/ui/menuAttract.js";
import { renderCupScreen } from "../../src/ui/cupScreen.js";
import { showBreakRoom } from "../../src/ui/breakRoomScreen.js";
import { raiseSaveNotice } from "../../src/ui/saveNotice.js";

vi.mock("../../src/ui/menuAttract.js", () => ({ startMenuAttract: vi.fn(), stopMenuAttract: vi.fn() }));
vi.mock("../../src/ui/cupScreen.js", () => ({ renderCupScreen: vi.fn() }));
vi.mock("../../src/ui/breakRoomScreen.js", () => ({ showBreakRoom: vi.fn() }));
vi.mock("../../src/ui/saveNotice.js", () => ({ raiseSaveNotice: vi.fn(), showSaveNotice: vi.fn() }));
vi.mock("../../src/orchestration/cupDirection.js", () => ({ cupSceneActive: () => false, showCupScene: vi.fn() }));
vi.mock("../../src/modes/ruleset.js", async importOriginal => ({ ...await importOriginal(), canPlayCheckout: () => true }));
vi.mock("../../src/progression/shiftCups.js", () => ({ leaveCupMatch() {}, getCupScreenModel: () => ({}) }));

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function standings() {
  const dialog = document.createElement("dialog");
  dialog.id = "cr-cup-screen";
  document.body.append(dialog);
  const show = vi.spyOn(dialog, "showModal");
  const noop = () => {};
  createMenuPlayEntry({
    getMenuVisible: () => true, setMenuVisible: noop, setJoinedViaTypedCode: noop,
    getLabelRenderer: () => null, removePodiumSkipListeners: noop, refreshMenuStats: noop,
  }).initMenu();
  vi.mocked(startMenuAttract).mockClear();
  dialog.dispatchEvent(new CustomEvent("cup-standings", { detail: { chapter: 1, outcome: "loss" } }));
  return { dialog, show };
}

it("raises a visible save notice above the standings and resumes the title on ordinary close", async () => {
  const { dialog, show } = standings();
  await vi.waitFor(() => expect(dialog.open).toBe(true));
  expect(raiseSaveNotice).toHaveBeenCalledAfter(show);
  vi.mocked(startMenuAttract).mockClear();
  dialog.close();
  await vi.waitFor(() => expect(startMenuAttract).toHaveBeenCalledOnce());
});

it("keeps attract paused from the outcome through Back, even when close fires before the room mounts", async () => {
  const { dialog } = standings();
  await vi.waitFor(() => expect(dialog.open).toBe(true));
  expect(startMenuAttract).not.toHaveBeenCalled();
  vi.mocked(renderCupScreen).mock.lastCall[2].back();
  await vi.waitFor(() => expect(showBreakRoom).toHaveBeenCalledWith(expect.anything(), "schedule", expect.anything(), ""));
  expect(startMenuAttract).not.toHaveBeenCalled();
});
