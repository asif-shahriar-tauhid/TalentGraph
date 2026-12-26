import type {
  ApplicationStatus,
  CandidateApplicationDetail,
  CandidateApplicationItem,
  SkillBreakdownItem,
} from "../../types/application.types";
import type { User } from "../../types/auth.types";
import type {
  CVStatusResponse,
  CandidateProfileResponse,
  EducationItem,
  GitHubRepoItem,
  GitHubSyncStatusResponse,
} from "../../types/candidate.types";
import type { CvBootstrapData, CvDraft } from "../../types/cvBuilder.types";
import type { JobItem } from "../../types/job.types";
import type {
  CandidateEntitlements,
  PaymentView,
} from "../../types/payment.types";
import type {
  CandidateSkillGraphResponse,
  SkillDossier,
  SkillGraphNode,
} from "../../types/skill.types";
import type { NotificationItem } from "../../types/user.types";

/** Named scenario presets for candidate web portal tests. */
export type CandidateScenario =
  | "normal"
  | "minimal"
  | "longText"
  | "empty"
  | "paginated";

/** Named CV Builder tab/quota presets aligned with `CvBuilderView`. */
export type CvBuilderTabPreset =
  | "setup-with-draft"
  | "setup-locked"
  | "quota-exhausted"
  | "incomplete-profile";

/** Saved job fixture pairing a `JobItem` with bookmark metadata. */
export interface SavedJobFixture {
  id: string;
  savedAt: string;
  alreadyApplied: boolean;
  job: JobItem;
}

/** Assessment rubric fixture combining exam metadata and weighted skill criteria. */
export interface AssessmentRubricFixture {
  assessment: NonNullable<CandidateApplicationItem["job"]["assessment"]>;
  criteria: SkillBreakdownItem[];
}

/** Complete candidate data bundle returned by `createCandidateScenario`. */
export interface CandidateScenarioBundle {
  scenario: CandidateScenario;
  user: User;
  profile: CandidateProfileResponse;
  cvStatus: CVStatusResponse;
  repos: GitHubRepoItem[];
  syncStatus: GitHubSyncStatusResponse;
  skillGraph: CandidateSkillGraphResponse;
  cvBootstrap: CvBootstrapData;
  rubric: AssessmentRubricFixture;
  applications: CandidateApplicationItem[];
  applicationDetail: CandidateApplicationDetail | null;
  jobs: JobItem[];
  savedJobs: SavedJobFixture[];
  notifications: NotificationItem[];
  unreadCount: number;
  entitlements: CandidateEntitlements;
  payments: PaymentView[];
}

const BASE_RESET_ISO = "2027-01-01T00:00:00.000Z";
const BASE_DATE_ISO = "2026-12-20T10:00:00.000Z";

const LONG_HEADLINE =
  "Principal Distributed Systems & Full-Stack TypeScript Architect Specializing in Deterministic AST Evidence Graphs, High-Throughput Observability, and Accessible Design Systems";
const LONG_SUMMARY =
  "Senior engineering leader with extensive production ownership across multi-region microservices, GraphQL federation, real-time AST indexing pipelines, and strict WCAG-compliant web applications designed to scale cleanly without layout overflow on narrow mobile viewports.";

/** Builds a candidate `User` matching `/auth/me`. */
export function buildCandidateUser(overrides: Partial<User> = {}): User {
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
      githubSyncResetAt: BASE_RESET_ISO,
      _count: { skills: 3, githubRepos: 2, applications: 3 },
    },
    ...overrides,
  };
}

/** Builds a candidate `EducationItem`. */
export function buildEducationItem(
  overrides: Partial<EducationItem> = {},
): EducationItem {
  return {
    institution: "BUET",
    degree: "BSc",
    fieldOfStudy: "Computer Science and Engineering",
    startDate: "2021",
    endDate: "2025",
    result: "CGPA 3.85 / 4.00",
    ...overrides,
  };
}

