import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createEmptyPendingDrafts,
  createInitialWizardState,
  extractFilenameFromDisposition,
  formatCvMissingFields,
  formatQuotaResetDate,
  isValidHttpUrl,
  mergePendingInputsIntoWizardState,
  normalizeOptionalHttpUrl,
  syncEditedDraftToWizardState,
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

describe("createInitialWizardState", () => {
  const baseBootstrap = () => ({
    profile: {
      fullName: "Ada Lovelace",
      headline: "Backend Engineer",
      email: "ada@example.com",
      education: [
        { institution: "BUET", degree: "B.Sc.", result: "CGPA 3.90 / 4.00" },
      ],
      links: { github: "https://github.com/ada" },
    },
    profileReadiness: { isComplete: true, missingFields: [] },
    syncedSkills: [{ name: "TypeScript", category: "Languages" }],
    repos: [
      {
        id: "r1",
        repoName: "api-core",
        repoUrl: "https://github.com/ada/api-core",
        isSelected: true,
        hasSyncedAnalysis: true,
        lastSyncedAt: "2026-12-01T00:00:00.000Z",
        languages: ["TypeScript"],
        dependencies: ["express"],
        stargazers: 5,
        summaryPreview: "Core API.",
      },
      {
        id: "r2",
        repoName: "cli-tool",
        repoUrl: "https://github.com/ada/cli-tool",
        isSelected: false,
        hasSyncedAnalysis: false,
        lastSyncedAt: null,
        languages: ["Go"],
        dependencies: [],
        stargazers: 1,
        summaryPreview: null,
      },
    ],
    quota: { tier: "FREE", limit: 3, used: 0, remaining: 3, resetAt: null },
    latestDraft: null,
  });

  it("hydrates from profile when latestDraft is null", () => {
    const state = createInitialWizardState(baseBootstrap());
    assert.equal(state.targetRole, "");
    assert.equal(state.phone, "");
    assert.equal(state.location, "");
    assert.equal(state.educationDirty, false);
    assert.deepEqual(state.education, [
      { institution: "BUET", degree: "B.Sc.", result: "CGPA 3.90 / 4.00" },
    ]);
    assert.deepEqual(state.selectedRepoUrls, [
      "https://github.com/ada/api-core",
    ]);
    assert.deepEqual(state.languages, []);
    assert.deepEqual(state.pending, createEmptyPendingDrafts());
  });

  it("hydrates from profile and latestDraft including demo overrides and languages", () => {
    const bootstrap = baseBootstrap();
    bootstrap.latestDraft = {
      header: {
        fullName: "Ada Lovelace",
        headline: "Full-Stack Developer",
        email: "ada@example.com",
        phone: "+8801700000000",
        location: "Dhaka, Bangladesh",
        links: [],
      },
      summary: "Experienced engineer.",
      skillGroups: [],
      experience: [
        {
          company: "Acme Corp",
          role: "SWE",
          bullets: ["Shipped APIs."],
        },
      ],
      projects: [
        {
          name: "cli-tool",
          repoUrl: "https://github.com/ada/cli-tool/",
          liveDemoUrl: "https://cli.example.com",
          techStack: ["Go"],
          highlights: ["Built CLI."],
        },
      ],
      education: [
        { institution: "BUET", degree: "B.Sc.", result: "CGPA 3.90 / 4.00" },
        { institution: "NDC", degree: "HSC", result: "GPA 5.00 / 5.00" },
      ],
      achievements: [
        {
          title: "ICPC Finalist",
          proofUrl: "https://drive.google.com/file/d/123/view",
        },
      ],
      languages: [{ language: "Bangla", proficiency: "Native" }],
      extraLinks: [{ label: "Portfolio", url: "https://ada.dev" }],
    };

    const state = createInitialWizardState(bootstrap);
    assert.equal(state.targetRole, "Full-Stack Developer");
    assert.equal(state.phone, "+8801700000000");
    assert.equal(state.location, "Dhaka, Bangladesh");
    assert.equal(state.educationDirty, true);
    assert.equal(state.education.length, 2);
    assert.equal(state.experience.length, 1);
    assert.equal(state.achievements.length, 1);
    assert.deepEqual(state.languages, [
      { language: "Bangla", proficiency: "Native" },
    ]);
    assert.deepEqual(state.extraLinks, [
      { label: "Portfolio", url: "https://ada.dev" },
    ]);
    assert.deepEqual(state.selectedRepoUrls, [
      "https://github.com/ada/cli-tool",
    ]);
    assert.deepEqual(state.repoOverrides, {
      "https://github.com/ada/cli-tool": {
        liveDemoUrl: "https://cli.example.com",
      },
    });
  });
});

