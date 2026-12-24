import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractFilenameFromDisposition,
  formatCvMissingFields,
  formatQuotaResetDate,
  isValidHttpUrl,
  normalizeOptionalHttpUrl,
} from "../cvBuilder.ts";

describe("isValidHttpUrl", () => {
  it("accepts valid http and https URLs", () => {
    assert.equal(isValidHttpUrl("https://github.com/octocat"), true);
    assert.equal(isValidHttpUrl("http://localhost:3000/demo"), true);
    assert.equal(isValidHttpUrl("  https://example.com/cv?ref=1  "), true);
  });

  it("rejects unsafe protocols, control characters, and malformed values", () => {
    assert.equal(isValidHttpUrl("javascript:alert(1)"), false);
    assert.equal(isValidHttpUrl("data:text/html,<script>alert(1)</script>"), false);
    assert.equal(isValidHttpUrl("ftp://example.com/file.pdf"), false);
    assert.equal(isValidHttpUrl("https://example.com/\npath"), false);
    assert.equal(isValidHttpUrl("https://example.com/\tbad"), false);
    assert.equal(isValidHttpUrl("example.com"), false);
    assert.equal(isValidHttpUrl("https://"), false);
    assert.equal(isValidHttpUrl(""), false);
    assert.equal(isValidHttpUrl("   "), false);
    assert.equal(isValidHttpUrl(null), false);
    assert.equal(isValidHttpUrl(undefined), false);
  });
});

describe("normalizeOptionalHttpUrl", () => {
  it("returns undefined for empty or nullish values", () => {
    assert.equal(normalizeOptionalHttpUrl(undefined), undefined);
    assert.equal(normalizeOptionalHttpUrl(null), undefined);
    assert.equal(normalizeOptionalHttpUrl(""), undefined);
    assert.equal(normalizeOptionalHttpUrl("   "), undefined);
  });

  it("preserves valid http and https URLs after trimming", () => {
    assert.equal(
      normalizeOptionalHttpUrl("  https://github.com/user/repo  "),
      "https://github.com/user/repo",
    );
    assert.equal(
      normalizeOptionalHttpUrl("http://localhost:8080/app"),
      "http://localhost:8080/app",
    );
  });

  it("prepends https:// for domain-like and localhost values", () => {
    assert.equal(
      normalizeOptionalHttpUrl("example.com"),
      "https://example.com",
    );
    assert.equal(
      normalizeOptionalHttpUrl("github.com/octocat/hello-world"),
      "https://github.com/octocat/hello-world",
    );
    assert.equal(
      normalizeOptionalHttpUrl("sub.domain.co.uk:8080/path?a=1"),
      "https://sub.domain.co.uk:8080/path?a=1",
    );
    assert.equal(
      normalizeOptionalHttpUrl("localhost:3000/demo"),
      "https://localhost:3000/demo",
    );
  });

  it("rejects non-http schemes, relative paths, bare words, and control characters", () => {
    assert.equal(normalizeOptionalHttpUrl("javascript:alert(1)"), undefined);
    assert.equal(normalizeOptionalHttpUrl("data:text/plain,hi"), undefined);
    assert.equal(normalizeOptionalHttpUrl("ftp://example.com"), undefined);
    assert.equal(normalizeOptionalHttpUrl("mailto:user@example.com"), undefined);
    assert.equal(normalizeOptionalHttpUrl("/relative/path"), undefined);
    assert.equal(normalizeOptionalHttpUrl("//evil.com/path"), undefined);
    assert.equal(normalizeOptionalHttpUrl("notadomain"), undefined);
    assert.equal(normalizeOptionalHttpUrl("https://example.com/with space"), undefined);
    assert.equal(normalizeOptionalHttpUrl("example.com/\nfoo"), undefined);
  });
});

describe("extractFilenameFromDisposition", () => {
  it("extracts quoted and unquoted filename parameters", () => {
    assert.equal(
      extractFilenameFromDisposition(
        'attachment; filename="jane-doe-cv.pdf"',
        "fallback.pdf",
      ),
      "jane-doe-cv.pdf",
    );
    assert.equal(
      extractFilenameFromDisposition(
        "attachment; filename=resume-2026.docx",
        "fallback.docx",
      ),
      "resume-2026.docx",
    );
  });

  it("prefers RFC 5987 filename* over filename and decodes UTF-8", () => {
    assert.equal(
      extractFilenameFromDisposition(
        `attachment; filename="plain.pdf"; filename*=UTF-8''John%20Doe%20CV.pdf`,
        "fallback.pdf",
      ),
      "John Doe CV.pdf",
    );
  });

  it("handles malformed percent-encoding without throwing", () => {
    assert.equal(
      extractFilenameFromDisposition(
        "attachment; filename*=UTF-8''bad%E0%A4%A.pdf",
        "fallback.pdf",
      ),
      "bad%E0%A4%A.pdf",
    );
  });

  it("sanitizes path traversal attempts and control characters", () => {
    assert.equal(
      extractFilenameFromDisposition(
        'attachment; filename="../../etc/passwd"',
        "fallback.pdf",
      ),
      "passwd",
    );
    assert.equal(
      extractFilenameFromDisposition(
        'attachment; filename="..\\..\\cv.pdf"',
        "fallback.pdf",
      ),
      "cv.pdf",
    );
    assert.equal(
      extractFilenameFromDisposition(
        'attachment; filename="../../"',
        "fallback.pdf",
      ),
      "fallback.pdf",
    );
    assert.equal(
      extractFilenameFromDisposition(
        'attachment; filename="my\r\nfile:name?.pdf"',
        "fallback.pdf",
      ),
      "myfilename.pdf",
    );
  });

  it("falls back when header is missing or has no filename", () => {
    assert.equal(extractFilenameFromDisposition(null, "fallback.pdf"), "fallback.pdf");
    assert.equal(extractFilenameFromDisposition(undefined, "fallback.pdf"), "fallback.pdf");
    assert.equal(extractFilenameFromDisposition("", "fallback.pdf"), "fallback.pdf");
    assert.equal(extractFilenameFromDisposition("inline", "fallback.pdf"), "fallback.pdf");
  });
});

describe("formatCvMissingFields", () => {
  it("maps known missing fields to readable labels and preserves order", () => {
    assert.deepEqual(
      formatCvMissingFields(["name", "email", "headline", "education"]),
      [
        "Full name",
        "Account email",
        "Professional headline",
        "Academic background (at least one entry)",
      ],
    );
  });

  it("deduplicates entries and ignores empty lists", () => {
    assert.deepEqual(
      formatCvMissingFields(["headline", "name", "headline", "name"]),
      ["Professional headline", "Full name"],
    );
    assert.deepEqual(formatCvMissingFields([]), []);
  });
});

describe("formatQuotaResetDate", () => {
  it("formats valid ISO dates cleanly in UTC", () => {
    assert.equal(
      formatQuotaResetDate("2027-01-01T00:00:00.000Z"),
      "Jan 1, 2027",
    );
    assert.equal(
      formatQuotaResetDate("2026-03-15T18:00:00.000Z"),
      "Mar 15, 2026",
    );
  });

  it("returns empty string for invalid, empty, or nullish values", () => {
    assert.equal(formatQuotaResetDate(undefined), "");
    assert.equal(formatQuotaResetDate(null), "");
    assert.equal(formatQuotaResetDate(""), "");
    assert.equal(formatQuotaResetDate("   "), "");
    assert.equal(formatQuotaResetDate("not-a-date"), "");
  });
});
