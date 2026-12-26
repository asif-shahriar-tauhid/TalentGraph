import type {
  ApplicationStatus,
  RecruiterApplicantItem,
  RecruiterDashboardSummaryResponse,
  RecruiterJobApplicantsResponse,
} from "../../types/application.types";
import type {
  AssessmentTemplateSummary,
  IntegrityReviewVerdict,
  RecruiterAttemptSummary,
} from "../../types/assessment.types";
import type {
  CompanyVerificationStatus,
  SubscriptionTier,
  User,
} from "../../types/auth.types";
import type {
  CompanyProfile,
  CompanyRecruiterMember,
} from "../../types/company.types";
import type { JobItem, JobRequirementItem, JobStatus } from "../../types/job.types";
import type {
  CompanyEntitlements,
  PaymentPlanCode,
  PaymentView,
} from "../../types/payment.types";
import type { NotificationItem } from "../../types/user.types";

/** Named scenario presets for recruiter web portal tests. */
export type RecruiterScenario =
  | "normal"
  | "minimal"
  | "unverified"
  | "longText"
  | "empty"
  | "paginated";

/** Supported recruiter billing plan presets matching backend tiers. */
export type RecruiterBillingPlanPreset =
  | "FREE"
  | "STARTER"
  | "GROWTH"
  | "PAY_PER_JOB";

/** Recruiter billing state pairing entitlements with payment history. */
export interface RecruiterBillingState {
  entitlements: CompanyEntitlements;
  payments: PaymentView[];
}

/** Complete recruiter data bundle returned by `createRecruiterScenario`. */
export interface RecruiterScenarioBundle {
  scenario: RecruiterScenario;
  user: User;
  company: CompanyProfile | null;
  subRecruiters: CompanyRecruiterMember[];
  dashboard: RecruiterDashboardSummaryResponse;
  jobs: JobItem[];
  pipeline: RecruiterJobApplicantsResponse;
  assessmentTemplates: AssessmentTemplateSummary[];
  assessmentAttempts: RecruiterAttemptSummary[];
  billing: RecruiterBillingState;
  notifications: NotificationItem[];
}

const BASE_ISO = "2026-12-20T09:00:00.000Z";

/** Builds a recruiter `User` matching `/auth/me`. */
export function buildRecruiterUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-rec-1",
    name: "Tariq Mahmud",
    email: "recruiter@talentgraph.test",
    role: "RECRUITER",
    status: "ACTIVE",
    emailVerified: true,
    authProvider: "CREDENTIAL",
    hasPassword: true,
    recruiterProfile: {
      id: "rec-prof-1",
      userId: "user-rec-1",
      companyId: "comp-1",
      name: "Tariq Mahmud",
      company: {
        id: "comp-1",
        name: "Northstar Labs",
        description: "Evidence-first engineering teams.",
        website: "https://northstar.example",
        verificationStatus: "VERIFIED",
        subscriptionTier: "STARTER",
      },
      _count: { jobs: 2 },
    },
    ...overrides,
  };
}

/** Builds a `CompanyRecruiterMember` for org roster views. */
export function buildCompanyRecruiterMember(
  index = 1,
  overrides: Partial<CompanyRecruiterMember> = {},
): CompanyRecruiterMember {
  return {
    id: `rec-prof-${index}`,
    userId: `user-rec-${index}`,
    name: index === 1 ? "Tariq Mahmud" : `Nadia Karim ${index}`,
    user: {
      email:
        index === 1
          ? "recruiter@talentgraph.test"
          : `subrecruiter${index}@northstar.example`,
      role: index === 1 ? "RECRUITER" : "SUB_RECRUITER",
      status: "ACTIVE",
    },
    ...overrides,
  };
}

/** Builds a `CompanyProfile` supporting any `CompanyVerificationStatus`. */
export function buildCompanyProfile(
  verificationStatus: CompanyVerificationStatus = "VERIFIED",
  overrides: Partial<CompanyProfile> = {},
): CompanyProfile {
  return {
    id: "comp-1",
    name: "Northstar Labs",
    description: "Evidence-first engineering teams shipping verifiable software.",
    website: "https://northstar.example",
    logoUrl: "",
    verificationStatus,
    rejectionReason:
      verificationStatus === "REJECTED"
        ? "Submitted trade license did not match registered entity name."
        : null,
    subscriptionTier: "STARTER",
    recruiters: [
      buildCompanyRecruiterMember(1),
      buildCompanyRecruiterMember(2),
    ],
    _count: { recruiters: 2, jobs: 2 },
    ...overrides,
  };
}

