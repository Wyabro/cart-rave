import { afterEach, expect, it, vi } from "vitest";
import { CartRaveServer } from "../../party/index.ts";

// Keep the room and directory request code real. Only replace the Worker runtime.
vi.mock("partyserver", () => ({
  Server: class {
    name = "quickplayNA00001";
    broadcast = vi.fn();
    getConnections() { return []; }
  },
}));

function setup(failedDeletes = 1) {
  const pending = [];
  const reports = [];
  const fetch = async (_, { body }) => {
    const report = JSON.parse(body);
    reports.push(report);
    return { ok: report.occupied !== 0 || failedDeletes-- <= 0 };
  };
  const room = new CartRaveServer({
    storage: { kv: new Map() },
    waitUntil: task => pending.push(task),
  }, { MATCH_DIRECTORY: { idFromName: region => region, get: () => ({ fetch }) } });
  function connect(id, query = "") {
    const conn = { id, send: vi.fn(), close: vi.fn(), readyState: 1 };
    room.onConnect(conn, { request: new Request("https://room/" + query) });
    return conn;
  }
  return { room, connect, reports, flush: () => Promise.all(pending) };
}

afterEach(() => vi.useRealTimers());

it("ignores a rejected socket's close before any room membership", () => {
  const { room, connect, reports } = setup();
  const rejected = connect("invalid", "?ticket=expired");
  expect(rejected.close).toHaveBeenCalledWith(4004, "Reservation expired");
  room.onClose(rejected, 4004);
  expect(room.broadcast).not.toHaveBeenCalled();
  expect(reports).toEqual([]);
});

it.each([false, true])("retries a failed delete only if the room stays vacant (rejoin %s)", async rejoin => {
  vi.useFakeTimers();
  const { room, connect, reports, flush } = setup();
  const first = connect("first");
  await flush();
  room.onClose(first);
  await flush();
  await vi.advanceTimersByTimeAsync(4999);
  expect(reports.map(r => r.occupied)).toEqual([1, 0]);
  if (rejoin) connect("second");
  await vi.advanceTimersByTimeAsync(1);
  expect(reports.map(r => r.occupied)).toEqual([1, 0, rejoin ? 1 : 0]);
  expect(reports.at(-1).renewal).toBe(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(reports).toHaveLength(3);
});

it("does not keep an empty room alive with endless retries during a directory outage", async () => {
  vi.useFakeTimers();
  const { room, connect, reports, flush } = setup(Infinity);
  const conn = connect("first");
  await flush();
  room.onClose(conn);
  await flush();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(reports.map(r => r.occupied)).toEqual([1, 0, 0]);
});
