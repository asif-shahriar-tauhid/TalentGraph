import "../../../../test/setup";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { NextFunction, Request, Response } from "express";
import { prisma } from "../../../lib/prisma";
import { AssessmentService } from "../../assessment/assessment.service";
import { emailInvoiceReceipt } from "../../payment/payment.invoice";
import { DEFAULT_INVOICE_SIDE_EFFECT } from "../../payment/payment.service";
import { EmailController } from "../email.controller";
import {
  EmailService,
  MAX_EMAIL_ATTACHMENT_BYTES,
  _emailInternals,
  filterSafePdfAttachments,
  sendTemplatedEmail,
} from "../email.service";
import {
  buildApplicationReceivedTemplate,
  buildApplicationStatusUpdateTemplate,
  buildAssessmentReadyTemplate,
  buildAssessmentResultsReadyTemplate,
  buildJobRecommendationDigestTemplate,
  buildPasswordResetTemplate,
  buildPaymentReceiptTemplate,
  escapeHtml,
  sanitizeEmailUrl,
} from "../email.templates";
import {
  signJobDigestUnsubscribeToken,
  verifyJobDigestUnsubscribeToken,
} from "../email.unsubscribe";
import {
  _emailWorkerInternals,
  formatIsoWeek,
  matchJobsForCandidate,
  runJobRecommendationDigests,
  runSubscriptionExpiryReminders,
} from "../email.worker";

const savedEnv = {
  EMAIL_NOTIFICATIONS_ENABLED: process.env.EMAIL_NOTIFICATIONS_ENABLED,
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASSWORD: process.env.SMTP_PASSWORD,
  EMAIL_UNSUBSCRIBE_SECRET: process.env.EMAIL_UNSUBSCRIBE_SECRET,
  JOB_DIGEST_WORKER_ENABLED: process.env.JOB_DIGEST_WORKER_ENABLED,
};

const origSendMail = _emailInternals.sendMail;
const origEmailDelivery = prisma.emailDelivery;
const origUser = prisma.user;
const origSubscription = prisma.subscription;
const origCandidateProfile = prisma.candidateProfile;
const origJob = prisma.job;
const origTransaction = prisma.transaction;
const origAssessmentAttempt = prisma.assessmentAttempt;
const origRecruiterProfile = prisma.recruiterProfile;

const flushAsync = () => new Promise<void>((resolve) => setImmediate(resolve));

