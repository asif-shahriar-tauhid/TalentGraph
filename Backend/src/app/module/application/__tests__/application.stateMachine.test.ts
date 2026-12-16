import "../../../../test/setup";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { ApplicationStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";
import { AppError } from "../../../utils/AppError";
import { FakeClock } from "../../../../test/fakes";
import { ApplicationService } from "../application.service";
import {
  ALL_APPLICATION_STATUSES,
  assertApplicationStatusTransition,
  canTransitionApplicationStatus,
  isTerminalApplicationStatus,
} from "../application.stateMachine";

const ALL_STATUSES: readonly ApplicationStatus[] = [
  "APPLIED",
  "ASSESSMENT_PENDING",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "REJECTED",
];

const RECRUITER_TARGET_STATUSES = [
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "REJECTED",
] as const;

const EXPECTED_ALLOWED: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  APPLIED: ["ASSESSMENT_PENDING", "UNDER_REVIEW", "SHORTLISTED", "REJECTED"],
  ASSESSMENT_PENDING: ["UNDER_REVIEW", "REJECTED"],
  UNDER_REVIEW: ["SHORTLISTED", "INTERVIEW", "REJECTED"],
  SHORTLISTED: ["INTERVIEW", "REJECTED"],
  INTERVIEW: ["REJECTED"],
  REJECTED: [],
};