/** Builds a candidate profile matching `/candidate/profile`. */
export function buildCandidateProfile(
  overrides: Partial<CandidateProfileResponse> = {},
): CandidateProfileResponse {
  return {
    id: "cand-prof-1",
    userId: "user-cand-1",
    name: "Fasiha Rahman",
    email: "fasiha@talentgraph.test",
    imageUrl: "",
    headline: "Full-Stack TypeScript Engineer",
    education: [buildEducationItem()],
    links: {
      github: "https://github.com/fasiha",
      linkedin: "https://linkedin.com/in/fasiha",
      portfolio: "https://fasiha.dev",
    },
    cvUrl: "https://cdn.example/cv/fasiha-rahman.pdf",
    subscriptionTier: "FREE",
    syncQuota: {
      total: 3,
      used: 1,
      remaining: 2,
      resetAt: BASE_RESET_ISO,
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

/** Builds a CV parsing status response matching `/candidate/cv/status`. */
export function buildCandidateCVStatus(
  overrides: Partial<CVStatusResponse> = {},
): CVStatusResponse {
  return {
    jobId: "cv-job-1",
    status: "COMPLETED",
    cvUrl: "https://cdn.example/cv/fasiha-rahman.pdf",
    errorSummary: null,
    createdAt: BASE_DATE_ISO,
    updatedAt: "2026-12-20T10:02:00.000Z",
    ...overrides,
  };
}

/** Builds a candidate GitHub repository entry matching `/candidate/github/repos`. */
export function buildGithubRepoItem(
  index = 1,
  overrides: Partial<GitHubRepoItem> = {},
): GitHubRepoItem {
  const repoName = index === 1 ? "talentgraph-web" : `service-module-${index}`;
  return {
    id: `repo-${index}`,
    repoName,
    repoUrl: `https://github.com/fasiha/${repoName}`,
    isSelected: index <= 2,
    stargazers: Math.max(1, 20 - index * 3),
    languages: { TypeScript: 85, CSS: 15 },
    dependencies: { react: "19", next: "16" },
    lastCommitAt: "2026-12-24T08:00:00.000Z",
    lastSyncCommitSha: `sha-${String(index).padStart(7, "0")}`,
    ...overrides,
  };
}

/** Builds a GitHub sync status response matching `/candidate/github/sync/status`. */
export function buildGithubSyncStatus(
  overrides: Partial<GitHubSyncStatusResponse> = {},
): GitHubSyncStatusResponse {
  return {
    quota: "1 / 3",
    quotaDetails: {
      total: 3,
      used: 1,
      remaining: 2,
      resetAt: BASE_RESET_ISO,
    },
    nextMonthlyResetAt: BASE_RESET_ISO,
    activeJob: null,
    ...overrides,
  };
}

/** Builds an evidence-backed `SkillDossier`. */
export function buildSkillDossier(
  overrides: Partial<SkillDossier> = {},
): SkillDossier {
  return {
    rubricVersion: "2.7",
    qualitySummary: "Consistent strict typing and modular component design.",
    architecturalThinking: "Separates domain logic from UI state cleanly.",
    logicalDepth: "Handles edge cases and deterministic fallbacks.",
    creativityHighlights: "Custom zero-dependency spotlight tour geometry.",
    demonstratedConcepts: ["Generics", "Discriminated Unions", "Hooks"],
    limitations: ["Limited distributed tracing evidence in public repos."],
    rubricBreakdown: {
      codeQuality: 90,
      logicalProblemSolving: 86,
      topicDepth: 88,
      engineeringRigor: 87,
      architectureCreativity: 85,
    },
    rubricScore: 87,
    gitMetricsBreakdown: {
      authoredSubstance: 92,
      iterativeDepth: 84,
      verifiedConceptBreadth: 88,
      recency: 90,
      total: 88.5,
    },
    multiRepoBonus: 1.5,
    finalScore: 88,
    repoCount: 2,
    verifiedEvidenceCount: 4,
    topPermalinks: [
      {
        repoName: "talentgraph-web",
        filePath: "src/components/tour/tour.geometry.ts",
        startLine: 1,
        endLine: 48,
        permalink:
          "https://github.com/fasiha/talentgraph-web/blob/main/src/components/tour/tour.geometry.ts#L1-L48",
        title: "Safe viewport geometry calculation",
      },
    ],
    ...overrides,
  };
}

/** Builds a `SkillGraphNode`. */
export function buildSkillGraphNode(
  overrides: Partial<SkillGraphNode> = {},
): SkillGraphNode {
  return {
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
    dossier: buildSkillDossier(),
    scoredByModel: "gemini-2.5-flash",
    rubricVersion: "2.7",
    lastSyncedAt: "2026-12-24T08:00:00.000Z",
    ...overrides,
  };
}

/** Builds a `CandidateSkillGraphResponse` matching `/candidate/skillgraph`. */
export function buildCandidateSkillGraph(
  overrides: Partial<CandidateSkillGraphResponse> = {},
): CandidateSkillGraphResponse {
  const nodes = overrides.nodes ?? [
    buildSkillGraphNode(),
    buildSkillGraphNode({
      skillId: "skill-react",
      name: "React",
      category: "Frontend",
      aliases: ["reactjs"],
      overallScore: 84,
      evidenceCount: 3,
      evidenceBreakdown: {
        total: 3,
        CV_PARSED: 1,
        GITHUB_REPO: 2,
        ASSESSMENT_RESULT: 0,
      },
    }),
  ];
  return {
    candidateId: "cand-prof-1",
    totalSkills: nodes.length,
    verifiedSkillsCount: nodes.filter((node) => node.isVerified).length,
    nodes,
    ...overrides,
  };
}

/** Builds a score-free ATS `CvDraft`. */
export function buildCvDraft(overrides: Partial<CvDraft> = {}): CvDraft {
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
        bullets: ["Built accessible React interfaces with automated test coverage."],
      },
    ],
    projects: [
      {
        name: "talentgraph-web",
        description: "Evidence-based recruitment web platform.",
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
    achievements: [
      {
        title: "Dean's List Scholar",
        issuer: "BUET",
        date: "2024",
      },
    ],
    languages: [{ language: "English", proficiency: "Fluent" }],
    extraLinks: [{ label: "Portfolio", url: "https://fasiha.dev" }],
    ...overrides,
  };
}

/** Builds a `CvBootstrapData` payload for a chosen CV Builder tab preset. */
export function buildCvBootstrap(
  preset: CvBuilderTabPreset = "setup-with-draft",
  overrides: Partial<CvBootstrapData> = {},
): CvBootstrapData {
  const isQuotaExhausted = preset === "quota-exhausted";
  const isIncomplete = preset === "incomplete-profile";
  const hasDraft = preset === "setup-with-draft" || preset === "quota-exhausted";

  return {
    profile: {
      fullName: "Fasiha Rahman",
      headline: isIncomplete ? "" : "Full-Stack TypeScript Engineer",
      email: "fasiha@talentgraph.test",
      education: isIncomplete
        ? []
        : [{ institution: "BUET", degree: "BSc", fieldOfStudy: "CSE" }],
      links: { github: "https://github.com/fasiha" },
    },
    profileReadiness: {
      isComplete: !isIncomplete,
      missingFields: isIncomplete ? ["headline", "education"] : [],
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
      used: isQuotaExhausted ? 3 : 1,
      remaining: isQuotaExhausted ? 0 : 2,
      resetAt: BASE_RESET_ISO,
    },
    latestDraft: hasDraft ? buildCvDraft() : null,
    ...overrides,
  };
}

/** Builds a weighted assessment rubric fixture. */
export function buildAssessmentRubric(
  overrides: Partial<AssessmentRubricFixture> = {},
): AssessmentRubricFixture {
  return {
    assessment: {
      id: "asm-1",
      title: "Frontend Architecture & TypeScript Screening",
      description: "Timed proctored exam covering React state and TypeScript.",
      overallDurationSecs: 1800,
      questionCount: 10,
      maxPossibleScore: 100,
    },
    criteria: [
      {
        skillId: "skill-ts",
        skillName: "TypeScript",
        category: "Language",
        weight: 50,
        normalizedWeight: 50,
        minThreshold: 70,
        isPreferred: false,
        candidateScore: 88,
        evidenceCount: 4,
        evidenceTypes: ["GITHUB_REPO", "ASSESSMENT_RESULT"],
        metThreshold: true,
        contribution: 44,
        maxContribution: 50,
        status: "VERIFIED",
      },
      {
        skillId: "skill-react",
        skillName: "React",
        category: "Frontend",
        weight: 30,
        normalizedWeight: 30,
        minThreshold: 65,
        isPreferred: false,
        candidateScore: 84,
        evidenceCount: 3,
        evidenceTypes: ["GITHUB_REPO", "CV_PARSED"],
        metThreshold: true,
        contribution: 25.2,
        maxContribution: 30,
        status: "VERIFIED",
      },
      {
        skillId: "skill-node",
        skillName: "Node.js",
        category: "Backend",
        weight: 20,
        normalizedWeight: 20,
        minThreshold: 60,
        isPreferred: true,
        candidateScore: 76,
        evidenceCount: 2,
        evidenceTypes: ["GITHUB_REPO"],
        metThreshold: true,
        contribution: 15.2,
        maxContribution: 20,
        status: "VERIFIED",
      },
    ],
    ...overrides,
  };
}

/** Builds a public `JobItem` suitable for Explore Jobs and Saved Jobs fixtures. */
export function buildPublicJob(
  index = 1,
  overrides: Partial<JobItem> = {},
): JobItem {
  return {
    id: `job-${index}`,
    companyId: `comp-${(index % 3) + 1}`,
    recruiterId: `rec-prof-${(index % 3) + 1}`,
    title:
      index === 1
        ? "Senior Frontend Engineer"
        : index === 2
          ? "Backend Node.js Engineer"
          : `Platform Software Engineer #${index}`,
    description:
      "Build verifiable, evidence-first engineering workflows with strict TypeScript.",
    status: "ACTIVE",
    assessmentId: index % 2 === 0 ? "asm-1" : null,
    workArrangement: index % 3 === 0 ? "ONSITE" : index % 2 === 0 ? "HYBRID" : "REMOTE",
    location: index % 2 === 0 ? "Dhaka" : "Dhaka / Remote",
    jobType: "FULL_TIME",
    experienceLevel: index % 2 === 0 ? "MID" : "SENIOR",
    responsibilities: ["Deliver accessible, tested TypeScript features."],
    eligibilityNotes: null,
    closesAt: "2027-01-25T00:00:00.000Z",
    createdAt: BASE_DATE_ISO,
    updatedAt: BASE_DATE_ISO,
    company: {
      id: `comp-${(index % 3) + 1}`,
      name: index % 2 === 0 ? "Vector Systems" : "Northstar Labs",
      description: "Evidence-first engineering teams.",
      website: "https://northstar.example",
      logoUrl: "",
      verificationStatus: "VERIFIED",
    },
    assessment: null,
    requirements: [],
    _count: { applications: index * 2, requirements: 2 },
    ...overrides,
  };
}

/** Builds a `SavedJobFixture` bookmarking a job posting. */
export function buildSavedJob(
  index = 1,
  overrides: Partial<SavedJobFixture> = {},
): SavedJobFixture {
  return {
    id: `saved-${index}`,
    savedAt: "2026-12-23T09:00:00.000Z",
    alreadyApplied: index === 1,
    job: buildPublicJob(index),
    ...overrides,
  };
}

/** Builds a `CandidateApplicationItem` matching `/candidate/applications`. */
export function buildCandidateApplication(
  index = 1,
  status: ApplicationStatus = "UNDER_REVIEW",
  overrides: Partial<CandidateApplicationItem> = {},
): CandidateApplicationItem {
  const rubric = buildAssessmentRubric();
  const job = buildPublicJob(index);
  return {
    id: `app-${index}`,
    jobId: job.id,
    candidateId: "cand-prof-1",
    status,
    cvSnapshotUrl: `https://cdn.example/cv/snapshot-${index}.pdf`,
    matchScore: Math.max(45, 92 - index * 2),
    perSkillBreakdown: rubric.criteria,
    createdAt: BASE_DATE_ISO,
    updatedAt: "2026-12-23T10:00:00.000Z",
    job: {
      id: job.id,
      title: job.title,
      status: job.status,
      location: job.location,
      workArrangement: job.workArrangement,
      jobType: job.jobType,
      assessmentId: status === "ASSESSMENT_PENDING" ? rubric.assessment.id : null,
      assessment: status === "ASSESSMENT_PENDING" ? rubric.assessment : null,
      company: {
        id: job.company.id,
        name: job.company.name,
        logoUrl: job.company.logoUrl,
        verificationStatus: job.company.verificationStatus,
      },
    },
    assessmentAttempts: [],
    ...overrides,
  };
}

/** Builds a `CandidateApplicationDetail` payload matching `/candidate/applications/:id`. */
export function buildCandidateApplicationDetail(
  application: CandidateApplicationItem,
  overrides: Partial<CandidateApplicationDetail> = {},
): CandidateApplicationDetail {
  return {
    id: application.id,
    jobId: application.jobId,
    candidateId: application.candidateId,
    status: application.status,
    cvSnapshotUrl: application.cvSnapshotUrl,
    matchScore: application.matchScore,
    perSkillBreakdown: application.perSkillBreakdown,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
    job: {
      id: application.job.id,
      title: application.job.title,
      description: "Detailed role description backed by deterministic skill weights.",
      status: application.job.status,
      location: application.job.location,
      workArrangement: application.job.workArrangement,
      jobType: application.job.jobType,
      assessmentId: application.job.assessmentId,
      company: {
        id: application.job.company.id,
        name: application.job.company.name,
        website: "https://northstar.example",
        logoUrl: application.job.company.logoUrl,
        verificationStatus: application.job.company.verificationStatus,
      },
      requirements: application.perSkillBreakdown.map((item, idx) => ({
        id: `req-${idx + 1}`,
        skillId: item.skillId,
        weight: item.weight,
        minThreshold: item.minThreshold,
        isPreferred: item.isPreferred,
        skill: {
          id: item.skillId,
          name: item.skillName,
          category: item.category,
        },
      })),
    },
    assessmentAttempts: application.assessmentAttempts,
    hasEnoughCohortData: true,
    percentiles: [
      {
        skillId: "skill-ts",
        skillName: "TypeScript",
        percentile: 86,
        isAvailable: true,
        eligibleCohortSize: 28,
        minCohortRequired: 10,
        badge: "Top 15%",
      },
    ],
    ...overrides,
  };
}

/** Builds a `NotificationItem` matching `/notifications`. */
export function buildNotificationItem(
  index = 1,
  overrides: Partial<NotificationItem> = {},
): NotificationItem {
  const isUnread = index % 2 === 1;
  return {
    id: `notif-${index}`,
    userId: "user-cand-1",
    category: isUnread ? "APPLICATION" : "GITHUB_SYNC",
    title: isUnread ? `Application Update #${index}` : `GitHub Sync Completed #${index}`,
    message: isUnread
      ? "Northstar Labs updated your application review stage."
      : "Verified skills refreshed from your selected repositories.",
    targetUrl: isUnread ? "/candidate/applications" : "/candidate/skillgraph",
    isRead: !isUnread,
    createdAt: isUnread ? "2026-12-25T08:00:00.000Z" : "2026-12-20T09:00:00.000Z",
    ...overrides,
  };
}

/** Builds a deterministic list of notifications. */
export function buildNotificationFeed(count: number): NotificationItem[] {
  return Array.from({ length: count }, (_, idx) => buildNotificationItem(idx + 1));
}

/** Builds `CandidateEntitlements` matching `/payments/entitlements`. */
export function buildCandidateEntitlements(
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
      resetAt: BASE_RESET_ISO,
    },
    ...overrides,
  };
}

