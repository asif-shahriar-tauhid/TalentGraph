import "../../../../test/setup";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasValidSignature } from "../../../lib/fileSignature";
import type { CvDraft } from "../cvBuilder.interface";
import {
  buildCvDownloadFilename,
  generateCvPdf,
  sanitizePdfText,
} from "../cvBuilder.pdf";

/**
 * Extracts text rendered inside uncompressed PDFKit content streams
 * (decodes hex-encoded `<...>` strings used by PDFKit's `TJ`/`Tj` operators).
 */
const extractPdfRenderedText = (pdfBuffer: Buffer): string => {
  const raw = pdfBuffer.toString("latin1");
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  const parts: string[] = [];

  let streamMatch: RegExpExecArray | null;
  while ((streamMatch = streamRegex.exec(raw)) !== null) {
    const streamBody = streamMatch[1] ?? "";
    const tjRegex = /\[([\s\S]*?)\]\s*TJ|<([0-9A-Fa-f]+)>\s*Tj/g;
    let tjMatch: RegExpExecArray | null;
    while ((tjMatch = tjRegex.exec(streamBody)) !== null) {
      if (tjMatch[2]) {
        parts.push(Buffer.from(tjMatch[2], "hex").toString("latin1"));
      } else if (tjMatch[1]) {
        const hexTokens = tjMatch[1].match(/<([0-9A-Fa-f]+)>/g) ?? [];
        for (const token of hexTokens) {
          const hex = token.slice(1, -1);
          parts.push(Buffer.from(hex, "hex").toString("latin1"));
        }
      }
      parts.push(" ");
    }
  }

  return parts.join("").replace(/\s+/g, " ").trim();
};

const countPdfPages = (pdfBuffer: Buffer): number => {
  const raw = pdfBuffer.toString("latin1");
  const matches = raw.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 0;
};

const buildFullDraft = (): CvDraft => ({
  header: {
    fullName: "Asif Shahriar",
    headline: "Full-Stack Software Engineer — Distributed Systems",
    email: "asif@example.com",
    phone: "+880 1700-000000",
    location: "Dhaka, Bangladesh",
    links: [
      { label: "GitHub", url: "https://github.com/asifshahriar" },
      { label: "LinkedIn", url: "https://linkedin.com/in/asifshahriar" },
    ],
  },
  summary:
    "Engineer building reliable APIs and TypeScript web applications… focused on clean architecture, observability, and maintainability.",
  skillGroups: [
    { category: "Languages", skills: ["TypeScript", "JavaScript", "SQL"] },
    { category: "Backend & Data", skills: ["Node.js", "Express", "PostgreSQL", "Prisma"] },
  ],
  experience: [
    {
      company: "Acme Systems",
      role: "Software Engineer",
      location: "Dhaka",
      startDate: "2024-01",
      current: true,
      bullets: [
        "Designed transactional webhook ingestion with idempotency keys and row-level locking.",
        "Built automated PDF/DOCX export pipelines for candidate resumes.",
      ],
    },
  ],
  projects: [
    {
      name: "talentgraph-api",
      description: "Evidence-backed hiring platform backend with strict validation and audit trails.",
      repoUrl: "https://github.com/asifshahriar/talentgraph-api",
      liveDemoUrl: "https://talentgraph.example.com",
      techStack: ["TypeScript", "Express", "PostgreSQL", "Prisma"],
      highlights: [
        "Implemented modular REST services with Zod validation and transactional persistence.",
        "Built deterministic fallback generation when external LLM providers are unavailable.",
      ],
    },
    {
      name: "notes-cli",
      repoUrl: "https://github.com/asifshahriar/notes-cli",
      techStack: ["TypeScript", "Node.js"],
      highlights: ["Built with TypeScript."],
    },
  ],
  education: [
    {
      institution: "Bangladesh University of Engineering and Technology",
      degree: "B.Sc.",
      fieldOfStudy: "Computer Science and Engineering",
      startDate: "2020-01",
      endDate: "2024-05",
      result: "CGPA 3.88 / 4.00",
      description: "Focused on distributed systems and database internals.",
    },
    {
      institution: "Notre Dame College",
      degree: "HSC",
      fieldOfStudy: "Science",
      startDate: "2017-07",
      endDate: "2019-06",
      result: "GPA 5.00 / 5.00",
    },
  ],
  achievements: [
    {
      title: "ICPC Regional Finalist",
      issuer: "ICPC Foundation",
      date: "2023",
      description: "Ranked among top university teams in the Dhaka regional contest.",
      proofUrl: "https://drive.google.com/file/d/icpc-certificate-2023/view",
    },
  ],
  languages: [
    { language: "Bangla", proficiency: "Native" },
    { language: "English", proficiency: "Professional Working Proficiency" },
  ],
  extraLinks: [
    { label: "Portfolio", url: "https://asifshahriar.dev" },
  ],
});