describe("mergePendingInputsIntoWizardState", () => {
  it("auto-captures all 7 pending draft types without mutating original state", () => {
    const initial = {
      targetRole: "Full-Stack Developer",
      phone: "",
      location: "",
      customSummaryNote: "",
      education: [],
      educationDirty: false,
      extraSkills: ["Docker"],
      experience: [],
      achievements: [],
      languages: [{ language: "Bangla", proficiency: "Native" }],
      extraLinks: [],
      selectedRepoUrls: [],
      repoOverrides: {},
      extraProjects: [],
      pending: {
        educationDraft: {
          institution: "BUET",
          degree: "B.Sc.",
          fieldOfStudy: "CSE",
          startDate: "2020",
          endDate: "2024",
          current: false,
          result: "CGPA 3.88 / 4.00",
          description: "Thesis on distributed systems.",
        },
        experienceDraft: {
          company: "Acme Labs",
          role: "Backend Intern",
          location: "Dhaka",
          startDate: "2024-01",
          endDate: "",
          current: true,
          bulletsText: "- Built REST APIs\n• Tuned Postgres queries\n",
        },
        achievementDraft: {
          title: "Hackathon Winner",
          issuer: "TechFest",
          date: "2025",
          proofUrl: "drive.google.com/file/d/abc/view",
          description: "1st place out of 80 teams.",
        },
        languageDraft: {
          language: "English",
          proficiency: "Professional Working Proficiency",
        },
        extraLinkDraft: {
          label: "LeetCode",
          url: "leetcode.com/ada",
        },
        extraProjectDraft: {
          repoName: "HabitFlow",
          repoUrl: "github.com/ada/habitflow",
          liveDemoUrl: "habitflow.app",
          techStackText: "Next.js, Prisma, PostgreSQL",
          customNote: "Personal productivity app.",
        },
        extraSkillInput: "TypeScript, GraphQL, docker, Redis",
      },
    };

    const { merged, errors } = mergePendingInputsIntoWizardState(initial, [
      "TypeScript",
    ]);

    assert.deepEqual(errors, []);
    // Original state unchanged
    assert.equal(initial.education.length, 0);
    assert.equal(initial.pending.educationDraft.institution, "BUET");

    // Auto-captured items
    assert.equal(merged.educationDirty, true);
    assert.equal(merged.education.length, 1);
    assert.equal(merged.education[0].result, "CGPA 3.88 / 4.00");

    assert.equal(merged.experience.length, 1);
    assert.equal(merged.experience[0].current, true);
    assert.deepEqual(merged.experience[0].bullets, [
      "Built REST APIs",
      "Tuned Postgres queries",
    ]);

    assert.equal(merged.achievements.length, 1);
    assert.equal(
      merged.achievements[0].proofUrl,
      "https://drive.google.com/file/d/abc/view",
    );

    assert.deepEqual(merged.languages, [
      { language: "Bangla", proficiency: "Native" },
      { language: "English", proficiency: "Professional Working Proficiency" },
    ]);

    assert.deepEqual(merged.extraLinks, [
      { label: "LeetCode", url: "https://leetcode.com/ada" },
    ]);

    assert.equal(merged.extraProjects.length, 1);
    assert.equal(
      merged.extraProjects[0].repoUrl,
      "https://github.com/ada/habitflow",
    );
    assert.equal(merged.extraProjects[0].liveDemoUrl, "https://habitflow.app");
    assert.deepEqual(merged.extraProjects[0].techStack, [
      "Next.js",
      "Prisma",
      "PostgreSQL",
    ]);

    // Deduped against synced ("TypeScript") and existing ("docker")
    assert.deepEqual(merged.extraSkills, ["Docker", "GraphQL", "Redis"]);

    // Pending fields reset cleanly
    assert.deepEqual(merged.pending, createEmptyPendingDrafts());
  });

  it("reports clear validation errors for missing required fields and invalid URLs", () => {
    const state = {
      targetRole: "",
      phone: "",
      location: "",
      customSummaryNote: "",
      education: [],
      educationDirty: false,
      extraSkills: [],
      experience: [],
      achievements: [],
      languages: [],
      extraLinks: [],
      selectedRepoUrls: [],
      repoOverrides: {},
      extraProjects: [],
      pending: {
        ...createEmptyPendingDrafts(),
        educationDraft: {
          ...createEmptyPendingDrafts().educationDraft,
          degree: "B.Sc.",
        },
        experienceDraft: {
          ...createEmptyPendingDrafts().experienceDraft,
          company: "Only Company",
        },
        achievementDraft: {
          ...createEmptyPendingDrafts().achievementDraft,
          title: "Cert",
          proofUrl: "javascript:alert(1)",
        },
        languageDraft: {
          language: "",
          proficiency: "Fluent",
        },
        extraLinkDraft: {
          label: "Bad",
          url: "javascript:void(0)",
        },
        extraProjectDraft: {
          ...createEmptyPendingDrafts().extraProjectDraft,
          repoName: "BadProj",
          liveDemoUrl: "not a url",
        },
      },
    };

    const { merged, errors } = mergePendingInputsIntoWizardState(state);
    assert.equal(errors.length, 6);
    assert.equal(merged.education.length, 0);
    assert.equal(merged.experience.length, 0);
    assert.equal(merged.achievements.length, 0);
    assert.equal(merged.languages.length, 0);
    assert.equal(merged.extraLinks.length, 0);
    assert.equal(merged.extraProjects.length, 0);
  });
});

