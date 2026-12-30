import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import config from "../../../config";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import {
  detectExperienceLevel,
  extractSkillsDeterministically,
  mapExperienceLevelToEnum,
  normalizeWeightsTo100,
  parseJDWithGemini,
} from "../job.helpers";
import { JobService } from "../job.service";
import { JobValidation } from "../job.validation";

const SKILL_UUID_1 = "11111111-1111-4111-8111-111111111111";
const SKILL_UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("JobValidation", () => {
  it("rejects duplicate skillIds, non-positive weights, and empty PATCH bodies", () => {
    assert.equal(
      JobValidation.setJobRequirementsZodSchema.safeParse({
        requirements: [
          { skillId: SKILL_UUID_1, weight: 50, minThreshold: 60 },
          { skillId: SKILL_UUID_1, weight: 50, minThreshold: 60 },
        ],
      }).success,
      false,
    );

    assert.equal(
      JobValidation.setJobRequirementsZodSchema.safeParse({
        requirements: [{ skillId: SKILL_UUID_1, weight: 0, minThreshold: 60 }],
      }).success,
      false,
    );

    assert.equal(JobValidation.updateJobZodSchema.safeParse({}).success, false);
  });

  it("rejects rolled-over invalid calendar dates while accepting leap days and timezone-offset ISOs", () => {
    const validCreateBase = {
      title: "Senior Backend Engineer",
      description: "Build and operate distributed backend services with TypeScript.",
    };

    for (const invalidDate of ["2026-02-31", "2026-02-29"]) {
      assert.equal(
        JobValidation.createJobZodSchema.safeParse({
          ...validCreateBase,
          closesAt: invalidDate,
        }).success,
        false,
        `expected createJobZodSchema to reject ${invalidDate}`,
      );
      assert.equal(
        JobValidation.updateJobZodSchema.safeParse({ closesAt: invalidDate }).success,
        false,
        `expected updateJobZodSchema to reject ${invalidDate}`,
      );
    }

    for (const validDate of [
      "2028-02-29",
      "2026-02-28T23:00:00-05:00",
      "2026-12-29T23:59:59.999+06:00",
      "2026-12-29T23:59:59.999-08:00",
      "1970-01-01T00:00:00.000Z",
      new Date(0),
      null,
      undefined,
    ]) {
      assert.equal(
        JobValidation.createJobZodSchema.safeParse({
          ...validCreateBase,
          closesAt: validDate,
        }).success,
        true,
        `expected createJobZodSchema to accept ${String(validDate)}`,
      );
      assert.equal(
        JobValidation.updateJobZodSchema.safeParse(
          validDate === undefined
            ? { title: "Valid Update Title" }
            : { closesAt: validDate },
        ).success,
        true,
        `expected updateJobZodSchema to accept ${String(validDate)}`,
      );
    }

    for (const invalidDate of [
      "",
      "   ",
      "2028-02-30",
      "2026-13-01",
      "2026-00-10",
      "2026-04-31",
      "not-a-date",
      "2026-12-29T25:00:00Z",
      "NaN",
      new Date(Number.NaN),
    ]) {
      assert.equal(
        JobValidation.createJobZodSchema.safeParse({
          ...validCreateBase,
          closesAt: invalidDate,
        }).success,
        false,
        `expected createJobZodSchema to reject ${String(invalidDate)}`,
      );
      assert.equal(
        JobValidation.updateJobZodSchema.safeParse({ closesAt: invalidDate }).success,
        false,
        `expected updateJobZodSchema to reject ${String(invalidDate)}`,
      );
    }
  });
});

