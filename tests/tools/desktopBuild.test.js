import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { desktopBuild } from "../../scripts/desktop-build.mjs";
import { runProtocol } from "../../scripts/port-03b-protocol.mjs";
import { MSG, PROTOCOL_VERSION } from "../../shared/protocol.js";

vi.mock("playwright", () => ({
  _electron: { launch() { throw new Error("Unexpected Electron launch"); } },
}));

function candidate(overrides = {}, protocol = PROTOCOL_VERSION) {
  const portableDir = mkdtempSync(join(tmpdir(), "cart-clash-build-"));
  onTestFinished(() => rmSync(portableDir, { recursive: true, force: true }));
  const path = join(portableDir, "candidate.json");
  const executable = "CartClash.exe";
  const identity = { gitSha: "12345678", bundle: "abc-DEF_", electronVersion: "45.7.0" };
  const artifacts = { portableDir, executable: join(portableDir, executable) };
  writeFileSync(path, JSON.stringify({ ...identity, frozenAt: "2026-12-27", artifacts, ...overrides }));
  writeFileSync(join(portableDir, "BUILD_INFO.json"), JSON.stringify({
    ...identity, packagedAt: "2026-12-27", executable, protocol,
  }));
  return path;
}

it("uses the selected build with or without early panel checks and keeps the no-argument default", () => {
  const path = candidate();
  const options = { "early-panels": { type: "boolean" } };
  for (const args of [[path], [path, "--early-panels"], ["--early-panels", path]]) {
    expect(desktopBuild({ args, options, fallback: "unused.json" }).bundle).toBe("abc-DEF_");
  }
  expect(desktopBuild({ args: [], fallback: path }).gitSha).toBe("12345678");
});

it.each(["gitSha", "bundle", "electronVersion", "frozenAt"])("rejects a stale %s before opening the app", key => {
  const path = candidate({ [key]: "other" });
  expect(() => desktopBuild({ args: [path] })).toThrow(/differs from manifest/);
});

it.each(["display", "reports", "update", "focus"])("checks the selected %s manifest before launch", async name => {
  const argv = process.argv;
  process.argv = [process.execPath, name, candidate({ bundle: "stale" })];
  onTestFinished(() => { process.argv = argv; });
  await expect(import(`../../scripts/check-desktop-${name}.mjs`)).rejects.toThrow(/differs from manifest for bundle/);
});

it("rejects another executable even for a matching build record", () => {
  const path = candidate();
  const build = desktopBuild({ args: [path] });
  build.artifacts.executable = "other/CartClash.exe";
  writeFileSync(path, JSON.stringify(build));
  expect(() => desktopBuild({ args: [path] })).toThrow("Unexpected executable");
});

it("keeps unpackaged checks separate from a selected Windows build", () => {
  const options = { source: { type: "boolean" } };
  expect(desktopBuild({ args: ["--source"], options })).toBeNull();
  expect(() => desktopBuild({ args: ["--source", "other.json"], options })).toThrow(/Choose/);
  expect(() => desktopBuild({ args: ["a.json", "b.json"] })).toThrow(/one Windows manifest/);
});

it("rejects stale package identity or protocol before the local Worker preflight", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  onTestFinished(() => vi.unstubAllGlobals());
  const path = candidate({}, PROTOCOL_VERSION - 1);
  const out = join(dirname(path), "output");
  await expect(runProtocol([path, "--out=" + out])).rejects.toThrow(/protocol differs/);
  await expect(runProtocol(["--out", out, candidate({ bundle: "stale" })])).rejects.toThrow(/differs from manifest/);
  expect(request).not.toHaveBeenCalled();
});

function localWorker(reply) {
  const request = vi.fn(async () => ({ status: 200 }));
  class Socket extends EventTarget {
    static CLOSING = 2;
    readyState = 1;
    constructor(url) {
      super();
      expect(new URL(url).origin).toBe("ws://127.0.0.1:8899");
      queueMicrotask(() => this.dispatchEvent(new Event("open")));
    }
    close(code) {
      this.readyState = 3;
      this.dispatchEvent(Object.assign(new Event("close"), { code }));
    }
    emit(type, data) {
      this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ v: PROTOCOL_VERSION, type, ...data }) }));
    }
    send(data) {
      this.emit(MSG.hello, { youConnId: "private-connection" });
      if (JSON.parse(data).v === PROTOCOL_VERSION) return reply(this);
      this.emit(MSG.joinRejected, { reason: "outdated_client", minVersion: PROTOCOL_VERSION, retryRoom: null });
      this.close(4009);
    }
  }
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("WebSocket", Socket);
  onTestFinished(() => vi.unstubAllGlobals());
  return request;
}

it("checks current and outdated joins without storing connection details or session tokens", async () => {
  const request = localWorker(socket => socket.emit(MSG.sessionToken, { sessionToken: "private-session" }));
  const path = candidate();
  const out = join(dirname(path), "protocol");
  const report = await runProtocol(["--out", out, path]);
  expect(request).toHaveBeenCalledWith("http://127.0.0.1:8899/parties/cart-rave-server/preflight",
    expect.objectContaining({ redirect: "error" }));
  expect(report).toMatchObject({ bundle: "abc-DEF_", gitSha: "12345678", passed: true });
  const saved = readFileSync(join(out, "protocol-results.json"), "utf8");
  expect(JSON.parse(saved)).toEqual(report);
  expect(saved).not.toContain("private-");
});

it("requires join acceptance even when the Worker greets the client and closes normally", async () => {
  localWorker(socket => socket.close(1000));
  const path = candidate();
  const report = await runProtocol([path, "--out=" + dirname(path)]);
  expect(report.passed).toBe(false);
  expect(report.checks.at(-1)).toMatchObject({ pass: false, detail: { hello: true, acknowledged: false } });
});

it("closes the native socket and writes a failure if a join times out", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => vi.useRealTimers());
  let pending;
  localWorker(socket => {
    pending = socket;
    vi.advanceTimersByTime(10000);
  });
  const path = candidate();
  const report = await runProtocol([path, "--out=" + dirname(path)]);
  expect(report).toMatchObject({ passed: false, fatal: "current timed out" });
  expect(pending.readyState).toBe(3);
});
