import { deflateRawSync } from "node:zlib";

export interface ZipArchiveEntry {
  name: string;
  data: Buffer | string;
}

const ZIP_VERSION = 20; // 2.0 (supports DEFLATE)
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_METHOD_DEFLATE = 8;
const MAX_ZIP_ENTRIES = 0xffff;
const MAX_STEM_LENGTH = 120;

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const UNSAFE_FS_CHARS_RE = /[<>:"|?*]/g;
const EXTENSION_RE = /\.[a-zA-Z0-9]{1,10}$/;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export const computeCrc32 = (data: Buffer): number => {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const toDosDateTime = (date: Date): { dosTime: number; dosDate: number } => {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
};

const splitStemAndExtension = (name: string): { stem: string; ext: string } => {
  const match = name.match(EXTENSION_RE);
  if (!match || match.index === undefined || match.index === 0) {
    return { stem: name, ext: "" };
  }
  return {
    stem: name.slice(0, match.index),
    ext: match[0],
  };
};

/**
 * Strictly sanitizes a single archive entry filename:
 * strips control characters, path traversal segments, directory separators,
 * and Windows/macOS forbidden characters while preserving valid UTF-8 characters
 * and leading underscores (e.g. `_download_summary.txt`).
 */
export const sanitizeZipEntryName = (
  rawName: string,
  fallbackBase = "file",
): string => {
  const withoutControl = (rawName || "").replace(CONTROL_CHARS_RE, "");
  const segments = withoutControl
    .split(/[/\\]+/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..");

  const candidate = segments[segments.length - 1] ?? "";
  let cleaned = candidate
    .replace(/\.\.+/g, "")
    .replace(UNSAFE_FS_CHARS_RE, "")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");

  if (!cleaned) {
    const fallbackClean = (fallbackBase || "file")
      .replace(CONTROL_CHARS_RE, "")
      .replace(/[/\\]+/g, "")
      .replace(/\.\.+/g, "")
      .replace(UNSAFE_FS_CHARS_RE, "")
      .replace(/^[. ]+|[. ]+$/g, "");
    cleaned = fallbackClean || "file";
  }

  const { stem, ext } = splitStemAndExtension(cleaned);
  const clampedStem =
    stem.slice(0, MAX_STEM_LENGTH).replace(/[. ]+$/g, "") || "file";

  return `${clampedStem}${ext}`;
};

/**
 * Deduplicates an archive entry filename case-insensitively against a set of
 * already-used lowercase names, appending `_2`, `_3`, ... before the extension.
 */
export const deduplicateZipEntryName = (
  name: string,
  usedLowerNames: Set<string>,
): string => {
  const initialKey = name.toLowerCase();
  if (!usedLowerNames.has(initialKey)) {
    usedLowerNames.add(initialKey);
    return name;
  }

  const { stem, ext } = splitStemAndExtension(name);
  let counter = 2;
  while (counter < Number.MAX_SAFE_INTEGER) {
    const suffix = `_${counter}`;
    const trimmedStem =
      stem.slice(0, Math.max(1, MAX_STEM_LENGTH - suffix.length)).replace(/[. ]+$/g, "") ||
      "file";
    const candidate = `${trimmedStem}${suffix}${ext}`;
    const key = candidate.toLowerCase();
    if (!usedLowerNames.has(key)) {
      usedLowerNames.add(key);
      return candidate;
    }
    counter += 1;
  }

  throw new Error("Unable to generate a unique ZIP entry filename.");
};

/**
 * Builds a standard deflate-compressed ZIP archive buffer using only Node
 * built-ins (`node:zlib`) with UTF-8 filename flags (`0x0800`).
 */
export const buildZipBuffer = (
  entries: ZipArchiveEntry[],
  options?: { modifiedAt?: Date },
): Buffer => {
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP archive cannot exceed ${MAX_ZIP_ENTRIES} entries.`);
  }

  const { dosTime, dosDate } = toDosDateTime(options?.modifiedAt ?? new Date());
  const usedLowerNames = new Set<string>();
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]!;
    const fallbackName = `file_${index + 1}`;
    const sanitizedName = sanitizeZipEntryName(entry.name, fallbackName);
    const uniqueName = deduplicateZipEntryName(sanitizedName, usedLowerNames);
    const fileNameBuf = Buffer.from(uniqueName, "utf8");

    const uncompressed = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data, "utf8");
    const compressed = deflateRawSync(uncompressed, { level: 6 });
    const crc32 = computeCrc32(uncompressed);

    // Local File Header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    localHeader.writeUInt16LE(ZIP_VERSION, 4);
    localHeader.writeUInt16LE(ZIP_UTF8_FLAG, 6);
    localHeader.writeUInt16LE(ZIP_METHOD_DEFLATE, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc32, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(fileNameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra field length

    localParts.push(localHeader, fileNameBuf, compressed);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // PK\x01\x02
    centralHeader.writeUInt16LE(ZIP_VERSION, 4); // version made by
    centralHeader.writeUInt16LE(ZIP_VERSION, 6); // version needed to extract
    centralHeader.writeUInt16LE(ZIP_UTF8_FLAG, 8);
    centralHeader.writeUInt16LE(ZIP_METHOD_DEFLATE, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc32, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(fileNameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra field length
    centralHeader.writeUInt16LE(0, 32); // file comment length
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal file attributes
    centralHeader.writeUInt32LE(0, 38); // external file attributes
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, fileNameBuf);
    offset += localHeader.length + fileNameBuf.length + compressed.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // PK\x05\x06
  eocd.writeUInt16LE(0, 4); // number of this disk
  eocd.writeUInt16LE(0, 6); // disk where central directory starts
  eocd.writeUInt16LE(entries.length, 8); // total entries on this disk
  eocd.writeUInt16LE(entries.length, 10); // total entries in central directory
  eocd.writeUInt32LE(centralDirBuf.length, 12); // size of central directory
  eocd.writeUInt32LE(offset, 16); // offset of start of central directory
  eocd.writeUInt16LE(0, 20); // ZIP file comment length

  return Buffer.concat([...localParts, centralDirBuf, eocd]);
};
