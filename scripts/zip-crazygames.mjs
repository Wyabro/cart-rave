#!/usr/bin/env node
/**
 * scripts/zip-crazygames.mjs — CrazyGames Basic Launch zip of dist/.
 *
 * `npm run zip:cg` runs `npm run build` first. This file only zips.
 * Output: tmp/cart-clash-crazygames.zip with index.html at the zip root.
 *
 * Caps (no SDK): zip ≤ 50 MB, ≤ 1500 files.
 * Excludes tooling / SEO / PWA files that still use root-absolute paths.
 */

import {
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as zlib from "node:zlib";

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(__dirname, "..");
export const DIST = join(ROOT, "dist");
export const ZIP_OUT = join(ROOT, "tmp", "cart-clash-crazygames.zip");

export const MAX_ZIP_BYTES = 50 * 1024 * 1024;
export const MAX_FILE_COUNT = 1500;

export const EXCLUDE_NAMES = Object.freeze([
  ".chunk-manifest.json",
  "robots.txt",
  "sitemap.xml",
  "site.webmanifest",
]);

const EXCLUDE_SET = new Set(EXCLUDE_NAMES);
const SDK_NAME_RE = /crazygames|crazysdk/i;

const ZIP_LOCAL_HEADER_SIG = 0x04034b50;
const ZIP_CENTRAL_HEADER_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;
const ZIP_VERSION_MADE_BY = (3 << 8) | 20; // Unix + PKZIP 2.0
const ZIP_VERSION_NEEDED = 20; // PKZIP 2.0 (DEFLATE / STORE)
const ZIP_FLAG_UTF8 = 0x0800;
const ZIP_METHOD_STORE = 0;
const ZIP_METHOD_DEFLATE = 8;
const ZIP_UNIX_FILE_ATTR = (0o100644 << 16) >>> 0;

/** @type {Uint32Array | null} */
let crcTable = null;

/**
 * Standard IEEE 802.3 CRC-32 (unsigned 32-bit).
 * Uses Node's native zlib.crc32 when present, with a pure-JS table fallback.
 * @param {Buffer} buf
 * @returns {number}
 */
function crc32(buf) {
  if (typeof zlib.crc32 === "function") {
    return zlib.crc32(buf) >>> 0;
  }
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      crcTable[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Convert a Date into MS-DOS time/date fields per PKZIP APPNOTE.
 * @param {Date} date
 * @returns {{ time: number, date: number }}
 */
function toDosDateTime(date) {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const dosTime =
    ((date.getHours() & 0x1f) << 11)
    | ((date.getMinutes() & 0x3f) << 5)
    | ((date.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9)
    | (((date.getMonth() + 1) & 0x0f) << 5)
    | (date.getDate() & 0x1f);
  return { time: dosTime, date: dosDate };
}

/**
 * Write an array of Buffers sequentially to an open file descriptor.
 * @param {number} fd
 * @param {Buffer[]} chunks
 */
function writeAllChunks(fd, chunks) {
  for (const chunk of chunks) {
    let written = 0;
    while (written < chunk.length) {
      written += writeSync(fd, chunk, written, chunk.length - written);
    }
  }
}

export function countFiles(dir) {
  let n = 0;
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) n += countFiles(p);
    else if (ent.isFile()) n += 1;
  }
  return n;
}

/**
 * @param {string} dir
 * @param {string} [prefix]
 * @param {ReadonlySet<string>} [excludeNames]
 * @param {string} [excludeAbsPath]
 * @returns {string[]}
 */
export function listRelativeFiles(dir, prefix = "", excludeNames, excludeAbsPath) {
  /** @type {string[]} */
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (excludeNames && excludeNames.has(ent.name)) continue;
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    const p = join(dir, ent.name);
    if (excludeAbsPath && resolve(p) === excludeAbsPath) continue;
    if (ent.isDirectory()) out.push(...listRelativeFiles(p, rel, excludeNames, excludeAbsPath));
    else if (ent.isFile()) out.push(rel.replace(/\\/g, "/"));
  }
  return out;
}

/**
 * @param {string} srcDir
 * @param {string} destDir
 */
export function stageDist(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true });
  const srcResolved = resolve(srcDir);
  cpSync(srcDir, destDir, {
    recursive: true,
    filter: (src) => {
      if (resolve(src) === srcResolved) return true;
      return !EXCLUDE_SET.has(basename(src));
    },
  });
}

