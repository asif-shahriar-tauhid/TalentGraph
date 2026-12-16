import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { z } from "zod";
import { FakeCloudinary, FakeGitHub } from "../fakes";
import {
  MINIMAL_M4A_BYTES,
  MINIMAL_PDF_BYTES,
  MINIMAL_PNG_BYTES,
  seedAssessmentTemplate,
  seedCandidate,
  seedJob,
  seedRecruiterWithCompany,
  seedSkill,
  startTestServer,
  type TestServerHandle,
} from "../integration/testHarness";

const envelopeSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    success: z.literal(true),
    statusCode: z.number().int(),
    message: z.string(),
    data: dataSchema,
  });

const metaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

const errorEnvelopeSchema = z.object({
  success: z.literal(false),
  statusCode: z.number().int().min(400).max(599),
  message: z.string().min(1),
  errorSources: z
    .array(
      z.object({
        path: z.union([z.string(), z.number()]),
        message: z.string(),
      }),
    )
    .optional(),
});

const isoDateString = z.string().refine((v) => !Number.isNaN(Date.parse(v)), {
  message: "Expected valid ISO8601 date string",
});

const sanitizedUserSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  email: z.string().email(),
  role: z.enum(["CANDIDATE", "RECRUITER", "SUB_RECRUITER", "SYSTEM_ADMIN"]),
  status: z.enum(["ACTIVE", "BLOCKED", "DELETED"]),
  authProvider: z.enum(["CREDENTIAL", "GITHUB", "GOOGLE"]),
  emailVerified: z.boolean(),
  needPasswordChange: z.boolean(),
  githubId: z.string().nullable(),
  imageUrl: z.string(),
  imagePublicId: z.string(),
  isAssessmentBanned: z.boolean(),
  isDeleted: z.boolean(),
  deletedAt: isoDateString.nullable(),
  createdAt: isoDateString,
  updatedAt: isoDateString,
  isGithubConnected: z.boolean(),
  candidateProfile: z
    .object({
      id: z.string().min(1),
      userId: z.string().min(1),
      name: z.string(),
      headline: z.string(),
      cvUrl: z.string(),
      subscriptionTier: z.string(),
    })
    .passthrough()
    .nullable(),
});

const jobSchema = z.object({
  id: z.string().min(1),
  companyId: z.string().min(1),
  recruiterId: z.string().min(1),
  title: z.string(),
  description: z.string(),
  status: z.string(),
  assessmentId: z.string().nullable(),
  workArrangement: z.string().nullable(),
  location: z.string().nullable(),
  jobType: z.string().nullable(),
  experienceLevel: z.string().nullable(),
  responsibilities: z.array(z.string()),
  eligibilityNotes: z.string().nullable(),
  closesAt: isoDateString.nullable(),
  createdAt: isoDateString,
  updatedAt: isoDateString,
  company: z.object({
    id: z.string().min(1),
    name: z.string(),
    description: z.string(),
    website: z.string(),
    logoUrl: z.string(),
    verificationStatus: z.string(),
  }),
  assessment: z
    .object({
      id: z.string().min(1),
      title: z.string(),
      description: z.string(),
      overallDurationSecs: z.number(),
      startsAt: isoDateString.nullable(),
      endsAt: isoDateString.nullable(),
      _count: z.object({ questions: z.number().int() }),
    })
    .nullable(),
  requirements: z.array(
    z.object({
      id: z.string(),
      jobId: z.string(),
      skillId: z.string(),
      weight: z.number(),
      minThreshold: z.number(),
      isPreferred: z.boolean(),
      skill: z.object({
        id: z.string(),
        name: z.string(),
        category: z.string(),
        aliases: z.array(z.string()),
      }),
    }),
  ),
  _count: z.object({
    applications: z.number().int(),
    requirements: z.number().int(),
  }),
});

