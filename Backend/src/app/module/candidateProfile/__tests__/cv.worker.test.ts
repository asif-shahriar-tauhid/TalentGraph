import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import {
  CV_PARSED_FALLBACK_SCORE,
  CV_PARSED_MAX_SCORE,
  CvUnreadableError,
  enqueueCvParsingJob,
  parseCvText,
  processCvParsingJob,
  startCvParsingWorker,
  stopCvParsingWorker,
} from "../cv.worker";

const CANONICAL_SKILLS = [
  { id: "sk-ts", name: "TypeScript", aliases: ["TS"], category: "Language" },
  { id: "sk-pg", name: "PostgreSQL", aliases: ["Postgres"], category: "Database" },
  { id: "sk-go", name: "Go", aliases: ["Golang"], category: "Language" },
];

const fixedClock = (iso = "2026-12-25T10:00:00.000Z") => ({
  now: () => new Date(iso),
  nowMs: () => new Date(iso).getTime(),
});

const makeJob = (overrides: Record<string, unknown> = {}) => ({
  id: "cv-job-1",
  type: "CV_PARSING",
  status: "PENDING",
  correlationId: "cp-1",
  payload: {
    candidateId: "cp-1",
    userId: "u-1",
    cvUrl: "https://res.cloudinary.com/demo/raw/upload/v1/candidate_cvs/cv.pdf",
    fileName: "cv.pdf",
    mimeType: "application/pdf",
  },
  retryCount: 0,
  errorSummary: null,
  leaseOwner: null,
  attemptToken: null,
  leaseExpiresAt: null,
  heartbeatAt: null,
  quotaChargedAt: null,
  createdAt: new Date("2026-12-25T09:59:00.000Z"),
  updatedAt: new Date("2026-12-25T09:59:00.000Z"),
  ...overrides,
});

describe("cv.worker hybrid extraction and score capping", () => {
  it("clamps LLM-inflated skill scores to CV_PARSED_MAX_SCORE (35) and keeps structured fields", async () => {
    const result = await parseCvText(
      "Built REST services in TypeScript and PostgreSQL for 3 years.",
      CANONICAL_SKILLS,
      {
        generateStructuredJson: async () => ({
          data: {
            skills: [
              { canonicalSkillName: "TS", score: 95, evidenceSnippet: "3 years TypeScript" },
              { canonicalSkillName: "UnknownFramework", score: 80, evidenceSnippet: "ignored" },
            ],
            experience: [{ role: "Backend Dev", company: "Acme" }],
            education: [{ institution: "BUET", degree: "BSc CSE" }],
            projects: [{ name: "API", summary: "Built billing API", technologies: ["TS"] }],
          } as any,
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        }),
      },
    );

    assert.equal(result.source, "llm");
    assert.equal(result.skills.length, 1);
    assert.equal(result.skills[0]?.skillId, "sk-ts");
    assert.equal(result.skills[0]?.score, CV_PARSED_MAX_SCORE);
    assert.equal(result.experience.length, 1);
    assert.equal(result.education.length, 1);
    assert.equal(result.projects.length, 1);
  });

  it("falls back to deterministic taxonomy matching when LLM fails", async () => {
    const result = await parseCvText(
      "Experienced with TypeScript, PostgreSQL, and Docker.",
      CANONICAL_SKILLS,
      {
        generateStructuredJson: async () => {
          throw new Error("All LLM providers unavailable");
        },
      },
    );

    assert.equal(result.source, "taxonomy");
    assert.equal(result.isFallbackScored, true);
    const ids = result.skills.map((s) => s.skillId).sort();
    assert.deepEqual(ids, ["sk-pg", "sk-ts"]);
    assert.ok(result.skills.every((s) => s.score === CV_PARSED_FALLBACK_SCORE));
  });
});