/**
 * Write a standard PKZIP 2.0 archive directly in-process (DEFLATE/STORE + CRC32 +
 * local headers + central directory + EOCD) without spawning external tools.
 * @param {string} stagedDir
 * @param {string} zipPath
 * @param {string[]} [files]
 */
export function zipStaged(stagedDir, zipPath, files) {
  mkdirSync(dirname(zipPath), { recursive: true });
  if (existsSync(zipPath)) rmSync(zipPath, { force: true });

  const relFiles = (files ? [...files] : listRelativeFiles(stagedDir))
    .map((f) => f.replace(/\\/g, "/"))
    .sort();

  if (relFiles.length > 0xffff) {
    throw new Error(`zip entry count ${relFiles.length} exceeds 65535`);
  }

  /** @type {Buffer[]} */
  const bodyChunks = [];
  /** @type {Buffer[]} */
  const centralChunks = [];
  let offset = 0;

  for (const rel of relFiles) {
    const fullPath = join(stagedDir, rel);
    const data = readFileSync(fullPath);
    const stat = statSync(fullPath);
    const { time: dosTime, date: dosDate } = toDosDateTime(stat.mtime);
    const nameBuf = Buffer.from(rel, "utf8");
    const flags = /^[\x00-\x7f]*$/.test(rel) ? 0 : ZIP_FLAG_UTF8;
    const crc = crc32(data);

    let method = ZIP_METHOD_STORE;
    let payload = data;
    if (data.length > 0) {
      const deflated = zlib.deflateRawSync(data);
      if (deflated.length < data.length) {
        method = ZIP_METHOD_DEFLATE;
        payload = deflated;
      }
    }

    if (offset > 0xffffffff || data.length > 0xffffffff || payload.length > 0xffffffff) {
      throw new Error(`zip exceeds 32-bit PKZIP limit at ${rel}`);
    }

    const localHeader = Buffer.allocUnsafe(30 + nameBuf.length);
    localHeader.writeUInt32LE(ZIP_LOCAL_HEADER_SIG, 0);
    localHeader.writeUInt16LE(ZIP_VERSION_NEEDED, 4);
    localHeader.writeUInt16LE(flags, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    const centralHeader = Buffer.allocUnsafe(46 + nameBuf.length);
    centralHeader.writeUInt32LE(ZIP_CENTRAL_HEADER_SIG, 0);
    centralHeader.writeUInt16LE(ZIP_VERSION_MADE_BY, 4);
    centralHeader.writeUInt16LE(ZIP_VERSION_NEEDED, 6);
    centralHeader.writeUInt16LE(flags, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(ZIP_UNIX_FILE_ATTR, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    bodyChunks.push(localHeader);
    if (payload.length > 0) bodyChunks.push(payload);
    centralChunks.push(centralHeader);
    offset += localHeader.length + payload.length;
  }

  let centralSize = 0;
  for (const chunk of centralChunks) centralSize += chunk.length;
  if (offset > 0xffffffff || centralSize > 0xffffffff) {
    throw new Error("zip central directory exceeds 32-bit PKZIP limit");
  }

  const eocd = Buffer.allocUnsafe(22);
  eocd.writeUInt32LE(ZIP_EOCD_SIG, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(relFiles.length, 8);
  eocd.writeUInt16LE(relFiles.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const fd = openSync(zipPath, "w");
  try {
    writeAllChunks(fd, bodyChunks);
    writeAllChunks(fd, centralChunks);
    writeAllChunks(fd, [eocd]);
  } finally {
    closeSync(fd);
  }
}

/**
 * Parse the PKZIP End of Central Directory & Central Directory directly in-process.
 * @param {string} zipPath
 * @returns {string[]}
 */
export function listZipEntryNames(zipPath) {
  const buf = readFileSync(zipPath);
  if (buf.length < 22) {
    throw new Error(`Invalid ZIP archive (too small): ${zipPath}`);
  }

  const minPos = Math.max(0, buf.length - 22 - 0xffff);
  let eocdPos = -1;
  for (let pos = buf.length - 22; pos >= minPos; pos--) {
    if (buf.readUInt32LE(pos) === ZIP_EOCD_SIG) {
      const commentLen = buf.readUInt16LE(pos + 20);
      if (pos + 22 + commentLen === buf.length) {
        eocdPos = pos;
        break;
      }
    }
  }
  if (eocdPos < 0) {
    throw new Error(`Invalid ZIP archive (missing EOCD): ${zipPath}`);
  }

  const entryCount = buf.readUInt16LE(eocdPos + 10);
  const centralSize = buf.readUInt32LE(eocdPos + 12);
  const centralOffset = buf.readUInt32LE(eocdPos + 16);
  const centralEnd = centralOffset + centralSize;
  if (centralEnd > eocdPos) {
    throw new Error(`Invalid ZIP archive (corrupt central directory bounds): ${zipPath}`);
  }

  /** @type {string[]} */
  const entries = [];
  let cursor = centralOffset;
  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > centralEnd || buf.readUInt32LE(cursor) !== ZIP_CENTRAL_HEADER_SIG) {
      throw new Error(`Invalid ZIP archive (bad central directory header at ${cursor}): ${zipPath}`);
    }
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd + extraLen + commentLen > centralEnd) {
      throw new Error(`Invalid ZIP archive (truncated central directory entry): ${zipPath}`);
    }
    entries.push(buf.subarray(nameStart, nameEnd).toString("utf8").replace(/\\/g, "/"));
    cursor = nameEnd + extraLen + commentLen;
  }
  return entries;
}

function assertNoSdk(relativeFiles) {
  const hit = relativeFiles.find((f) => SDK_NAME_RE.test(f));
  if (hit) {
    throw new Error(`CrazyGames SDK file in zip staging: ${hit}`);
  }
}

/**
 * @param {{ srcDir?: string, outPath?: string }} [opts]
 * @returns {Promise<{ outPath: string, bytes: number, fileCount: number, files: string[] }>}
 */
export async function zipCrazyGames(opts = {}) {
  const srcDir = opts.srcDir || DIST;
  const outPath = opts.outPath || ZIP_OUT;
  const indexPath = join(srcDir, "index.html");
  if (!existsSync(indexPath)) {
    throw new Error(`${indexPath} missing — run npm run build first.`);
  }

  const files = listRelativeFiles(srcDir, "", EXCLUDE_SET, resolve(outPath));
  if (!files.includes("index.html")) {
    throw new Error("staged zip is missing index.html at root");
  }
  assertNoSdk(files);
  const fileCount = files.length;
  if (fileCount > MAX_FILE_COUNT) {
    throw new Error(`file count ${fileCount} exceeds ${MAX_FILE_COUNT}`);
  }

  zipStaged(srcDir, outPath, files);
  const bytes = statSync(outPath).size;
  if (bytes > MAX_ZIP_BYTES) {
    throw new Error(`zip ${bytes} bytes exceeds ${MAX_ZIP_BYTES} (50 MB)`);
  }

  const entries = listZipEntryNames(outPath);
  const hasRootIndex = entries.some(
    (e) => e === "index.html" || e === "./index.html",
  );
  if (!hasRootIndex) {
    throw new Error("zip is missing index.html at archive root");
  }
  if (entries.some((e) => /(^|\/)dist\/index\.html$/.test(e))) {
    throw new Error("zip nested dist/ instead of placing index.html at the root");
  }
  for (const name of EXCLUDE_NAMES) {
    if (entries.some((e) => e === name || e.endsWith(`/${name}`))) {
      throw new Error(`zip still contains excluded ${name}`);
    }
  }

  return { outPath, bytes, fileCount, files };
}

function isCli() {
  const entry = process.argv[1];
  if (!entry) return false;
  return pathToFileURL(resolve(entry)).href === import.meta.url;
}

if (isCli()) {
  zipCrazyGames()
    .then(({ outPath, bytes, fileCount }) => {
      const mb = (bytes / (1024 * 1024)).toFixed(2);
      console.log(`[zip:cg] ${outPath}`);
      console.log(`[zip:cg] ${bytes} bytes (${mb} MB) · ${fileCount} files`);
    })
    .catch((err) => {
      console.error("[zip:cg]", err?.message || err);
      process.exit(1);
    });
}