/** Builds a `PaymentView` matching `/payments/my-payments`. */
export function buildPaymentRecord(
  index = 1,
  overrides: Partial<PaymentView> = {},
): PaymentView {
  return {
    paymentId: `pay-${index}`,
    planCode: "CANDIDATE_PREMIUM",
    targetTier: "PREMIUM",
    amount: "299.00",
    currency: "BDT",
    gateway: "BKASH",
    status: "COMPLETED",
    merchantInvoiceNumber: `INV-2026-${String(index).padStart(4, "0")}`,
    gatewayPaymentId: `bk-${index}`,
    gatewayTransactionId: `TRX-${String(index).padStart(3, "0")}`,
    checkoutUrl: null,
    clientType: "WEB",
    returnOrigin: null,
    invoiceUrl: `https://cdn.example/invoices/INV-2026-${String(index).padStart(4, "0")}.pdf`,
    refundTrxId: null,
    refundAmount: null,
    refundReason: null,
    refundedAt: null,
    expiresAt: null,
    initiatedAt: BASE_DATE_ISO,
    completedAt: "2026-12-20T10:02:00.000Z",
    failedAt: null,
    cancelledAt: null,
    createdAt: BASE_DATE_ISO,
    updatedAt: "2026-12-20T10:02:00.000Z",
    candidateId: "cand-prof-1",
    companyId: null,
    subscriptionId: `sub-${index}`,
    ...overrides,
  };
}