const percentileItemSchema = z.object({
  skillId: z.string(),
  skillName: z.string(),
  percentile: z.number().int().min(0).max(99).nullable(),
  isAvailable: z.boolean(),
  eligibleCohortSize: z.number().int().min(0),
  minCohortRequired: z.number().int().min(1),
  badge: z.string(),
});

describe("MobileApp <-> Backend HTTP Contracts", () => {
  let srv: TestServerHandle;
  let fakeGh: FakeGitHub;
  let fakeCloud: FakeCloudinary;
  let ghHandle: { restore: () => void };
  let cloudHandle: { restore: () => void };

  before(async () => {
    srv = await startTestServer();
    fakeGh = new FakeGitHub();
    fakeCloud = new FakeCloudinary();
    ghHandle = fakeGh.install();
    cloudHandle = fakeCloud.install();
  });

  beforeEach(async () => {
    await srv.resetState();
    fakeGh.reset();
    fakeCloud.reset();
  });

  after(async () => {
    ghHandle.restore();
    cloudHandle.restore();
    await srv.close();
  });

  it("1-6. Auth endpoints match MobileApp contracts (github/url, callback, github, me, refresh-token, logout)", async () => {
    // 1. GET /api/v1/auth/github/url
    const urlRes = await fetch(`${srv.baseUrl}/api/v1/auth/github/url?state=mobile-state-123`);
    assert.equal(urlRes.status, 200);
    const urlParsed = envelopeSchema(z.object({ url: z.string().url() })).parse(
      await urlRes.json(),
    );
    assert.ok(urlParsed.data.url.includes("state=mobile-state-123"));

    // 2. GET /api/v1/auth/github/callback (mobile 302 redirect)
    const cbOk = await fetch(
      `${srv.baseUrl}/api/v1/auth/github/callback?code=gh_code_1&state=mobile-state-123`,
      { redirect: "manual" },
    );
    assert.equal(cbOk.status, 302);
    const locOk = cbOk.headers.get("location") ?? "";
    assert.ok(locOk.startsWith("talentgraph://auth/callback?"));
    assert.ok(locOk.includes("code=gh_code_1") && locOk.includes("state=mobile-state-123"));

    const cbErr = await fetch(
      `${srv.baseUrl}/api/v1/auth/github/callback?error=access_denied&state=mobile-state-123`,
      { redirect: "manual" },
    );
    assert.equal(cbErr.status, 302);
    assert.ok((cbErr.headers.get("location") ?? "").includes("error="));

    // 3. POST /api/v1/auth/github (200 + 400 validation)
    const ghBad = await fetch(`${srv.baseUrl}/api/v1/auth/github`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "" }),
    });
    assert.equal(ghBad.status, 400);
    const ghBadErr = errorEnvelopeSchema.parse(await ghBad.json());
    assert.ok(Array.isArray(ghBadErr.errorSources));

    const ghOk = await fetch(`${srv.baseUrl}/api/v1/auth/github`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "valid_code", role: "CANDIDATE" }),
    });
    assert.equal(ghOk.status, 200);
    const ghBody = envelopeSchema(
      z.object({
        user: sanitizedUserSchema,
        accessToken: z.string().min(10),
        refreshToken: z.string().min(10),
      }),
    ).parse(await ghOk.json());
    assert.equal("password" in ghBody.data.user, false);
    assert.equal("githubToken" in ghBody.data.user, false);

    // 4. GET /api/v1/auth/me (401 unauth + 200)
    const meUnauth = await fetch(`${srv.baseUrl}/api/v1/auth/me`);
    assert.equal(meUnauth.status, 401);
    errorEnvelopeSchema.parse(await meUnauth.json());

    const meOk = await fetch(`${srv.baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${ghBody.data.accessToken}` },
    });
    assert.equal(meOk.status, 200);
    envelopeSchema(
      sanitizedUserSchema.extend({
        recruiterProfile: z.unknown().nullable(),
      }),
    ).parse(await meOk.json());

    // 5. POST /api/v1/auth/refresh-token (401 missing + 200)
    const refMissing = await fetch(`${srv.baseUrl}/api/v1/auth/refresh-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(refMissing.status, 401);
    errorEnvelopeSchema.parse(await refMissing.json());

    const refOk = await fetch(`${srv.baseUrl}/api/v1/auth/refresh-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: ghBody.data.refreshToken }),
    });
    assert.equal(refOk.status, 200);
    const refBody = envelopeSchema(
      z.object({ accessToken: z.string().min(10), refreshToken: z.string().min(10) }),
    ).parse(await refOk.json());

    // 6. POST /api/v1/auth/logout (200)
    const logoutRes = await fetch(`${srv.baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: refBody.data.refreshToken }),
    });
    assert.equal(logoutRes.status, 200);
    envelopeSchema(z.null()).parse(await logoutRes.json());
  });

  it("7-13. Jobs, Applications, Percentiles, and Candidate Profile endpoints match MobileApp contracts", async () => {
    const candidate = await seedCandidate({ cvUrl: "https://res.cloudinary.com/testcloud/raw/upload/v1/candidate_cvs/saved.pdf" });
    const { company, recruiter } = await seedRecruiterWithCompany();
    const skill = await seedSkill("Go");
    const template = await seedAssessmentTemplate({ companyId: company.id, recruiterId: recruiter.id });
    const job = await seedJob({
      companyId: company.id,
      recruiterId: recruiter.id,
      skillId: skill.id,
      assessmentId: template.id,
    });

    // 7. GET /api/v1/jobs
    const jobsRes = await fetch(`${srv.baseUrl}/api/v1/jobs?page=1&limit=100`);
    assert.equal(jobsRes.status, 200);
    envelopeSchema(z.array(jobSchema))
      .extend({ meta: metaSchema })
      .parse(await jobsRes.json());

    // 8. GET /api/v1/jobs/:id (200 + 404)
    const jobOk = await fetch(`${srv.baseUrl}/api/v1/jobs/${job.id}`);
    assert.equal(jobOk.status, 200);
    envelopeSchema(jobSchema).parse(await jobOk.json());

    const jobMissing = await fetch(`${srv.baseUrl}/api/v1/jobs/missing-id`);
    assert.equal(jobMissing.status, 404);
    errorEnvelopeSchema.parse(await jobMissing.json());

    // 9. POST /api/v1/applications (400 bad UUID + 201 multipart + 409 duplicate)
    const badApply = new FormData();
    badApply.append("jobId", "not-a-uuid");
    const badApplyRes = await fetch(`${srv.baseUrl}/api/v1/applications`, {
      method: "POST",
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
      body: badApply,
    });
    assert.equal(badApplyRes.status, 400);
    errorEnvelopeSchema.parse(await badApplyRes.json());

    const goodApply = new FormData();
    goodApply.append("jobId", job.id);
    goodApply.append("cv", new Blob([MINIMAL_PDF_BYTES], { type: "application/pdf" }), "cv.pdf");
    const applyRes = await fetch(`${srv.baseUrl}/api/v1/applications`, {
      method: "POST",
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
      body: goodApply,
    });
    assert.equal(applyRes.status, 201);
    const createdApp = envelopeSchema(
      z.object({
        id: z.string().min(1),
        jobId: z.string(),
        candidateId: z.string(),
        status: z.string(),
        cvSnapshotUrl: z.string(),
        matchScore: z.number(),
        perSkillBreakdown: z.array(z.unknown()),
        matchExplanation: z.string(),
        createdAt: isoDateString,
        updatedAt: isoDateString,
        job: z.object({
          id: z.string(),
          title: z.string(),
          status: z.string(),
          assessmentId: z.string().nullable(),
          assessment: z.unknown().nullable(),
          company: z.object({ id: z.string(), name: z.string(), logoUrl: z.string(), verificationStatus: z.string() }),
        }),
      }),
    ).parse(await applyRes.json());

    const dupApply = new FormData();
    dupApply.append("jobId", job.id);
    const dupApplyRes = await fetch(`${srv.baseUrl}/api/v1/applications`, {
      method: "POST",
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
      body: dupApply,
    });
    assert.equal(dupApplyRes.status, 409);
    errorEnvelopeSchema.parse(await dupApplyRes.json());

    // 10. GET /api/v1/candidate/applications
    const listAppsRes = await fetch(`${srv.baseUrl}/api/v1/candidate/applications?page=1&limit=100`, {
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(listAppsRes.status, 200);
    envelopeSchema(
      z.array(
        z.object({
          id: z.string(),
          jobId: z.string(),
          status: z.string(),
          matchScore: z.number(),
          perSkillBreakdown: z.array(z.unknown()),
          job: z.object({
            id: z.string(),
            title: z.string(),
            location: z.string().nullable(),
            workArrangement: z.string().nullable(),
            jobType: z.string().nullable(),
            assessment: z
              .object({
                id: z.string(),
                title: z.string(),
                overallDurationSecs: z.number(),
                startsAt: isoDateString.nullable(),
                endsAt: isoDateString.nullable(),
                serverNow: isoDateString,
                questionCount: z.number().int(),
                maxPossibleScore: z.number(),
              })
              .nullable(),
          }),
          assessmentAttempts: z.array(z.unknown()),
        }),
      ),
    )
      .extend({ meta: metaSchema.extend({ serverNow: isoDateString }) })
      .parse(await listAppsRes.json());

    // 11. GET /api/v1/candidate/applications/:id (200 + 404)
    const appDetailRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/applications/${createdApp.data.id}`,
      { headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(appDetailRes.status, 200);
    envelopeSchema(
      z.object({
        id: z.string(),
        serverNow: isoDateString,
        hasEnoughCohortData: z.boolean(),
        percentiles: z.array(percentileItemSchema),
        assessmentAttempts: z.array(z.unknown()),
      }),
    ).parse(await appDetailRes.json());

    const appMissing = await fetch(`${srv.baseUrl}/api/v1/candidate/applications/missing-id`, {
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(appMissing.status, 404);
    errorEnvelopeSchema.parse(await appMissing.json());

    // 12. GET /api/v1/applications/:id/percentiles (200 + 404)
    const pctRes = await fetch(
      `${srv.baseUrl}/api/v1/applications/${createdApp.data.id}/percentiles`,
      { headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(pctRes.status, 200);
    envelopeSchema(
      z.object({
        applicationId: z.string(),
        jobId: z.string(),
        hasEnoughCohortData: z.boolean(),
        percentiles: z.array(percentileItemSchema),
      }),
    ).parse(await pctRes.json());

    const pctMissing = await fetch(`${srv.baseUrl}/api/v1/applications/missing-id/percentiles`, {
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(pctMissing.status, 404);
    errorEnvelopeSchema.parse(await pctMissing.json());

    // 13. GET /api/v1/candidate/profile (200)
    const profileRes = await fetch(`${srv.baseUrl}/api/v1/candidate/profile`, {
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(profileRes.status, 200);
    envelopeSchema(
      z.object({
        id: z.string(),
        userId: z.string(),
        name: z.string(),
        email: z.string().email(),
        cvUrl: z.string(),
        subscriptionTier: z.string(),
        syncQuota: z.object({
          total: z.number().int(),
          used: z.number().int(),
          remaining: z.number().int(),
          resetAt: isoDateString.nullable(),
        }),
        verifiedSkills: z.array(z.unknown()),
      }),
    ).parse(await profileRes.json());
  });

  it("14-21. Assessment & Proctoring endpoints match MobileApp contracts", async () => {
    const candidate = await seedCandidate({ cvUrl: "https://res.cloudinary.com/testcloud/raw/upload/v1/cv.pdf" });
    const { company, recruiter } = await seedRecruiterWithCompany();
    const skill = await seedSkill("Rust");
    const template = await seedAssessmentTemplate({ companyId: company.id, recruiterId: recruiter.id });
    const job1 = await seedJob({ companyId: company.id, recruiterId: recruiter.id, skillId: skill.id, assessmentId: template.id, title: "Rust Role 1" });
    const job2 = await seedJob({ companyId: company.id, recruiterId: recruiter.id, skillId: skill.id, assessmentId: template.id, title: "Rust Role 2" });

    const app1 = await srv.prisma.application.create({
      data: { jobId: job1.id, candidateId: candidate.profile.id, status: "ASSESSMENT_PENDING", cvSnapshotUrl: "https://res.cloudinary.com/testcloud/raw/upload/v1/cv.pdf" },
    });
    const app2 = await srv.prisma.application.create({
      data: { jobId: job2.id, candidateId: candidate.profile.id, status: "ASSESSMENT_PENDING", cvSnapshotUrl: "https://res.cloudinary.com/testcloud/raw/upload/v1/cv.pdf" },
    });

    // 14. POST .../start (201 + 409 duplicate)
    const startRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/applications/${app1.id}/start`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(startRes.status, 201);
    const startBody = envelopeSchema(
      z.object({
        attemptId: z.string(),
        applicationId: z.string(),
        status: z.literal("STARTED"),
        startedAt: isoDateString,
        startsAt: isoDateString,
        endsAt: isoDateString,
        serverNow: isoDateString,
        remainingWindowSecs: z.number().int().min(1),
        title: z.string(),
        description: z.string(),
        overallDurationSecs: z.number(),
        totalQuestions: z.number().int(),
        questions: z.array(
          z.object({
            id: z.string(),
            text: z.string(),
            timeLimitSecs: z.number().int(),
            maxMarks: z.number(),
            options: z.array(z.object({ id: z.string(), text: z.string() })),
          }),
        ),
      }),
    ).parse(await startRes.json());

    const dupStart = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/applications/${app1.id}/start`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(dupStart.status, 409);
    errorEnvelopeSchema.parse(await dupStart.json());

    const { attemptId, questions } = startBody.data;

    // 15. POST .../answers (201 + 409 duplicate answer)
    const ansRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/answers`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${candidate.accessToken}` },
        body: JSON.stringify({
          questionId: questions[0].id,
          selectedOptionId: questions[0].options[0].id,
          timeTakenSecs: 10,
        }),
      },
    );
    assert.equal(ansRes.status, 201);
    envelopeSchema(
      z.object({
        answerId: z.string(),
        questionId: z.string(),
        selectedOptionId: z.string(),
        timeTakenSecs: z.number().int(),
      }),
    ).parse(await ansRes.json());

    const dupAns = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/answers`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${candidate.accessToken}` },
        body: JSON.stringify({
          questionId: questions[0].id,
          selectedOptionId: questions[0].options[0].id,
          timeTakenSecs: 10,
        }),
      },
    );
    assert.equal(dupAns.status, 409);
    errorEnvelopeSchema.parse(await dupAns.json());

    // 16. POST .../snapshots (201 valid PNG + 400 invalid magic bytes)
    const badSnap = new FormData();
    badSnap.append("snapshot", new Blob([Buffer.from("not-a-png")], { type: "image/png" }), "bad.png");
    const badSnapRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/snapshots`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` }, body: badSnap },
    );
    assert.equal(badSnapRes.status, 400);
    errorEnvelopeSchema.parse(await badSnapRes.json());

    const goodSnap = new FormData();
    goodSnap.append("snapshot", new Blob([MINIMAL_PNG_BYTES], { type: "image/png" }), "snap.png");
    goodSnap.append("elapsedSecs", "12");
    const snapRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/snapshots`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` }, body: goodSnap },
    );
    assert.equal(snapRes.status, 201);
    envelopeSchema(
      z.object({
        id: z.string(),
        attemptId: z.string(),
        elapsedSecs: z.number().int(),
        timestamp: isoDateString,
      }),
    ).parse(await snapRes.json());

    // 17. POST .../audio-snapshots (201 valid M4A + 400 invalid magic bytes)
    const badAudio = new FormData();
    badAudio.append("audio", new Blob([Buffer.from("not-audio")], { type: "audio/mp4" }), "bad.m4a");
    const badAudioRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/audio-snapshots`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` }, body: badAudio },
    );
    assert.equal(badAudioRes.status, 400);
    errorEnvelopeSchema.parse(await badAudioRes.json());

    const goodAudio = new FormData();
    goodAudio.append("audio", new Blob([MINIMAL_M4A_BYTES], { type: "audio/mp4" }), "clip.m4a");
    goodAudio.append("elapsedSecs", "20");
    goodAudio.append("durationSecs", "30");
    const audioRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/audio-snapshots`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` }, body: goodAudio },
    );
    assert.equal(audioRes.status, 201);
    const audioBody = envelopeSchema(
      z.object({
        id: z.string(),
        attemptId: z.string(),
        durationSecs: z.number().int(),
        elapsedSecs: z.number().int(),
        timestamp: isoDateString,
      }),
    ).parse(await audioRes.json());

    // 18. POST .../flags (201 + 400 validation)
    const badFlag = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/flags`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${candidate.accessToken}` },
        body: JSON.stringify({ type: "x", description: "short" }),
      },
    );
    assert.equal(badFlag.status, 400);
    errorEnvelopeSchema.parse(await badFlag.json());

    const flagRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/flags`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${candidate.accessToken}` },
        body: JSON.stringify({
          type: "TAB_OR_APP_SWITCH",
          description: "Candidate backgrounded app",
          audioSnapshotId: audioBody.data.id,
          timestamp: new Date().toISOString(),
        }),
      },
    );
    assert.equal(flagRes.status, 201);
    envelopeSchema(
      z.object({
        id: z.string(),
        attemptId: z.string(),
        type: z.string(),
        timestamp: isoDateString,
      }),
    ).parse(await flagRes.json());

    // 19. POST .../submit (200 + 409 already closed)
    const submitRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/submit`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(submitRes.status, 200);
    envelopeSchema(
      z.object({
        attemptId: z.string(),
        applicationId: z.string(),
        status: z.literal("COMPLETED"),
        applicationStatus: z.string(),
        completedAt: isoDateString,
        answeredCount: z.number().int(),
        totalQuestions: z.number().int(),
        isScorePublished: z.boolean(),
      }),
    ).parse(await submitRes.json());

    const dupSubmit = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/submit`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(dupSubmit.status, 409);
    errorEnvelopeSchema.parse(await dupSubmit.json());

    // 20. POST .../exit (200 on second attempt + 409 already closed)
    const start2 = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/applications/${app2.id}/start`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    const attempt2Id = ((await start2.json()) as { data: { attemptId: string } }).data.attemptId;

    const exitRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attempt2Id}/exit`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${candidate.accessToken}` },
        body: JSON.stringify({
          flagType: "EARLY_TAB_OR_APP_EXIT",
          reason: "Candidate exited early.",
        }),
      },
    );
    assert.equal(exitRes.status, 200);
    envelopeSchema(
      z.object({
        attemptId: z.string(),
        applicationId: z.string(),
        status: z.literal("COMPLETED"),
        applicationStatus: z.string(),
        exitedEarly: z.literal(true),
        completedAt: isoDateString,
        answeredCount: z.number().int(),
        totalQuestions: z.number().int(),
        isScorePublished: z.boolean(),
      }),
    ).parse(await exitRes.json());

    const dupExit = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attempt2Id}/exit`,
      { method: "POST", headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(dupExit.status, 409);
    errorEnvelopeSchema.parse(await dupExit.json());

    // 21. GET .../attempts/:attemptId (unpublished vs published)
    const detailUnpub = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}`,
      { headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(detailUnpub.status, 200);
    const attemptDetailSchema = envelopeSchema(
      z.object({
        attemptId: z.string(),
        applicationId: z.string(),
        job: z.object({ id: z.string(), title: z.string() }),
        applicationStatus: z.string(),
        status: z.string(),
        startedAt: isoDateString,
        completedAt: isoDateString.nullable(),
        isScorePublished: z.boolean(),
        scorePublishedAt: isoDateString.nullable(),
        totalScore: z.number().nullable(),
        maxPossibleScore: z.number().nullable(),
        totalQuestions: z.number().int(),
        answeredCount: z.number().int(),
        answers: z.array(
          z.object({
            questionId: z.string(),
            questionText: z.string(),
            selectedOptionId: z.string(),
            selectedOptionText: z.string(),
            timeTakenSecs: z.number().int(),
            score: z.number().nullable(),
            maxMarks: z.number().nullable(),
            options: z.array(
              z.object({
                id: z.string(),
                text: z.string(),
                marks: z.number().optional(),
              }),
            ),
          }),
        ),
      }),
    );
    const unpubParsed = attemptDetailSchema.parse(await detailUnpub.json());
    assert.equal(unpubParsed.data.totalScore, null);
    assert.equal("marks" in unpubParsed.data.answers[0].options[0], false);

    // Publish score directly in DB to verify published contract shape
    await srv.prisma.assessmentAttempt.update({
      where: { id: attemptId },
      data: { isScorePublished: true, scorePublishedAt: new Date() },
    });
    const detailPub = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}`,
      { headers: { Authorization: `Bearer ${candidate.accessToken}` } },
    );
    assert.equal(detailPub.status, 200);
    const pubParsed = attemptDetailSchema.parse(await detailPub.json());
    assert.equal(pubParsed.data.isScorePublished, true);
    assert.equal(typeof pubParsed.data.answers[0].options[0].marks, "number");
  });

  it("22-24. Notification endpoints match MobileApp contracts (list, mark read, read-all)", async () => {
    const candidate = await seedCandidate();
    const n1 = await srv.prisma.notification.create({
      data: {
        userId: candidate.user.id,
        category: "APPLICATION",
        title: "Application received",
        message: "Your application was received.",
        targetUrl: "/jobs/123",
      },
    });
    await srv.prisma.notification.create({
      data: {
        userId: candidate.user.id,
        category: "ASSESSMENT",
        title: "Assessment ready",
        message: "Your assessment window is open.",
      },
    });

    // 22. GET /api/v1/notifications (200 + 400 invalid query)
    const badList = await fetch(`${srv.baseUrl}/api/v1/notifications?limit=101`, {
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(badList.status, 400);
    errorEnvelopeSchema.parse(await badList.json());

    const listRes = await fetch(`${srv.baseUrl}/api/v1/notifications?page=1&limit=50`, {
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(listRes.status, 200);
    envelopeSchema(
      z.array(
        z.object({
          id: z.string(),
          userId: z.string(),
          category: z.string(),
          title: z.string(),
          message: z.string(),
          targetUrl: z.string().nullable(),
          isRead: z.boolean(),
          createdAt: isoDateString,
        }),
      ),
    )
      .extend({ meta: metaSchema })
      .parse(await listRes.json());

    // 23. PATCH /api/v1/notifications/:id/read (200 + 404)
    const missingRead = await fetch(`${srv.baseUrl}/api/v1/notifications/missing-id/read`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(missingRead.status, 404);
    errorEnvelopeSchema.parse(await missingRead.json());

    const readRes = await fetch(`${srv.baseUrl}/api/v1/notifications/${n1.id}/read`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(readRes.status, 200);
    envelopeSchema(z.object({ id: z.string(), isRead: z.literal(true) })).parse(
      await readRes.json(),
    );

    // 24. PATCH /api/v1/notifications/read-all (200)
    const readAllRes = await fetch(`${srv.baseUrl}/api/v1/notifications/read-all`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(readAllRes.status, 200);
    envelopeSchema(z.object({ updatedCount: z.number().int().min(1) })).parse(
      await readAllRes.json(),
    );
  });
});
