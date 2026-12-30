import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { bindDualSense } from "../electron/dualSense.cjs";

const wired = {
  vendorId: 0x054c, productId: 0x0ce6, deviceId: "wired",
  collections: [{ usagePage: 1, usage: 5, outputReports: [{ reportId: 0x02 }] }],
};

function setup() {
  const mainFrame = { url: "app://cart-clash/index.html?diag=1" };
  const session = new EventEmitter();
  session.setDevicePermissionHandler = vi.fn();
  const win = Object.assign(new EventEmitter(), { webContents: { mainFrame, session } });
  bindDualSense(win, "app://cart-clash/");
  function request(frame, deviceList) {
    const callback = vi.fn();
    const event = { preventDefault: vi.fn() };
    session.emit("select-hid-device", event, { frame, deviceList }, callback);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledOnce();
    return callback.mock.calls[0];
  }
  return { mainFrame, session, win, request };
}

describe("Desktop DualSense WebHID selection", () => {
  it("restricts session grants to the app origin and wired DualSense HID reports", () => {
    const { session, win, mainFrame, request: select } = setup();
    const check = session.setDevicePermissionHandler.mock.calls[0]?.[0];
    expect(check).toBeTypeOf("function");
    const request = { deviceType: "hid", origin: "app://cart-clash", device: wired };
    expect(check(request)).toBe(false);
    select(mainFrame, [wired]);
    expect(check(request)).toBe(true);
    expect(check({ ...request, device: { ...wired, deviceId: "another" } })).toBe(false);
    expect(check({ ...request, origin: "app://cart-clash/" })).toBe(true);
    for (const override of [
      { deviceType: "usb" }, { deviceType: "serial" }, { origin: "https://cart-clash" },
      { origin: "app://cart-clash.invalid" }, { device: null }, { device: { ...wired, productId: 0 } },
      { device: { ...wired, collections: [{ ...wired.collections[0], outputReports: [{ reportId: 0x31 }] }] } },
    ]) expect(check({ ...request, ...override })).toBe(false);
    win.emit("closed");
    expect(session.setDevicePermissionHandler).toHaveBeenLastCalledWith(null);
  });

  it("selects only the wired gamepad and removes the listener on close", () => {
    const { request, mainFrame, win, session } = setup();
    expect(request(mainFrame, [{ ...wired, vendorId: 0, deviceId: "other" }, wired])).toEqual(["wired"]);
    win.emit("closed");
    expect(session.listenerCount("select-hid-device")).toBe(0);
  });

  it("cancels subframes, stale frames and non-app navigation", () => {
    const { request, mainFrame } = setup();
    expect(request(null, [wired])).toEqual([]);
    expect(request({ ...mainFrame }, [wired])).toEqual([]);
    for (const url of ["https://cart-clash/", "app://cart-clash.invalid/", "http://localhost:5173/"]) {
      mainFrame.url = url;
      expect(request(mainFrame, [wired])).toEqual([]);
    }
  });

  it("cancels when the picker has no matching gamepad with report 2", () => {
    const { request, mainFrame } = setup();
    expect(request(mainFrame, [])).toEqual([]);
    expect(request(mainFrame, [
      { ...wired, vendorId: 0 },
      { ...wired, productId: 0 },
      { ...wired, collections: [] },
      { ...wired, collections: [{ ...wired.collections[0], usage: 6 }] },
      { ...wired, collections: [{ ...wired.collections[0], outputReports: [{ reportId: 0x31 }] }] },
    ])).toEqual([]);
  });
});
