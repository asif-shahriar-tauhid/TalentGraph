import { vi } from "vitest";
import type {
  ApiResponse,
  AssessmentTemplateSummary,
  CVStatusResponse,
  CandidateApplicationItem,
  CandidateEntitlements,
  CandidateProfileResponse,
  CandidateSkillGraphResponse,
  CompanyEntitlements,
  CompanyProfile,
  CvBootstrapData,
  CvDraft,
  GitHubRepoItem,
  GitHubSyncStatusResponse,
  JobItem,
  NotificationItem,
  PaymentView,
  RecruiterApplicantItem,
  RecruiterDashboardSummaryResponse,
  RecruiterJobApplicantsResponse,
  RecruiterTemplateAttemptsResponse,
  User,
} from "@/types";

export interface MockQueryResult<T> {
  data: T | undefined;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error: Error | null;
  refetch: ReturnType<typeof vi.fn>;
}

export function createQueryMock<T>(
  data?: T,
  overrides: Partial<MockQueryResult<T>> = {},
): MockQueryResult<T> {
  return {
    data,
    isLoading: false,
    isFetching: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  };
}

export interface MockMutationResult<TRes = unknown> {
  mutate: ReturnType<typeof vi.fn>;
  mutateAsync: ReturnType<typeof vi.fn<(...args: unknown[]) => Promise<TRes>>>;
  isPending: boolean;
  isError: boolean;
  isSuccess: boolean;
  error: Error | null;
  reset: ReturnType<typeof vi.fn>;
}

export function createMutationMock<TRes = unknown>(
  overrides: Partial<MockMutationResult<TRes>> = {},
): MockMutationResult<TRes> {
  return {
    mutate: vi.fn(),
    mutateAsync: vi.fn<(...args: unknown[]) => Promise<TRes>>(
      async () => ({}) as TRes,
    ),
    isPending: false,
    isError: false,
    isSuccess: false,
    error: null,
    reset: vi.fn(),
    ...overrides,
  };
}

export function wrapApiResponse<T>(
  data: T,
  message = "OK",
  meta?: ApiResponse<T>["meta"],
): ApiResponse<T> {
  return {
    success: true,
    statusCode: 200,
    message,
    data,
    ...(meta ? { meta } : {}),
  };
}

export function createMockCandidateUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-cand-1",
    name: "Fasiha Rahman",
    email: "fasiha@talentgraph.test",
    role: "CANDIDATE",
    status: "ACTIVE",
    emailVerified: true,
    githubId: "gh-1001",
    isGithubConnected: true,
    authProvider: "GITHUB",
    hasPassword: false,
    candidateProfile: {
      id: "cand-prof-1",
      userId: "user-cand-1",
      name: "Fasiha Rahman",
      headline: "Full-Stack TypeScript Engineer",
      subscriptionTier: "FREE",
      githubSyncCount: 1,
      githubSyncResetAt: "2027-01-01T00:00:00.000Z",
      _count: { skills: 3, githubRepos: 2, applications: 2 },
    },
    ...overrides,
  };
}