describe("Finding 15: Application status transition table & terminal attempt closure", () => {
  const origRecruiterFind = prisma.recruiterProfile.findUnique;
  const origAppFindFirst = prisma.application.findFirst;
  const origAppUpdate = prisma.application.update;
  const origNotifCreate = prisma.notification.create;
  const origTransaction = prisma.$transaction;

  afterEach(() => {
    (prisma.recruiterProfile as any).findUnique = origRecruiterFind;
    (prisma.application as any).findFirst = origAppFindFirst;
    (prisma.application as any).update = origAppUpdate;
    (prisma.notification as any).create = origNotifCreate;
    (prisma as any).$transaction = origTransaction;
  });

  it("BVA: pure transition table validates all 36 (6x6) from/to status pairs and terminal state", () => {
    assert.equal(ALL_APPLICATION_STATUSES.length, 6);
    let checked = 0;
    for (const from of ALL_APPLICATION_STATUSES) {
      assert.equal(isTerminalApplicationStatus(from), from === "REJECTED");
      for (const to of ALL_APPLICATION_STATUSES) {
        checked += 1;
        const expected = EXPECTED_ALLOWED[from].includes(to);
        assert.equal(
          canTransitionApplicationStatus(from, to),
          expected,
          `Mismatch on ${from} -> ${to}`,
        );
        if (expected) {
          assert.doesNotThrow(() => assertApplicationStatusTransition(from, to));
        } else {
          assert.throws(
            () => assertApplicationStatusTransition(from, to),
            (e: unknown) => e instanceof AppError && e.statusCode === 409,
          );
        }
      }
    }
    assert.equal(checked, 36);
  });

  it("BVA: enforces every (from, to) pair across all 6 x 4 recruiter transitions via updateApplicationStatus", async () => {
    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });

    const clock = new FakeClock("2026-06-15T12:00:00.000Z");

    for (const from of ALL_STATUSES) {
      for (const to of RECRUITER_TARGET_STATUSES) {
        let notified = false;
        let updated = false;

        (prisma.application as any).findFirst = async () => ({
          id: "app-1",
          status: from,
          job: { title: "Backend Eng", company: { name: "Acme" } },
          candidate: { userId: "cand-1" },
        });
        (prisma.application as any).update = async ({ data }: any) => {
          updated = true;
          return { id: "app-1", status: data.status };
        };
        (prisma.notification as any).create = async () => {
          notified = true;
          return { id: "n1" };
        };
        (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) =>
          fn({
            $queryRaw: async (strings: TemplateStringsArray) => {
              const sql = strings.join(" ");
              if (sql.includes("AssessmentAttempt")) {
                return [];
              }
              return [
                {
                  id: "app-1",
                  status: from,
                  jobTitle: "Backend Eng",
                  companyName: "Acme",
                  candidateUserId: "cand-1",
                },
              ];
            },
            application: {
              update: async ({ data }: any) => {
                updated = true;
                return { id: "app-1", status: data.status };
              },
            },
            assessmentAnswer: {
              findMany: async () => [],
            },
            assessmentAttempt: {
              updateMany: async () => ({ count: 0 }),
            },
          });

        const isAllowed = EXPECTED_ALLOWED[from].includes(to);
        if (isAllowed) {
          const res = await ApplicationService.updateApplicationStatus(
            "rec-1",
            "app-1",
            { status: to },
            { clock },
          );
          assert.equal(res.status, to, `Expected ${from} -> ${to} to succeed`);
          assert.equal(updated, true, `Expected DB update for ${from} -> ${to}`);
          assert.equal(notified, true, `Expected notification for ${from} -> ${to}`);
        } else {
          await assert.rejects(
            ApplicationService.updateApplicationStatus(
              "rec-1",
              "app-1",
              { status: to },
              { clock },
            ),
            (e: unknown) => e instanceof AppError && e.statusCode === 409,
            `Expected ${from} -> ${to} to be rejected with 409 Conflict`,
          );
          assert.equal(updated, false, `Expected NO DB update on illegal ${from} -> ${to}`);
          assert.equal(notified, false, `Expected NO notification on illegal ${from} -> ${to}`);
        }
      }
    }
  });

  it("closes open STARTED assessment attempts atomically with computed score & clock timestamp on REJECTED", async () => {
    const now = new Date("2026-06-15T15:30:00.000Z");
    const clock = new FakeClock(now);
    const events: string[] = [];
    let closedAttemptUpdate: any = null;

    (prisma.recruiterProfile as any).findUnique = async () => ({
      id: "rp1",
      companyId: "c1",
    });
    (prisma.application as any).findFirst = async () => ({
      id: "app-1",
      status: "ASSESSMENT_PENDING",
      job: { title: "Backend Eng", company: { name: "Acme" } },
      candidate: { userId: "cand-1" },
    });
    (prisma.application as any).update = async ({ data }: any) => ({
      id: "app-1",
      status: data.status,
    });
    (prisma.notification as any).create = async () => {
      events.push("notify");
      return { id: "n1" };
    };

    (prisma as any).$transaction = async (fn: (tx: any) => Promise<unknown>) => {
      events.push("tx:start");
      const res = await fn({
        $queryRaw: async (strings: TemplateStringsArray) => {
          const sql = strings.join(" ");
          if (sql.includes("AssessmentAttempt")) {
            events.push("lock:attempt");
            return [{ id: "att-open-1", status: "STARTED" }];
          }
          events.push("lock:application");
          return [
            {
              id: "app-1",
              status: "ASSESSMENT_PENDING",
              jobTitle: "Backend Eng",
              companyName: "Acme",
              candidateUserId: "cand-1",
            },
          ];
        },
        application: {
          update: async ({ data }: any) => {
            events.push("update:application");
            return { id: "app-1", status: data.status };
          },
        },
        assessmentAnswer: {
          findMany: async () => [{ score: 10 }, { score: 5 }],
        },
        assessmentAttempt: {
          updateMany: async (args: any) => {
            events.push("close:attempt");
            closedAttemptUpdate = args;
            return { count: 1 };
          },
        },
      });
      events.push("tx:commit");
      return res;
    };

    const res = await ApplicationService.updateApplicationStatus(
      "rec-1",
      "app-1",
      { status: "REJECTED" },
      { clock },
    );

    assert.equal(res.status, "REJECTED");
    assert.ok(closedAttemptUpdate, "Expected open STARTED attempt to be closed");
    assert.deepEqual(closedAttemptUpdate.where, {
      id: "att-open-1",
      status: "STARTED",
    });
    assert.equal(closedAttemptUpdate.data.status, "COMPLETED");
    assert.equal(closedAttemptUpdate.data.totalScore, 15);
    assert.equal(closedAttemptUpdate.data.completedAt.getTime(), now.getTime());
    // Lock order must lock AssessmentAttempt BEFORE Application (matching finalizeAttempt) and notify AFTER commit
    assert.deepEqual(events, [
      "tx:start",
      "lock:attempt",
      "lock:application",
      "update:application",
      "close:attempt",
      "tx:commit",
      "notify",
    ]);
  });
});
