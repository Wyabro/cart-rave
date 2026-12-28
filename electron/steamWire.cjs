"use strict";

const { isUint8Array } = require("node:util").types;
const lanes = ["control", "event", "input", "state"];
// One SteamNetworkingSockets message, little endian. The connection supplies
// the sender. Pin the lobby and membership generation inside the packet so
// a delayed message cannot be relabeled after a rejoin or host change.
const HEADER = 16;
const FORMAT = 1;
const MAX_BYTES = 64 * 1024;

function validPacket(lane, payload) {
  if (!isUint8Array(payload) || !payload.byteLength || payload.byteLength > MAX_BYTES) return false;
  if (lane === "input") return payload.byteLength === 32;
  return lane === "state" || lane === "event" || lane === "control";
}

function pack(lobbyId, protocol, epoch, lane, payload) {
  if (!validPacket(lane, payload)) return null;
  const bytes = new Uint8Array(HEADER + payload.byteLength);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, FORMAT);
  view.setUint8(1, lanes.indexOf(lane));
  view.setUint16(2, protocol, true);
  view.setUint32(4, epoch, true);
  view.setBigUint64(8, BigInt(lobbyId), true);
  bytes.set(payload, HEADER);
  return bytes;
}

function unpack(bytes, lobbyId, protocol, epoch) {
  if (!isUint8Array(bytes) || bytes.length <= HEADER || bytes.length > HEADER + MAX_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[0] !== FORMAT || view.getUint16(2, true) !== protocol ||
      view.getUint32(4, true) !== epoch || view.getBigUint64(8, true) !== BigInt(lobbyId)) return null;
  const lane = lanes[bytes[1]];
  const payload = bytes.subarray(HEADER);
  return validPacket(lane, payload) ? { lane, payload: new Uint8Array(payload) } : null;
}
module.exports = { pack, unpack };