export function createMockRecruiterUser(overrides: Partial<User> = {}): User {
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

export function createMockCandidateProfile(
  overrides: Partial<CandidateProfileResponse> = {},
): CandidateProfileResponse {
  return {
    id: "cand-prof-1",
    userId: "user-cand-1",
    name: "Fasiha Rahman",
    email: "fasiha@talentgraph.test",
    imageUrl: "",
    headline: "Full-Stack TypeScript Engineer",
    education: [
      {
        institution: "BUET",
        degree: "BSc",
        fieldOfStudy: "Computer Science",
        startDate: "2021",
        endDate: "2025",
      },
    ],
    links: {
      github: "https://github.com/fasiha",
      linkedin: "https://linkedin.com/in/fasiha",
    },
    cvUrl: "https://cdn.example/cv/fasiha.pdf",
    subscriptionTier: "FREE",
    syncQuota: {
      total: 3,
      used: 1,
      remaining: 2,
      resetAt: "2027-01-01T00:00:00.000Z",
    },
    verifiedSkills: [
      {
        id: "skill-ts",
        name: "TypeScript",
        category: "Language",
        overallScore: 88,
        evidenceCount: 4,
      },
      {
        id: "skill-react",
        name: "React",
        category: "Frontend",
        overallScore: 84,
        evidenceCount: 3,
      },
      {
        id: "skill-node",
        name: "Node.js",
        category: "Backend",
        overallScore: 76,
        evidenceCount: 2,
      },
    ],
    ...overrides,
  };
}

export function createMockCVStatus(
  overrides: Partial<CVStatusResponse> = {},
): CVStatusResponse {
  return {
    jobId: "cv-job-1",
    status: "COMPLETED",
    cvUrl: "https://cdn.example/cv/fasiha.pdf",
    errorSummary: null,
    createdAt: "2026-12-20T10:00:00.000Z",
    updatedAt: "2026-12-20T10:02:00.000Z",
    ...overrides,
  };
}

export function createMockGithubRepos(): GitHubRepoItem[] {
  return [
    {
      id: "repo-1",
      repoName: "talentgraph-web",
      repoUrl: "https://github.com/fasiha/talentgraph-web",
      isSelected: true,
      stargazers: 14,
      languages: { TypeScript: 90, CSS: 10 },
      dependencies: { react: "19", next: "16" },
      lastCommitAt: "2026-12-24T08:00:00.000Z",
    },
    {
      id: "repo-2",
      repoName: "ast-indexer",
      repoUrl: "https://github.com/fasiha/ast-indexer",
      isSelected: false,
      stargazers: 6,
      languages: { TypeScript: 100 },
      dependencies: { typescript: "5" },
      lastCommitAt: "2026-12-18T08:00:00.000Z",
    },
  ];
}

export function createMockGithubSyncStatus(
  overrides: Partial<GitHubSyncStatusResponse> = {},
): GitHubSyncStatusResponse {
  return {
    quota: "1 / 3",
    quotaDetails: {
      total: 3,
      used: 1,
      remaining: 2,
      resetAt: "2027-01-01T00:00:00.000Z",
    },
    nextMonthlyResetAt: "2027-01-01T00:00:00.000Z",
    activeJob: null,
    ...overrides,
  };
}

export function createMockSkillGraphData(
  overrides: Partial<CandidateSkillGraphResponse> = {},
): CandidateSkillGraphResponse {
  return {
    candidateId: "cand-prof-1",
    totalSkills: 2,
    verifiedSkillsCount: 2,
    nodes: [
      {
        skillId: "skill-ts",
        name: "TypeScript",
        category: "Language",
        aliases: ["ts"],
        overallScore: 88,
        isVerified: true,
        evidenceCount: 4,
        evidenceBreakdown: {
          total: 4,
          CV_PARSED: 1,
          GITHUB_REPO: 2,
          ASSESSMENT_RESULT: 1,
        },
        scoredByModel: "gemini-2.5-flash",
        rubricVersion: "2.7",
        lastSyncedAt: "2026-12-24T08:00:00.000Z",
      },
      {
        skillId: "skill-react",
        name: "React",
        category: "Frontend",
        aliases: ["reactjs"],
        overallScore: 84,
        isVerified: true,
        evidenceCount: 3,
        evidenceBreakdown: {
          total: 3,
          CV_PARSED: 1,
          GITHUB_REPO: 2,
          ASSESSMENT_RESULT: 0,
        },
        scoredByModel: "gemini-2.5-flash",
        rubricVersion: "2.7",
        lastSyncedAt: "2026-12-24T08:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

export function createMockCvDraft(overrides: Partial<CvDraft> = {}): CvDraft {
  return {
    header: {
      fullName: "Fasiha Rahman",
      headline: "Full-Stack TypeScript Engineer",
      email: "fasiha@talentgraph.test",
      phone: "+8801712345678",
      location: "Dhaka, Bangladesh",
      links: [{ label: "GitHub", url: "https://github.com/fasiha" }],
    },
    summary: "Product-focused engineer specializing in TypeScript and Next.js.",
    skillGroups: [
      { category: "Core", skills: ["TypeScript", "React", "Node.js"] },
    ],
    experience: [
      {
        company: "Northstar Labs",
        role: "Software Engineer",
        location: "Dhaka",
        startDate: "2024",
        current: true,
        bullets: ["Built accessible React interfaces with full test coverage."],
      },
    ],
    projects: [
      {
        name: "talentgraph-web",
        description: "Evidence-based recruitment frontend.",
        repoUrl: "https://github.com/fasiha/talentgraph-web",
        techStack: ["Next.js", "TypeScript", "Tailwind CSS"],
        highlights: ["Delivered responsive dark/light dashboard workspace."],
      },
    ],
    education: [
      {
        institution: "BUET",
        degree: "BSc",
        fieldOfStudy: "CSE",
        startDate: "2021",
        endDate: "2025",
      },
    ],
    achievements: [],
    languages: [{ language: "English", proficiency: "Fluent" }],
    extraLinks: [],
    ...overrides,
  };
}

export function createMockCvBootstrapData(
  options: { withDraft?: boolean } = {},
): CvBootstrapData {
  const { withDraft = true } = options;
  return {
    profile: {
      fullName: "Fasiha Rahman",
      headline: "Full-Stack TypeScript Engineer",
      email: "fasiha@talentgraph.test",
      education: [
        {
          institution: "BUET",
          degree: "BSc",
          fieldOfStudy: "CSE",
          startDate: "2021",
          endDate: "2025",
        },
      ],
      links: { github: "https://github.com/fasiha" },
    },
    profileReadiness: {
      isComplete: true,
      missingFields: [],
    },
    syncedSkills: [
      { name: "TypeScript", category: "Language" },
      { name: "React", category: "Frontend" },
    ],
    repos: [
      {
        id: "repo-1",
        repoName: "talentgraph-web",
        repoUrl: "https://github.com/fasiha/talentgraph-web",
        isSelected: true,
        hasSyncedAnalysis: true,
        lastSyncedAt: "2026-12-24T08:00:00.000Z",
        languages: ["TypeScript"],
        dependencies: ["react", "next"],
        stargazers: 14,
        summaryPreview: "Evidence-first recruitment web app.",
      },
    ],
    quota: {
      tier: "FREE",
      limit: 3,
      used: 1,
      remaining: 2,
      resetAt: "2027-01-01T00:00:00.000Z",
    },
    latestDraft: withDraft ? createMockCvDraft() : null,
  };
}

export function createMockPublicJobs(): JobItem[] {
  return [
    {
      id: "job-1",
      companyId: "comp-1",
      recruiterId: "rec-prof-1",
      title: "Senior Frontend Engineer",
      description: "Build accessible Next.js and TypeScript web applications.",
      status: "ACTIVE",
      assessmentId: null,
      workArrangement: "REMOTE",
      location: "Dhaka / Remote",
      jobType: "FULL_TIME",
      experienceLevel: "SENIOR",
      responsibilities: ["Ship performant React interfaces."],
      eligibilityNotes: null,
      closesAt: "2027-01-15T00:00:00.000Z",
      createdAt: "2026-12-20T00:00:00.000Z",
      updatedAt: "2026-12-20T00:00:00.000Z",
      company: {
        id: "comp-1",
        name: "Northstar Labs",
        description: "Engineering tools.",
        website: "https://northstar.example",
        logoUrl: "",
        verificationStatus: "VERIFIED",
      },
      assessment: null,
      requirements: [
        {
          id: "req-1",
          jobId: "job-1",
          skillId: "skill-ts",
          weight: 50,
          minThreshold: 70,
          isPreferred: false,
          skill: {
            id: "skill-ts",
            name: "TypeScript",
            aliases: ["ts"],
            category: "Language",
          },
        },
      ],
      _count: { applications: 4, requirements: 1 },
    },
    {
      id: "job-2",
      companyId: "comp-2",
      recruiterId: "rec-prof-2",
      title: "Backend Node.js Engineer",
      description: "Design deterministic matching APIs with Express and Prisma.",
      status: "ACTIVE",
      assessmentId: "asm-1",
      workArrangement: "HYBRID",
      location: "Dhaka",
      jobType: "FULL_TIME",
      experienceLevel: "MID",
      responsibilities: ["Maintain PostgreSQL schemas."],
      eligibilityNotes: null,
      closesAt: "2027-01-20T00:00:00.000Z",
      createdAt: "2026-12-21T00:00:00.000Z",
      updatedAt: "2026-12-21T00:00:00.000Z",
      company: {
        id: "comp-2",
        name: "Vector Systems",
        description: "Distributed infrastructure.",
        website: "https://vector.example",
        logoUrl: "",
        verificationStatus: "VERIFIED",
      },
      assessment: null,
      requirements: [],
      _count: { applications: 2, requirements: 0 },
    },
  ];
}

export function createMockCandidateApplications(): CandidateApplicationItem[] {
  return [
    {
      id: "app-1",
      jobId: "job-1",
      candidateId: "cand-prof-1",
      status: "SHORTLISTED",
      cvSnapshotUrl: "https://cdn.example/cv/snapshot-1.pdf",
      matchScore: 87.5,
      perSkillBreakdown: [
        {
          skillId: "skill-ts",
          skillName: "TypeScript",
          category: "Language",
          weight: 50,
          normalizedWeight: 100,
          minThreshold: 70,
          isPreferred: false,
          candidateScore: 88,
          evidenceCount: 4,
          evidenceTypes: ["GITHUB_REPO", "CV_PARSED"],
          metThreshold: true,
          contribution: 88,
          maxContribution: 100,
          status: "VERIFIED",
        },
      ],
      createdAt: "2026-12-21T10:00:00.000Z",
      updatedAt: "2026-12-23T10:00:00.000Z",
      job: {
        id: "job-1",
        title: "Senior Frontend Engineer",
        status: "ACTIVE",
        location: "Dhaka / Remote",
        workArrangement: "REMOTE",
        jobType: "FULL_TIME",
        assessmentId: null,
        assessment: null,
        company: {
          id: "comp-1",
          name: "Northstar Labs",
          logoUrl: "",
          verificationStatus: "VERIFIED",
        },
      },
      assessmentAttempts: [],
    },
    {
      id: "app-2",
      jobId: "job-2",
      candidateId: "cand-prof-1",
      status: "UNDER_REVIEW",
      cvSnapshotUrl: "https://cdn.example/cv/snapshot-2.pdf",
      matchScore: 74.2,
      perSkillBreakdown: [],
      createdAt: "2026-12-22T10:00:00.000Z",
      updatedAt: "2026-12-22T12:00:00.000Z",
      job: {
        id: "job-2",
        title: "Backend Node.js Engineer",
        status: "ACTIVE",
        location: "Dhaka",
        workArrangement: "HYBRID",
        jobType: "FULL_TIME",
        assessmentId: null,
        assessment: null,
        company: {
          id: "comp-2",
          name: "Vector Systems",
          logoUrl: "",
          verificationStatus: "VERIFIED",
        },
      },
      assessmentAttempts: [],
    },
    {
      id: "app-3",
      jobId: "job-3",
      candidateId: "cand-prof-1",
      status: "REJECTED",
      cvSnapshotUrl: "https://cdn.example/cv/snapshot-3.pdf",
      matchScore: 52.0,
      perSkillBreakdown: [],
      createdAt: "2026-12-19T10:00:00.000Z",
      updatedAt: "2026-12-20T12:00:00.000Z",
      job: {
        id: "job-3",
        title: "Legacy PHP Maintainer",
        status: "CLOSED",
        location: "Onsite",
        workArrangement: "ONSITE",
        jobType: "CONTRACT",
        assessmentId: null,
        assessment: null,
        company: {
          id: "comp-3",
          name: "Orbit Corp",
          logoUrl: "",
          verificationStatus: "VERIFIED",
        },
      },
      assessmentAttempts: [],
    },
  ];
}

export function createMockNotifications(): NotificationItem[] {
  return [
    {
      id: "notif-1",
      userId: "user-cand-1",
      category: "APPLICATION",
      title: "Application Shortlisted",
      message: "Northstar Labs shortlisted you for Senior Frontend Engineer.",
      targetUrl: "/candidate/applications",
      isRead: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: "notif-2",
      userId: "user-cand-1",
      category: "GITHUB_SYNC",
      title: "GitHub Sync Completed",
      message: "Verified 3 skills from your selected repositories.",
      targetUrl: "/candidate/skillgraph",
      isRead: true,
      createdAt: "2026-12-20T09:00:00.000Z",
    },
  ];
}

export function createMockCandidateEntitlements(
  overrides: Partial<CandidateEntitlements> = {},
): CandidateEntitlements {
  return {
    ownerType: "CANDIDATE",
    tier: "FREE",
    activeSubscription: null,
    payPerJobCreditsRemaining: 0,
    syncQuota: {
      total: 3,
      used: 1,
      remaining: 2,
      resetAt: "2027-01-01T00:00:00.000Z",
    },
    ...overrides,
  };
}

export function createMockPayments(): PaymentView[] {
  return [
    {
      paymentId: "pay-1",
      planCode: "CANDIDATE_PREMIUM",
      targetTier: "PREMIUM",
      amount: "299.00",
      currency: "BDT",
      gateway: "BKASH",
      status: "COMPLETED",
      merchantInvoiceNumber: "INV-2026-0001",
      gatewayPaymentId: "bk-1",
      gatewayTransactionId: "TRX-001",
      checkoutUrl: null,
      clientType: "WEB",
      returnOrigin: null,
      invoiceUrl: "https://cdn.example/invoices/INV-2026-0001.pdf",
      refundTrxId: null,
      refundAmount: null,
      refundReason: null,
      refundedAt: null,
      expiresAt: null,
      initiatedAt: "2026-12-10T10:00:00.000Z",
      completedAt: "2026-12-10T10:02:00.000Z",
      failedAt: null,
      cancelledAt: null,
      createdAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-10T10:02:00.000Z",
      candidateId: "cand-prof-1",
      companyId: null,
      subscriptionId: "sub-1",
    },
  ];
}

export function createMockRecruiterCompany(
  overrides: Partial<CompanyProfile> = {},
): CompanyProfile {
  return {
    id: "comp-1",
    name: "Northstar Labs",
    description: "Evidence-first engineering teams.",
    website: "https://northstar.example",
    logoUrl: "",
    verificationStatus: "VERIFIED",
    rejectionReason: null,
    subscriptionTier: "STARTER",
    recruiters: [
      {
        id: "rec-prof-1",
        userId: "user-rec-1",
        name: "Tariq Mahmud",
        user: {
          email: "recruiter@talentgraph.test",
          role: "RECRUITER",
          status: "ACTIVE",
        },
      },
    ],
    _count: { recruiters: 1, jobs: 2 },
    ...overrides,
  };
}

export function createMockRecruiterDashboard(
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
    ],
    ...overrides,
  };
}

export function createMockRecruiterJobs(): JobItem[] {
  const base = createMockPublicJobs();
  return [
    base[0],
    {
      ...base[1],
      id: "job-draft-1",
      companyId: "comp-1",
      title: "Staff Platform Engineer",
      status: "DRAFT",
      _count: { applications: 0, requirements: 1 },
    },
  ];
}

export function createMockJobApplicantsResponse(): RecruiterJobApplicantsResponse {
  const applicants: RecruiterApplicantItem[] = [
    {
      rank: 1,
      id: "app-rec-1",
      jobId: "job-1",
      candidateId: "cand-prof-1",
      status: "UNDER_REVIEW",
      cvSnapshotUrl: "https://cdn.example/cv/snapshot-1.pdf",
      matchScore: 89.2,
      liveWeightedScore: 91.0,
      perSkillBreakdown: [
        {
          skillId: "skill-ts",
          skillName: "TypeScript",
          category: "Language",
          weight: 50,
          normalizedWeight: 100,
          minThreshold: 70,
          isPreferred: false,
          candidateScore: 88,
          evidenceCount: 4,
          evidenceTypes: ["GITHUB_REPO"],
          metThreshold: true,
          contribution: 88,
          maxContribution: 100,
          status: "VERIFIED",
        },
      ],
      createdAt: "2026-12-22T09:00:00.000Z",
      updatedAt: "2026-12-23T09:00:00.000Z",
      candidate: {
        id: "cand-prof-1",
        name: "Fasiha Rahman",
        headline: "Full-Stack TypeScript Engineer",
        links: { github: "https://github.com/fasiha" },
        user: {
          id: "user-cand-1",
          email: "fasiha@talentgraph.test",
          imageUrl: "",
          isAssessmentBanned: false,
        },
      },
      _count: { assessmentAttempts: 1 },
      integritySummary: {
        totalFlags: 0,
        confirmedViolations: 0,
        flaggedAttemptsCount: 0,
      },
    },
    {
      rank: 2,
      id: "app-rec-2",
      jobId: "job-1",
      candidateId: "cand-prof-2",
      status: "SHORTLISTED",
      cvSnapshotUrl: "https://cdn.example/cv/snapshot-2.pdf",
      matchScore: 82.0,
      liveWeightedScore: 82.0,
      perSkillBreakdown: [],
      createdAt: "2026-12-21T09:00:00.000Z",
      updatedAt: "2026-12-23T11:00:00.000Z",
      candidate: {
        id: "cand-prof-2",
        name: "Arif Hossain",
        headline: "React & GraphQL Developer",
        links: {},
        user: {
          id: "user-cand-2",
          email: "arif@talentgraph.test",
          imageUrl: "",
          isAssessmentBanned: false,
        },
      },
      _count: { assessmentAttempts: 0 },
    },
  ];

  return {
    job: {
      id: "job-1",
      title: "Senior Frontend Engineer",
      status: "ACTIVE",
      requirements: [
        {
          id: "req-1",
          skillId: "skill-ts",
          weight: 50,
          minThreshold: 70,
          isPreferred: false,
          skill: { id: "skill-ts", name: "TypeScript", category: "Language" },
        },
      ],
    },
    applicants,
  };
}

export function createMockAssessmentTemplates(): AssessmentTemplateSummary[] {
  return [
    {
      id: "tpl-1",
      title: "TypeScript Architecture Exam",
      description: "Proctored technical screening for frontend roles.",
      overallDurationSecs: 1800,
      startsAt: "2026-12-26T10:00:00.000Z",
      endsAt: "2026-12-27T10:00:00.000Z",
      questionCount: 10,
      attachedJobCount: 1,
      maxPossibleScore: 100,
      attemptCount: 3,
      pendingReviewCount: 1,
      flagCount: 0,
      snapshotCount: 6,
      jobs: [{ id: "job-1", title: "Senior Frontend Engineer", status: "ACTIVE" }],
    },
  ];
}

export function createMockTemplateAttempts(): RecruiterTemplateAttemptsResponse {
  return {
    template: {
      id: "tpl-1",
      title: "TypeScript Architecture Exam",
      description: "Proctored technical screening for frontend roles.",
      overallDurationSecs: 1800,
      startsAt: "2026-12-26T10:00:00.000Z",
      endsAt: "2026-12-27T10:00:00.000Z",
      questionCount: 10,
      maxPossibleScore: 100,
      jobs: [{ id: "job-1", title: "Senior Frontend Engineer", status: "ACTIVE" }],
    },
    attempts: [],
  };
}

export function createMockRecruiterEntitlements(
  overrides: Partial<CompanyEntitlements> = {},
): CompanyEntitlements {
  return {
    ownerType: "COMPANY",
    tier: "STARTER",
    activeSubscription: null,
    payPerJobCreditsRemaining: 1,
    jobSlots: {
      activeJobsCount: 2,
      softLimit: 3,
      payPerJobCreditsRemaining: 1,
      isSoftLimitOnly: true,
    },
    ...overrides,
  };
}