/** Builds a weighted `JobRequirementItem`. */
export function buildWeightedJobRequirement(
  index = 1,
  overrides: Partial<JobRequirementItem> = {},
): JobRequirementItem {
  const presets = [
    { id: "skill-ts", name: "TypeScript", category: "Language", weight: 40, min: 70 },
    { id: "skill-react", name: "React", category: "Frontend", weight: 35, min: 65 },
    { id: "skill-node", name: "Node.js", category: "Backend", weight: 25, min: 60 },
  ];
  const pick = presets[(index - 1) % presets.length];
  return {
    id: `req-${index}`,
    jobId: "job-1",
    skillId: pick.id,
    weight: pick.weight,
    minThreshold: pick.min,
    isPreferred: index > 2,
    skill: {
      id: pick.id,
      name: pick.name,
      aliases: [pick.name.toLowerCase()],
      category: pick.category,
    },
    ...overrides,
  };
}

/** Builds a weighted `JobItem` posting for recruiter job management tests. */
export function buildWeightedJobPosting(
  index = 1,
  status: JobStatus = "ACTIVE",
  overrides: Partial<JobItem> = {},
): JobItem {
  const requirements = [
    buildWeightedJobRequirement(1, { jobId: `job-${index}` }),
    buildWeightedJobRequirement(2, { jobId: `job-${index}` }),
    buildWeightedJobRequirement(3, { jobId: `job-${index}` }),
  ];
  return {
    id: `job-${index}`,
    companyId: "comp-1",
    recruiterId: "rec-prof-1",
    title:
      index === 1
        ? "Senior Frontend Engineer"
        : index === 2
          ? "Staff Platform Engineer"
          : `Software Engineer #${index}`,
    description:
      "Lead technical delivery backed by deterministic AST evidence weights.",
    status,
    assessmentId: index === 1 ? "tpl-1" : null,
    workArrangement: index % 2 === 0 ? "HYBRID" : "REMOTE",
    location: index % 2 === 0 ? "Dhaka" : "Dhaka / Remote",
    jobType: "FULL_TIME",
    experienceLevel: index % 2 === 0 ? "STAFF" : "SENIOR",
    responsibilities: [
      "Design resilient web architecture.",
      "Review pull requests and mentor engineers.",
    ],
    eligibilityNotes: null,
    closesAt: "2027-01-30T00:00:00.000Z",
    createdAt: BASE_ISO,
    updatedAt: BASE_ISO,
    company: {
      id: "comp-1",
      name: "Northstar Labs",
      description: "Evidence-first engineering teams.",
      website: "https://northstar.example",
      logoUrl: "",
      verificationStatus: "VERIFIED",
    },
    assessment: null,
    requirements,
    _count: { applications: status === "DRAFT" ? 0 : index * 3, requirements: 3 },
    ...overrides,
  };
}

