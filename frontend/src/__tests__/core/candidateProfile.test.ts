import { describe, expect, it } from "vitest";
import {
  computeCandidateProfileReadiness,
  formatKnownPlatformName,
  linksRecordToRows,
  MAX_PROFILE_LINKS,
  parseProfileCvDisplay,
  validateAndBuildProfileLinks,
} from "@/lib/candidateProfile";

describe("candidateProfile helpers", () => {
  describe("computeCandidateProfileReadiness", () => {
    it("returns 0% Incomplete when no profile fields are filled", () => {
      const readiness = computeCandidateProfileReadiness({
        name: "",
        headline: "",
        education: [],
        links: {},
        cvUrl: "",
        verifiedSkills: [],
      });

      expect(readiness.percentage).toBe(0);
      expect(readiness.hasCv).toBe(false);
      expect(readiness.detail).toBe("Incomplete");
    });

    it("calculates progressive readiness accurately without a CV", () => {
      const readiness = computeCandidateProfileReadiness({
        name: "Ada Lovelace",
        headline: "Backend Engineer",
        education: [{ institution: "BUET" }],
        links: { Facebook: "https://facebook.com/ada" },
        cvUrl: "",
        verifiedSkills: [
          {
            id: "s1",
            name: "TypeScript",
            category: "Languages",
            overallScore: 90,
            evidenceCount: 2,
          },
        ],
      });

      expect(readiness.percentage).toBe(75);
      expect(readiness.hasCv).toBe(false);
      expect(readiness.missingItems).toEqual(["CV"]);
      expect(readiness.detail).toBe("Add CV");
    });

    it("awards partial GitHub credit when connected without verified skills", () => {
      const readiness = computeCandidateProfileReadiness(
        {
          name: "Ada Lovelace",
          headline: "Engineer",
          education: [],
          links: {},
          cvUrl: "",
          verifiedSkills: [],
        },
        { hasGithubConnected: true },
      );

      expect(readiness.percentage).toBe(30);
    });

    it("returns 100% and handles CV status detail variants", () => {
      const baseProfile = {
        name: "Ada Lovelace",
        headline: "Backend Engineer",
        education: [{ institution: "BUET" }],
        links: { GitHub: "https://github.com/ada" },
        cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/Ada_CV_12345678.pdf",
        verifiedSkills: [
          {
            id: "s1",
            name: "TypeScript",
            category: "Languages",
            overallScore: 90,
            evidenceCount: 2,
          },
        ],
      };

      expect(
        computeCandidateProfileReadiness(baseProfile, { cvStatus: "COMPLETED" }),
      ).toMatchObject({
        percentage: 100,
        hasCv: true,
        detail: "CV verified · Profile complete",
      });

      expect(
        computeCandidateProfileReadiness(baseProfile, { cvStatus: "NOT_UPLOADED" }),
      ).toMatchObject({
        percentage: 100,
        hasCv: true,
        detail: "Active CV · Profile complete",
      });

      expect(
        computeCandidateProfileReadiness(baseProfile, { cvStatus: "PROCESSING" })
          .detail,
      ).toBe("CV parsing in progress");

      expect(
        computeCandidateProfileReadiness(baseProfile, { cvStatus: "FAILED" }).detail,
      ).toBe("CV parse failed · Re-upload CV");
    });
  });

  describe("dynamic portfolio links helpers", () => {
    it("formats known platform keys nicely while preserving custom names", () => {
      expect(formatKnownPlatformName("github")).toBe("GitHub");
      expect(formatKnownPlatformName("linkedin")).toBe("LinkedIn");
      expect(formatKnownPlatformName("portfolio")).toBe("Portfolio");
      expect(formatKnownPlatformName("facebook")).toBe("Facebook");
      expect(formatKnownPlatformName("x")).toBe("X / Twitter");
      expect(formatKnownPlatformName("My Custom Site")).toBe("My Custom Site");
    });

    it("converts Record<string, string> <-> ProfileLinkRow[] cleanly", () => {
      const rows = linksRecordToRows({
        github: "https://github.com/ada",
        linkedin: "https://linkedin.com/in/ada",
        Codeforces: "https://codeforces.com/profile/ada",
        empty: "   ",
      });

      expect(rows).toEqual([
        { id: "link-0", platform: "GitHub", url: "https://github.com/ada" },
        { id: "link-1", platform: "LinkedIn", url: "https://linkedin.com/in/ada" },
        {
          id: "link-2",
          platform: "Codeforces",
          url: "https://codeforces.com/profile/ada",
        },
      ]);

      const rebuilt = validateAndBuildProfileLinks(rows);
      expect(rebuilt.error).toBeNull();
      expect(rebuilt.links).toEqual({
        GitHub: "https://github.com/ada",
        LinkedIn: "https://linkedin.com/in/ada",
        Codeforces: "https://codeforces.com/profile/ada",
      });
    });

    it("normalizes bare domains and rejects duplicates, incomplete rows, and unsafe schemes", () => {
      const normalized = validateAndBuildProfileLinks([
        { platform: "Facebook", url: "facebook.com/ada" },
        { platform: "", url: "" },
      ]);
      expect(normalized.error).toBeNull();
      expect(normalized.links).toEqual({
        Facebook: "https://facebook.com/ada",
      });

      expect(
        validateAndBuildProfileLinks([
          { platform: "Facebook", url: "https://facebook.com/one" },
          { platform: "facebook", url: "https://facebook.com/two" },
        ]).error,
      ).toMatch(/Duplicate platform/i);

      expect(
        validateAndBuildProfileLinks([
          { platform: "", url: "https://example.com" },
        ]).error,
      ).toMatch(/platform name/i);

      expect(
        validateAndBuildProfileLinks([
          { platform: "Portfolio", url: "javascript:alert(1)" },
        ]).error,
      ).toMatch(/valid http/i);

      expect(
        validateAndBuildProfileLinks([
          { platform: "Portfolio", url: "https://notahost" },
        ]).error,
      ).toMatch(/valid http/i);

      expect(
        validateAndBuildProfileLinks([
          { platform: "__proto__", url: "https://example.com" },
        ]).error,
      ).toMatch(/not allowed/i);

      const tooMany = Array.from({ length: MAX_PROFILE_LINKS + 1 }, (_, i) => ({
        platform: `Site ${i + 1}`,
        url: `https://example.com/${i + 1}`,
      }));
      expect(validateAndBuildProfileLinks(tooMany).error).toMatch(/at most 15/i);
    });
  });

  describe("parseProfileCvDisplay", () => {
    it("strips internal uniqueness suffix and detects PDF/DOCX format", () => {
      expect(
        parseProfileCvDisplay(
          "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/Ada_Lovelace_CV_a1b2c3d4.pdf",
          "Ada Lovelace",
        ),
      ).toEqual({
        fileName: "Ada_Lovelace_CV.pdf",
        format: "PDF",
        isLegacyExtensionless: false,
      });

      expect(
        parseProfileCvDisplay(
          "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/Resume_99ff0011.docx",
          "Ada Lovelace",
        ),
      ).toEqual({
        fileName: "Resume.docx",
        format: "DOCX",
        isLegacyExtensionless: false,
      });
    });

    it("returns a clean fallback label for legacy extensionless Cloudinary hashes", () => {
      expect(
        parseProfileCvDisplay(
          "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/f8a7c6d5e4b3a291",
          "Ada Lovelace",
        ),
      ).toEqual({
        fileName: "Ada Lovelace — CV",
        format: null,
        isLegacyExtensionless: true,
      });
    });
  });
});
