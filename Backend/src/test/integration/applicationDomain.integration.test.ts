import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { prisma } from "../../app/lib/prisma";
import { FakeCloudinary } from "../fakes";
import {
  MINIMAL_PDF_BYTES,
  seedAssessmentTemplate,
  seedCandidate,
  seedJob,
  seedRecruiterWithCompany,
  seedSkill,
  signAccessToken,
  startTestServer,
  type TestServerHandle,
} from "./testHarness";

const makePdfFormData = (fieldName: string, extraFields: Record<string, string> = {}) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(extraFields)) {
    form.append(k, v);
  }
  form.append(
    fieldName,
    new Blob([MINIMAL_PDF_BYTES], { type: "application/pdf" }),
    "candidate_cv.pdf",
  );
  return form;
};

describe("Application, CandidateProfile, Company, Job & Integrity Integration + Stress (Postgres)", () => {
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
    cloudHandle?.restore();
    await srv?.close();
  });

  it("STRESS: parallel apply vs CV replace (30 rounds) NEVER yields a broken/deleted CV on any application", async () => {
    const { accessToken: recToken, recruiter, company } = await seedRecruiterWithCompany();
    const { accessToken: candToken } = await seedCandidate();
    const skill = await seedSkill("TypeScript");

    // Initial profile CV upload
    const initialUpload = await fetch(`${srv.baseUrl}/api/v1/candidate/cv/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${candToken}` },
      body: makePdfFormData("cv"),
    });
    assert.equal(initialUpload.status, 201);

    const createdAppIds: string[] = [];

    for (let round = 0; round < 30; round += 1) {
      const job = await seedJob({
        companyId: company.id,
        recruiterId: recruiter.id,
        skillId: skill.id,
        title: `Concurrent CV Role #${round}`,
      });

      const applyForm = new FormData();
      applyForm.append("jobId", job.id);

      const [applyRes, replaceRes] = await Promise.all([
        fetch(`${srv.baseUrl}/api/v1/applications`, {
          method: "POST",
          headers: { Authorization: `Bearer ${candToken}` },
          body: applyForm,
        }),
        fetch(`${srv.baseUrl}/api/v1/candidate/cv/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${candToken}` },
          body: makePdfFormData("cv"),
        }),
      ]);

      assert.equal(
        applyRes.status,
        201,
        `Round ${round}: applyToJob should succeed (got ${applyRes.status})`,
      );
      assert.equal(
        replaceRes.status,
        201,
        `Round ${round}: uploadCV should succeed (got ${replaceRes.status})`,
      );

      const applyBody = (await applyRes.json()) as { data: { id: string; cvSnapshotUrl: string } };
      createdAppIds.push(applyBody.data.id);

      // Immediately verify the snapshotted CV is downloadable via recruiter CV endpoint
      const cvRes = await fetch(
        `${srv.baseUrl}/api/v1/recruiter/applications/${applyBody.data.id}/cv`,
        { headers: { Authorization: `Bearer ${recToken}` } },
      );
      assert.equal(
        cvRes.status,
        200,
        `Round ${round}: snapshotted CV ${applyBody.data.cvSnapshotUrl} was broken/deleted!`,
      );
      const bytes = Buffer.from(await cvRes.arrayBuffer());
      assert.ok(bytes.subarray(0, 4).toString("utf8") === "%PDF");
    }

    // Re-verify ALL 30 applications' CVs are STILL intact after all subsequent replacements
    for (const appId of createdAppIds) {
      const cvRes = await fetch(
        `${srv.baseUrl}/api/v1/recruiter/applications/${appId}/cv`,
        { headers: { Authorization: `Bearer ${recToken}` } },
      );
      assert.equal(cvRes.status, 200, `Application ${appId} CV became broken after later uploads`);
    }
  });

  it("STRESS: parallel double apply (10 concurrent requests) yields strictly ONE row (1x 201, 9x 409) and cleans up orphan uploads", async () => {
    const { recruiter, company } = await seedRecruiterWithCompany();
    const { accessToken: candToken, profile } = await seedCandidate({
      cvUrl: fakeCloud.setAsset("candidate_cvs/initial.pdf", MINIMAL_PDF_BYTES),
    });
    const skill = await seedSkill("Node.js");

    // Case 1: 10 parallel applies using saved profile CV
    const job1 = await seedJob({
      companyId: company.id,
      recruiterId: recruiter.id,
      skillId: skill.id,
      title: "Double Apply Saved CV",
    });

    const savedResponses = await Promise.all(
      Array.from({ length: 10 }, () => {
        const form = new FormData();
        form.append("jobId", job1.id);
        return fetch(`${srv.baseUrl}/api/v1/applications`, {
          method: "POST",
          headers: { Authorization: `Bearer ${candToken}` },
          body: form,
        });
      }),
    );

    const savedStatuses = savedResponses.map((r) => r.status).sort((a, b) => a - b);
    assert.equal(savedStatuses.filter((s) => s === 201).length, 1);
    assert.equal(savedStatuses.filter((s) => s === 409).length, 9);
    assert.equal(
      await prisma.application.count({ where: { jobId: job1.id, candidateId: profile.id } }),
      1,
    );

    // Case 2: 6 parallel applies attaching fresh multipart PDF files
    const job2 = await seedJob({
      companyId: company.id,
      recruiterId: recruiter.id,
      skillId: skill.id,
      title: "Double Apply Multipart CV",
    });

    const beforeAssets = fakeCloud.assets.size;
    const multipartResponses = await Promise.all(
      Array.from({ length: 6 }, () =>
        fetch(`${srv.baseUrl}/api/v1/applications`, {
          method: "POST",
          headers: { Authorization: `Bearer ${candToken}` },
          body: makePdfFormData("cv", { jobId: job2.id }),
        }),
      ),
    );

    const mpStatuses = multipartResponses.map((r) => r.status).sort((a, b) => a - b);
    assert.equal(mpStatuses.filter((s) => s === 201).length, 1);
    assert.equal(mpStatuses.filter((s) => s === 409).length, 5);
    assert.equal(
      await prisma.application.count({ where: { jobId: job2.id, candidateId: profile.id } }),
      1,
    );

    // Allow best-effort orphan deletes to settle and verify only 1 new application CV remains
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(fakeCloud.assets.size, beforeAssets + 1);
  });

  it("STRESS / MATRIX: Company A can NEVER read Company B data across all endpoints & integrity history", async () => {
    const companyA = await seedRecruiterWithCompany({ companyName: "Alpha Corp" });
    const companyB = await seedRecruiterWithCompany({ companyName: "Beta Secret Corp" });
    await prisma.recruiterProfile.update({
      where: { id: companyB.recruiter.id },
      data: { name: "Secret Recruiter Bob" },
    });

    const skill = await seedSkill("Rust");
    const cvUrl = fakeCloud.setAsset("candidate_cvs/shared_cand.pdf", MINIMAL_PDF_BYTES);
    const cand1 = await seedCandidate({ name: "Shared Candidate", cvUrl });
    const cand2 = await seedCandidate({ name: "Beta Only Candidate", cvUrl });

    const jobA = await seedJob({
      companyId: companyA.company.id,
      recruiterId: companyA.recruiter.id,
      skillId: skill.id,
      title: "Alpha Open Role",
    });

    const tplB = await seedAssessmentTemplate({
      companyId: companyB.company.id,
      recruiterId: companyB.recruiter.id,
      title: "Beta Proprietary Exam",
    });
    const jobB1 = await seedJob({
      companyId: companyB.company.id,
      recruiterId: companyB.recruiter.id,
      skillId: skill.id,
      assessmentId: tplB.id,
      title: "Beta Principal Role",
    });
    const jobB2 = await seedJob({
      companyId: companyB.company.id,
      recruiterId: companyB.recruiter.id,
      skillId: skill.id,
      assessmentId: tplB.id,
      title: "Beta Pending Role",
    });
    const jobB3 = await seedJob({
      companyId: companyB.company.id,
      recruiterId: companyB.recruiter.id,
      skillId: skill.id,
      assessmentId: tplB.id,
      title: "Beta Cleared Role",
    });
    const draftJobB = await seedJob({
      companyId: companyB.company.id,
      recruiterId: companyB.recruiter.id,
      skillId: skill.id,
      status: "DRAFT",
      title: "Beta Confidential Draft",
    });

    const appA = await prisma.application.create({
      data: {
        jobId: jobA.id,
        candidateId: cand1.profile.id,
        status: "UNDER_REVIEW",
        cvSnapshotUrl: cvUrl,
      },
    });
    const appB1 = await prisma.application.create({
      data: {
        jobId: jobB1.id,
        candidateId: cand1.profile.id,
        status: "UNDER_REVIEW",
        cvSnapshotUrl: cvUrl,
      },
    });
    const appB2 = await prisma.application.create({
      data: {
        jobId: jobB2.id,
        candidateId: cand1.profile.id,
        status: "UNDER_REVIEW",
        cvSnapshotUrl: cvUrl,
      },
    });
    const appB3 = await prisma.application.create({
      data: {
        jobId: jobB3.id,
        candidateId: cand1.profile.id,
        status: "UNDER_REVIEW",
        cvSnapshotUrl: cvUrl,
      },
    });
    await prisma.application.create({
      data: {
        jobId: jobB1.id,
        candidateId: cand2.profile.id,
        status: "UNDER_REVIEW",
        cvSnapshotUrl: cvUrl,
      },
    });

    // Seed 3 Company B attempts for Shared Candidate: CONFIRMED_VIOLATION, PENDING, NO_VIOLATION
    const confirmedAttemptB = await prisma.assessmentAttempt.create({
      data: {
        applicationId: appB1.id,
        status: "REVIEWED",
        reviewVerdict: "CONFIRMED_VIOLATION",
        reviewReason: "Beta Bob confirmed second speaker",
        reviewedAt: new Date(),
        completedAt: new Date(),
      },
    });
    const snapB = await prisma.assessmentSnapshot.create({
      data: {
        attemptId: confirmedAttemptB.id,
        imageUrl: "https://cdn.example.com/beta-secret-snap.jpg",
        elapsedSecs: 30,
      },
    });
    const audioB = await prisma.assessmentAudioSnapshot.create({
      data: {
        attemptId: confirmedAttemptB.id,
        audioUrl: "https://cdn.example.com/beta-secret-audio.m4a",
        durationSecs: 25,
        elapsedSecs: 35,
      },
    });
    await prisma.integrityFlag.create({
      data: {
        attemptId: confirmedAttemptB.id,
        snapshotId: snapB.id,
        audioSnapshotId: audioB.id,
        flaggedByRecruiterId: companyB.recruiter.id,
        type: "SUSPICIOUS_AUDIO",
        description: "Bob flagged voice in Beta Principal Role",
        timestamp: new Date(),
      },
    });

    const pendingAttemptB = await prisma.assessmentAttempt.create({
      data: {
        applicationId: appB2.id,
        status: "COMPLETED",
        reviewVerdict: "PENDING",
        completedAt: new Date(),
      },
    });
    await prisma.integrityFlag.create({
      data: {
        attemptId: pendingAttemptB.id,
        type: "TAB_SWITCH",
        description: "Unreviewed Beta pending flag",
        timestamp: new Date(),
      },
    });

    const clearedAttemptB = await prisma.assessmentAttempt.create({
      data: {
        applicationId: appB3.id,
        status: "REVIEWED",
        reviewVerdict: "NO_VIOLATION",
        reviewReason: "Cleared at Beta",
        reviewedAt: new Date(),
        completedAt: new Date(),
      },
    });
    await prisma.integrityFlag.create({
      data: {
        attemptId: clearedAttemptB.id,
        type: "FACE_MISSING",
        description: "Cleared Beta flag",
        timestamp: new Date(),
      },
    });

    const authA = { Authorization: `Bearer ${companyA.accessToken}` };

    // Matrix of cross-company endpoint probes (ALL must return 404)
    const probes: Array<{ label: string; res: Response }> = [
      {
        label: "GET recruiter job B",
        res: await fetch(`${srv.baseUrl}/api/v1/recruiter/jobs/${jobB1.id}`, { headers: authA }),
      },
      {
        label: "PATCH job B",
        res: await fetch(`${srv.baseUrl}/api/v1/jobs/${jobB1.id}`, {
          method: "PATCH",
          headers: { ...authA, "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Hijacked Title" }),
        }),
      },
      {
        label: "DELETE job B",
        res: await fetch(`${srv.baseUrl}/api/v1/jobs/${draftJobB.id}`, {
          method: "DELETE",
          headers: authA,
        }),
      },
      {
        label: "POST job B requirements",
        res: await fetch(`${srv.baseUrl}/api/v1/jobs/${jobB1.id}/requirements`, {
          method: "POST",
          headers: { ...authA, "Content-Type": "application/json" },
          body: JSON.stringify({
            requirements: [{ skillId: skill.id, weight: 100, minThreshold: 50 }],
          }),
        }),
      },
      {
        label: "GET draft job B requirements",
        res: await fetch(`${srv.baseUrl}/api/v1/jobs/${draftJobB.id}/requirements`, {
          headers: authA,
        }),
      },
      {
        label: "GET job B applicants",
        res: await fetch(`${srv.baseUrl}/api/v1/recruiter/jobs/${jobB1.id}/applicants`, {
          headers: authA,
        }),
      },
      {
        label: "POST job B compare",
        res: await fetch(`${srv.baseUrl}/api/v1/recruiter/jobs/${jobB1.id}/compare`, {
          method: "POST",
          headers: { ...authA, "Content-Type": "application/json" },
          body: JSON.stringify({
            candidateAId: cand1.profile.id,
            candidateBId: cand2.profile.id,
          }),
        }),
      },
      {
        label: "GET application B detail",
        res: await fetch(`${srv.baseUrl}/api/v1/recruiter/applications/${appB1.id}`, {
          headers: authA,
        }),
      },
      {
        label: "PATCH application B status",
        res: await fetch(`${srv.baseUrl}/api/v1/recruiter/applications/${appB1.id}/status`, {
          method: "PATCH",
          headers: { ...authA, "Content-Type": "application/json" },
          body: JSON.stringify({ status: "REJECTED" }),
        }),
      },
      {
        label: "GET application B CV",
        res: await fetch(`${srv.baseUrl}/api/v1/recruiter/applications/${appB1.id}/cv`, {
          headers: authA,
        }),
      },
    ];

    for (const probe of probes) {
      assert.equal(probe.res.status, 404, `Matrix violation: ${probe.label} returned ${probe.res.status}`);
    }

    // Company A views its OWN job applicants & application dossier:
    // Must see ONLY Company B's CONFIRMED_VIOLATION (redacted), NEVER PENDING/NO_VIOLATION or Beta secrets!
    const applicantsRes = await fetch(
      `${srv.baseUrl}/api/v1/recruiter/jobs/${jobA.id}/applicants`,
      { headers: authA },
    );
    assert.equal(applicantsRes.status, 200);
    const applicantsBody = (await applicantsRes.json()) as {
      data: { applicants: Array<{ integritySummary: { totalFlags: number; confirmedViolations: number; flaggedAttemptsCount: number } }> };
    };
    assert.deepEqual(applicantsBody.data.applicants[0]?.integritySummary, {
      totalFlags: 1,
      confirmedViolations: 1,
      flaggedAttemptsCount: 1,
    });

    const dossierRes = await fetch(
      `${srv.baseUrl}/api/v1/recruiter/applications/${appA.id}`,
      { headers: authA },
    );
    assert.equal(dossierRes.status, 200);
    const dossierText = await dossierRes.text();
    const dossierBody = JSON.parse(dossierText) as {
      data: {
        integrityHistory: {
          summary: { totalFlags: number; confirmedViolations: number; flaggedAttemptsCount: number };
          incidents: Array<{
            companyName: string;
            jobTitle: string;
            assessmentTitle: string;
            isSameCompany: boolean;
            reviewVerdict: string;
            reviewReason: string | null;
            flags: Array<{
              snapshot: unknown;
              audioSnapshot: unknown;
              snapshotId: unknown;
              audioSnapshotId: unknown;
              flaggedBy: unknown;
            }>;
          }>;
        };
      };
    };

    assert.deepEqual(dossierBody.data.integrityHistory.summary, {
      totalFlags: 1,
      confirmedViolations: 1,
      flaggedAttemptsCount: 1,
    });
    assert.equal(dossierBody.data.integrityHistory.incidents.length, 1);
    const inc = dossierBody.data.integrityHistory.incidents[0]!;
    assert.equal(inc.isSameCompany, false);
    assert.equal(inc.reviewVerdict, "CONFIRMED_VIOLATION");
    assert.equal(inc.reviewReason, null);
    assert.equal(inc.flags[0]?.snapshot, null);
    assert.equal(inc.flags[0]?.audioSnapshot, null);
    assert.equal(inc.flags[0]?.snapshotId, null);
    assert.equal(inc.flags[0]?.audioSnapshotId, null);
    assert.equal(inc.flags[0]?.flaggedBy, null);

    for (const betaSecret of [
      "Beta Secret Corp",
      "Beta Principal Role",
      "Beta Pending Role",
      "Beta Cleared Role",
      "Beta Proprietary Exam",
      "Secret Recruiter Bob",
      "beta-secret-snap.jpg",
      "beta-secret-audio.m4a",
      "Beta Bob confirmed",
      "Unreviewed Beta",
      "Cleared at Beta",
      snapB.id,
      audioB.id,
      companyB.recruiter.id,
    ]) {
      assert.equal(
        dossierText.includes(betaSecret),
        false,
        `Company B secret leaked into Company A dossier: ${betaSecret}`,
      );
    }
  });

  it("E2E DB invariants: closesAt, assessmentId lock, verified company lock, blocked recruiter, terminal attempt closure, profile quota & unverified percentiles", async () => {
    const { user: recUser, accessToken: recToken, recruiter, company } =
      await seedRecruiterWithCompany({
        companyName: "Immutable Verified Co",
        verificationStatus: "VERIFIED",
      });
    const skill = await seedSkill("Go");
    const tpl1 = await seedAssessmentTemplate({
      companyId: company.id,
      recruiterId: recruiter.id,
      title: "Go Exam 1",
    });
    const tpl2 = await seedAssessmentTemplate({
      companyId: company.id,
      recruiterId: recruiter.id,
      title: "Go Exam 2",
    });

    // 1. Verified company name & website locked (403), description allowed (200)
    const renameRes = await fetch(`${srv.baseUrl}/api/v1/recruiter/company`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${recToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Spoofed MegaCorp" }),
    });
    assert.equal(renameRes.status, 403);

    const webRes = await fetch(`${srv.baseUrl}/api/v1/recruiter/company`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${recToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ website: "https://evil.example.com" }),
    });
    assert.equal(webRes.status, 403);

    const descRes = await fetch(`${srv.baseUrl}/api/v1/recruiter/company`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${recToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ description: "Updated verified company bio" }),
    });
    assert.equal(descRes.status, 200);

    // 2. Expired job hidden from listings/detail and blocked on apply
    const expiredJob = await seedJob({
      companyId: company.id,
      recruiterId: recruiter.id,
      skillId: skill.id,
      closesAt: new Date(Date.now() - 10_000),
      title: "Expired Go Role",
    });
    const openJob = await seedJob({
      companyId: company.id,
      recruiterId: recruiter.id,
      skillId: skill.id,
      assessmentId: tpl1.id,
      closesAt: new Date(Date.now() + 3_600_000),
      title: "Open Go Role",
    });

    const publicList = (await (await fetch(`${srv.baseUrl}/api/v1/jobs`)).json()) as {
      data: Array<{ id: string }>;
    };
    assert.equal(publicList.data.some((j) => j.id === expiredJob.id), false);
    assert.equal(publicList.data.some((j) => j.id === openJob.id), true);
    assert.equal((await fetch(`${srv.baseUrl}/api/v1/jobs/${expiredJob.id}`)).status, 404);

    // Candidate with expired quota & 0-evidence skill
    const cvUrl = fakeCloud.setAsset("candidate_cvs/e2e.pdf", MINIMAL_PDF_BYTES);
    const cand = await seedCandidate({ cvUrl });
    await prisma.candidateProfile.update({
      where: { id: cand.profile.id },
      data: {
        githubSyncCount: 3,
        githubSyncResetAt: new Date(Date.now() - 60_000), // expired!
      },
    });
    await prisma.candidateSkill.create({
      data: {
        candidateId: cand.profile.id,
        skillId: skill.id,
        overallScore: 85, // 0 evidence rows!
      },
    });

    // Profile must reset expired quota and omit 0-evidence skill from verifiedSkills
    const profileBody = (await (
      await fetch(`${srv.baseUrl}/api/v1/candidate/profile`, {
        headers: { Authorization: `Bearer ${cand.accessToken}` },
      })
    ).json()) as {
      data: {
        syncQuota: { used: number; remaining: number };
        verifiedSkills: unknown[];
      };
    };
    assert.equal(profileBody.data.syncQuota.used, 0);
    assert.equal(profileBody.data.syncQuota.remaining, 3);
    assert.equal(profileBody.data.verifiedSkills.length, 0);

    // Apply to expired job -> 400
    const expForm = new FormData();
    expForm.append("jobId", expiredJob.id);
    const expApply = await fetch(`${srv.baseUrl}/api/v1/applications`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cand.accessToken}` },
      body: expForm,
    });
    assert.equal(expApply.status, 400);

    // 3. Before any application exists, assessmentId CAN be changed
    const swapBefore = await fetch(`${srv.baseUrl}/api/v1/jobs/${openJob.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${recToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ assessmentId: tpl2.id }),
    });
    assert.equal(swapBefore.status, 200);

    // Candidate applies to openJob
    const openForm = new FormData();
    openForm.append("jobId", openJob.id);
    const openApply = await fetch(`${srv.baseUrl}/api/v1/applications`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cand.accessToken}` },
      body: openForm,
    });
    assert.equal(openApply.status, 201);
    const appData = (await openApply.json()) as { data: { id: string; status: string } };
    assert.equal(appData.data.status, "ASSESSMENT_PENDING");

    // 4. Unverified skill percentile shows "Unverified"
    const pctBody = (await (
      await fetch(`${srv.baseUrl}/api/v1/applications/${appData.data.id}/percentiles`, {
        headers: { Authorization: `Bearer ${cand.accessToken}` },
      })
    ).json()) as { data: { percentiles: Array<{ badge: string; isAvailable: boolean; percentile: number | null }> } };
    assert.equal(pctBody.data.percentiles[0]?.badge, "Unverified");
    assert.equal(pctBody.data.percentiles[0]?.isAvailable, false);
    assert.equal(pctBody.data.percentiles[0]?.percentile, null);

    // 5. Once applications exist, changing assessmentId -> 409 Conflict
    const swapAfter = await fetch(`${srv.baseUrl}/api/v1/jobs/${openJob.id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${recToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ assessmentId: tpl1.id }),
    });
    assert.equal(swapAfter.status, 409);

    // 6. Start assessment, submit 1 answer, then test illegal transition + terminal REJECTED closing open attempt
    const startRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/applications/${appData.data.id}/start`,
      { method: "POST", headers: { Authorization: `Bearer ${cand.accessToken}` } },
    );
    assert.equal(startRes.status, 201);
    const started = (await startRes.json()) as {
      data: { attemptId: string; questions: Array<{ id: string; options: Array<{ id: string }> }> };
    };

    const ansRes = await fetch(
      `${srv.baseUrl}/api/v1/candidate/assessments/attempts/${started.data.attemptId}/answers`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${cand.accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: started.data.questions[0]!.id,
          selectedOptionId: started.data.questions[0]!.options[0]!.id,
          timeTakenSecs: 5,
        }),
      },
    );
    assert.equal(ansRes.status, 201);

    // Illegal jump ASSESSMENT_PENDING -> INTERVIEW => 409
    const illegalJump = await fetch(
      `${srv.baseUrl}/api/v1/recruiter/applications/${appData.data.id}/status`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${recToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "INTERVIEW" }),
      },
    );
    assert.equal(illegalJump.status, 409);

    // Terminal REJECTED closes the open STARTED attempt atomically!
    const rejectRes = await fetch(
      `${srv.baseUrl}/api/v1/recruiter/applications/${appData.data.id}/status`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${recToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REJECTED" }),
      },
    );
    assert.equal(rejectRes.status, 200);

    const closedAttempt = await prisma.assessmentAttempt.findUnique({
      where: { id: started.data.attemptId },
    });
    assert.equal(closedAttempt?.status, "COMPLETED");
    assert.ok(closedAttempt?.completedAt instanceof Date);
    assert.equal(closedAttempt?.totalScore, 10);

    // Re-opening from REJECTED -> SHORTLISTED => 409
    const reopen = await fetch(
      `${srv.baseUrl}/api/v1/recruiter/applications/${appData.data.id}/status`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${recToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SHORTLISTED" }),
      },
    );
    assert.equal(reopen.status, 409);

    // 7. BLOCKED recruiter cannot read DRAFT job requirements (403)
    const draftJob = await seedJob({
      companyId: company.id,
      recruiterId: recruiter.id,
      skillId: skill.id,
      status: "DRAFT",
      title: "Private Draft Role",
    });
    assert.equal(
      (
        await fetch(`${srv.baseUrl}/api/v1/jobs/${draftJob.id}/requirements`, {
          headers: { Authorization: `Bearer ${recToken}` },
        })
      ).status,
      200,
    );

    await prisma.user.update({
      where: { id: recUser.id },
      data: { status: "BLOCKED" },
    });
    const blockedToken = signAccessToken({
      id: recUser.id,
      email: recUser.email,
      role: "RECRUITER",
      status: "ACTIVE", // stale JWT claims ACTIVE while DB is BLOCKED
    });
    const blockedReqRes = await fetch(
      `${srv.baseUrl}/api/v1/jobs/${draftJob.id}/requirements`,
      { headers: { Authorization: `Bearer ${blockedToken}` } },
    );
    assert.equal(blockedReqRes.status, 403);
  });
});
