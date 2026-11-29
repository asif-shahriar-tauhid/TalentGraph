import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasValidSignature } from "../fileSignature";

const buf = (...b: number[]) => Buffer.from(b);
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("hasValidSignature (magic bytes)", () => {
  it("accepts real files", () => {
    assert.equal(hasValidSignature(Buffer.from("%PDF-1.7 ..."), "application/pdf"), true);
    assert.equal(hasValidSignature(buf(0x50, 0x4b, 0x03, 0x04, 0), DOCX), true);
    assert.equal(hasValidSignature(buf(0xff, 0xd8, 0xff, 0xe0), "image/jpeg"), true);
    assert.equal(hasValidSignature(buf(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), "image/png"), true);
    assert.equal(
      hasValidSignature(Buffer.concat([Buffer.from("RIFF"), buf(1, 2, 3, 4), Buffer.from("WEBP")]), "image/webp"),
      true,
    );
  });

  it("rejects content that does not match the declared type", () => {
    assert.equal(hasValidSignature(Buffer.from("<html><script>alert(1)</script>"), "image/png"), false);
    assert.equal(hasValidSignature(Buffer.from("<svg xmlns='...'/>"), "image/jpeg"), false);
    assert.equal(hasValidSignature(Buffer.from("MZ executable"), "application/pdf"), false);
    assert.equal(hasValidSignature(Buffer.alloc(0), "application/pdf"), false);
    assert.equal(hasValidSignature(Buffer.from("%PDF-"), "text/html"), false);
  });
});