const createMockRes = () => {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let body: unknown;
  const res = {
    setHeader(key: string, value: string) {
      headers.set(key.toLowerCase(), value);
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    send(payload: unknown) {
      body = payload;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (key: string) => headers.get(key.toLowerCase()),
  };
};

const callHandler = (
  handler: (req: Request, res: Response, next: NextFunction) => void,
  req: Partial<Request>,
) =>
  new Promise<{ status: number; body: unknown; getHeader: (k: string) => string | undefined }>(
    (resolve, reject) => {
      const mock = createMockRes();
      const origSend = mock.res.send.bind(mock.res);
      const origJson = mock.res.json.bind(mock.res);
      mock.res.send = ((payload: unknown) => {
        const ret = origSend(payload);
        resolve({ status: mock.getStatus(), body: mock.getBody(), getHeader: mock.getHeader });
        return ret;
      }) as Response["send"];
      mock.res.json = ((payload: unknown) => {
        const ret = origJson(payload);
        resolve({ status: mock.getStatus(), body: mock.getBody(), getHeader: mock.getHeader });
        return ret;
      }) as Response["json"];

      handler(req as Request, mock.res, (err?: unknown) => {
        if (err) reject(err);
      });
    },
  );

beforeEach(() => {
  _emailInternals.resetState();
  _emailWorkerInternals.resetWarnings();
  process.env.EMAIL_NOTIFICATIONS_ENABLED = "true";
  process.env.SMTP_USER = "sender@example.com";
  process.env.SMTP_PASSWORD = "app-password";
  process.env.EMAIL_UNSUBSCRIBE_SECRET = "test-unsubscribe-secret-0123456789abcdef";
  process.env.JOB_DIGEST_WORKER_ENABLED = "true";
});

afterEach(() => {
  _emailInternals.sendMail = origSendMail;
  (prisma as any).emailDelivery = origEmailDelivery;
  (prisma as any).user = origUser;
  (prisma as any).subscription = origSubscription;
  (prisma as any).candidateProfile = origCandidateProfile;
  (prisma as any).job = origJob;
  (prisma as any).transaction = origTransaction;
  (prisma as any).assessmentAttempt = origAssessmentAttempt;
  (prisma as any).recruiterProfile = origRecruiterProfile;

  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("email.templates", () => {
  it("HTML-escapes malicious scripts and markup across all interpolated fields", () => {
    const xss = `<script>alert(1)</script><img src=x onerror="steal()">`;
    assert.ok(!escapeHtml(xss).includes("<script>"));
    assert.ok(escapeHtml(xss).includes("&lt;script&gt;"));

    const appReceived = buildApplicationReceivedTemplate({
      recipientName: xss,
      jobTitle: xss,
      companyName: xss,
      hasAssessment: false,
      targetUrl: "/candidate/applications",
    });
    assert.ok(!appReceived.html.includes("<script>"));
    assert.ok(!appReceived.html.includes("<img "));
    assert.ok(appReceived.html.includes("&lt;script&gt;"));

    const digest = buildJobRecommendationDigestTemplate({
      recipientName: xss,
      jobs: [
        {
          title: xss,
          companyName: xss,
          locationOrRemote: xss,
          matchedSkills: [xss],
          jobUrl: "/candidate/jobs/1",
        },
      ],
      browseUrl: "/candidate/jobs",
      unsubscribeUrl: "/api/v1/email-preferences/unsubscribe?token=abc",
    });
    assert.ok(!digest.html.includes("<script>"));
    assert.ok(!digest.html.includes("<img "));
    assert.ok(digest.html.includes("Unsubscribe"));
    assert.ok(digest.text.includes("Unsubscribe:"));

    const assessment = buildAssessmentReadyTemplate({
      recipientName: xss,
      assessmentTitle: xss,
      jobTitle: xss,
      companyName: xss,
      durationMinutes: 30,
      deadlineText: xss,
      assessmentUrl: "/candidate/assessments",
    });
    assert.ok(!assessment.html.includes("<script>"));

    const reset = buildPasswordResetTemplate({
      recipientName: xss,
      otp: "123456",
      expiryMinutes: 5,
    });
    assert.ok(!reset.html.includes("<script>"));
    assert.ok(reset.html.includes("123456"));
    assert.ok(reset.text.includes("123456"));
  });

  it("sanitizes CTA URLs and rejects javascript:, data:, and protocol-relative URLs", () => {
    assert.equal(sanitizeEmailUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeEmailUrl("JAVASCRIPT:alert(1)"), null);
    assert.equal(sanitizeEmailUrl("data:text/html,<script>alert(1)</script>"), null);
    assert.equal(sanitizeEmailUrl("//evil.example.com/phish"), null);
    assert.equal(sanitizeEmailUrl("https://talentgraph.app/jobs/1"), "https://talentgraph.app/jobs/1");
    assert.equal(
      sanitizeEmailUrl("/candidate/applications", "https://talentgraph.app"),
      "https://talentgraph.app/candidate/applications",
    );

    const status = buildApplicationStatusUpdateTemplate({
      recipientName: "Ada",
      jobTitle: "Backend Engineer",
      companyName: "Acme",
      status: "REJECTED",
      targetUrl: "javascript:alert(1)",
      browseJobsUrl: "data:text/html,boom",
    });
    assert.ok(!status.html.includes("javascript:"));
    assert.ok(!status.html.includes("data:text/html"));
    assert.ok(status.html.includes("Browse Open Roles") === false);
  });

  it("never embeds res.cloudinary.com URLs in payment receipt emails", () => {
    const receipt = buildPaymentReceiptTemplate({
      recipientName: "Ada",
      planName: "Candidate Premium",
      invoiceNumber: "TG-1001",
      amountFormatted: "BDT 299.00",
      validUntilText: "Jan 26, 2027",
      invoiceUrl: "https://res.cloudinary.com/demo/raw/upload/v1/talentgraph/invoices/TG-1001.pdf",
      hasPdfAttachment: true,
    });
    assert.ok(!receipt.html.includes("res.cloudinary.com"));
    assert.ok(!receipt.text.includes("res.cloudinary.com"));
    assert.ok(receipt.html.includes("/candidate/subscription"));
  });

  it("excludes raw scores and integrity flags from assessment results ready emails", () => {
    const res = buildAssessmentResultsReadyTemplate({
      recipientName: "Ada",
      jobTitle: "Systems Engineer",
      companyName: "Acme",
      resultsUrl: "/candidate/assessments",
    });
    assert.ok(!/score\s*:\s*\d/i.test(res.html));
    assert.ok(!/integrity|proctor|violation|flag/i.test(res.html));
    assert.ok(!/integrity|proctor|violation|flag/i.test(res.text));
  });
});

describe("email.unsubscribe", () => {
  it("signs and verifies valid tokens and rejects tampered tokens, wrong secrets, and wrong scopes", () => {
    const secret = "super-strong-hmac-secret-123456";
    const token = signJobDigestUnsubscribeToken("user-42", { secret, nowMs: 1_700_000_000_000 });

    const ok = verifyJobDigestUnsubscribeToken(token, { secret });
    assert.deepEqual(ok, { valid: true, userId: "user-42", iat: 1_700_000_000 });

    // Tampered payload
    const [, sig] = token.split(".");
    const spoofPayload = Buffer.from(
      JSON.stringify({ userId: "user-admin", scope: "job_digest", iat: 1_700_000_000 }),
      "utf8",
    ).toString("base64url");
    assert.equal(verifyJobDigestUnsubscribeToken(`${spoofPayload}.${sig}`, { secret }).valid, false);

    // Tampered signature
    const flippedSig = sig!.slice(0, -1) + (sig!.endsWith("a") ? "b" : "a");
    assert.equal(
      verifyJobDigestUnsubscribeToken(`${token.split(".")[0]}.${flippedSig}`, { secret }).valid,
      false,
    );

    // Wrong secret
    assert.equal(verifyJobDigestUnsubscribeToken(token, { secret: "other-secret" }).valid, false);

    // Wrong scope signed with valid secret
    const wrongScopePayload = Buffer.from(
      JSON.stringify({ userId: "user-42", scope: "password_reset", iat: 1_700_000_000 }),
      "utf8",
    ).toString("base64url");
    const wrongScopeSig = crypto
      .createHmac("sha256", secret)
      .update(wrongScopePayload)
      .digest("base64url");
    assert.equal(
      verifyJobDigestUnsubscribeToken(`${wrongScopePayload}.${wrongScopeSig}`, { secret }).valid,
      false,
    );
  });
});

describe("email.service", () => {
  it("skips cleanly with a single warning when disabled or SMTP credentials are missing", async () => {
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(" "));
    try {
      process.env.EMAIL_NOTIFICATIONS_ENABLED = "false";
      let mailCalls = 0;
      _emailInternals.sendMail = async () => {
        mailCalls += 1;
        return {} as any;
      };

      const r1 = await sendTemplatedEmail({
        to: "a@example.com",
        template: "test",
        idempotencyKey: "k1",
        content: { subject: "S", html: "<p>H</p>", text: "T" },
      });
      const r2 = await sendTemplatedEmail({
        to: "a@example.com",
        template: "test",
        idempotencyKey: "k2",
        content: { subject: "S", html: "<p>H</p>", text: "T" },
      });
      assert.deepEqual(r1, { status: "SKIPPED" });
      assert.deepEqual(r2, { status: "SKIPPED" });
      assert.equal(mailCalls, 0);
      assert.equal(warnings.length, 1);

      _emailInternals.resetState();
      warnings.length = 0;
      process.env.EMAIL_NOTIFICATIONS_ENABLED = "true";
      process.env.SMTP_PASSWORD = "";
      const r3 = await sendTemplatedEmail({
        to: "a@example.com",
        template: "test",
        idempotencyKey: "k3",
        content: { subject: "S", html: "<p>H</p>", text: "T" },
      });
      assert.deepEqual(r3, { status: "SKIPPED" });
      assert.equal(warnings.length, 1);
    } finally {
      console.warn = origWarn;
    }
  });

  it("deduplicates on Prisma P2002 without calling sendMail twice", async () => {
    const keys = new Set<string>();
    let mailCalls = 0;
    (prisma as any).emailDelivery = {
      create: async ({ data }: any) => {
        if (keys.has(data.idempotencyKey)) {
          throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        }
        keys.add(data.idempotencyKey);
        return { id: "del-1" };
      },
      update: async () => ({ id: "del-1" }),
    };
    _emailInternals.sendMail = async () => {
      mailCalls += 1;
      return { messageId: "m1" } as any;
    };

    const first = await sendTemplatedEmail({
      to: "user@example.com",
      template: "application_received",
      idempotencyKey: "app_received:app-1",
      content: { subject: "S", html: "<p>H</p>", text: "T" },
    });
    const second = await sendTemplatedEmail({
      to: "user@example.com",
      template: "application_received",
      idempotencyKey: "app_received:app-1",
      content: { subject: "S", html: "<p>H</p>", text: "T" },
    });

    assert.equal(first.status, "SENT");
    assert.equal(second.status, "DUPLICATE_SKIPPED");
    assert.equal(mailCalls, 1);
  });

  it("marks delivery FAILED without throwing when SMTP transporter rejects", async () => {
    let updatedData: any;
    (prisma as any).emailDelivery = {
      create: async () => ({ id: "del-fail" }),
      update: async ({ data }: any) => {
        updatedData = data;
        return { id: "del-fail" };
      },
    };
    _emailInternals.sendMail = async () => {
      throw Object.assign(new Error("secret-smtp-password-must-not-leak"), {
        code: "ECONNECTION",
      });
    };

    const result = await sendTemplatedEmail({
      to: "user@example.com",
      template: "application_received",
      idempotencyKey: "app_received:fail-1",
      content: { subject: "S", html: "<p>H</p>", text: "T" },
    });

    assert.deepEqual(result, { status: "FAILED", deliveryId: "del-fail" });
    assert.equal(updatedData.status, "FAILED");
    assert.equal(updatedData.metadata.errorCode, "ECONNECTION");
    assert.ok(!JSON.stringify(updatedData).includes("secret-smtp-password"));
  });

  it("accepts only valid %PDF- buffers <= 2 MB for attachments", () => {
    const valid = Buffer.from("%PDF-1.4\nhello", "ascii");
    const nonPdf = Buffer.from("<html>not a pdf</html>", "ascii");
    const oversized = Buffer.concat([
      Buffer.from("%PDF-1.4\n", "ascii"),
      Buffer.alloc(MAX_EMAIL_ATTACHMENT_BYTES + 10, 0x20),
    ]);

    const filtered = filterSafePdfAttachments([
      { filename: "ok.pdf", content: valid },
      { filename: "bad.pdf", content: nonPdf },
      { filename: "big.pdf", content: oversized },
    ]);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0]!.filename, "ok.pdf");
  });
});

describe("Email triggers (#5, #7, #8)", () => {
  it("#5 publishAttemptScore does NOT email when publish=false and sends safely when publish=true", async () => {
    const sentSubjects: string[] = [];
    const sentBodies: string[] = [];
    (prisma as any).recruiterProfile = {
      findUnique: async () => ({ id: "rec-1", companyId: "comp-1" }),
    };
    (prisma as any).assessmentAttempt = {
      findUnique: async () => ({
        id: "att-1",
        status: "COMPLETED",
        configSnapshot: {},
        application: {
          job: {
            title: "Senior Backend Engineer",
            companyId: "comp-1",
            company: { name: "Acme Corp" },
          },
          candidate: {
            user: { id: "u-cand", name: "Ada", email: "ada@example.com" },
          },
        },
      }),
      update: async ({ data }: any) => ({
        id: "att-1",
        totalScore: 88,
        isScorePublished: data.isScorePublished,
        scorePublishedAt: data.scorePublishedAt,
      }),
    };
    (prisma as any).emailDelivery = {
      create: async () => ({ id: "del-res-1" }),
      update: async () => ({ id: "del-res-1" }),
    };
    _emailInternals.sendMail = async (opts: any) => {
      sentSubjects.push(String(opts.subject));
      sentBodies.push(String(opts.html));
      return { messageId: "m1" } as any;
    };

    // Unpublish / publish: false must NOT send
    await AssessmentService.publishAttemptScore("u-rec", "att-1", { publish: false });
    await flushAsync();
    assert.equal(sentSubjects.length, 0);

    // Publish: true MUST send without raw score 88
    await AssessmentService.publishAttemptScore("u-rec", "att-1", { publish: true });
    await flushAsync();
    assert.equal(sentSubjects.length, 1);
    assert.match(sentSubjects[0]!, /Assessment results ready/);
    assert.ok(!sentBodies[0]!.includes("88"));
    assert.ok(!/integrity|violation|proctor/i.test(sentBodies[0]!));
  });

  it("#7 receipt email omits Cloudinary URLs and falls back cleanly if PDF generation fails", async () => {
    const sentEmails: any[] = [];
    (prisma as any).emailDelivery = {
      create: async () => ({ id: "del-pay-1" }),
      update: async () => ({ id: "del-pay-1" }),
    };
    _emailInternals.sendMail = async (opts: any) => {
      sentEmails.push(opts);
      return { messageId: "m1" } as any;
    };

    // Direct helper with missing PDF buffer still sends email with authenticated billing link
    const ok = await emailInvoiceReceipt(
      {
        paymentId: "pay-1",
        merchantInvoiceNumber: "TG-001",
        planName: "Candidate Premium",
        planCode: "CANDIDATE_PREMIUM",
        amount: "299.00",
        currency: "BDT",
        status: "COMPLETED",
        gateway: "BKASH",
        gatewayPaymentId: "BK-1",
        gatewayTransactionId: "TRX-1",
        payerName: "Ada",
        payerEmail: "ada@example.com",
        paidAt: "2026-12-26T00:00:00.000Z",
        userId: "u-1",
        ownerType: "CANDIDATE",
        validUntilText: "Jan 25, 2027",
      },
      null,
    );
    assert.equal(ok, true);
    assert.equal(sentEmails.length, 1);
    assert.ok(!String(sentEmails[0].html).includes("res.cloudinary.com"));
    assert.ok(String(sentEmails[0].html).includes("/candidate/subscription"));
    assert.equal(sentEmails[0].attachments, undefined);

    // Full DEFAULT_INVOICE_SIDE_EFFECT when PDF generation throws (missing/invalid data shape)
    (prisma as any).transaction = {
      findUnique: async () => ({
        id: "pay-2",
        planCode: "CANDIDATE_PREMIUM",
        amount: { toString: () => "299.00" },
        currency: "BDT",
        status: "COMPLETED",
        gateway: "BKASH",
        gatewayPaymentId: "BK-2",
        gatewayTransactionId: "TRX-2",
        merchantInvoiceNumber: "TG-002",
        companyId: null,
        initiatedByUserId: "u-1",
        completedAt: new Date("2026-12-26T00:00:00.000Z"),
        updatedAt: new Date("2026-12-26T00:00:00.000Z"),
        candidate: { user: { id: "u-1", name: "Ada", email: "ada@example.com" } },
        company: null,
        subscription: { currentPeriodEnd: new Date("2027-01-25T00:00:00.000Z") },
      }),
    };
    await DEFAULT_INVOICE_SIDE_EFFECT("pay-2");
    assert.equal(sentEmails.length, 2);
    assert.ok(!String(sentEmails[1].html).includes("res.cloudinary.com"));
  });

  it("#8 expiry reminder queries only real Subscription rows and ignores migrated profiles", async () => {
    let candidateProfileQueried = false;
    const sent: any[] = [];

    (prisma as any).candidateProfile = {
      findMany: async () => {
        candidateProfileQueried = true;
        return [];
      },
    };
    (prisma as any).subscription = {
      findMany: async ({ where }: any) => {
        assert.equal(where.status, "ACTIVE");
        return [
          {
            id: "sub-exp-1",
            tier: "PREMIUM",
            status: "ACTIVE",
            currentPeriodEnd: new Date("2026-12-28T10:00:00.000Z"),
            candidate: {
              user: {
                id: "u-paid",
                name: "Paid User",
                email: "paid@example.com",
                isDeleted: false,
                status: "ACTIVE",
              },
            },
            company: null,
          },
        ];
      },
    };
    (prisma as any).emailDelivery = {
      create: async ({ data }: any) => {
        assert.equal(data.idempotencyKey, "sub_expiring:sub-exp-1:3d");
        return { id: "del-sub-1" };
      },
      update: async () => ({ id: "del-sub-1" }),
    };
    _emailInternals.sendMail = async (opts: any) => {
      sent.push(opts);
      return { messageId: "m-sub" } as any;
    };

    const res = await runSubscriptionExpiryReminders({
      clock: {
        now: () => new Date("2026-12-26T10:00:00.000Z"),
        nowMs: () => new Date("2026-12-26T10:00:00.000Z").getTime(),
      },
      daysWindow: 3,
    });

    assert.equal(candidateProfileQueried, false);
    assert.deepEqual(res, { checked: 1, sent: 1 });
    assert.equal(sent.length, 1);
    assert.match(sent[0].subject, /expires in 2 days/);
  });
});

describe("Job recommendation digest worker & unsubscribe endpoints", () => {
  it("matchJobsForCandidate skips closed, already-applied, already-sent jobs and caps at 5", () => {
    const now = new Date("2026-12-26T10:00:00.000Z");
    const makeJob = (
      id: string,
      overrides: Partial<Parameters<typeof matchJobsForCandidate>[0]["openJobs"][number]> = {},
    ) => ({
      id,
      title: `Role ${id}`,
      status: "ACTIVE" as const,
      closesAt: null,
      workArrangement: "REMOTE",
      location: null,
      createdAt: now,
      company: { name: "Acme" },
      requirements: [{ skillId: "s-ts", weight: 50, skill: { id: "s-ts", name: "TypeScript" } }],
      ...overrides,
    });

    const matches = matchJobsForCandidate({
      candidateSkills: [{ skillId: "s-ts" }],
      openJobs: [
        makeJob("closed", { status: "CLOSED" }),
        makeJob("expired", { closesAt: new Date("2026-12-25T00:00:00.000Z") }),
        makeJob("applied"),
        makeJob("sent"),
        makeJob("nomatch", {
          requirements: [{ skillId: "s-rust", weight: 100, skill: { id: "s-rust", name: "Rust" } }],
        }),
        makeJob("j1"),
        makeJob("j2"),
        makeJob("j3"),
        makeJob("j4"),
        makeJob("j5"),
        makeJob("j6"),
      ],
      appliedJobIds: new Set(["applied"]),
      previouslySentJobIds: new Set(["sent"]),
      now,
      maxJobs: 5,
    });

    assert.equal(matches.length, 5);
    for (const bad of ["closed", "expired", "applied", "sent", "nomatch"]) {
      assert.ok(!matches.some((m) => m.id === bad));
    }
  });

  it("sends digest with RFC 8058 headers, stores jobIds, updates lastJobDigestSentAt, and honors flags", async () => {
    const now = new Date("2026-12-26T10:00:00.000Z");

    // Disabled by worker flag
    const disabledRes = await runJobRecommendationDigests({ enabled: false });
    assert.equal(disabledRes.skippedReason, "disabled");

    // Disabled when secret missing
    const noSecretRes = await runJobRecommendationDigests({
      enabled: true,
      unsubscribeSecret: "",
    });
    assert.equal(noSecretRes.skippedReason, "missing_secret");

    let savedMeta: any;
    let savedIdempotencyKey = "";
    let updatedLastDigestAt: Date | null = null;
    const sentMailCalls: any[] = [];

    (prisma as any).user = {
      findMany: async ({ where }: any) => {
        assert.equal(where.jobRecommendationEmailsEnabled, true);
        return [
          {
            id: "cand-optin",
            name: "Opted In Dev",
            email: "optin@example.com",
            candidateProfile: {
              id: "cp-1",
              skills: [{ skillId: "s-ts", overallScore: 80 }],
              applications: [],
            },
          },
        ];
      },
      update: async ({ data }: any) => {
        updatedLastDigestAt = data.lastJobDigestSentAt;
        return {};
      },
    };
    (prisma as any).job = {
      findMany: async () => [
        {
          id: "job-new-1",
          title: "TypeScript Engineer",
          status: "ACTIVE",
          closesAt: null,
          workArrangement: "REMOTE",
          location: "Dhaka",
          createdAt: now,
          company: { name: "Acme Corp" },
          requirements: [{ skillId: "s-ts", weight: 80, skill: { id: "s-ts", name: "TypeScript" } }],
        },
        {
          id: "job-old-sent",
          title: "Already Sent Role",
          status: "ACTIVE",
          closesAt: null,
          workArrangement: "REMOTE",
          location: null,
          createdAt: now,
          company: { name: "Beta Corp" },
          requirements: [{ skillId: "s-ts", weight: 100, skill: { id: "s-ts", name: "TypeScript" } }],
        },
      ],
    };
    (prisma as any).emailDelivery = {
      findMany: async () => [
        { userId: "cand-optin", metadata: { jobIds: ["job-old-sent"] } },
      ],
      create: async ({ data }: any) => {
        savedIdempotencyKey = data.idempotencyKey;
        savedMeta = data.metadata;
        return { id: "del-dig-1" };
      },
      update: async () => ({ id: "del-dig-1" }),
    };
    _emailInternals.sendMail = async (opts: any) => {
      sentMailCalls.push(opts);
      return { messageId: "m-dig" } as any;
    };

    const res = await runJobRecommendationDigests({
      enabled: true,
      clock: { now: () => now, nowMs: () => now.getTime() },
      sleepFn: async () => {},
      unsubscribeSecret: "digest-secret-123",
    });

    assert.deepEqual(res, { processed: 1, sent: 1 });
    assert.equal(savedIdempotencyKey, `job_digest:cand-optin:${formatIsoWeek(now)}`);
    assert.deepEqual(savedMeta, { jobIds: ["job-new-1"] });
    assert.equal((updatedLastDigestAt as Date | null)?.getTime(), now.getTime());
    assert.equal(sentMailCalls.length, 1);
    assert.equal(
      sentMailCalls[0].headers["List-Unsubscribe-Post"],
      "List-Unsubscribe=One-Click",
    );
    assert.match(
      sentMailCalls[0].headers["List-Unsubscribe"],
      /^<https?:\/\/.*\/api\/v1\/email-preferences\/unsubscribe\?token=/,
    );
    assert.ok(!sentMailCalls[0].html.includes("Already Sent Role"));
  });

  it("unsubscribe GET does not mutate DB, POST disables opt-in, and tampered token returns 400", async () => {
    const token = signJobDigestUnsubscribeToken("u-unsub");
    let updateCalls = 0;
    let lastUpdateData: any;

    (prisma as any).user = {
      updateMany: async ({ where, data }: any) => {
        updateCalls += 1;
        lastUpdateData = { where, data };
        return { count: 1 };
      },
    };

    // GET must NOT mutate state (mail-scanner safe)
    const getRes = await callHandler(EmailController.getUnsubscribePage, {
      query: { token },
    });
    assert.equal(getRes.status, 200);
    assert.equal(updateCalls, 0);
    assert.ok(String(getRes.body).includes("Confirm unsubscribe"));
    assert.ok(String(getRes.body).includes('method="POST"'));

    // POST with valid token disables jobRecommendationEmailsEnabled
    const postRes = await callHandler(EmailController.postUnsubscribe, {
      query: { token },
      headers: { accept: "application/json" },
      body: { "List-Unsubscribe": "One-Click" },
    });
    assert.equal(postRes.status, 200);
    assert.equal(updateCalls, 1);
    assert.deepEqual(lastUpdateData, {
      where: { id: "u-unsub" },
      data: { jobRecommendationEmailsEnabled: false },
    });

    // Tampered token returns 400 and does NOT mutate DB
    const badRes = await callHandler(EmailController.postUnsubscribe, {
      query: { token: `${token}tampered` },
      headers: { accept: "application/json" },
      body: {},
    });
    assert.equal(badRes.status, 400);
    assert.equal(updateCalls, 1);
  });

  it("EmailService.sendPasswordReset renders clean HTML + plain-text OTP", async () => {
    let sent: any;
    (prisma as any).emailDelivery = {
      create: async () => ({ id: "del-pw-1" }),
      update: async () => ({ id: "del-pw-1" }),
    };
    _emailInternals.sendMail = async (opts: any) => {
      sent = opts;
      return { messageId: "m-pw" } as any;
    };

    const result = await EmailService.sendPasswordReset({
      userId: "u-1",
      to: "user@example.com",
      recipientName: "Ada",
      otp: "654321",
      expiryMinutes: 5,
      idempotencyKey: "password_reset:u-1:nonce-1",
    });
    assert.equal(result.status, "SENT");
    assert.ok(sent.html.includes("654321"));
    assert.ok(sent.text.includes("654321"));
  });
});