describe("job.helpers JD parser", () => {
  const catalog = [
    { id: SKILL_UUID_1, name: "TypeScript", aliases: ["TS"], category: "Language" },
    { id: SKILL_UUID_2, name: "Node.js", aliases: ["NodeJS"], category: "Backend" },
    {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Docker",
      aliases: ["Dockerfile"],
      category: "DevOps",
    },
  ];

  it("extracts skills via names/aliases, detects preferred skills, and normalizes weights to 100", () => {
    const jd =
      "Senior Backend Engineer (5+ years). Strong NodeJS and TS required. Bonus: Docker experience is preferred.";
    const parsed = extractSkillsDeterministically(jd, catalog);

    assert.equal(parsed.source, "taxonomy");
    assert.equal(parsed.experienceLevel, "Senior");
    assert.equal(parsed.experienceLevelEnum, "SENIOR");
    assert.equal(parsed.suggestedRequirements.length, 3);

    const docker = parsed.suggestedRequirements.find((r) => r.skillName === "Docker");
    assert.equal(docker?.isPreferred, true);

    const weightSum = parsed.suggestedRequirements.reduce(
      (sum, r) => sum + r.suggestedWeight,
      0,
    );
    assert.equal(Number(weightSum.toFixed(2)), 100);
  });

  it("handles experience level detection and weight normalization edge cases", () => {
    assert.equal(detectExperienceLevel("Looking for a Junior Developer"), "Junior / Entry-Level");
    assert.equal(detectExperienceLevel("Principal Architect role"), "Staff / Principal");
    const norm = normalizeWeightsTo100([
      { suggestedWeight: 1 },
      { suggestedWeight: 1 },
      { suggestedWeight: 1 },
    ]);
    const total = norm.reduce((s, i) => s + i.suggestedWeight, 0);
    assert.equal(Number(total.toFixed(2)), 100);
  });

  it("WS-03: maps raw experience level labels to canonical ExperienceLevel enum values", () => {
    const validEnumValues = new Set(["ENTRY", "MID", "SENIOR", "STAFF"]);
    const cases: Array<[string | null | undefined, string]> = [
      [undefined, "MID"],
      [null, "MID"],
      ["", "MID"],
      ["   ", "MID"],
      ["ENTRY", "ENTRY"],
      ["entry level", "ENTRY"],
      ["Junior / Entry-Level", "ENTRY"],
      ["0-2 years", "ENTRY"],
      ["1 year", "ENTRY"],
      ["1+ years", "ENTRY"],
      ["2 years", "MID"],
      ["2-4 years", "MID"],
      ["3+ years", "MID"],
      ["4 years", "MID"],
      ["Mid-Level", "MID"],
      ["5 years", "SENIOR"],
      ["5+ years", "SENIOR"],
      ["6 years", "SENIOR"],
      ["9+ years", "SENIOR"],
      ["Senior", "SENIOR"],
      ["  senior  ", "SENIOR"],
      ["sr", "SENIOR"],
      ["sr.", "SENIOR"],
      ["Sr. Backend", "SENIOR"],
      ["Lead", "SENIOR"],
      ["10 years", "STAFF"],
      ["10+ years", "STAFF"],
      ["12+ years", "STAFF"],
      ["15+ years", "STAFF"],
      ["5-10+ years", "STAFF"],
      ["C-level", "STAFF"],
      ["VP / Staff / Principal", "STAFF"],
      ["Staff / Principal", "STAFF"],
      ["Principal", "STAFF"],
      ["jr", "ENTRY"],
      ["jr.", "ENTRY"],
      ["Unknown", "MID"],
      // Explicit precedence matrix: STAFF > SENIOR > MID > ENTRY
      ["Senior Principal Architect", "STAFF"],
      ["Junior Senior Engineer", "SENIOR"],
      ["Entry Mid Developer", "MID"],
      ["Junior 5+ years", "SENIOR"],
      ["10+ years intern", "STAFF"],
      ["0 years", "ENTRY"],
      ["100 years", "STAFF"],
    ];
    for (const [input, expected] of cases) {
      const actual = mapExperienceLevelToEnum(input);
      assert.ok(validEnumValues.has(actual));
      assert.equal(
        actual,
        expected,
        `mapExperienceLevelToEnum(${JSON.stringify(input)})`,
      );
    }

    const staff = extractSkillsDeterministically("Staff Principal Engineer with TS", catalog);
    assert.equal(staff.experienceLevel, "Staff / Principal");
    assert.equal(staff.experienceLevelEnum, "STAFF");
    assert.ok(validEnumValues.has(staff.experienceLevelEnum));

    const junior = extractSkillsDeterministically("Junior Developer using NodeJS", catalog);
    assert.equal(junior.experienceLevel, "Junior / Entry-Level");
    assert.equal(junior.experienceLevelEnum, "ENTRY");
    assert.ok(validEnumValues.has(junior.experienceLevelEnum));

    const mid = extractSkillsDeterministically("Backend Developer working with TS", catalog);
    assert.equal(mid.experienceLevel, "Mid-Level");
    assert.equal(mid.experienceLevelEnum, "MID");
    assert.ok(validEnumValues.has(mid.experienceLevelEnum));
  });

  it("WS-03 Stress: mapExperienceLevelToEnum is ReDoS-safe on adversarial inputs", () => {
    const validEnumValues = new Set(["ENTRY", "MID", "SENIOR", "STAFF"]);
    const adversarial = [
      "1".repeat(50_000) + " years",
      "a".repeat(50_000) + "+",
      "0-".repeat(25_000) + "x",
      " ".repeat(100_000),
    ];
    for (const input of adversarial) {
      const start = performance.now();
      const result = mapExperienceLevelToEnum(input);
      const elapsedMs = performance.now() - start;
      assert.ok(validEnumValues.has(result));
      assert.ok(
        elapsedMs < 50,
        `ReDoS guard failed (${elapsedMs.toFixed(1)}ms) for length=${input.length}`,
      );
    }
  });
});

