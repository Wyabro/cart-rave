"use strict";

// The main process selects the service by the sending window. The renderer
// cannot set the sender, delivery flags, build, Steam ID or native connection.
function registerSteamIpc(ipc, resolve) {
  function handle(channel, action) {
    ipc.handle("steam:network-" + channel, (event, ...args) => {
      const service = resolve(event);
      if (!service) throw new Error("Steam network unavailable");
      return action(service, ...args);
    });
  }
  handle("reserve", (service, kind) => service.reserve(kind));
  handle("open", (service, room) => service.open(room));
  handle("leave", service => service.leave());
  handle("send", (service, to, lane, data, epoch, lobbyId) =>
    service.send(to, lane, data, epoch, lobbyId));
}
module.exports = { registerSteamIpc };
