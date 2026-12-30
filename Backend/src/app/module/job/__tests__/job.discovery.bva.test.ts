import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { FakeClock } from "../../../../test/fakes";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import {
  PUBLIC_JOB_TIME_RANGE_MS,
  parsePublicJobSortBy,
  parsePublicJobTimeRange,
  resolvePublicJobOrderBy,
  resolveTimeRangeCutoff,
} from "../job.helpers";
import { JobService } from "../job.service";

describe("Job discovery helpers & BVA", () => {
  it("parses all 8 timeRange values, annually alias, and safely falls back on invalid/malformed inputs", () => {
    const valid: Array<[string, string]> = [
      ["1h", "1h"],
      ["6h", "6h"],
      ["12h", "12h"],
      ["24h", "24h"],
      ["week", "week"],
      ["month", "month"],
      ["year", "year"],
      ["annually", "year"],
      ["all", "all"],
      [" 24H ", "24h"],
      ["6h,24h", "6h"],
    ];
    for (const [input, expected] of valid) {
      assert.equal(parsePublicJobTimeRange(input), expected);
    }

    const invalid = [undefined, "", "0h", "-1h", "2h", "decade", "1h; DROP TABLE"];
    for (const input of invalid) {
      assert.equal(parsePublicJobTimeRange(input), "all");
    }
  });

  it("computes exact millisecond cutoffs for all timeline presets and null for all", () => {
    const now = new Date("2026-06-15T12:00:00.000Z");
    assert.equal(resolveTimeRangeCutoff("all", now), null);

    const presets = Object.keys(PUBLIC_JOB_TIME_RANGE_MS) as Array<
      keyof typeof PUBLIC_JOB_TIME_RANGE_MS
    >;
    assert.equal(presets.length, 7);
    for (const preset of presets) {
      const cutoff = resolveTimeRangeCutoff(preset, now);
      assert.ok(cutoff instanceof Date);
      assert.equal(
        now.getTime() - cutoff.getTime(),
        PUBLIC_JOB_TIME_RANGE_MS[preset],
      );
    }
  });

  it("parses sortBy variants, handles hyphens/duplicates, and safely falls back to newest", () => {
    assert.equal(parsePublicJobSortBy("most_applied"), "most_applied");
    assert.equal(parsePublicJobSortBy("most-applied"), "most_applied");
    assert.equal(parsePublicJobSortBy(" MOST_APPLIED "), "most_applied");
    assert.equal(parsePublicJobSortBy("least_applied"), "least_applied");
    assert.equal(parsePublicJobSortBy("least-applied"), "least_applied");
    assert.equal(parsePublicJobSortBy("best"), "best");
    assert.equal(parsePublicJobSortBy("newest"), "newest");
    assert.equal(parsePublicJobSortBy("most_applied,least_applied"), "most_applied");

    for (const bad of [undefined, "", "hot", "DROP TABLE"]) {
      assert.equal(parsePublicJobSortBy(bad), "newest");
    }
  });

  it("resolves orderBy for most_applied, least_applied, best (RAG dud), and newest with sortOrder", () => {
    assert.deepEqual(resolvePublicJobOrderBy("most_applied", "asc"), [
      { applications: { _count: "desc" } },
      { createdAt: "desc" },
      { id: "desc" },
    ]);
    assert.deepEqual(resolvePublicJobOrderBy("least_applied", "asc"), [
      { applications: { _count: "asc" } },
      { createdAt: "desc" },
      { id: "desc" },
    ]);
    assert.deepEqual(resolvePublicJobOrderBy("best", "desc"), [
      { createdAt: "desc" },
      { id: "desc" },
    ]);
    assert.deepEqual(resolvePublicJobOrderBy("newest", "asc"), [
      { createdAt: "asc" },
      { id: "asc" },
    ]);
    assert.deepEqual(resolvePublicJobOrderBy("newest", "desc"), [
      { createdAt: "desc" },
      { id: "desc" },
    ]);
  });
});

