// @vitest-environment node
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { describe, it, expect, afterEach } from "vitest";
import {
  EXCLUDE_NAMES,
  MAX_FILE_COUNT,
  MAX_ZIP_BYTES,
  listZipEntryNames,
  zipCrazyGames,
} from "../../scripts/zip-crazygames.mjs";

/**
 * Extract all entries from a PKZIP archive in-process to verify local headers,
 * compression methods (STORE / DEFLATE), and byte-identical payloads.
 * @param {Buffer} buf
 * @returns {Map<string, Buffer>}
 */
function extractZipInProcess(buf) {
  /** @type {Map<string, Buffer>} */
  const out = new Map();
  let offset = 0;
  while (offset + 30 <= buf.length && buf.readUInt32LE(offset) === 0x04034b50) {
    const method = buf.readUInt16LE(offset + 8);
    const compressedSize = buf.readUInt32LE(offset + 18);
    const uncompressedSize = buf.readUInt32LE(offset + 22);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
    const dataStart = offset + 30 + nameLen + extraLen;
    const raw = buf.subarray(dataStart, dataStart + compressedSize);
    const payload = method === 8 ? inflateRawSync(raw) : raw;
    expect(payload.length).toBe(uncompressedSize);
    out.set(name, payload);
    offset = dataStart + compressedSize;
  }
  return out;
}

/** @type {string[]} */
const temps = [];

async function makeFixture() {
  const dir = await mkdtemp(join(tmpdir(), "cc-cg-fix-"));
  temps.push(dir);
  await mkdir(join(dir, "assets"), { recursive: true });
  await writeFile(join(dir, "index.html"), "<!doctype html><title>Cart Clash</title>\n", "utf8");
  await writeFile(join(dir, "assets", "index-test.js"), "export {}\n", "utf8");
  await writeFile(join(dir, ".chunk-manifest.json"), "{\"chunks\":{}}\n", "utf8");
  await writeFile(join(dir, "robots.txt"), "User-agent: *\n", "utf8");
  await writeFile(join(dir, "sitemap.xml"), "<urlset></urlset>\n", "utf8");
  await writeFile(join(dir, "site.webmanifest"), "{\"start_url\":\"/\"}\n", "utf8");
  return dir;
}

afterEach(async () => {
  while (temps.length) {
    const p = temps.pop();
    if (p) await rm(p, { recursive: true, force: true });
  }
});

describe("CG-ZIP-1 — CrazyGames zip", () => {
  it("pins vite base to relative ./", () => {
    const src = readFileSync(new URL("../../vite.config.js", import.meta.url), "utf8");
    expect(src).toMatch(/base:\s*["']\.\/["']/);
  });

  it("zips index.html at archive root and drops excluded files", async () => {
    const srcDir = await makeFixture();
    const outPath = join(srcDir, "out.zip");
    const result = await zipCrazyGames({ srcDir, outPath });

    expect(existsSync(outPath)).toBe(true);
    expect(result.bytes).toBeGreaterThan(0);
    expect(result.bytes).toBeLessThanOrEqual(MAX_ZIP_BYTES);
    expect(result.fileCount).toBeGreaterThan(0);
    expect(result.fileCount).toBeLessThanOrEqual(MAX_FILE_COUNT);
    expect(result.files).toContain("index.html");
    expect(result.files).toContain("assets/index-test.js");
    for (const name of EXCLUDE_NAMES) {
      expect(result.files).not.toContain(name);
    }

    const zipBytes = readFileSync(outPath);
    const entries = listZipEntryNames(outPath);
    expect(zipBytes.subarray(0, 4)).toEqual(Buffer.from("PK\x03\x04"));
    expect(entries.some((e) => e === "index.html" || e === "./index.html")).toBe(true);
    expect(entries.some((e) => e === "assets/index-test.js" || e === "./assets/index-test.js")).toBe(true);
    expect(entries.some((e) => /(^|\/)dist\/index\.html$/.test(e))).toBe(false);
    for (const name of EXCLUDE_NAMES) {
      expect(entries.some((e) => e === name || e.endsWith(`/${name}`))).toBe(false);
    }
    expect(entries.some((e) => /crazygames|crazysdk/i.test(e))).toBe(false);

    const extracted = extractZipInProcess(zipBytes);
    expect(extracted.get("index.html")?.toString("utf8")).toBe("<!doctype html><title>Cart Clash</title>\n");
    expect(extracted.get("assets/index-test.js")?.toString("utf8")).toBe("export {}\n");
  });

  it("round-trips compressible, empty, and UTF-8 entries cleanly", async () => {
    const srcDir = await makeFixture();
    const bigPayload = "cart-clash-mesh-data;".repeat(200);
    await writeFile(join(srcDir, "assets", "big-bundle.js"), bigPayload, "utf8");
    await writeFile(join(srcDir, "assets", "empty.txt"), "", "utf8");
    await writeFile(join(srcDir, "assets", "café.txt"), "neon\n", "utf8");

    const outPath = join(srcDir, "out.zip");
    const result = await zipCrazyGames({ srcDir, outPath });
    expect(result.bytes).toBeLessThan(bigPayload.length); // DEFLATE actually compressed it

    const entries = listZipEntryNames(outPath);
    expect(entries).toContain("assets/big-bundle.js");
    expect(entries).toContain("assets/empty.txt");
    expect(entries).toContain("assets/café.txt");

    const extracted = extractZipInProcess(readFileSync(outPath));
    expect(extracted.get("assets/big-bundle.js")?.toString("utf8")).toBe(bigPayload);
    expect(extracted.get("assets/empty.txt")?.length).toBe(0);
    expect(extracted.get("assets/café.txt")?.toString("utf8")).toBe("neon\n");
  });

  it("refuses a CrazyGames SDK filename in the tree", async () => {
    const srcDir = await makeFixture();
    await writeFile(join(srcDir, "crazygames-sdk.js"), "window.CrazyGames = {}\n", "utf8");
    const outPath = join(srcDir, "out.zip");
    await expect(zipCrazyGames({ srcDir, outPath })).rejects.toThrow(/CrazyGames SDK/i);
  });
});