/** Builds a `RecruiterApplicantItem` for rankings and pipeline columns. */
export function buildRecruiterApplicant(
  index = 1,
  status: ApplicationStatus = "UNDER_REVIEW",
  overrides: Partial<RecruiterApplicantItem> = {},
): RecruiterApplicantItem {
  const score = Math.max(48, 94 - index * 3);
  return {
    rank: index,
    id: `app-rec-${index}`,
    jobId: "job-1",
    candidateId: `cand-prof-${index}`,
    status,
    cvSnapshotUrl: `https://cdn.example/cv/snapshot-${index}.pdf`,
    matchScore: score,
    liveWeightedScore: score,
    perSkillBreakdown: [
      {
        skillId: "skill-ts",
        skillName: "TypeScript",
        category: "Language",
        weight: 40,
        normalizedWeight: 40,
        minThreshold: 70,
        isPreferred: false,
        candidateScore: Math.min(98, score + 2),
        evidenceCount: 4,
        evidenceTypes: ["GITHUB_REPO", "CV_PARSED"],
        metThreshold: true,
        contribution: Math.round(score * 0.4 * 10) / 10,
        maxContribution: 40,
        status: "VERIFIED",
      },
    ],
    createdAt: BASE_ISO,
    updatedAt: "2026-12-23T11:00:00.000Z",
    candidate: {
      id: `cand-prof-${index}`,
      name:
        index === 1
          ? "Fasiha Rahman"
          : index === 2
            ? "Arif Hossain"
            : `Candidate #${index}`,
      headline: index % 2 === 0 ? "React & GraphQL Engineer" : "Full-Stack TypeScript Engineer",
      links: { github: `https://github.com/candidate-${index}` },
      user: {
        id: `user-cand-${index}`,
        email: `candidate${index}@talentgraph.test`,
        imageUrl: "",
        isAssessmentBanned: false,
      },
    },
    _count: { assessmentAttempts: index <= 2 ? 1 : 0 },
    integritySummary: {
      totalFlags: index === 4 ? 1 : 0,
      confirmedViolations: 0,
      flaggedAttemptsCount: index === 4 ? 1 : 0,
    },
    ...overrides,
  };
}

/** Builds a `RecruiterJobApplicantsResponse` across review & pipeline stages. */
export function buildPipelineSnapshot(
  applicants?: RecruiterApplicantItem[],
  jobTitle = "Senior Frontend Engineer",
): RecruiterJobApplicantsResponse {
  const list = applicants ?? [
    buildRecruiterApplicant(1, "UNDER_REVIEW"),
    buildRecruiterApplicant(2, "SHORTLISTED"),
    buildRecruiterApplicant(3, "INTERVIEW"),
    buildRecruiterApplicant(4, "REJECTED"),
  ];
  return {
    job: {
      id: "job-1",
      title: jobTitle,
      status: "ACTIVE",
      requirements: [
        buildWeightedJobRequirement(1),
        buildWeightedJobRequirement(2),
      ].map(({ id, skillId, weight, minThreshold, isPreferred, skill }) => ({
        id,
        skillId,
        weight,
        minThreshold,
        isPreferred,
        skill: { id: skill.id, name: skill.name, category: skill.category },
      })),
    },
    applicants: list,
  };
}

/** Builds an `AssessmentTemplateSummary` for the recruiter assessments hub. */
export function buildAssessmentTemplateSummary(
  index = 1,
  overrides: Partial<AssessmentTemplateSummary> = {},
): AssessmentTemplateSummary {
  return {
    id: `tpl-${index}`,
    title:
      index === 1
        ? "TypeScript Architecture Screening"
        : `Engineering Assessment #${index}`,
    description: "Timed proctored mobile assessment with camera/audio integrity.",
    overallDurationSecs: 1800,
    startsAt: "2026-12-26T10:00:00.000Z",
    endsAt: "2026-12-27T10:00:00.000Z",
    questionCount: 10,
    attachedJobCount: 1,
    maxPossibleScore: 100,
    attemptCount: 4,
    pendingReviewCount: 1,
    flagCount: 0,
    snapshotCount: 8,
    jobs: [{ id: "job-1", title: "Senior Frontend Engineer", status: "ACTIVE" }],
    ...overrides,
  };
}

/** Builds a `RecruiterAttemptSummary` for assessment review queues. */
export function buildAttemptReviewSummary(
  index = 1,
  reviewVerdict: IntegrityReviewVerdict = "PENDING",
  overrides: Partial<RecruiterAttemptSummary> = {},
): RecruiterAttemptSummary {
  return {
    attemptId: `att-${index}`,
    applicationId: `app-rec-${index}`,
    applicationStatus: "UNDER_REVIEW",
    job: { id: "job-1", title: "Senior Frontend Engineer" },
    candidate: {
      candidateProfileId: `cand-prof-${index}`,
      userId: `user-cand-${index}`,
      name: index === 1 ? "Fasiha Rahman" : `Candidate #${index}`,
      email: `candidate${index}@talentgraph.test`,
      headline: "Full-Stack TypeScript Engineer",
    },
    status: reviewVerdict === "PENDING" ? "COMPLETED" : "REVIEWED",
    totalScore: 84,
    maxPossibleScore: 100,
    isScorePublished: reviewVerdict !== "PENDING",
    reviewVerdict,
    startedAt: "2026-12-24T10:00:00.000Z",
    completedAt: "2026-12-24T10:28:00.000Z",
    counts: {
      answers: 10,
      snapshots: 4,
      audioSnapshots: 2,
      integrityFlags: reviewVerdict === "CONFIRMED_VIOLATION" ? 2 : 0,
    },
    ...overrides,
  };
}

