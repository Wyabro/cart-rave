"use strict";

// Electron has no built-in WebHID picker. Only the game window's own Test
// request may select a DualSense exposing the wired rumble output report.
function bindDualSense(win, appOriginPrefix) {
  const { webContents } = win;
  const { session } = webContents;
  function select(event, { frame, deviceList }, callback) {
    event.preventDefault();
    if (!frame || frame !== webContents.mainFrame || !frame.url.startsWith(appOriginPrefix)) {
      return callback();
    }
    const device = deviceList.find(d =>
      d.vendorId === 0x054c && d.productId === 0x0ce6 &&
      d.collections?.some(c => c.usagePage === 1 && c.usage === 5 &&
        c.outputReports?.some(r => r.reportId === 0x02)));
    if (device?.deviceId) callback(device.deviceId);
    else callback();
  }
  session.on("select-hid-device", select);
  win.once("closed", () => session.off("select-hid-device", select));
}

module.exports = { bindDualSense };
