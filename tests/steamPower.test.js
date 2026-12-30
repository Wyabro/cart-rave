import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bindSteamPower } from "../electron/steamPower.cjs";

function setup(provider) {
  vi.useFakeTimers();
  let seconds = 300;
  const monitor = new EventEmitter();
  const events = [];
  const stop = bindSteamPower(monitor, {
    suspend: () => events.push("sleep"),
    resume: () => events.push("wake"),
  }, { now: () => seconds, provider });
  function tick(elapsed) {
    seconds += elapsed;
    vi.advanceTimersByTime(2000);
  }
  return { monitor, events, stop, tick };
}

afterEach(() => vi.useRealTimers());

describe("Steam session power events", () => {
  it("handles each real sleep once, including consecutive short sleeps", () => {
    const { monitor, events, tick } = setup();
    monitor.emit("suspend");
    monitor.emit("suspend");
    tick(2);
    expect(events).toEqual(["sleep"]);
    monitor.emit("resume");
    monitor.emit("resume");
    monitor.emit("suspend");
    monitor.emit("resume");
    expect(events).toEqual(["sleep", "wake", "sleep", "wake"]);
  });

  it("drops old authority before resuming when suspend was missed", () => {
    const { monitor, events } = setup();
    monitor.emit("resume");
    expect(events).toEqual(["sleep", "wake"]);
  });

  it.each([true, false])("recovers once after a long gap (suspend received: %s)", suspend => {
    const { monitor, events, tick } = setup();
    if (suspend) monitor.emit("suspend");
    tick(60);
    expect(events).toEqual(["sleep", "wake"]);
    monitor.emit("resume");
    tick(2);
    expect(events).toEqual(["sleep", "wake"]);
  });

  it("accepts Steam wake alone, deduplicates the OS event and detaches on shutdown", () => {
    const steam = new EventEmitter();
    const { monitor, events, stop } = setup({
      onResume(fn) {
        steam.on("wake", fn);
        return () => steam.off("wake", fn);
      },
    });
    steam.emit("wake");
    monitor.emit("resume");
    expect(events).toEqual(["sleep", "wake"]);
    stop();
    expect(steam.listenerCount("wake")).toBe(0);
  });

  it("ignores screen events and short stalls, then releases listeners and timer", () => {
    const { monitor, events, tick, stop } = setup();
    monitor.emit("lock-screen");
    monitor.emit("unlock-screen");
    tick(15);
    tick(20);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    monitor.emit("suspend");
    monitor.emit("resume");
    tick(90);
    expect(events).toEqual([]);
  });

  it("does not trigger false wakeups when Modern Standby keeps ticking during suspend (N5)", () => {
    const { monitor, events, tick, stop } = setup();
    monitor.emit("suspend");
    for (let i = 0; i < 20; i++) tick(2);
    expect(events).toEqual(["sleep"]);
    monitor.emit("resume");
    expect(events).toEqual(["sleep", "wake"]);
    stop();
  });
});
