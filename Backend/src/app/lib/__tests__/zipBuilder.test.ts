import "../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inflateRawSync } from "node:zlib";
import {
  buildZipBuffer,
  computeCrc32,
  deduplicateZipEntryName,
  sanitizeZipEntryName,
} from "../zipBuilder";

interface ParsedZipEntry {
  name: string;
  flags: number;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  data: Buffer;
}

const parseZipLocalEntries = (zipBuf: Buffer): ParsedZipEntry[] => {
  const entries: ParsedZipEntry[] = [];
  let offset = 0;

  while (offset + 4 <= zipBuf.length) {
    const sig = zipBuf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;

    const flags = zipBuf.readUInt16LE(offset + 6);
    const method = zipBuf.readUInt16LE(offset + 8);
    const crc32 = zipBuf.readUInt32LE(offset + 14);
    const compressedSize = zipBuf.readUInt32LE(offset + 18);
    const uncompressedSize = zipBuf.readUInt32LE(offset + 22);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);

    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = zipBuf.subarray(nameStart, nameStart + nameLen).toString("utf8");
    const compressed = zipBuf.subarray(dataStart, dataStart + compressedSize);
    const data = method === 8 ? inflateRawSync(compressed) : compressed;

    entries.push({
      name,
      flags,
      method,
      crc32,
      compressedSize,
      uncompressedSize,
      data,
    });

    offset = dataStart + compressedSize;
  }

  return entries;
};

describe("zipBuilder", () => {
  it("produces a valid ZIP starting with PK\\x03\\x04 and ending with valid EOCD (PK\\x05\\x06)", () => {
    const payload = Buffer.from("%PDF-1.7\nHello TalentGraph PDF!\n", "utf8");
    const zip = buildZipBuffer([{ name: "01_Ada_Lovelace.pdf", data: payload }]);

    // Local file header signature
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    // EOCD signature at tail (22 bytes, zero comment)
    const eocdOffset = zip.length - 22;
    assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
    assert.equal(zip.readUInt16LE(eocdOffset + 8), 1);
    assert.equal(zip.readUInt16LE(eocdOffset + 10), 1);

    const cdOffset = zip.readUInt32LE(eocdOffset + 16);
    assert.equal(zip.readUInt32LE(cdOffset), 0x02014b50);
    // UTF-8 flag bit 0x0800 set in central directory header
    assert.equal(zip.readUInt16LE(cdOffset + 8) & 0x0800, 0x0800);

    const entries = parseZipLocalEntries(zip);
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.name, "01_Ada_Lovelace.pdf");
    assert.equal(entries[0]?.flags & 0x0800, 0x0800);
    assert.equal(entries[0]?.method, 8);
    assert.equal(entries[0]?.crc32, computeCrc32(payload));
    assert.equal(entries[0]?.uncompressedSize, payload.length);
    assert.deepEqual(entries[0]?.data, payload);
  });

  it("handles UTF-8 filenames and round-trips arbitrary binary buffers accurately", () => {
    const utf8Name = "01_José_Álvarez_résumé_日本語.pdf";
    const binary = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x10, 0x20, 0x7f]);
    const zip = buildZipBuffer([
      { name: utf8Name, data: binary },
      { name: "_download_summary.txt", data: "Included: 1\nSkipped: 0\n" },
    ]);

    const entries = parseZipLocalEntries(zip);
    assert.equal(entries.length, 2);
    assert.equal(entries[0]?.name, utf8Name);
    assert.equal(entries[0]?.flags & 0x0800, 0x0800);
    assert.deepEqual(entries[0]?.data, binary);

    assert.equal(entries[1]?.name, "_download_summary.txt");
    assert.equal(entries[1]?.data.toString("utf8"), "Included: 1\nSkipped: 0\n");
  });

  it("strictly sanitizes path traversal, directory separators, and control characters", () => {
    assert.equal(sanitizeZipEntryName("../../etc/passwd"), "passwd");
    assert.equal(sanitizeZipEntryName("..\\secret\\cv.pdf"), "cv.pdf");
    assert.equal(sanitizeZipEntryName("foo/../bar\u0000.pdf"), "bar.pdf");
    assert.equal(sanitizeZipEntryName("../../../", "fallback.pdf"), "fallback.pdf");
    assert.equal(sanitizeZipEntryName("a<b>c:d|e?f*.docx"), "abcdef.docx");
    assert.equal(sanitizeZipEntryName("_download_summary.txt"), "_download_summary.txt");

    const zip = buildZipBuffer([
      { name: "../../etc/passwd", data: "x" },
      { name: "..\\windows\\system32\\evil.pdf", data: "y" },
    ]);
    const entries = parseZipLocalEntries(zip);
    for (const entry of entries) {
      assert.ok(!entry.name.includes("/"));
      assert.ok(!entry.name.includes("\\"));
      assert.ok(!entry.name.includes(".."));
    }
    assert.equal(entries[0]?.name, "passwd");
    assert.equal(entries[1]?.name, "evil.pdf");
  });

  it("deduplicates duplicate filenames case-insensitively", () => {
    const used = new Set<string>();
    assert.equal(deduplicateZipEntryName("01_Name.pdf", used), "01_Name.pdf");
    assert.equal(deduplicateZipEntryName("01_Name.pdf", used), "01_Name_2.pdf");
    assert.equal(deduplicateZipEntryName("01_name.PDF", used), "01_name_3.PDF");

    const zip = buildZipBuffer([
      { name: "01_Name.pdf", data: "first" },
      { name: "01_Name.pdf", data: "second" },
      { name: "01_NAME.pdf", data: "third" },
    ]);
    const entries = parseZipLocalEntries(zip);
    assert.deepEqual(
      entries.map((e) => e.name),
      ["01_Name.pdf", "01_Name_2.pdf", "01_NAME_3.pdf"],
    );
    assert.deepEqual(
      entries.map((e) => e.data.toString("utf8")),
      ["first", "second", "third"],
    );
  });
});
