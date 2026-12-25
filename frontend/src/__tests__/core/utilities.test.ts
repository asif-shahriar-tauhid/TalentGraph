import { afterEach, describe, expect, it, vi } from "vitest";
import {
  extractChatRouteContext,
  getInitialQuickPromptGroups,
  getInitialQuickPrompts,
  isSafeChatHref,
  isValidUuid,
  shouldHideChatbot,
} from "@/lib/chatContext";
import { downloadCsv, escapeCsvCell } from "@/lib/csv";
import {
  extractFilenameFromDisposition,
  formatCvMissingFields,
  formatQuotaResetDate,
  isValidHttpUrl,
  normalizeOptionalHttpUrl,
} from "@/lib/cvBuilder";
import {
  computeDaysRemaining,
  formatRelativeTime,
} from "@/lib/recruiterDashboard";
import { normalizeHttpUrl } from "@/lib/url";
import { cn } from "@/lib/utils";

const SAMPLE_UUID_A = "550e8400-e29b-41d4-a716-446655440000";
const SAMPLE_UUID_B = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

describe("core utilities", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("csv.ts", () => {
    it("escapes quotes and neutralizes spreadsheet formula injection prefixes", () => {
      expect(escapeCsvCell("plain text")).toBe('"plain text"');
      expect(escapeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
      expect(escapeCsvCell("=SUM(A1:A2)")).toBe('"\'=SUM(A1:A2)"');
      expect(escapeCsvCell("+1+1")).toBe('"\'+1+1"');
      expect(escapeCsvCell("-10")).toBe('"\'-10"');
      expect(escapeCsvCell("@cmd")).toBe('"\'@cmd"');
      expect(escapeCsvCell("\tcmd")).toBe('"\'\tcmd"');
    });

    it("triggers a UTF-8 BOM CSV download and revokes the object URL", () => {
      vi.useFakeTimers();
      const createObjectUrl = vi
        .spyOn(URL, "createObjectURL")
        .mockReturnValue("blob:mock-url");
      const revokeObjectUrl = vi
        .spyOn(URL, "revokeObjectURL")
        .mockImplementation(() => {});
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {});

      downloadCsv("report.csv", [
        ["Name", "Formula"],
        ["Alice", "=1+1"],
      ]);

      expect(createObjectUrl).toHaveBeenCalledTimes(1);
      const blob = createObjectUrl.mock.calls[0]?.[0];
      expect(blob).toBeInstanceOf(Blob);
      expect(clickSpy).toHaveBeenCalledTimes(1);

      vi.runAllTimers();
      expect(revokeObjectUrl).toHaveBeenCalledWith("blob:mock-url");
    });
  });

  describe("url.ts", () => {
    it("prepends https:// only when no URI scheme exists", () => {
      expect(normalizeHttpUrl("")).toBe("");
      expect(normalizeHttpUrl("   ")).toBe("");
      expect(normalizeHttpUrl("talentgraph.dev")).toBe("https://talentgraph.dev");
      expect(normalizeHttpUrl("http://example.com")).toBe("http://example.com");
      expect(normalizeHttpUrl("https://example.com/path")).toBe(
        "https://example.com/path",
      );
      expect(normalizeHttpUrl("javascript:alert(1)")).toBe("javascript:alert(1)");
    });
  });

  describe("utils.ts", () => {
    it("merges conditional classes and resolves Tailwind conflicts", () => {
      expect(cn("px-2 py-1", false && "hidden", "px-4")).toBe("py-1 px-4");
    });
  });

  describe("recruiterDashboard.ts", () => {
    const nowMs = Date.parse("2026-12-25T12:00:00.000Z");

    it("computes days remaining accurately and clamps past dates to 0", () => {
      expect(computeDaysRemaining("2026-12-28T12:00:00.000Z", nowMs)).toBe(3);
      expect(computeDaysRemaining("2026-12-20T12:00:00.000Z", nowMs)).toBe(0);
      expect(computeDaysRemaining(null, nowMs)).toBeNull();
      expect(computeDaysRemaining("not-a-date", nowMs)).toBeNull();
    });

    it("formats relative timestamps cleanly", () => {
      expect(formatRelativeTime("2026-12-25T11:59:30.000Z", nowMs)).toBe("Just now");
      expect(formatRelativeTime("2026-12-25T11:45:00.000Z", nowMs)).toBe("15m ago");
      expect(formatRelativeTime("2026-12-25T09:00:00.000Z", nowMs)).toBe("3h ago");
      expect(formatRelativeTime("2026-12-20T12:00:00.000Z", nowMs).length).toBeGreaterThan(0);
      expect(formatRelativeTime("invalid", nowMs)).toBe("");
    });
  });

  describe("chatContext.ts", () => {
    it("validates UUID strings strictly", () => {
      expect(isValidUuid(SAMPLE_UUID_A)).toBe(true);
      expect(isValidUuid("not-a-uuid")).toBe(false);
      expect(isValidUuid(null)).toBe(false);
    });

    it("hides chatbot only on candidate assessment routes", () => {
      expect(shouldHideChatbot("/candidate/assessments")).toBe(true);
      expect(shouldHideChatbot("/candidate/assessments/exam-1")).toBe(true);
      expect(shouldHideChatbot("/candidate/dashboard")).toBe(false);
      expect(shouldHideChatbot("/recruiter/assessments")).toBe(false);
    });

    it("extracts UUID-validated route context for jobs, candidates, and reviews", () => {
      expect(extractChatRouteContext(`/candidate/jobs/${SAMPLE_UUID_A}`)).toEqual({
        jobId: SAMPLE_UUID_A,
      });
      expect(
        extractChatRouteContext(
          `/recruiter/jobs/${SAMPLE_UUID_A}/candidates/${SAMPLE_UUID_B}`,
        ),
      ).toEqual({
        jobId: SAMPLE_UUID_A,
        candidateId: SAMPLE_UUID_B,
      });
      expect(
        extractChatRouteContext(`/recruiter/jobs/${SAMPLE_UUID_A}/candidates/compare`),
      ).toEqual({
        jobId: SAMPLE_UUID_A,
      });
      expect(
        extractChatRouteContext(`/recruiter/assessments/${SAMPLE_UUID_A}/review`),
      ).toEqual({
        assessmentId: SAMPLE_UUID_A,
      });
      expect(extractChatRouteContext("/candidate/jobs/invalid")).toEqual({});
    });

    it("allows only safe relative paths and https URLs in chat links", () => {
      expect(isSafeChatHref("/candidate/skillgraph")).toBe(true);
      expect(isSafeChatHref("https://talentgraph.dev/docs")).toBe(true);
      expect(isSafeChatHref("//evil.example")).toBe(false);
      expect(isSafeChatHref("http://insecure.example")).toBe(false);
      expect(isSafeChatHref("javascript:alert(1)")).toBe(false);
      expect(isSafeChatHref("/path\\backslash")).toBe(false);
      expect(isSafeChatHref("/bad\npath")).toBe(false);
    });

    it("returns onboarding + page-aware quick prompts without duplicates", () => {
      const cvGroups = getInitialQuickPromptGroups("CANDIDATE", "/candidate/cv-builder");
      expect(cvGroups.all).toHaveLength(6);
      expect(cvGroups.onThisPage).toHaveLength(2);
      expect(cvGroups.essentials).toHaveLength(4);
      expect(new Set(cvGroups.all.map((p) => p.toLowerCase())).size).toBe(6);
      expect(cvGroups.essentials.some((p) => /get started/i.test(p))).toBe(true);
      expect(cvGroups.essentials.some((p) => /github/i.test(p))).toBe(true);
      expect(cvGroups.essentials.some((p) => /75\/25/.test(p))).toBe(true);
      expect(cvGroups.onThisPage.some((p) => /cv builder/i.test(p))).toBe(true);

      const skillGraphGroups = getInitialQuickPromptGroups(
        "CANDIDATE",
        "/candidate/skillgraph",
      );
      expect(skillGraphGroups.all).toHaveLength(6);
      expect(new Set(skillGraphGroups.all.map((p) => p.toLowerCase())).size).toBe(6);
      expect(skillGraphGroups.onThisPage).toHaveLength(2);
      expect(
        skillGraphGroups.onThisPage.some((p) =>
          /75% rubric.*25% Git metrics/i.test(p),
        ),
      ).toBe(true);
      expect(
        skillGraphGroups.onThisPage.some((p) =>
          /GitHub prooflines.*multi-repo bonus/i.test(p),
        ),
      ).toBe(true);
      expect(
        skillGraphGroups.essentials.some((p) => /75\/25/.test(p)),
      ).toBe(false);
      expect(
        getInitialQuickPrompts("RECRUITER", "/pricing").some((p) => p.includes("bKash")),
      ).toBe(true);
      expect(
        getInitialQuickPrompts("RECRUITER", "/recruiter/dashboard").some((p) =>
          /75\/25 SkillGraph score.*GitHub prooflines/i.test(p),
        ),
      ).toBe(true);
      expect(getInitialQuickPrompts("SYSTEM_ADMIN", "/admin")).toHaveLength(5);
      expect(
        getInitialQuickPrompts("SYSTEM_ADMIN", "/admin").some((p) => p.includes("bKash")),
      ).toBe(true);
      expect(getInitialQuickPrompts(null, "/")).toHaveLength(6);
      expect(
        getInitialQuickPrompts(null, "/").some((p) => p.includes("verify real coding skills")),
      ).toBe(true);
    });
  });

  describe("cvBuilder.ts helpers", () => {
    it("validates and normalizes optional HTTP URLs", () => {
      expect(isValidHttpUrl("https://github.com/fasiha")).toBe(true);
      expect(isValidHttpUrl("http://localhost:3000/demo")).toBe(true);
      expect(isValidHttpUrl("ftp://example.com")).toBe(false);
      expect(isValidHttpUrl("https://bad.com/\nfoo")).toBe(false);

      expect(normalizeOptionalHttpUrl("github.com/fasiha")).toBe(
        "https://github.com/fasiha",
      );
      expect(normalizeOptionalHttpUrl("http://example.com")).toBe(
        "http://example.com",
      );
      expect(normalizeOptionalHttpUrl("javascript:alert(1)")).toBeUndefined();
      expect(normalizeOptionalHttpUrl("not a url")).toBeUndefined();
      expect(normalizeOptionalHttpUrl("")).toBeUndefined();
    });

    it("extracts and sanitizes filenames from Content-Disposition headers", () => {
      expect(
        extractFilenameFromDisposition(
          `attachment; filename*=UTF-8''My%20Resume%202026.pdf`,
          "fallback.pdf",
        ),
      ).toBe("My Resume 2026.pdf");
      expect(
        extractFilenameFromDisposition(
          'attachment; filename="../../evil:name.docx"',
          "fallback.docx",
        ),
      ).toBe("evilname.docx");
      expect(extractFilenameFromDisposition(null, "fallback.pdf")).toBe(
        "fallback.pdf",
      );
    });

    it("formats missing CV fields with deduplication", () => {
      expect(
        formatCvMissingFields(["name", "education", "name", "headline"]),
      ).toEqual([
        "Full name",
        "Academic background (at least one entry)",
        "Professional headline",
      ]);
    });

    it("formats quota reset dates in UTC and returns empty string for invalid inputs", () => {
      expect(formatQuotaResetDate("2027-01-01T00:00:00.000Z")).toBe("Jan 1, 2027");
      expect(formatQuotaResetDate("invalid-date")).toBe("");
      expect(formatQuotaResetDate(null)).toBe("");
    });
  });
});
