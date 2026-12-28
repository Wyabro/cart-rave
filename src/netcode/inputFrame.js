import { MSG } from "../../shared/protocol.js";

// Only the host creates the channel. Its protocol advertises which input
// format it can receive. No handshake packet or change to host snapshots.
export const INPUT_PROTOCOL = "cc-input-1";
const MAGIC = 0x4943; // "CI" on the wire, little-endian
const VERSION = 1;
const BYTES = 32;
const NITRO = 1, HOP = 2;

/**
 * Float64 preserves the sampled axes and the prediction clock exactly.
 * Use JSON if the sender cannot represent the entire sample, including seq.
 * @param {any} data
 * @returns {ArrayBuffer | null}
 */
export function encodeInputFrame(data) {
  if (data?.type !== MSG.clientInput || !Number.isInteger(data.seq) ||
      data.seq < 1 || data.seq > 0xffffffff || !Number.isFinite(data.tClient)) return null;
  const input = data.input;
  if (!Number.isFinite(input?.throttle) || !Number.isFinite(input?.steer) ||
      typeof input.nitro !== "boolean" || typeof input.hop !== "boolean") return null;
  const bytes = new ArrayBuffer(BYTES);
  const view = new DataView(bytes);
  view.setUint16(0, MAGIC, true);
  view.setUint8(2, VERSION);
  view.setUint8(3, (input.nitro ? NITRO : 0) | (input.hop ? HOP : 0));
  view.setUint32(4, data.seq, true);
  view.setFloat64(8, data.tClient, true);
  view.setFloat64(16, input.throttle, true);
  view.setFloat64(24, input.steer, true);
  return bytes;
}

/** @param {ArrayBuffer} bytes */
export function decodeInputFrame(bytes) {
  if (bytes.byteLength !== BYTES) return null;
  const view = new DataView(bytes);
  if (view.getUint16(0, true) !== MAGIC || view.getUint8(2) !== VERSION) return null;
  const flags = view.getUint8(3);
  if (flags & ~(NITRO | HOP)) return null;
  const seq = view.getUint32(4, true);
  const tClient = view.getFloat64(8, true);
  const throttle = view.getFloat64(16, true);
  const steer = view.getFloat64(24, true);
  if (!seq || !Number.isFinite(tClient) || !Number.isFinite(throttle) || !Number.isFinite(steer)) return null;
  return {
    type: MSG.clientInput, seq, tClient,
    input: { throttle, steer, nitro: Boolean(flags & NITRO), hop: Boolean(flags & HOP) },
  };
}