describe("cv.worker processing, GitHub preservation, and idle sleep", () => {
  const origBgFindMany = prisma.backgroundJob.findMany;
  const origBgFindUnique = prisma.backgroundJob.findUnique;
  const origBgUpdateMany = prisma.backgroundJob.updateMany;
  const origProfileFindUnique = prisma.candidateProfile.findUnique;
  const origSkillFindMany = prisma.skill.findMany;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    stopCvParsingWorker();
    (prisma.backgroundJob as any).findMany = origBgFindMany;
    (prisma.backgroundJob as any).findUnique = origBgFindUnique;
    (prisma.backgroundJob as any).updateMany = origBgUpdateMany;
    (prisma.candidateProfile as any).findUnique = origProfileFindUnique;
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma as any).$transaction = origTransaction;
  });

  it("marks unreadable/scanned CV jobs FAILED immediately without retrying", async () => {
    const job = makeJob();
    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(job, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...job });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-1",
      user: { id: "u-1", isDeleted: false },
    });

    await processCvParsingJob(job.id, {
      clock: fixedClock(),
      generateAttemptToken: () => "tok-1",
      downloadFile: async () => ({
        buffer: Buffer.from("%PDF-1.4\n%%EOF"),
        contentType: "application/pdf",
        filename: "scan.pdf",
      }),
      extractText: async () => {
        throw new CvUnreadableError(
          "Could not extract readable text from CV; scanned image PDFs are not supported.",
        );
      },
    });

    assert.equal(job.status, "FAILED");
    assert.match(String(job.errorSummary), /scanned image PDFs/i);
    assert.equal(job.leaseOwner, null);
    assert.equal(job.attemptToken, null);
  });

  it("deletes only CV_PARSED evidence, preserves higher GITHUB_REPO scores, removes stale CV-only skills, and leaves CandidateProfile untouched", async () => {
    const job = makeJob();
    let deletedEvidenceWhere: any = null;
    const upsertedSkills: Array<{ skillId: string; create: any; update: any }> = [];
    const createdEvidence: any[] = [];
    const deletedCandidateSkillIds: string[] = [];
    let profileUpdated = false;

    (prisma.backgroundJob as any).updateMany = async ({ data }: any) => {
      Object.assign(job, data);
      return { count: 1 };
    };
    (prisma.backgroundJob as any).findUnique = async () => ({ ...job });
    (prisma.candidateProfile as any).findUnique = async () => ({
      id: "cp-1",
      headline: "Keep Me",
      education: [{ institution: "Original" }],
      user: { id: "u-1", isDeleted: false },
    });
    (prisma.skill as any).findMany = async () => CANONICAL_SKILLS;

    const mockTx = {
      backgroundJob: {
        findUnique: async () => ({ ...job }),
        updateMany: async ({ data }: any) => {
          Object.assign(job, data);
          return { count: 1 };
        },
      },
      evidence: {
        deleteMany: async (args: any) => {
          deletedEvidenceWhere = args.where;
          return { count: 2 };
        },
        create: async ({ data }: any) => {
          createdEvidence.push(data);
          return data;
        },
      },
      candidateSkill: {
        findMany: async () => [
          {
            id: "cs-ts",
            skillId: "sk-ts",
            evidence: [{ extractedScore: 82, type: "GITHUB_REPO" }],
          },
          {
            id: "cs-go",
            skillId: "sk-go",
            evidence: [], // only had CV_PARSED, now absent from new CV
          },
        ],
        upsert: async (args: any) => {
          upsertedSkills.push({
            skillId: args.where.candidateId_skillId.skillId,
            create: args.create,
            update: args.update,
          });
          return { id: `cs-${args.where.candidateId_skillId.skillId}` };
        },
        delete: async ({ where }: any) => {
          deletedCandidateSkillIds.push(where.id);
          return {};
        },
        update: async () => ({}),
      },
      candidateProfile: {
        update: async () => {
          profileUpdated = true;
          return {};
        },
      },
      application: {
        findMany: async () => [],
      },
    };
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => fn(mockTx);

    await processCvParsingJob(job.id, {
      clock: fixedClock(),
      generateAttemptToken: () => "tok-2",
      downloadFile: async () => ({
        buffer: Buffer.from("dummy"),
        contentType: "application/pdf",
        filename: "cv.pdf",
      }),
      extractText: async () => "TypeScript and PostgreSQL developer with 4 years backend work.",
      llmClient: {
        generateStructuredJson: async () => ({
          data: {
            skills: [
              { canonicalSkillName: "TypeScript", score: 90, evidenceSnippet: "TS work" },
              { canonicalSkillName: "PostgreSQL", score: 28, evidenceSnippet: "PG queries" },
            ],
            experience: [{ role: "SWE", company: "Beta" }],
            education: [{ institution: "New U", degree: "MSc" }],
            projects: [],
          } as any,
          provider: "gemini",
          model: "gemini-3.5-flash-lite",
          isFallbackScored: false,
        }),
      },
    });

    assert.equal(job.status, "COMPLETED");
    assert.deepEqual(deletedEvidenceWhere, {
      type: "CV_PARSED",
      candidateSkill: { candidateId: "cp-1" },
    });
    assert.equal(profileUpdated, false);

    const tsUpsert = upsertedSkills.find((u) => u.skillId === "sk-ts");
    const pgUpsert = upsertedSkills.find((u) => u.skillId === "sk-pg");
    assert.equal(tsUpsert?.update.overallScore, 82);
    assert.equal(pgUpsert?.create.overallScore, 28);
    assert.deepEqual(deletedCandidateSkillIds, ["cs-go"]);
    assert.equal(createdEvidence.length, 2);
    assert.equal(createdEvidence.find((e) => e.candidateSkillId === "cs-sk-ts")?.extractedScore, 35);
    assert.equal((job.payload as any).parsedData.source, "llm");
    assert.equal((job.payload as any).parsedData.experience.length, 1);
  });

  it("sleeps when idle, wakes on enqueue, and returns to sleep", async () => {
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    let findManyCalls = 0;
    let updateManyCalls = 0;

    (prisma.backgroundJob as any).findMany = async () => {
      findManyCalls += 1;
      return [];
    };
    (prisma.backgroundJob as any).updateMany = async () => {
      updateManyCalls += 1;
      return { count: 0 };
    };

    startCvParsingWorker({ config: { pollIntervalMs: 25 } });
    await wait(90);
    assert.equal(findManyCalls, 1);
    assert.equal(updateManyCalls, 0);

    enqueueCvParsingJob("cv-wake");
    await wait(120);
    assert.equal(findManyCalls, 2);
  });
});