/**
 * Generates a cohesive, strictly typed Candidate portal data bundle for
 * `"normal"`, `"minimal"`, `"longText"`, `"empty"`, or `"paginated"` scenarios.
 */
export function createCandidateScenario(
  scenario: CandidateScenario = "normal",
): CandidateScenarioBundle {
  const rubric = buildAssessmentRubric();

  if (scenario === "empty") {
    return {
      scenario,
      user: buildCandidateUser({
        isGithubConnected: false,
        githubId: null,
        candidateProfile: {
          id: "cand-prof-1",
          headline: "",
          subscriptionTier: "FREE",
          githubSyncCount: 0,
          _count: { skills: 0, githubRepos: 0, applications: 0 },
        },
      }),
      profile: buildCandidateProfile({
        headline: "",
        education: [],
        links: {},
        cvUrl: "",
        verifiedSkills: [],
        syncQuota: { total: 3, used: 0, remaining: 3, resetAt: BASE_RESET_ISO },
      }),
      cvStatus: buildCandidateCVStatus({
        jobId: null,
        status: "NOT_UPLOADED",
        cvUrl: null,
        createdAt: null,
        updatedAt: null,
      }),
      repos: [],
      syncStatus: buildGithubSyncStatus({
        quota: "0 / 3",
        quotaDetails: { total: 3, used: 0, remaining: 3, resetAt: BASE_RESET_ISO },
      }),
      skillGraph: buildCandidateSkillGraph({
        totalSkills: 0,
        verifiedSkillsCount: 0,
        nodes: [],
      }),
      cvBootstrap: buildCvBootstrap("incomplete-profile", { repos: [], syncedSkills: [] }),
      rubric,
      applications: [],
      applicationDetail: null,
      jobs: [],
      savedJobs: [],
      notifications: [],
      unreadCount: 0,
      entitlements: buildCandidateEntitlements({
        syncQuota: { total: 3, used: 0, remaining: 3, resetAt: BASE_RESET_ISO },
      }),
      payments: [],
    };
  }

  if (scenario === "minimal") {
    const app = buildCandidateApplication(1, "APPLIED");
    return {
      scenario,
      user: buildCandidateUser(),
      profile: buildCandidateProfile({
        verifiedSkills: [
          {
            id: "skill-ts",
            name: "TypeScript",
            category: "Language",
            overallScore: 72,
            evidenceCount: 1,
          },
        ],
      }),
      cvStatus: buildCandidateCVStatus(),
      repos: [buildGithubRepoItem(1)],
      syncStatus: buildGithubSyncStatus(),
      skillGraph: buildCandidateSkillGraph({ nodes: [buildSkillGraphNode()] }),
      cvBootstrap: buildCvBootstrap("setup-locked"),
      rubric,
      applications: [app],
      applicationDetail: buildCandidateApplicationDetail(app),
      jobs: [buildPublicJob(1)],
      savedJobs: [buildSavedJob(1)],
      notifications: [buildNotificationItem(1)],
      unreadCount: 1,
      entitlements: buildCandidateEntitlements(),
      payments: [],
    };
  }

  if (scenario === "longText") {
    const longApp = buildCandidateApplication(1, "SHORTLISTED", {
      job: {
        ...buildCandidateApplication(1, "SHORTLISTED").job,
        title:
          "Principal Staff Distributed Frontend & Developer Platform Systems Architect (Cross-Functional Accessibility & Telemetry Lead)",
        location: "Dhaka / Singapore / London / Fully Remote Worldwide Across UTC+0 to UTC+8",
        company: {
          id: "comp-long",
          name: "Northstar Intercontinental Engineering & Verification Systems Ltd.",
          logoUrl: "",
          verificationStatus: "VERIFIED",
        },
      },
    });
    return {
      scenario,
      user: buildCandidateUser({
        name: "Fasiha Binte Rahman Chowdhury-Siddiqui",
      }),
      profile: buildCandidateProfile({
        name: "Fasiha Binte Rahman Chowdhury-Siddiqui",
        headline: LONG_HEADLINE,
      }),
      cvStatus: buildCandidateCVStatus(),
      repos: [
        buildGithubRepoItem(1, {
          repoName: "deterministic-ast-evidence-graph-visualization-platform-monorepo",
        }),
      ],
      syncStatus: buildGithubSyncStatus(),
      skillGraph: buildCandidateSkillGraph(),
      cvBootstrap: buildCvBootstrap("setup-with-draft", {
        latestDraft: buildCvDraft({ summary: LONG_SUMMARY }),
      }),
      rubric,
      applications: [longApp],
      applicationDetail: buildCandidateApplicationDetail(longApp),
      jobs: [
        buildPublicJob(1, {
          title: longApp.job.title,
          description: `${LONG_SUMMARY} ${LONG_SUMMARY}`,
        }),
      ],
      savedJobs: [
        buildSavedJob(1, {
          job: buildPublicJob(1, { title: longApp.job.title }),
        }),
      ],
      notifications: [
        buildNotificationItem(1, {
          title:
            "Important Integrity & Evidence Graph Verification Update for Your Shortlisted Application",
          message: LONG_SUMMARY,
        }),
      ],
      unreadCount: 1,
      entitlements: buildCandidateEntitlements(),
      payments: [buildPaymentRecord(1)],
    };
  }

  if (scenario === "paginated") {
    const statuses: ApplicationStatus[] = [
      "APPLIED",
      "ASSESSMENT_PENDING",
      "UNDER_REVIEW",
      "SHORTLISTED",
      "INTERVIEW",
      "REJECTED",
    ];
    const applications = Array.from({ length: 25 }, (_, idx) =>
      buildCandidateApplication(idx + 1, statuses[idx % statuses.length]),
    );
    const jobs = Array.from({ length: 25 }, (_, idx) => buildPublicJob(idx + 1));
    const notifications = buildNotificationFeed(25);
    return {
      scenario,
      user: buildCandidateUser(),
      profile: buildCandidateProfile(),
      cvStatus: buildCandidateCVStatus(),
      repos: Array.from({ length: 6 }, (_, idx) => buildGithubRepoItem(idx + 1)),
      syncStatus: buildGithubSyncStatus(),
      skillGraph: buildCandidateSkillGraph(),
      cvBootstrap: buildCvBootstrap("setup-with-draft"),
      rubric,
      applications,
      applicationDetail: buildCandidateApplicationDetail(applications[0]),
      jobs,
      savedJobs: jobs.slice(0, 8).map((job, idx) =>
        buildSavedJob(idx + 1, { job, alreadyApplied: idx < 3 }),
      ),
      notifications,
      unreadCount: notifications.filter((item) => !item.isRead).length,
      entitlements: buildCandidateEntitlements({ tier: "PREMIUM" }),
      payments: Array.from({ length: 12 }, (_, idx) => buildPaymentRecord(idx + 1)),
    };
  }

  // Default: "normal"
  const applications: CandidateApplicationItem[] = [
    buildCandidateApplication(1, "SHORTLISTED"),
    buildCandidateApplication(2, "UNDER_REVIEW"),
    buildCandidateApplication(3, "REJECTED"),
  ];
  const jobs = [buildPublicJob(1), buildPublicJob(2), buildPublicJob(3)];
  const notifications = buildNotificationFeed(3);
  return {
    scenario: "normal",
    user: buildCandidateUser(),
    profile: buildCandidateProfile(),
    cvStatus: buildCandidateCVStatus(),
    repos: [buildGithubRepoItem(1), buildGithubRepoItem(2)],
    syncStatus: buildGithubSyncStatus(),
    skillGraph: buildCandidateSkillGraph(),
    cvBootstrap: buildCvBootstrap("setup-with-draft"),
    rubric,
    applications,
    applicationDetail: buildCandidateApplicationDetail(applications[0]),
    jobs,
    savedJobs: [buildSavedJob(1), buildSavedJob(2, { alreadyApplied: false })],
    notifications,
    unreadCount: notifications.filter((item) => !item.isRead).length,
    entitlements: buildCandidateEntitlements(),
    payments: [buildPaymentRecord(1)],
  };
}