/** Builds a `RecruiterDashboardSummaryResponse` matching `/recruiter/dashboard`. */
export function buildRecruiterDashboardSummary(
  overrides: Partial<RecruiterDashboardSummaryResponse> = {},
): RecruiterDashboardSummaryResponse {
  return {
    summary: {
      activeJobs: 2,
      totalJobs: 3,
      totalApplicants: 12,
      pendingReviews: 4,
      shortlistedCount: 3,
      inPipelineCount: 5,
    },
    pipeline: {
      underReview: 5,
      shortlisted: 3,
      interview: 2,
      rejected: 2,
    },
    throughput: {
      "7D": {
        labels: ["Mon", "Tue", "Wed"],
        approved: [2, 3, 1],
        flagged: [0, 1, 0],
        approvedTotal: 6,
        flaggedTotal: 1,
      },
      "30D": {
        labels: ["W1", "W2", "W3", "W4"],
        approved: [4, 5, 3, 6],
        flagged: [1, 0, 1, 0],
        approvedTotal: 18,
        flaggedTotal: 2,
      },
      "90D": {
        labels: ["M1", "M2", "M3"],
        approved: [15, 22, 18],
        flagged: [2, 3, 1],
        approvedTotal: 55,
        flaggedTotal: 6,
      },
    },
    recentEvents: [
      {
        id: "evt-1",
        kind: "APPLICATION",
        tone: "success",
        title: "New verified applicant",
        detail: "Fasiha Rahman applied to Senior Frontend Engineer.",
        timestamp: "2026-12-24T09:00:00.000Z",
        href: "/recruiter/applicants",
      },
      {
        id: "evt-2",
        kind: "ASSESSMENT",
        tone: "warning",
        title: "Assessment pending human review",
        detail: "TypeScript Architecture Screening awaiting verdict.",
        timestamp: "2026-12-24T11:00:00.000Z",
        href: "/recruiter/assessments",
      },
    ],
    ...overrides,
  };
}

/** Builds deterministic recruiter billing entitlements & invoice history for a plan preset. */
export function buildRecruiterBillingState(
  plan: RecruiterBillingPlanPreset = "STARTER",
): RecruiterBillingState {
  const tierMap: Record<RecruiterBillingPlanPreset, SubscriptionTier> = {
    FREE: "FREE",
    STARTER: "STARTER",
    GROWTH: "GROWTH",
    PAY_PER_JOB: "PAY_PER_JOB",
  };
  const softLimitMap: Record<RecruiterBillingPlanPreset, number | null> = {
    FREE: 1,
    STARTER: 3,
    GROWTH: 10,
    PAY_PER_JOB: 1,
  };
  const amountMap: Record<RecruiterBillingPlanPreset, string> = {
    FREE: "0.00",
    STARTER: "1499.00",
    GROWTH: "3999.00",
    PAY_PER_JOB: "499.00",
  };
  const planCodeMap: Record<RecruiterBillingPlanPreset, PaymentPlanCode> = {
    FREE: "RECRUITER_STARTER",
    STARTER: "RECRUITER_STARTER",
    GROWTH: "RECRUITER_GROWTH",
    PAY_PER_JOB: "RECRUITER_PAY_PER_JOB",
  };

  const payments: PaymentView[] =
    plan === "FREE"
      ? []
      : [
          {
            paymentId: `pay-rec-${plan.toLowerCase()}`,
            planCode: planCodeMap[plan],
            targetTier: tierMap[plan],
            amount: amountMap[plan],
            currency: "BDT",
            gateway: "BKASH",
            status: "COMPLETED",
            merchantInvoiceNumber: "INV-REC-2026-0001",
            gatewayPaymentId: "bk-rec-1",
            gatewayTransactionId: "TRX-REC-001",
            checkoutUrl: null,
            clientType: "WEB",
            returnOrigin: null,
            invoiceUrl: "https://cdn.example/invoices/INV-REC-2026-0001.pdf",
            refundTrxId: null,
            refundAmount: null,
            refundReason: null,
            refundedAt: null,
            expiresAt: null,
            initiatedAt: BASE_ISO,
            completedAt: "2026-12-20T09:02:00.000Z",
            failedAt: null,
            cancelledAt: null,
            createdAt: BASE_ISO,
            updatedAt: "2026-12-20T09:02:00.000Z",
            candidateId: null,
            companyId: "comp-1",
            subscriptionId: "sub-rec-1",
          },
        ];

  return {
    entitlements: {
      ownerType: "COMPANY",
      tier: tierMap[plan],
      activeSubscription: null,
      payPerJobCreditsRemaining: plan === "PAY_PER_JOB" ? 3 : 1,
      jobSlots: {
        activeJobsCount: plan === "FREE" ? 1 : 2,
        softLimit: softLimitMap[plan],
        payPerJobCreditsRemaining: plan === "PAY_PER_JOB" ? 3 : 1,
        isSoftLimitOnly: true,
      },
    },
    payments,
  };
}