describe("JobService verification gate & lifecycle", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origJobFindFirst = prisma.job.findFirst;
  const origJobCreate = prisma.job.create;
  const origJobUpdate = prisma.job.update;
  const origSkillFindMany = prisma.skill.findMany;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.job as any).findFirst = origJobFindFirst;
    (prisma.job as any).create = origJobCreate;
    (prisma.job as any).update = origJobUpdate;
    (prisma.skill as any).findMany = origSkillFindMany;
    (prisma as any).$transaction = origTransaction;
  });

  it("allows DRAFT jobs for unverified companies, but blocks ACTIVE with 403", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "PENDING" },
    });
    (prisma.job as any).create = async ({ data }: any) => ({
      id: "job-1",
      status: data.status,
      title: data.title,
    });

    const draft = await JobService.createJob("u1", {
      title: "Backend Engineer",
      description: "Build scalable TypeScript services and APIs for TalentGraph.",
      status: "DRAFT",
    });
    assert.equal(draft.status, "DRAFT");

    await assert.rejects(
      JobService.createJob("u1", {
        title: "Backend Engineer",
        description: "Build scalable TypeScript services and APIs for TalentGraph.",
        status: "ACTIVE",
        requirements: [{ skillId: SKILL_UUID_1, weight: 100, minThreshold: 60 }],
      }),
      (e: AppError) => e.statusCode === 403,
    );
  });

  it("blocks publishing ACTIVE on a VERIFIED company when 0 requirements exist (400)", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });

    await assert.rejects(
      JobService.createJob("u1", {
        title: "Backend Engineer",
        description: "Build scalable TypeScript services and APIs for TalentGraph.",
        status: "ACTIVE",
      }),
      (e: AppError) => e.statusCode === 400,
    );

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        $queryRaw: async () => [{ id: "job-1", status: "DRAFT", assessmentId: null, closesAt: null }],
        jobSkillRequirement: { count: async () => 0 },
        application: { count: async () => 0 },
        subscription: {
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [],
        },
        company: { update: async ({ data }: any) => data },
      });

    await assert.rejects(
      JobService.updateJob("u1", "job-1", { status: "ACTIVE" }),
      (e: AppError) => e.statusCode === 400,
    );
  });

  it("hard-deletes DRAFT job with 0 applications, and archives ACTIVE/applied jobs", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });

    let hardDeleted = false;
    (prisma.job as any).findFirst = async () => ({
      id: "job-draft",
      status: "DRAFT",
      _count: { applications: 0 },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        jobSkillRequirement: { deleteMany: async () => ({ count: 0 }) },
        job: {
          delete: async () => {
            hardDeleted = true;
            return {};
          },
        },
      });

    const delRes = await JobService.deleteOrArchiveJob("u1", "job-draft");
    assert.equal(hardDeleted, true);
    assert.equal(delRes.deleted, true);

    (prisma.job as any).findFirst = async () => ({
      id: "job-active",
      status: "ACTIVE",
      _count: { applications: 3 },
    });
    (prisma.job as any).update = async ({ data }: any) => ({
      id: "job-active",
      status: data.status,
      updatedAt: new Date(),
    });

    const archRes = await JobService.deleteOrArchiveJob("u1", "job-active");
    assert.equal(archRes.archived, true);
    assert.equal(archRes.status, "ARCHIVED");
  });

  it("permanently deletes an ARCHIVED job with 0 applications, deleting requirements before job", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });

    const ops: string[] = [];
    (prisma.job as any).findFirst = async () => ({
      id: "job-arch-empty",
      status: "ARCHIVED",
      _count: { applications: 0 },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        application: {
          count: async () => {
            ops.push("application.count");
            return 0;
          },
        },
        jobSkillRequirement: {
          deleteMany: async () => {
            ops.push("jobSkillRequirement.deleteMany");
            return { count: 2 };
          },
        },
        job: {
          delete: async () => {
            ops.push("job.delete");
            return {};
          },
        },
      });

    const res = await JobService.deleteOrArchiveJob("u1", "job-arch-empty", {
      permanent: true,
    });
    assert.equal(res.deleted, true);
    assert.equal(res.archived, false);
    assert.deepEqual(ops, [
      "application.count",
      "jobSkillRequirement.deleteMany",
      "job.delete",
    ]);
  });

  it("rejects permanent delete on non-archived jobs with 400", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });

    for (const status of ["ACTIVE", "DRAFT"] as const) {
      (prisma.job as any).findFirst = async () => ({
        id: `job-${status.toLowerCase()}`,
        status,
        _count: { applications: 0 },
      });

      await assert.rejects(
        () =>
          JobService.deleteOrArchiveJob("u1", `job-${status.toLowerCase()}`, {
            permanent: true,
          }),
        (err: unknown) =>
          err instanceof Error &&
          "statusCode" in err &&
          (err as { statusCode?: number }).statusCode === 400,
      );
    }
  });

  it("rejects permanent delete on ARCHIVED job with applications (409) without calling job.delete", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });

    let deleteCalled = false;
    (prisma.job as any).findFirst = async () => ({
      id: "job-arch-applied",
      status: "ARCHIVED",
      _count: { applications: 2 },
    });
    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        jobSkillRequirement: { deleteMany: async () => ({ count: 0 }) },
        job: {
          delete: async () => {
            deleteCalled = true;
            return {};
          },
        },
      });

    await assert.rejects(
      () =>
        JobService.deleteOrArchiveJob("u1", "job-arch-applied", {
          permanent: true,
        }),
      (err: unknown) =>
        err instanceof Error &&
        "statusCode" in err &&
        (err as { statusCode?: number }).statusCode === 409,
    );
    assert.equal(deleteCalled, false);
  });

  it("maps Prisma P2003 foreign key race error to 409 on permanent delete", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
      company: { id: "c1", verificationStatus: "VERIFIED" },
    });

    (prisma.job as any).findFirst = async () => ({
      id: "job-arch-fk-race",
      status: "ARCHIVED",
      _count: { applications: 0 },
    });
    (prisma as any).$transaction = async () => {
      const fkErr = Object.assign(new Error("Foreign key constraint failed"), {
        code: "P2003",
      });
      throw fkErr;
    };

    await assert.rejects(
      () =>
        JobService.deleteOrArchiveJob("u1", "job-arch-fk-race", {
          permanent: true,
        }),
      (err: unknown) =>
        err instanceof Error &&
        "statusCode" in err &&
        (err as { statusCode?: number }).statusCode === 409,
    );
  });
});