describe("JobService.getPublicJobs sortBy & timeRange BVA", () => {
  const origJobFindMany = prisma.job.findMany;
  const origJobCount = prisma.job.count;
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origAttemptFindMany = prisma.assessmentAttempt.findMany;

  afterEach(() => {
    (prisma.job as any).findMany = origJobFindMany;
    (prisma.job as any).count = origJobCount;
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.assessmentAttempt as any).findMany = origAttemptFindMany;
  });

  it("BVA: enforces exact createdAt >= cutoff boundary (cutoff-1ms excluded, cutoff & cutoff+1ms & now included)", async () => {
    const now = new Date("2026-06-15T12:00:00.000Z");
    const clock = new FakeClock(now);
    const cutoff = new Date(now.getTime() - 60 * 60 * 1000);
    let capturedWhere: any;

    (prisma.job as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      return [
        { id: "too-old", status: "ACTIVE", closesAt: null, createdAt: new Date(cutoff.getTime() - 1) },
        { id: "exact-cutoff", status: "ACTIVE", closesAt: null, createdAt: new Date(cutoff.getTime()) },
        { id: "just-inside", status: "ACTIVE", closesAt: null, createdAt: new Date(cutoff.getTime() + 1) },
        { id: "at-now", status: "ACTIVE", closesAt: null, createdAt: new Date(now.getTime()) },
      ];
    };
    (prisma.job as any).count = async () => 3;

    const res = await JobService.getPublicJobs({ timeRange: "1h" }, { clock });

    const createdAtCond = capturedWhere.AND.find((c: any) => c.createdAt?.gte instanceof Date);
    assert.ok(createdAtCond, "Expected createdAt.gte filter in where.AND");
    assert.equal(createdAtCond.createdAt.gte.getTime(), cutoff.getTime());
    assert.deepEqual(
      res.jobs.map((j) => j.id),
      ["exact-cutoff", "just-inside", "at-now"],
    );
  });

  it("omits createdAt filter for timeRange=all, undefined, empty, or invalid", async () => {
    const clock = new FakeClock("2026-06-15T12:00:00.000Z");
    for (const timeRange of ["all", undefined, "", "0h", "decade"]) {
      let capturedWhere: any;
      (prisma.job as any).findMany = async ({ where }: any) => {
        capturedWhere = where;
        return [];
      };
      (prisma.job as any).count = async () => 0;

      await JobService.getPublicJobs({ timeRange }, { clock });
      const createdAtCond = capturedWhere.AND.find((c: any) => c.createdAt !== undefined);
      assert.equal(createdAtCond, undefined, `Unexpected createdAt filter for "${String(timeRange)}"`);
    }
  });

  it("wires most_applied, least_applied, best (RAG dud), and backward-compatible sortOrder to Prisma", async () => {
    const calls: Array<{ sortBy?: string; sortOrder?: "asc" | "desc"; orderBy: any }> = [];
    (prisma.job as any).findMany = async ({ orderBy }: any) => {
      calls.push({ orderBy });
      return [];
    };
    (prisma.job as any).count = async () => 0;

    await JobService.getPublicJobs({ sortBy: "most_applied", sortOrder: "asc" });
    await JobService.getPublicJobs({ sortBy: "least-applied" });
    await JobService.getPublicJobs({ sortBy: "best" });
    await JobService.getPublicJobs({ sortOrder: "asc" });

    assert.deepEqual(calls[0].orderBy, [
      { applications: { _count: "desc" } },
      { createdAt: "desc" },
      { id: "desc" },
    ]);
    assert.deepEqual(calls[1].orderBy, [
      { applications: { _count: "asc" } },
      { createdAt: "desc" },
      { id: "desc" },
    ]);
    assert.deepEqual(calls[2].orderBy, [{ createdAt: "desc" }, { id: "desc" }]);
    assert.deepEqual(calls[3].orderBy, [{ createdAt: "asc" }, { id: "asc" }]);
  });

  it("BVA: handles combined filters + 100-char searchTerm, rejects 101 chars (400), and clamps pagination", async () => {
    const clock = new FakeClock("2026-06-15T12:00:00.000Z");
    let capturedArgs: any;
    (prisma.job as any).findMany = async (args: any) => {
      capturedArgs = args;
      return [];
    };
    (prisma.job as any).count = async () => 0;

    const okRes = await JobService.getPublicJobs(
      {
        sortBy: "most_applied",
        timeRange: "24h",
        workArrangement: "REMOTE",
        jobType: "FULL_TIME",
        experienceLevel: "MID",
        searchTerm: "a".repeat(100),
        page: 0,
        limit: 101,
      },
      { clock },
    );

    assert.equal(okRes.meta.page, 1);
    assert.equal(okRes.meta.limit, 100);
    assert.equal(capturedArgs.take, 100);
    assert.equal(capturedArgs.skip, 0);
    assert.ok(capturedArgs.where.AND.some((c: any) => c.workArrangement?.in?.includes("REMOTE")));
    assert.ok(capturedArgs.where.AND.some((c: any) => c.jobType?.in?.includes("FULL_TIME")));
    assert.ok(capturedArgs.where.AND.some((c: any) => c.experienceLevel?.in?.includes("MID")));
    assert.ok(capturedArgs.where.AND.some((c: any) => c.createdAt?.gte instanceof Date));

    const negRes = await JobService.getPublicJobs({ page: -5, limit: -1 }, { clock });
    assert.equal(negRes.meta.page, 1);
    assert.equal(negRes.meta.limit, 10);

    const highPageRes = await JobService.getPublicJobs({ page: 10_001, limit: 0 }, { clock });
    assert.equal(highPageRes.meta.page, 10_000);
    assert.equal(highPageRes.meta.limit, 10);

    await assert.rejects(
      JobService.getPublicJobs({ searchTerm: "a".repeat(101) }, { clock }),
      (e: unknown) => e instanceof AppError && e.statusCode === 400,
    );
  });

  it("WS-03: includes nested skill-name OR clause for searchTerm and omits OR clause for blank terms", async () => {
    const clock = new FakeClock("2026-12-29T09:00:00.000Z");
    let capturedWhere: any;
    (prisma.job as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      return [];
    };
    (prisma.job as any).count = async () => 0;

    await JobService.getPublicJobs({ searchTerm: "PostgreSQL" }, { clock });
    const searchOrCond = capturedWhere.AND.find(
      (c: any) => Array.isArray(c?.OR) && c.OR.some((clause: any) => clause?.title),
    );
    assert.ok(searchOrCond, "Expected searchTerm OR condition in where.AND");
    assert.deepEqual(searchOrCond.OR, [
      { title: { contains: "PostgreSQL", mode: "insensitive" } },
      { description: { contains: "PostgreSQL", mode: "insensitive" } },
      { company: { name: { contains: "PostgreSQL", mode: "insensitive" } } },
      {
        requirements: {
          some: {
            skill: {
              name: { contains: "PostgreSQL", mode: "insensitive" },
            },
          },
        },
      },
    ]);

    // Blank / whitespace-only searchTerm omits OR search clause
    for (const blank of ["", "   "]) {
      await JobService.getPublicJobs({ searchTerm: blank }, { clock });
      const blankOr = capturedWhere.AND.find(
        (c: any) => Array.isArray(c?.OR) && c.OR.some((clause: any) => clause?.title),
      );
      assert.equal(blankOr, undefined, `Expected no search OR clause for "${blank}"`);
    }

    // 100-char searchTerm includes skill-name clause; 101-char rejects 400
    const maxTerm = "s".repeat(100);
    await JobService.getPublicJobs({ searchTerm: maxTerm }, { clock });
    const maxOr = capturedWhere.AND.find(
      (c: any) => Array.isArray(c?.OR) && c.OR.some((clause: any) => clause?.title),
    );
    assert.ok(
      maxOr?.OR?.some(
        (clause: any) =>
          clause?.requirements?.some?.skill?.name?.contains === maxTerm &&
          clause?.requirements?.some?.skill?.name?.mode === "insensitive",
      ),
    );
    await assert.rejects(
      JobService.getPublicJobs({ searchTerm: "s".repeat(101) }, { clock }),
      (e: unknown) => e instanceof AppError && e.statusCode === 400,
    );
  });

  it("WS-03: getRecruiterJobs skill-name search parity, Unicode/special-char BVA, company scoping, and public exclusions", async () => {
    const clock = new FakeClock("2026-12-29T09:00:00.000Z");
    let capturedWhere: any;

    (prisma.recruiterProfile as any).findUnique = async ({ where }: any) => ({
      id: `rp-${where.userId}`,
      companyId: where.userId === "u-a" ? "company-a" : "company-b",
      company: { id: where.userId === "u-a" ? "company-a" : "company-b" },
    });
    (prisma.job as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      return [];
    };
    (prisma.job as any).count = async () => 0;
    (prisma.assessmentAttempt as any).findMany = async () => [];

    // 1. ARCHIVED + skill-name search parity
    await JobService.getRecruiterJobs("u-a", { status: "ARCHIVED", searchTerm: "PostgreSQL" });
    assert.ok(capturedWhere.AND.some((c: any) => c.companyId === "company-a"));
    assert.ok(capturedWhere.AND.some((c: any) => c.status === "ARCHIVED"));
    const recOr = capturedWhere.AND.find((c: any) => Array.isArray(c?.OR));
    assert.deepEqual(recOr?.OR, [
      { title: { contains: "PostgreSQL", mode: "insensitive" } },
      { description: { contains: "PostgreSQL", mode: "insensitive" } },
      {
        requirements: {
          some: {
            skill: {
              name: { contains: "PostgreSQL", mode: "insensitive" },
            },
          },
        },
      },
    ]);

    // 2. Omitted OR clause for undefined, "", "   "
    for (const blank of [undefined, "", "   "]) {
      await JobService.getRecruiterJobs("u-a", { searchTerm: blank });
      assert.equal(
        capturedWhere.AND.find((c: any) => Array.isArray(c?.OR)),
        undefined,
      );
    }

    // 3. Special chars & Unicode code-point counting (parity across recruiter & public search)
    for (const term of ["a", "C++", "Node.js", "SQL%", "100% remote", "\\", "বাঙালি", "日本語", "🚀".repeat(100)]) {
      await JobService.getRecruiterJobs("u-a", { searchTerm: term });
      const orClause = capturedWhere.AND.find((c: any) => Array.isArray(c?.OR));
      assert.equal(
        orClause?.OR?.[2]?.requirements?.some?.skill?.name?.contains,
        term,
        `expected exact recruiter searchTerm=${term}`,
      );
      assert.equal(
        orClause?.OR?.[2]?.requirements?.some?.skill?.name?.mode,
        "insensitive",
        `expected insensitive recruiter mode for searchTerm=${term}`,
      );

      await JobService.getPublicJobs({ searchTerm: term }, { clock });
      const pubOrClause = capturedWhere.AND.find(
        (c: any) => Array.isArray(c?.OR) && c.OR.some((clause: any) => clause?.title),
      );
      assert.equal(
        pubOrClause?.OR?.[3]?.requirements?.some?.skill?.name?.contains,
        term,
        `expected exact public searchTerm=${term}`,
      );
      assert.equal(
        pubOrClause?.OR?.[3]?.requirements?.some?.skill?.name?.mode,
        "insensitive",
        `expected insensitive public mode for searchTerm=${term}`,
      );
    }
    for (const tooLong of ["s".repeat(101), "🚀".repeat(101)]) {
      await assert.rejects(
        JobService.getRecruiterJobs("u-a", { searchTerm: tooLong }),
        (e: unknown) => e instanceof AppError && e.statusCode === 400,
      );
      await assert.rejects(
        JobService.getPublicJobs({ searchTerm: tooLong }, { clock }),
        (e: unknown) => e instanceof AppError && e.statusCode === 400,
      );
    }

    // 4. Public search keeps ACTIVE + VERIFIED + closesAt > now guards even when skill matches
    (prisma.job as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      return [
        { id: "open-match", status: "ACTIVE", closesAt: new Date("2026-12-30T00:00:00.000Z") },
        { id: "draft-match", status: "DRAFT", closesAt: null },
        { id: "pending-match", status: "PENDING_VERIFICATION", closesAt: null },
        { id: "closed-match", status: "CLOSED", closesAt: null },
        { id: "archived-match", status: "ARCHIVED", closesAt: null },
        { id: "expired-match", status: "ACTIVE", closesAt: new Date("2026-12-29T09:00:00.000Z") },
      ];
    };
    (prisma.job as any).count = async () => 1;
    const pub = await JobService.getPublicJobs({ searchTerm: "PostgreSQL" }, { clock });
    assert.ok(capturedWhere.AND.some((c: any) => c.status === "ACTIVE"));
    assert.ok(capturedWhere.AND.some((c: any) => c.company?.verificationStatus === "VERIFIED"));
    assert.deepEqual(pub.jobs.map((j) => j.id), ["open-match"]);
  });

  it("WS-03 Stress: 50 concurrent getRecruiterJobs/getPublicJobs calls stay isolated with accurate meta.totalPages", async () => {
    const clock = new FakeClock("2026-12-29T09:00:00.000Z");
    const dataset = Array.from({ length: 24 }, (_, i) => ({
      id: `job-${i}`,
      companyId: i % 2 === 0 ? "company-a" : "company-b",
      status: i % 4 === 0 ? "ARCHIVED" : "ACTIVE",
      title: `Role ${i}`,
      description: `Description ${i}`,
      closesAt: null,
      createdAt: new Date(Date.UTC(2026, 11, 29, 8, 0, i)),
      company: { verificationStatus: "VERIFIED" },
      requirements: [{ skill: { name: i % 3 === 0 ? "PostgreSQL" : "TypeScript" } }],
    }));

    (prisma.recruiterProfile as any).findUnique = async ({ where }: any) => ({
      id: `rp-${where.userId}`,
      companyId: where.userId === "u-a" ? "company-a" : "company-b",
      company: { id: where.userId === "u-a" ? "company-a" : "company-b" },
    });
    (prisma.assessmentAttempt as any).findMany = async () => [];

    const filterRows = (where: any) =>
      dataset.filter((row) =>
        (where.AND as any[]).every((cond) => {
          if (cond.companyId) return row.companyId === cond.companyId;
          if (cond.status) return row.status === cond.status;
          if (cond.company?.verificationStatus) {
            return row.company.verificationStatus === cond.company.verificationStatus;
          }
          if (Array.isArray(cond.OR)) {
            return cond.OR.some((clause: any) => {
              if (clause.closesAt === null) return row.closesAt === null;
              const needle: string | undefined =
                clause.title?.contains ?? clause.requirements?.some?.skill?.name?.contains;
              if (!needle) return false;
              const lower = needle.toLowerCase();
              return (
                row.title.toLowerCase().includes(lower) ||
                row.requirements.some((r) => r.skill.name.toLowerCase().includes(lower))
              );
            });
          }
          return true;
        }),
      );

    (prisma.job as any).findMany = async ({ where, skip, take }: any) =>
      filterRows(where).slice(skip, skip + take);
    (prisma.job as any).count = async ({ where }: any) => filterRows(where).length;

    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) => {
        const page = (i % 10) + 1;
        const searchTerm = i % 2 === 0 ? "PostgreSQL" : "TypeScript";
        if (i < 25) {
          const userId = i % 2 === 0 ? "u-a" : "u-b";
          const expectedCompany = userId === "u-a" ? "company-a" : "company-b";
          return JobService.getRecruiterJobs(userId, {
            status: "ARCHIVED",
            searchTerm,
            page,
            limit: 2,
          }).then((res) => ({ kind: "recruiter" as const, expectedCompany, res }));
        }
        return JobService.getPublicJobs({ searchTerm, page, limit: 3 }, { clock }).then((res) => ({
          kind: "public" as const,
          expectedCompany: null,
          res,
        }));
      }),
    );

    assert.equal(results.length, 50);
    for (const item of results) {
      assert.equal(
        item.res.meta.totalPages,
        Math.ceil(item.res.meta.total / item.res.meta.limit),
      );
      if (item.kind === "recruiter") {
        for (const job of item.res.jobs) {
          assert.equal(job.companyId, item.expectedCompany);
          assert.equal(job.status, "ARCHIVED");
        }
      } else {
        for (const job of item.res.jobs) {
          assert.equal(job.status, "ACTIVE");
        }
      }
    }
  });
});