/**
 * Generates a cohesive, strictly typed Recruiter portal data bundle for
 * `"normal"`, `"minimal"`, `"unverified"`, `"longText"`, `"empty"`, or `"paginated"`.
 */
export function createRecruiterScenario(
  scenario: RecruiterScenario = "normal",
): RecruiterScenarioBundle {
  if (scenario === "empty") {
    return {
      scenario,
      user: buildRecruiterUser({
        recruiterProfile: {
          id: "rec-prof-1",
          companyId: "",
          company: null,
          _count: { jobs: 0 },
        },
      }),
      company: null,
      subRecruiters: [],
      dashboard: buildRecruiterDashboardSummary({
        summary: {
          activeJobs: 0,
          totalJobs: 0,
          totalApplicants: 0,
          pendingReviews: 0,
          shortlistedCount: 0,
          inPipelineCount: 0,
        },
        pipeline: { underReview: 0, shortlisted: 0, interview: 0, rejected: 0 },
        recentEvents: [],
      }),
      jobs: [],
      pipeline: buildPipelineSnapshot([]),
      assessmentTemplates: [],
      assessmentAttempts: [],
      billing: buildRecruiterBillingState("FREE"),
      notifications: [],
    };
  }

  if (scenario === "unverified") {
    return {
      scenario,
      user: buildRecruiterUser(),
      company: buildCompanyProfile("PENDING"),
      subRecruiters: [buildCompanyRecruiterMember(1)],
      dashboard: buildRecruiterDashboardSummary({
        summary: {
          activeJobs: 0,
          totalJobs: 1,
          totalApplicants: 0,
          pendingReviews: 0,
          shortlistedCount: 0,
          inPipelineCount: 0,
        },
      }),
      jobs: [buildWeightedJobPosting(1, "DRAFT")],
      pipeline: buildPipelineSnapshot([]),
      assessmentTemplates: [],
      assessmentAttempts: [],
      billing: buildRecruiterBillingState("FREE"),
      notifications: [],
    };
  }

  if (scenario === "minimal") {
    return {
      scenario,
      user: buildRecruiterUser(),
      company: buildCompanyProfile("VERIFIED", {
        recruiters: [buildCompanyRecruiterMember(1)],
        _count: { recruiters: 1, jobs: 1 },
      }),
      subRecruiters: [buildCompanyRecruiterMember(1)],
      dashboard: buildRecruiterDashboardSummary({
        summary: {
          activeJobs: 1,
          totalJobs: 1,
          totalApplicants: 1,
          pendingReviews: 1,
          shortlistedCount: 0,
          inPipelineCount: 1,
        },
      }),
      jobs: [buildWeightedJobPosting(1, "ACTIVE")],
      pipeline: buildPipelineSnapshot([buildRecruiterApplicant(1, "UNDER_REVIEW")]),
      assessmentTemplates: [buildAssessmentTemplateSummary(1)],
      assessmentAttempts: [buildAttemptReviewSummary(1, "PENDING")],
      billing: buildRecruiterBillingState("STARTER"),
      notifications: [],
    };
  }

  if (scenario === "longText") {
    const longJob = buildWeightedJobPosting(1, "ACTIVE", {
      title:
        "Principal Distributed Infrastructure, Developer Productivity, and Technical Assessment Integrity Engineering Manager",
    });
    return {
      scenario,
      user: buildRecruiterUser({
        name: "Tariq Mahmud Al-Mansoor Chowdhury-Rahman",
      }),
      company: buildCompanyProfile("VERIFIED", {
        name: "Northstar Intercontinental Engineering Talent Verification Laboratories Ltd.",
      }),
      subRecruiters: [buildCompanyRecruiterMember(1)],
      dashboard: buildRecruiterDashboardSummary(),
      jobs: [longJob],
      pipeline: buildPipelineSnapshot(
        [
          buildRecruiterApplicant(1, "UNDER_REVIEW", {
            candidate: {
              ...buildRecruiterApplicant(1, "UNDER_REVIEW").candidate,
              name: "Fasiha Binte Rahman Chowdhury-Siddiqui",
              headline:
                "Staff Full-Stack TypeScript & Distributed Systems Engineer Focusing on AST Code Provenance",
            },
          }),
        ],
        longJob.title,
      ),
      assessmentTemplates: [
        buildAssessmentTemplateSummary(1, {
          title:
            "Comprehensive Full-Stack TypeScript, React Accessibility, and Distributed Systems Screening Exam",
        }),
      ],
      assessmentAttempts: [buildAttemptReviewSummary(1, "PENDING")],
      billing: buildRecruiterBillingState("GROWTH"),
      notifications: [],
    };
  }

  if (scenario === "paginated") {
    const statuses: ApplicationStatus[] = [
      "APPLIED",
      "UNDER_REVIEW",
      "SHORTLISTED",
      "INTERVIEW",
      "REJECTED",
    ];
    return {
      scenario,
      user: buildRecruiterUser(),
      company: buildCompanyProfile("VERIFIED"),
      subRecruiters: Array.from({ length: 6 }, (_, idx) =>
        buildCompanyRecruiterMember(idx + 1),
      ),
      dashboard: buildRecruiterDashboardSummary({
        summary: {
          activeJobs: 15,
          totalJobs: 20,
          totalApplicants: 25,
          pendingReviews: 10,
          shortlistedCount: 5,
          inPipelineCount: 20,
        },
      }),
      jobs: Array.from({ length: 20 }, (_, idx) =>
        buildWeightedJobPosting(idx + 1, idx % 4 === 0 ? "DRAFT" : "ACTIVE"),
      ),
      pipeline: buildPipelineSnapshot(
        Array.from({ length: 25 }, (_, idx) =>
          buildRecruiterApplicant(idx + 1, statuses[idx % statuses.length]),
        ),
      ),
      assessmentTemplates: Array.from({ length: 6 }, (_, idx) =>
        buildAssessmentTemplateSummary(idx + 1),
      ),
      assessmentAttempts: Array.from({ length: 12 }, (_, idx) =>
        buildAttemptReviewSummary(
          idx + 1,
          idx % 3 === 0 ? "NO_VIOLATION" : "PENDING",
        ),
      ),
      billing: buildRecruiterBillingState("GROWTH"),
      notifications: [],
    };
  }

  return {
    scenario: "normal",
    user: buildRecruiterUser(),
    company: buildCompanyProfile("VERIFIED"),
    subRecruiters: [buildCompanyRecruiterMember(1), buildCompanyRecruiterMember(2)],
    dashboard: buildRecruiterDashboardSummary(),
    jobs: [
      buildWeightedJobPosting(1, "ACTIVE"),
      buildWeightedJobPosting(2, "DRAFT"),
    ],
    pipeline: buildPipelineSnapshot(),
    assessmentTemplates: [buildAssessmentTemplateSummary(1)],
    assessmentAttempts: [
      buildAttemptReviewSummary(1, "PENDING"),
      buildAttemptReviewSummary(2, "NO_VIOLATION"),
    ],
    billing: buildRecruiterBillingState("STARTER"),
    notifications: [],
  };
}
