import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { prisma } from "../../../lib/prisma";
import {
  getCandidateIntegrityHistory,
  getCandidateIntegritySummaryMap,
  summarizeCandidateIntegrity,
} from "../candidateIntegrity.helper";

describe("Finding 12: Cross-company integrity redaction & isolation", () => {
  const origAttemptFindMany = prisma.assessmentAttempt.findMany;

  afterEach(() => {
    (prisma.assessmentAttempt as any).findMany = origAttemptFindMany;
  });

  it("getCandidateIntegrityHistory shares ONLY CONFIRMED_VIOLATION across companies with ZERO media, recruiter names, or other-company metadata", async () => {
    const t1 = new Date("2026-12-10T10:00:00.000Z");
    const t2 = new Date("2026-12-09T10:00:00.000Z");
    const t3 = new Date("2026-12-08T10:00:00.000Z");
    const t4 = new Date("2026-12-07T10:00:00.000Z");
    let capturedWhere: any;

    (prisma.assessmentAttempt as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      // Deliberately return ALL 4 records even if where didn't filter, to verify BOTH where AND pure redaction!
      return [
        {
          id: "att-other-confirmed",
          startedAt: t1,
          completedAt: t1,
          reviewVerdict: "CONFIRMED_VIOLATION",
          reviewReason: "Beta Secret Recruiter confirmed voice",
          reviewedAt: t1,
          configSnapshot: { title: "Beta Secret Exam" },
          application: {
            job: {
              id: "job-b1",
              title: "Beta Secret Principal Role",
              companyId: "company-B",
              company: { id: "company-B", name: "Beta Secret Corp" },
              assessment: { id: "tpl-b1", title: "Beta Proprietary Test" },
            },
          },
          integrityFlags: [
            {
              id: "flag-b1",
              type: "SUSPICIOUS_AUDIO",
              description: "Beta Recruiter Bob heard second voice",
              timestamp: t1,
              snapshotId: "snap-b1",
              audioSnapshotId: "aud-b1",
              snapshot: {
                id: "snap-b1",
                imageUrl: "https://cdn.example.com/beta-snap.jpg",
                elapsedSecs: 40,
                timestamp: t1,
              },
              audioSnapshot: {
                id: "aud-b1",
                audioUrl: "https://cdn.example.com/beta-audio.m4a",
                durationSecs: 30,
                elapsedSecs: 45,
                timestamp: t1,
              },
              flaggedByRecruiter: { id: "rec-b", name: "Secret Recruiter Bob" },
            },
          ],
        },
        {
          id: "att-other-pending",
          startedAt: t2,
          completedAt: t2,
          reviewVerdict: "PENDING",
          reviewReason: null,
          reviewedAt: null,
          configSnapshot: {},
          application: {
            job: {
              id: "job-b2",
              title: "Beta Pending Role",
              companyId: "company-B",
              company: { id: "company-B", name: "Beta Secret Corp" },
              assessment: null,
            },
          },
          integrityFlags: [
            {
              id: "flag-b2",
              type: "TAB_SWITCH",
              description: "Unreviewed tab switch at Beta",
              timestamp: t2,
              snapshotId: null,
              audioSnapshotId: null,
              snapshot: null,
              audioSnapshot: null,
              flaggedByRecruiter: null,
            },
          ],
        },
        {
          id: "att-other-cleared",
          startedAt: t3,
          completedAt: t3,
          reviewVerdict: "NO_VIOLATION",
          reviewReason: "False positive at Beta",
          reviewedAt: t3,
          configSnapshot: {},
          application: {
            job: {
              id: "job-b3",
              title: "Beta Cleared Role",
              companyId: "company-B",
              company: { id: "company-B", name: "Beta Secret Corp" },
              assessment: null,
            },
          },
          integrityFlags: [
            {
              id: "flag-b3",
              type: "FACE_MISSING",
              description: "Cleared at Beta",
              timestamp: t3,
              snapshotId: null,
              audioSnapshotId: null,
              snapshot: null,
              audioSnapshot: null,
              flaggedByRecruiter: null,
            },
          ],
        },
        {
          id: "att-same-pending",
          startedAt: t4,
          completedAt: t4,
          reviewVerdict: "PENDING",
          reviewReason: null,
          reviewedAt: null,
          configSnapshot: {},
          application: {
            job: {
              id: "job-a1",
              title: "Alpha Backend Role",
              companyId: "company-A",
              company: { id: "company-A", name: "Alpha Co" },
              assessment: { id: "tpl-a1", title: "Alpha Exam" },
            },
          },
          integrityFlags: [
            {
              id: "flag-a1",
              type: "TAB_SWITCH",
              description: "Same-company tab switch",
              timestamp: t4,
              snapshotId: "snap-a1",
              audioSnapshotId: null,
              snapshot: {
                id: "snap-a1",
                imageUrl: "https://cdn.example.com/alpha-snap.jpg",
                elapsedSecs: 10,
                timestamp: t4,
              },
              audioSnapshot: null,
              flaggedByRecruiter: { id: "rec-a", name: "Alpha Recruiter Alice" },
            },
          ],
        },
      ];
    };

    const history = await getCandidateIntegrityHistory("cand-1", {
      viewerCompanyId: "company-A",
    });

    // DB where clause must scope cross-company strictly to CONFIRMED_VIOLATION
    assert.ok(Array.isArray(capturedWhere?.OR), "Expected company-scoped OR filter in DB query");

    // Only att-other-confirmed and att-same-pending should be included (PENDING and NO_VIOLATION from B excluded)
    assert.equal(history.incidents.length, 2);
    assert.deepEqual(history.summary, {
      totalFlags: 2,
      confirmedViolations: 1,
      flaggedAttemptsCount: 2,
    });

    const external = history.incidents.find((i) => i.attemptId === "att-other-confirmed")!;
    assert.equal(external.isSameCompany, false);
    assert.equal(external.reviewVerdict, "CONFIRMED_VIOLATION");
    assert.equal(external.reviewReason, null);
    assert.equal(external.flags[0]?.snapshot, null);
    assert.equal(external.flags[0]?.audioSnapshot, null);
    assert.equal(external.flags[0]?.snapshotId, null);
    assert.equal(external.flags[0]?.audioSnapshotId, null);
    assert.equal(external.flags[0]?.flaggedBy, null);

    // Zero Company B strings may appear anywhere in the serialized response
    const serialized = JSON.stringify(history);
    for (const secret of [
      "Beta Secret Corp",
      "Beta Secret Principal Role",
      "Beta Proprietary Test",
      "Beta Secret Exam",
      "Secret Recruiter Bob",
      "beta-snap.jpg",
      "beta-audio.m4a",
      "snap-b1",
      "aud-b1",
      "rec-b",
      "Beta Pending Role",
      "Beta Cleared Role",
    ]) {
      assert.equal(
        serialized.includes(secret),
        false,
        `Cross-company secret leaked into integrity history: ${secret}`,
      );
    }

    // Same-company incident retains full details
    const own = history.incidents.find((i) => i.attemptId === "att-same-pending")!;
    assert.equal(own.isSameCompany, true);
    assert.equal(own.companyName, "Alpha Co");
    assert.equal(own.flags[0]?.snapshot?.imageUrl, "https://cdn.example.com/alpha-snap.jpg");
    assert.deepEqual(own.flags[0]?.flaggedBy, {
      recruiterProfileId: "rec-a",
      name: "Alpha Recruiter Alice",
    });
  });

  it("getCandidateIntegritySummaryMap excludes cross-company PENDING/NO_VIOLATION and fails closed without viewerCompanyId", async () => {
    let capturedWhere: any;
    (prisma.assessmentAttempt as any).findMany = async ({ where }: any) => {
      capturedWhere = where;
      return [
        {
          id: "att-b-pending",
          reviewVerdict: "PENDING",
          application: { candidateId: "cand-1", job: { companyId: "company-B" } },
          _count: { integrityFlags: 4 },
        },
        {
          id: "att-b-confirmed",
          reviewVerdict: "CONFIRMED_VIOLATION",
          application: { candidateId: "cand-1", job: { companyId: "company-B" } },
          _count: { integrityFlags: 2 },
        },
        {
          id: "att-a-pending",
          reviewVerdict: "PENDING",
          application: { candidateId: "cand-1", job: { companyId: "company-A" } },
          _count: { integrityFlags: 1 },
        },
      ];
    };

    const scopedMap = await getCandidateIntegritySummaryMap(["cand-1"], {
      viewerCompanyId: "company-A",
    });
    assert.ok(Array.isArray(capturedWhere?.OR));
    assert.deepEqual(summarizeCandidateIntegrity(scopedMap.get("cand-1")), {
      totalFlags: 3, // 2 from B confirmed + 1 from A pending (4 from B pending excluded!)
      confirmedViolations: 1,
      flaggedAttemptsCount: 2,
    });

    // Without viewerCompanyId -> fail closed to CONFIRMED_VIOLATION only
    const closedMap = await getCandidateIntegritySummaryMap(["cand-1"]);
    assert.equal(capturedWhere?.reviewVerdict, "CONFIRMED_VIOLATION");
    assert.deepEqual(summarizeCandidateIntegrity(closedMap.get("cand-1")), {
      totalFlags: 2,
      confirmedViolations: 1,
      flaggedAttemptsCount: 1,
    });
  });
});