describe("cvBuilder.pdf", () => {
  it("buildCvDownloadFilename sanitizes names, prevents path traversal, and enforces extensions", () => {
    assert.equal(
      buildCvDownloadFilename("Asif Shahriar", "pdf"),
      "Asif_Shahriar_CV.pdf",
    );
    assert.equal(
      buildCvDownloadFilename("Asif Shahriar", "docx"),
      "Asif_Shahriar_CV.docx",
    );
    assert.equal(
      buildCvDownloadFilename("Asif_CV", "pdf"),
      "Asif_CV.pdf",
    );
    assert.equal(
      buildCvDownloadFilename("Asif Shahriar", "pdf", "custom-resume.docx"),
      "custom-resume.pdf",
    );
    assert.equal(
      buildCvDownloadFilename("Asif Shahriar", "pdf", "../../etc/passwd"),
      "etc_passwd.pdf",
    );
    assert.equal(
      buildCvDownloadFilename("Asif's CV! @#$", "docx"),
      "Asif_s_CV.docx",
    );
    assert.equal(
      buildCvDownloadFilename("🚀🔥", "pdf"),
      "Candidate_CV.pdf",
    );

    const longName = buildCvDownloadFilename("A".repeat(120), "pdf");
    assert.equal(longName.endsWith("_CV.pdf"), true);
    assert.equal(longName.replace(/\.pdf$/, "").length <= 80, true);
  });

  it("sanitizePdfText normalizes smart quotes, dashes, ellipsis, nbsp, and strips emojis", () => {
    const input = "“Hello”\u00A0‘World’ — 2024–2026… • Built 🚀 API\u0007";
    const output = sanitizePdfText(input);
    assert.equal(output, "\"Hello\" 'World' - 2024-2026... - Built API");
    assert.equal(/[^\x20-\x7E\n]/.test(output), false);
  });

  it("renders a full realistic CvDraft into a valid PDF with clickable URI annotations", async () => {
    const pdf = await generateCvPdf(buildFullDraft());
    assert.equal(Buffer.isBuffer(pdf), true);
    assert.equal(hasValidSignature(pdf, "application/pdf"), true);

    const raw = pdf.toString("latin1");
    assert.equal(raw.startsWith("%PDF-"), true);
    assert.equal(raw.includes("%%EOF"), true);

    // Clickable /URI annotations preserved verbatim
    assert.equal(raw.includes("https://github.com/asifshahriar/talentgraph-api"), true);
    assert.equal(raw.includes("https://talentgraph.example.com"), true);
    assert.equal(raw.includes("https://drive.google.com/file/d/icpc-certificate-2023/view"), true);
    assert.equal(raw.includes("https://asifshahriar.dev"), true);

    const renderedText = extractPdfRenderedText(pdf);
    assert.equal(renderedText.includes("ASIF SHAHRIAR"), true);
    assert.equal(renderedText.includes("CGPA 3.88 / 4.00"), true);
    assert.equal(renderedText.includes("GPA 5.00 / 5.00"), true);
    assert.equal(renderedText.includes("PROFESSIONAL SUMMARY"), true);
    assert.equal(renderedText.includes("SKILLS"), true);
    assert.equal(renderedText.includes("WORK EXPERIENCE"), true);
    assert.equal(renderedText.includes("PROJECTS"), true);
    assert.equal(renderedText.includes("Live Demo"), true);
    assert.equal(renderedText.includes("GitHub"), true);
    assert.equal(
      renderedText.includes(
        "Evidence-backed hiring platform backend with strict validation and audit trails.",
      ),
      true,
    );
    assert.equal(renderedText.includes("EDUCATION"), true);
    assert.equal(renderedText.includes("ACHIEVEMENTS & CERTIFICATIONS"), true);
    assert.equal(renderedText.includes("View Proof"), true);
    assert.equal(renderedText.includes("LANGUAGES"), true);
    assert.equal(
      renderedText.includes(
        "Bangla: Native | English: Professional Working Proficiency",
      ),
      true,
    );
    assert.equal(renderedText.includes("ADDITIONAL LINKS"), true);
  });

  it("defensively strips TalentGraph scores and percentages while keeping education result intact", async () => {
    const leakyDraft: CvDraft = {
      header: {
        fullName: "Ada Lovelace",
        headline: "Backend Engineer (TalentGraph score: 91/100)",
        email: "ada@example.com",
        links: [],
      },
      summary: "Strong API developer (88%) with rubric score: 69/75.",
      skillGroups: [
        { category: "Frontend", skills: ["React (88%)", "TypeScript"] },
      ],
      experience: [],
      projects: [
        {
          name: "core-api",
          repoUrl: "https://github.com/ada/core-api",
          techStack: ["React (88%)"],
          highlights: ["Delivered REST API (TalentGraph score: 91/100)."],
        },
      ],
      education: [
        {
          institution: "BUET",
          degree: "B.Sc.",
          fieldOfStudy: "CSE",
          result: "CGPA 3.88 / 4.00",
        },
      ],
      achievements: [],
      extraLinks: [],
    };

    const pdf = await generateCvPdf(leakyDraft);
    assert.equal(hasValidSignature(pdf, "application/pdf"), true);

    const renderedText = extractPdfRenderedText(pdf);
    assert.equal(renderedText.includes("React"), true);
    assert.equal(renderedText.includes("CGPA 3.88 / 4.00"), true);
    assert.equal(renderedText.includes("88%"), false);
    assert.equal(renderedText.includes("91/100"), false);
    assert.equal(renderedText.toLowerCase().includes("talentgraph score"), false);
    assert.equal(renderedText.toLowerCase().includes("rubric score"), false);
  });

  it("renders a valid 1-page PDF when optional sections are empty", async () => {
    const minimalDraft: CvDraft = {
      header: {
        fullName: "Grace Hopper",
        email: "grace@example.com",
        links: [],
      },
      summary: "",
      skillGroups: [],
      experience: [],
      projects: [],
      education: [
        {
          institution: "Yale University",
          degree: "Ph.D.",
          fieldOfStudy: "Mathematics",
        },
      ],
      achievements: [],
      extraLinks: [],
    };

    const pdf = await generateCvPdf(minimalDraft);
    assert.equal(hasValidSignature(pdf, "application/pdf"), true);
    assert.equal(countPdfPages(pdf), 1);

    const renderedText = extractPdfRenderedText(pdf);
    assert.equal(renderedText.includes("GRACE HOPPER"), true);
    assert.equal(renderedText.includes("SKILLS"), false);
    assert.equal(renderedText.includes("WORK EXPERIENCE"), false);
    assert.equal(renderedText.includes("PROJECTS"), false);
    assert.equal(renderedText.includes("ACHIEVEMENTS"), false);
    assert.equal(renderedText.includes("LANGUAGES"), false);
    assert.equal(renderedText.includes("ADDITIONAL LINKS"), false);
  });

  it("paginates cleanly across multiple pages under heavy content stress test", async () => {
    const stressDraft: CvDraft = {
      header: {
        fullName: "Linus Torvalds",
        headline: "Principal Systems Architect",
        email: "linus@example.com",
        location: "Portland, OR",
        links: [{ label: "GitHub", url: "https://github.com/torvalds" }],
      },
      summary:
        "Experienced systems engineer delivering scalable infrastructure, distributed services, and resilient developer tooling across multiple production platforms.",
      skillGroups: [
        { category: "Languages", skills: ["C", "TypeScript", "Go", "Rust", "SQL"] },
        { category: "Infrastructure", skills: ["Linux", "Docker", "Kubernetes", "PostgreSQL", "Redis"] },
      ],
      experience: Array.from({ length: 3 }, (_, idx) => ({
        company: `Engineering Corp ${idx + 1}`,
        role: `Senior Engineer ${idx + 1}`,
        location: "Remote",
        startDate: `202${idx}-01`,
        endDate: `202${idx + 1}-01`,
        bullets: [
          "Architected high-throughput message processing services handling concurrent workloads.",
          "Led database query tuning and indexing reviews to maintain predictable latency.",
          "Mentored backend engineers on defensive validation and automated testing.",
        ],
      })),
      projects: Array.from({ length: 10 }, (_, idx) => ({
        name: `distributed-project-${idx + 1}`,
        repoUrl: `https://github.com/torvalds/distributed-project-${idx + 1}`,
        liveDemoUrl: `https://project-${idx + 1}.example.com`,
        techStack: ["TypeScript", "Node.js", "PostgreSQL", "Redis"],
        highlights: [
          `Designed modular service boundary and transactional state management for project ${idx + 1}.`,
          "Implemented structured error handling, schema validation, and deterministic fallbacks.",
          "Documented deployment configuration and reproducible offline unit test harnesses.",
        ],
      })),
      education: Array.from({ length: 4 }, (_, idx) => ({
        institution: `University Institute ${idx + 1}`,
        degree: "Degree Program",
        fieldOfStudy: "Computer Science",
        startDate: `201${idx}-01`,
        endDate: `201${idx + 3}-12`,
        result: `CGPA 3.${80 + idx} / 4.00`,
      })),
      achievements: [
        {
          title: "Open Source Systems Award",
          issuer: "Tech Foundation",
          date: "2024",
          proofUrl: "https://drive.google.com/file/d/award-proof/view",
        },
      ],
      extraLinks: [{ label: "Docs", url: "https://example.com/docs" }],
    };

    const pdf = await generateCvPdf(stressDraft);
    assert.equal(hasValidSignature(pdf, "application/pdf"), true);
    assert.equal(countPdfPages(pdf) > 1, true, "Expected multi-page PDF output");
    assert.equal(pdf.toString("latin1").includes("%%EOF"), true);
  });
});