describe("parseJDWithGemini strict backup key fallback", () => {
  const originalFetch = globalThis.fetch;
  const savedConfig = {
    gemini_api_key: config.gemini_api_key,
    gemini_api_key_fallback: config.gemini_api_key_fallback,
    gemini_model: config.gemini_model,
  };
  const catalog = [
    { id: SKILL_UUID_1, name: "TypeScript", aliases: ["TS"], category: "Language" },
    { id: SKILL_UUID_2, name: "Node.js", aliases: ["NodeJS"], category: "Backend" },
  ];

  afterEach(() => {
    globalThis.fetch = originalFetch;
    Object.assign(config, savedConfig);
  });

  const makeGeminiJdOk = (skills: Array<{ name: string; weight: number; minThreshold: number; isPreferred: boolean }>) =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    experienceLevel: "Senior",
                    skills,
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );

  it("uses primary GEMINI_API_KEY first and never calls backup key when primary succeeds", async () => {
    config.gemini_api_key = "primary-jd-key";
    config.gemini_api_key_fallback = "backup-jd-key";
    config.gemini_model = "gemini-4-hydrogen";

    const usedKeys: string[] = [];
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      usedKeys.push(headers.get("x-goog-api-key") ?? "");
      return makeGeminiJdOk([
        { name: "TypeScript", weight: 60, minThreshold: 70, isPreferred: false },
      ]);
    }) as typeof fetch;

    const result = await parseJDWithGemini("Senior TypeScript engineer", catalog);
    assert.equal(result?.source, "gemini");
    assert.equal(result?.experienceLevel, "Senior");
    assert.equal(result?.experienceLevelEnum, "SENIOR");
    assert.deepEqual(usedKeys, ["primary-jd-key"]);
  });

  it("falls back strictly to GEMINI_API_KEY_1 via x-goog-api-key header when primary returns 429", async () => {
    config.gemini_api_key = "primary-jd-key";
    config.gemini_api_key_fallback = "backup-jd-key";
    config.gemini_model = "gemini-4-hydrogen";

    const usedKeys: string[] = [];
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const apiKey = headers.get("x-goog-api-key") ?? "";
      usedKeys.push(apiKey);
      if (apiKey === "primary-jd-key") {
        return new Response("Quota exceeded", { status: 429 });
      }
      return makeGeminiJdOk([
        { name: "Node.js", weight: 50, minThreshold: 60, isPreferred: false },
      ]);
    }) as typeof fetch;

    const result = await parseJDWithGemini("Senior Node.js engineer", catalog);
    assert.equal(result?.source, "gemini");
    assert.equal(result?.suggestedRequirements[0]?.skillName, "Node.js");
    assert.deepEqual(usedKeys, ["primary-jd-key", "backup-jd-key"]);
  });

  it("uses backup key when primary key is unset", async () => {
    config.gemini_api_key = "";
    config.gemini_api_key_fallback = "backup-jd-key";
    config.gemini_model = "gemini-4-hydrogen";

    const usedKeys: string[] = [];
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      usedKeys.push(headers.get("x-goog-api-key") ?? "");
      return makeGeminiJdOk([
        { name: "TypeScript", weight: 100, minThreshold: 65, isPreferred: false },
      ]);
    }) as typeof fetch;

    const result = await parseJDWithGemini("TypeScript developer", catalog);
    assert.equal(result?.source, "gemini");
    assert.deepEqual(usedKeys, ["backup-jd-key"]);
  });

  it("returns null when both primary and backup keys fail", async () => {
    config.gemini_api_key = "primary-jd-key";
    config.gemini_api_key_fallback = "backup-jd-key";
    config.gemini_model = "gemini-4-hydrogen";

    const usedKeys: string[] = [];
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      usedKeys.push(headers.get("x-goog-api-key") ?? "");
      return new Response("Quota exceeded", { status: 429 });
    }) as typeof fetch;

    const result = await parseJDWithGemini("Senior TypeScript engineer", catalog);
    assert.equal(result, null);
    assert.deepEqual(usedKeys, ["primary-jd-key", "backup-jd-key"]);
  });

  it("WS-03: maps all Gemini experienceLevel outputs strictly to ExperienceLevel enum", async () => {
    config.gemini_api_key = "primary-jd-key";
    config.gemini_api_key_fallback = "";
    config.gemini_model = "gemini-4-hydrogen";

    const validEnumValues = new Set(["ENTRY", "MID", "SENIOR", "STAFF"]);
    const cases: Array<[string, string]> = [
      ["0-2 years", "ENTRY"],
      ["Unknown", "MID"],
      ["5+ years", "SENIOR"],
      ["10+ years", "STAFF"],
      ["C-level", "STAFF"],
    ];

    for (const [experienceLevel, expectedEnum] of cases) {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        experienceLevel,
                        skills: [
                          { name: "TypeScript", weight: 100, minThreshold: 60, isPreferred: false },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        )) as typeof fetch;

      const result = await parseJDWithGemini("TypeScript engineer", catalog);
      assert.equal(result?.source, "gemini");
      assert.ok(result && validEnumValues.has(result.experienceLevelEnum));
      assert.equal(result?.experienceLevelEnum, expectedEnum, `raw=${experienceLevel}`);
    }
  });
});
