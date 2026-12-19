import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { FakeCloudinary } from "../fakes";
import {
  MINIMAL_PDF_BYTES,
  seedAssessmentTemplate,
  seedCandidate,
  seedJob,
  seedRecruiterWithCompany,
  seedSkill,
  startTestServer,
  type TestServerHandle,
} from "./testHarness";

interface ApiEnvelope<T = unknown> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
  errorSources?: Array<{ path: string | number; message: string }>;
}

const jsonHeaders = (token?: string): Record<string, string> => ({
  Accept: "application/json",
  "Content-Type": "application/json",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

describe("Backend HTTP Integration (Postgres + Redis)", () => {
  let srv: TestServerHandle;
  let fakeCloud: FakeCloudinary;
  let cloudHandle: { restore: () => void };

  before(async () => {
    srv = await startTestServer();
    fakeCloud = new FakeCloudinary();
    cloudHandle = fakeCloud.install();
  });

  beforeEach(async () => {
    await srv.resetState();
    fakeCloud.reset();
  });

  after(async () => {
    cloudHandle.restore();
    await srv.close();
  });

  it("serves health check (200) and notFound envelope (404)", async () => {
    const health = await fetch(`${srv.baseUrl}/`);
    assert.equal(health.status, 200);
    const healthJson = (await health.json()) as ApiEnvelope;
    assert.equal(healthJson.success, true);

    const missing = await fetch(`${srv.baseUrl}/api/v1/does-not-exist`);
    assert.equal(missing.status, 404);
    const missingJson = (await missing.json()) as {
      success: boolean;
      statusCode: number;
      message: string;
      path: string;
    };
    assert.equal(missingJson.success, false);
    assert.equal(missingJson.statusCode, 404);
    assert.equal(missingJson.path, "/api/v1/does-not-exist");
  });

  it("maps malformed JSON, validation errors, unauthenticated, forbidden, and missing IDs to 4xx", async () => {
    const badJson = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"email":',
    });
    assert.equal(badJson.status, 400);

    const validationErr = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ email: "not-an-email", password: "" }),
    });
    assert.equal(validationErr.status, 400);
    const valBody = (await validationErr.json()) as ApiEnvelope;
    assert.equal(valBody.success, false);
    assert.ok(Array.isArray(valBody.errorSources) && valBody.errorSources.length > 0);

    const unauth = await fetch(`${srv.baseUrl}/api/v1/auth/me`);
    assert.equal(unauth.status, 401);

    const recruiter = await seedRecruiterWithCompany();
    const wrongRole = await fetch(`${srv.baseUrl}/api/v1/candidate/applications`, {
      headers: { Authorization: `Bearer ${recruiter.accessToken}` },
    });
    assert.equal(wrongRole.status, 403);

    const notFoundJob = await fetch(`${srv.baseUrl}/api/v1/jobs/nonexistent-job-id`);
    assert.equal(notFoundJob.status, 404);
  });

  it("completes register -> OTP in Redis -> verify -> login -> me -> refresh rotation -> logout", async () => {
    const email = "alice.integration@example.com";
    const password = "StrongPassword@123";

    const reg = await fetch(`${srv.baseUrl}/api/v1/auth/register`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ name: "Alice Integrator", email, password, role: "CANDIDATE" }),
    });
    assert.equal(reg.status, 201);
    assert.equal(srv.sentEmails.length, 1);

    const otpCode = await srv.redisClient.get(`registration-otp:${email}`);
    assert.ok(otpCode && /^\d{6}$/.test(otpCode), "6-digit OTP should be persisted in Redis");

    const verify = await fetch(`${srv.baseUrl}/api/v1/auth/verify-email`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ email, otp: otpCode }),
    });
    assert.equal(verify.status, 201);

    const login = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ email, password }),
    });
    assert.equal(login.status, 200);
    const loginBody = (await login.json()) as ApiEnvelope<{
      accessToken: string;
      refreshToken: string;
      user: { email: string; role: string };
    }>;
    assert.equal(loginBody.data.user.email, email);
    assert.equal(loginBody.data.user.role, "CANDIDATE");

    const me = await fetch(`${srv.baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.data.accessToken}` },
    });
    assert.equal(me.status, 200);

    const refreshed = await fetch(`${srv.baseUrl}/api/v1/auth/refresh-token`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ refreshToken: loginBody.data.refreshToken }),
    });
    assert.equal(refreshed.status, 200);
    const refreshedBody = (await refreshed.json()) as ApiEnvelope<{
      accessToken: string;
      refreshToken: string;
    }>;
    assert.notEqual(refreshedBody.data.refreshToken, loginBody.data.refreshToken);

    // Reusing rotated refresh token must return 401
    const replay = await fetch(`${srv.baseUrl}/api/v1/auth/refresh-token`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ refreshToken: loginBody.data.refreshToken }),
    });
    assert.equal(replay.status, 401);

    // Logout with active refresh token revokes it in Redis
    const logout = await fetch(`${srv.baseUrl}/api/v1/auth/logout`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ refreshToken: refreshedBody.data.refreshToken }),
    });
    assert.equal(logout.status, 200);

    const afterLogout = await fetch(`${srv.baseUrl}/api/v1/auth/refresh-token`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ refreshToken: refreshedBody.data.refreshToken }),
    });
    assert.equal(afterLogout.status, 401);
  });

  it("enforces Redis-backed login rate limiting with 429 and Retry-After", async () => {
    const email = "ratelimit@example.com";
    for (let i = 0; i < 10; i += 1) {
      const res = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: jsonHeaders(),
        body: JSON.stringify({ email, password: "WrongPassword@123" }),
      });
      assert.notEqual(res.status, 429, `request #${i + 1} should not be rate limited`);
    }

    const blocked = await fetch(`${srv.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify({ email, password: "WrongPassword@123" }),
    });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  });

  it("runs apply (multipart PDF) -> duplicate 409 -> assessment start -> answer -> submit -> notification read", async () => {
    const candidate = await seedCandidate();
    const { company, recruiter } = await seedRecruiterWithCompany();
    const skill = await seedSkill("Distributed Systems");
    const template = await seedAssessmentTemplate({
      companyId: company.id,
      recruiterId: recruiter.id,
    });
    const job = await seedJob({
      companyId: company.id,
      recruiterId: recruiter.id,
      skillId: skill.id,
      assessmentId: template.id,
    });

    const form = new FormData();
    form.append("jobId", job.id);
    form.append("cv", new Blob([MINIMAL_PDF_BYTES], { type: "application/pdf" }), "resume.pdf");

    const applied = await fetch(`${srv.baseUrl}/api/v1/applications`, {
      method: "POST",
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
      body: form,
    });
    assert.equal(applied.status, 201);
    const appliedBody = (await applied.json()) as ApiEnvelope<{ id: string; status: string }>;
    assert.equal(appliedBody.data.status, "ASSESSMENT_PENDING");
    const applicationId = appliedBody.data.id;

    // Duplicate application must return 409
    const dupForm = new FormData();
    dupForm.append("jobId", job.id);
    dupForm.append("cv", new Blob([MINIMAL_PDF_BYTES], { type: "application/pdf" }), "resume.pdf");
    const dup = await fetch(`${srv.baseUrl}/api/v1/applications`, {
      method: "POST",
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
      body: dupForm,
    });
    assert.equal(dup.status, 409);

    // Start assessment
    const started = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/applications/${applicationId}/start`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${candidate.accessToken}` },
      },
    );
    assert.equal(started.status, 201);
    const startBody = (await started.json()) as ApiEnvelope<{
      attemptId: string;
      questions: Array<{ id: string; options: Array<{ id: string }> }>;
    }>;
    const { attemptId, questions } = startBody.data;
    assert.equal(questions.length, 2);

    // Submit answer to Q1
    const answerRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/answers`,
      {
        method: "POST",
        headers: jsonHeaders(candidate.accessToken),
        body: JSON.stringify({
          questionId: questions[0].id,
          selectedOptionId: questions[0].options[0].id,
          timeTakenSecs: 15,
        }),
      },
    );
    assert.equal(answerRes.status, 201);

    // Submit exam
    const submitRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${attemptId}/submit`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${candidate.accessToken}` },
      },
    );
    assert.equal(submitRes.status, 200);
    const submitBody = (await submitRes.json()) as ApiEnvelope<{
      status: string;
      answeredCount: number;
    }>;
    assert.equal(submitBody.data.status, "COMPLETED");
    assert.equal(submitBody.data.answeredCount, 1);

    // Candidate notifications created and markable as read
    const notifsRes = await fetch(`${srv.baseUrl}/api/v1/notifications`, {
      headers: { Authorization: `Bearer ${candidate.accessToken}` },
    });
    assert.equal(notifsRes.status, 200);
    const notifsBody = (await notifsRes.json()) as ApiEnvelope<Array<{ id: string; isRead: boolean }>>;
    assert.ok(notifsBody.data.length >= 1);

    const markRead = await fetch(
      `${srv.baseUrl}/api/v1/notifications/${notifsBody.data[0].id}/read`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${candidate.accessToken}` },
      },
    );
    assert.equal(markRead.status, 200);
    const markReadBody = (await markRead.json()) as ApiEnvelope<{ isRead: boolean }>;
    assert.equal(markReadBody.data.isRead, true);
  });
});
