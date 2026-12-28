import { describe, expect, it } from "vitest";
import { MSG } from "../../shared/protocol.js";
import { decodeInputFrame, encodeInputFrame } from "../../src/netcode/inputFrame.js";

const frame = {
  type: MSG.clientInput, seq: 1, tClient: 1234567890.1234567,
  input: { throttle: 1 / 3, steer: -0.95733751234123, nitro: true, hop: false },
};

describe("binary guest input", () => {
  it("preserves both axes, the sample clock, sequence boundaries and independent button flags", () => {
    for (const seq of [1, 0xffffffff]) {
      for (const nitro of [true, false]) {
        for (const hop of [true, false]) {
          const sample = { ...frame, seq, input: { ...frame.input, nitro, hop } };
          const bytes = encodeInputFrame(sample);
          expect(bytes.byteLength).toBe(32);
          expect(decodeInputFrame(bytes)).toStrictEqual(sample);
        }
      }
    }
  });

  it("requests JSON fallback for unsupported samples instead of rounding or wrapping", () => {
    for (const value of [null, {}, { ...frame, type: MSG.spill }, { ...frame, tClient: NaN },
      { ...frame, input: null }, { ...frame, input: { ...frame.input, steer: Infinity } },
      { ...frame, input: { ...frame.input, hop: 1 } }]) {
      expect(encodeInputFrame(value)).toBeNull();
    }
    for (const seq of [-1, 0, 0.1, 0x100000000]) {
      expect(encodeInputFrame({ ...frame, seq })).toBeNull();
    }
  });

  it("rejects malformed lengths, header, sequence and non-finite values", () => {
    for (const length of [0, 31, 33]) expect(decodeInputFrame(new ArrayBuffer(length))).toBeNull();
    for (const corrupt of [
      (v) => v.setUint16(0, 0, true),
      (v) => v.setUint8(2, 2),
      (v) => v.setUint8(3, 4),
      (v) => v.setUint32(4, 0, true),
      (v) => v.setFloat64(8, NaN, true),
      (v) => v.setFloat64(16, Infinity, true),
      (v) => v.setFloat64(24, -Infinity, true),
    ]) {
      const bytes = encodeInputFrame(frame);
      corrupt(new DataView(bytes));
      expect(decodeInputFrame(bytes)).toBeNull();
    }
  });
});