describe("syncEditedDraftToWizardState", () => {
  it("syncs Tab 2 edits back into wizard state while preserving setup-only fields", () => {
    const wizard = {
      targetRole: "Junior Developer",
      phone: "111",
      location: "Old City",
      customSummaryNote: "Focus on distributed systems.",
      education: [{ institution: "Old Uni" }],
      educationDirty: false,
      extraSkills: ["Redis"],
      experience: [],
      achievements: [],
      languages: [],
      extraLinks: [],
      selectedRepoUrls: ["https://github.com/ada/api-core"],
      repoOverrides: {
        "https://github.com/ada/api-core": {
          customNote: "Handled auth & billing.",
        },
      },
      extraProjects: [{ repoName: "SideQuest", techStack: ["Rust"] }],
      pending: {
        ...createEmptyPendingDrafts(),
        extraSkillInput: "Go",
      },
    };

    const editedDraft = {
      header: {
        fullName: "Ada Lovelace",
        headline: "Senior Backend Engineer",
        email: "ada@example.com",
        phone: "+8801711111111",
        location: "Dhaka, Bangladesh",
        links: [],
      },
      summary: "Updated summary.",
      skillGroups: [],
      experience: [
        { company: "Acme", role: "SWE", bullets: ["Led migration."] },
      ],
      projects: [
        {
          name: "api-core",
          repoUrl: "https://github.com/ada/api-core/",
          liveDemoUrl: "https://api-core.dev",
          description: "Core API platform.",
          techStack: ["TypeScript"],
          highlights: ["Built REST endpoints."],
        },
      ],
      education: [
        { institution: "BUET", degree: "B.Sc.", result: "CGPA 3.92 / 4.00" },
      ],
      achievements: [
        { title: "Award", proofUrl: "https://drive.google.com/file/d/x/view" },
      ],
      languages: [{ language: "English", proficiency: "Fluent" }],
      extraLinks: [{ label: "Blog", url: "https://ada.blog" }],
    };

    const repos = [
      {
        id: "r1",
        repoName: "api-core",
        repoUrl: "https://github.com/ada/api-core",
        isSelected: true,
        hasSyncedAnalysis: true,
        lastSyncedAt: null,
        languages: ["TypeScript"],
        dependencies: [],
        stargazers: 1,
        summaryPreview: null,
      },
    ];

    const synced = syncEditedDraftToWizardState(wizard, editedDraft, repos);

    assert.equal(synced.targetRole, "Senior Backend Engineer");
    assert.equal(synced.phone, "+8801711111111");
    assert.equal(synced.location, "Dhaka, Bangladesh");
    assert.equal(synced.educationDirty, true);
    assert.deepEqual(synced.education, [
      { institution: "BUET", degree: "B.Sc.", result: "CGPA 3.92 / 4.00" },
    ]);
    assert.equal(synced.experience.length, 1);
    assert.equal(synced.achievements.length, 1);
    assert.deepEqual(synced.languages, [
      { language: "English", proficiency: "Fluent" },
    ]);
    assert.deepEqual(synced.extraLinks, [
      { label: "Blog", url: "https://ada.blog" },
    ]);
    // Demo URL synced while preserving customNote
    assert.deepEqual(synced.repoOverrides, {
      "https://github.com/ada/api-core": {
        customNote: "Handled auth & billing.",
        liveDemoUrl: "https://api-core.dev",
      },
    });
    // Setup-only fields preserved
    assert.equal(synced.customSummaryNote, "Focus on distributed systems.");
    assert.deepEqual(synced.extraSkills, ["Redis"]);
    assert.deepEqual(synced.selectedRepoUrls, [
      "https://github.com/ada/api-core",
    ]);
    assert.deepEqual(synced.extraProjects, [
      { repoName: "SideQuest", techStack: ["Rust"] },
    ]);
    assert.equal(synced.pending.extraSkillInput, "Go");
  });
});
