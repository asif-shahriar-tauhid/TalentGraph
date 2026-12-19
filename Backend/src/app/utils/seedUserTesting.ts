import bcrypt from "bcryptjs";
import type {
  ApplicationStatus,
  EvidenceType,
  ExperienceLevel,
  IntegrityReviewVerdict,
  JobStatus,
  JobType,
  Prisma,
  SubscriptionTier,
  WorkArrangement,
} from "../../generated/prisma/client";
import config from "../config";
import { prisma } from "../lib/prisma";
import { computeDeterministicMatch } from "../module/application/application.helpers";
import { computeOverallDurationSecs } from "../module/assessment/assessment.helpers";
import type {
  IAttemptConfigSnapshot,
  IMcqOption,
  ISnapshotQuestion,
} from "../module/assessment/assessment.interface";
import { seedSuperAdmin } from "./seed";

const TEST_PASSWORD = "TestPass@123";
const ALWAYS_OPEN_STARTS_AT = new Date("2026-01-01T00:00:00.000Z");
const ALWAYS_OPEN_ENDS_AT = new Date("2030-12-31T23:59:59.000Z");
const JOB_CLOSES_AT = new Date("2030-12-31T23:59:59.000Z");

type SeedCompanyInput = {
  name: string;
  description: string;
  website: string;
  verificationStatus: "VERIFIED";
  subscriptionTier: SubscriptionTier;
};

type SeedRepoInput = {
  repoName: string;
  repoUrl: string;
  languages: Record<string, number>;
  dependencies: Record<string, string>;
  stargazers: number;
};

type SeedSkillInput = {
  name: string;
  score: number;
  evidenceType: EvidenceType;
  sourceUrl: string;
  description: string;
};

type SeedCandidateInput = {
  email: string;
  name: string;
  headline: string;
  links: Record<string, string>;
  education: Array<{
    institution: string;
    degree: string;
    startDate: string;
    endDate: string;
  }>;
  repos: SeedRepoInput[];
  skills: SeedSkillInput[];
};

type SeedQuestionInput = {
  text: string;
  timeLimitSecs: number;
  options: IMcqOption[];
};

type SeedTemplateInput = {
  key: string;
  companyName: string;
  recruiterEmail: string;
  title: string;
  description: string;
  questions: SeedQuestionInput[];
};

type SeedJobInput = {
  key: string;
  companyName: string;
  recruiterEmail: string;
  title: string;
  description: string;
  status: JobStatus;
  assessmentKey: string | null;
  workArrangement: WorkArrangement;
  location: string;
  jobType: JobType;
  experienceLevel: ExperienceLevel;
  responsibilities: string[];
  eligibilityNotes: string;
  requirements: Array<{
    skillName: string;
    weight: number;
    minThreshold: number;
    isPreferred: boolean;
  }>;
};

type SeedAttemptConfig = {
  status: "COMPLETED" | "REVIEWED";
  correctCount: number;
  isScorePublished: boolean;
  reviewVerdict: IntegrityReviewVerdict;
  reviewerEmail?: string;
  reviewReason?: string;
  startedMinutesAgo: number;
  durationMinutes: number;
  integrityFlag?: {
    type: string;
    description: string;
  };
  addAssessmentEvidenceSkillName?: string;
};

type SeedApplicationInput = {
  candidateEmail: string;
  jobKey: string;
  status: ApplicationStatus;
  matchExplanation: string;
  attempt?: SeedAttemptConfig;
};

const makeMcq = (
  text: string,
  timeLimitSecs: number,
  options: Array<{ id: string; text: string; isCorrect?: boolean }>,
): SeedQuestionInput => {
  const mapped: IMcqOption[] = options.map((opt) => ({
    id: opt.id,
    text: opt.text,
    marks: opt.isCorrect ? 10 : 0,
  }));
  return { text, timeLimitSecs, options: mapped };
};

const parseMcqOptions = (raw: Prisma.JsonValue): IMcqOption[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Prisma.JsonObject =>
        Boolean(item && typeof item === "object" && !Array.isArray(item)),
    )
    .map((item, idx) => ({
      id: typeof item.id === "string" ? item.id : `opt_${idx + 1}`,
      text: typeof item.text === "string" ? item.text : "",
      marks: typeof item.marks === "number" ? item.marks : 0,
    }));
};

const findOrCreateCompany = async (data: SeedCompanyInput) => {
  const existing = await prisma.company.findFirst({
    where: { name: data.name },
  });
  if (existing) {
    return prisma.company.update({
      where: { id: existing.id },
      data,
    });
  }
  return prisma.company.create({ data });
};

const ensureCredentialUser = async (params: {
  email: string;
  name: string;
  role: "CANDIDATE" | "RECRUITER";
  hashedPassword: string;
}) => {
  return prisma.user.upsert({
    where: { email: params.email },
    update: {
      name: params.name,
      password: params.hashedPassword,
      role: params.role,
      status: "ACTIVE",
      authProvider: "CREDENTIAL",
      emailVerified: true,
      isDeleted: false,
      deletedAt: null,
      isAssessmentBanned: false,
    },
    create: {
      name: params.name,
      email: params.email,
      password: params.hashedPassword,
      role: params.role,
      status: "ACTIVE",
      authProvider: "CREDENTIAL",
      emailVerified: true,
    },
  });
};

const ensureEvidence = async (params: {
  candidateSkillId: string;
  type: EvidenceType;
  sourceUrl: string;
  description: string;
  extractedScore: number;
  metadata: Prisma.InputJsonValue;
}) => {
  const existing = await prisma.evidence.findFirst({
    where: {
      candidateSkillId: params.candidateSkillId,
      type: params.type,
      sourceUrl: params.sourceUrl,
    },
    select: { id: true },
  });
  if (existing) return existing;

  return prisma.evidence.create({
    data: {
      candidateSkillId: params.candidateSkillId,
      type: params.type,
      sourceUrl: params.sourceUrl,
      description: params.description,
      extractedScore: params.extractedScore,
      metadata: params.metadata,
    },
  });
};

const ensureNotification = async (params: {
  userId: string;
  category: string;
  title: string;
  message: string;
  targetUrl?: string;
  isRead?: boolean;
}) => {
  const existing = await prisma.notification.findFirst({
    where: {
      userId: params.userId,
      title: params.title,
    },
    select: { id: true },
  });
  if (existing) return existing;

  return prisma.notification.create({
    data: {
      userId: params.userId,
      category: params.category,
      title: params.title,
      message: params.message,
      targetUrl: params.targetUrl ?? null,
      isRead: params.isRead ?? false,
    },
  });
};

// ─── Seed Definitions ─────────────────────────────────────────────────────────

const COMPANIES: SeedCompanyInput[] = [
  {
    name: "TalentGraph Labs Ltd.",
    description:
      "Evidence-first engineering team building developer assessment and hiring tools.",
    website: "https://talentgraph-labs.example.com",
    verificationStatus: "VERIFIED",
    subscriptionTier: "PRO",
  },
  {
    name: "Apex Systems Bangladesh",
    description:
      "Product engineering company delivering modern web, mobile, and cloud platforms.",
    website: "https://apex-systems-bd.example.com",
    verificationStatus: "VERIFIED",
    subscriptionTier: "GROWTH",
  },
];

const RECRUITERS = [
  {
    email: "recruiter@talentgraph.test",
    name: "Farhana Chowdhury",
    companyName: "TalentGraph Labs Ltd.",
  },
  {
    email: "recruiter.apex@talentgraph.test",
    name: "Tariq Mahmud",
    companyName: "Apex Systems Bangladesh",
  },
];

// 6 verified candidates so core skills meet MIN_COHORT_REQUIRED = 5 for Skill Percentiles.
const CANDIDATES: SeedCandidateInput[] = [
  {
    email: "tester.candidate@talentgraph.test",
    name: "Sadia Noor",
    headline: "Full-Stack TypeScript & Flutter Engineer",
    links: {
      github: "https://github.com/sadia-noor-demo",
      linkedin: "https://linkedin.com/in/sadia-noor-demo",
      website: "https://sadianoor.dev",
    },
    education: [
      {
        institution: "BRAC University",
        degree: "B.Sc. in Computer Science & Engineering",
        startDate: "2021",
        endDate: "2025",
      },
    ],
    repos: [
      {
        repoName: "pulse-board-next",
        repoUrl: "https://github.com/sadia-noor-demo/pulse-board-next",
        languages: { TypeScript: 82, CSS: 18 },
        dependencies: { next: "16.4.2", react: "19.3.0", tailwindcss: "4.1.0" },
        stargazers: 34,
      },
      {
        repoName: "fieldtrack-flutter",
        repoUrl: "https://github.com/sadia-noor-demo/fieldtrack-flutter",
        languages: { Dart: 91, Kotlin: 9 },
        dependencies: { flutter_riverpod: "2.6.1", dio: "5.7.0" },
        stargazers: 27,
      },
    ],
    skills: [
      {
        name: "TypeScript",
        score: 87,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/sadia-noor-demo/pulse-board-next",
        description: "Strict typed Next.js App Router services and shared API contracts.",
      },
      {
        name: "React",
        score: 84,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/sadia-noor-demo/pulse-board-next",
        description: "Component architecture with accessible state handling and hooks.",
      },
      {
        name: "Next.js",
        score: 82,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/sadia-noor-demo/pulse-board-next",
        description: "Server/client boundaries, route layouts, and caching strategies.",
      },
      {
        name: "Node.js",
        score: 79,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://sadianoor.dev/cv/sadia-noor-2026.pdf",
        description: "Built REST APIs with Express, validation middleware, and JWT auth.",
      },
      {
        name: "PostgreSQL",
        score: 76,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://sadianoor.dev/cv/sadia-noor-2026.pdf",
        description: "Relational schema design, indexing, and Prisma migrations.",
      },
      {
        name: "Docker",
        score: 71,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://sadianoor.dev/cv/sadia-noor-2026.pdf",
        description: "Multi-stage container builds and local compose environments.",
      },
      {
        name: "Flutter",
        score: 89,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/sadia-noor-demo/fieldtrack-flutter",
        description: "Offline-aware mobile workflows with Riverpod and Dio interceptors.",
      },
      {
        name: "REST API",
        score: 83,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/sadia-noor-demo/pulse-board-next",
        description: "Structured error handling, pagination, and contract testing.",
      },
      {
        name: "Tailwind CSS",
        score: 85,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/sadia-noor-demo/pulse-board-next",
        description: "Responsive dark/light design tokens and mobile-first layouts.",
      },
    ],
  },
  {
    email: "candidate.cred@talentgraph.test",
    name: "Ayesha Rahman",
    headline: "Full-Stack TypeScript & PostgreSQL Engineer",
    links: {
      github: "https://github.com/octocat",
      linkedin: "https://linkedin.com/in/ayesha-rahman-demo",
      website: "https://ayesha.dev",
    },
    education: [
      {
        institution: "North South University",
        degree: "B.Sc. in Computer Science & Engineering",
        startDate: "2022",
        endDate: "2026",
      },
    ],
    repos: [
      {
        repoName: "talentgraph-api-starter",
        repoUrl: "https://github.com/octocat/talentgraph-api-starter",
        languages: { TypeScript: 78, SQL: 22 },
        dependencies: { express: "5.2.1", prisma: "7.10.1" },
        stargazers: 42,
      },
      {
        repoName: "nextjs-skillgraph-ui",
        repoUrl: "https://github.com/octocat/nextjs-skillgraph-ui",
        languages: { TypeScript: 84, CSS: 16 },
        dependencies: { next: "16.4.2", react: "19.3.0" },
        stargazers: 19,
      },
    ],
    skills: [
      {
        name: "TypeScript",
        score: 92,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/octocat/talentgraph-api-starter",
        description: "End-to-end typed Express services and Prisma client modules.",
      },
      {
        name: "React",
        score: 88,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/octocat/nextjs-skillgraph-ui",
        description: "Interactive dashboards and reusable data-table components.",
      },
      {
        name: "Next.js",
        score: 86,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/octocat/nextjs-skillgraph-ui",
        description: "App Router architecture with optimized client state updates.",
      },
      {
        name: "Node.js",
        score: 90,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/octocat/talentgraph-api-starter",
        description: "High-throughput API handlers and transactional service modules.",
      },
      {
        name: "PostgreSQL",
        score: 89,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/octocat/talentgraph-api-starter",
        description: "Row-level locking, composite indexes, and query tuning.",
      },
      {
        name: "Docker",
        score: 80,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://ayesha.dev/resume.pdf",
        description: "Production Dockerfiles and CI container verification.",
      },
    ],
  },
  {
    email: "tester.dev2@talentgraph.test",
    name: "Mehedi Hasan",
    headline: "Backend & Distributed Systems Engineer",
    links: {
      github: "https://github.com/mehedi-hasan-demo",
      linkedin: "https://linkedin.com/in/mehedi-hasan-demo",
    },
    education: [
      {
        institution: "BUET",
        degree: "B.Sc. in Computer Science & Engineering",
        startDate: "2019",
        endDate: "2023",
      },
    ],
    repos: [
      {
        repoName: "pg-queue-runner",
        repoUrl: "https://github.com/mehedi-hasan-demo/pg-queue-runner",
        languages: { TypeScript: 72, SQL: 18, Dockerfile: 10 },
        dependencies: { pg: "8.22.0", redis: "6.4.0" },
        stargazers: 58,
      },
    ],
    skills: [
      {
        name: "TypeScript",
        score: 95,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/mehedi-hasan-demo/pg-queue-runner",
        description: "Idempotent background worker engine with lease-based locking.",
      },
      {
        name: "React",
        score: 64,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/mehedi-hasan-demo/resume",
        description: "Internal admin monitoring tools built with React.",
      },
      {
        name: "Next.js",
        score: 61,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/mehedi-hasan-demo/resume",
        description: "Maintained documentation and ops dashboards in Next.js.",
      },
      {
        name: "Node.js",
        score: 94,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/mehedi-hasan-demo/pg-queue-runner",
        description: "Concurrency-safe job dispatchers and structured logging.",
      },
      {
        name: "PostgreSQL",
        score: 96,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/mehedi-hasan-demo/pg-queue-runner",
        description: "Advisory locks, partial indexes, and transaction isolation tuning.",
      },
      {
        name: "Docker",
        score: 91,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/mehedi-hasan-demo/pg-queue-runner",
        description: "Hardened Alpine images and automated health check wiring.",
      },
      {
        name: "Python",
        score: 82,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/mehedi-hasan-demo/resume",
        description: "ETL scripts and load-testing harnesses in Python.",
      },
      {
        name: "REST API",
        score: 90,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/mehedi-hasan-demo/pg-queue-runner",
        description: "Versioned REST contracts with rate limiting and idempotency keys.",
      },
    ],
  },
  {
    email: "tester.dev3@talentgraph.test",
    name: "Nusrat Jahan",
    headline: "Frontend React & Next.js Engineer",
    links: {
      github: "https://github.com/nusrat-jahan-demo",
      website: "https://nusrat.design",
    },
    education: [
      {
        institution: "Dhaka University",
        degree: "B.Sc. in Software Engineering",
        startDate: "2020",
        endDate: "2024",
      },
    ],
    repos: [
      {
        repoName: "a11y-design-kit",
        repoUrl: "https://github.com/nusrat-jahan-demo/a11y-design-kit",
        languages: { TypeScript: 88, CSS: 12 },
        dependencies: { react: "19.3.0", next: "16.4.2", tailwindcss: "4.1.0" },
        stargazers: 73,
      },
    ],
    skills: [
      {
        name: "TypeScript",
        score: 81,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/nusrat-jahan-demo/a11y-design-kit",
        description: "Polymorphic component generics and strict UI prop contracts.",
      },
      {
        name: "React",
        score: 95,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/nusrat-jahan-demo/a11y-design-kit",
        description: "Accessible compound components and render optimization.",
      },
      {
        name: "Next.js",
        score: 93,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/nusrat-jahan-demo/a11y-design-kit",
        description: "Streaming Suspense, image optimization, and Core Web Vitals.",
      },
      {
        name: "Node.js",
        score: 68,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://nusrat.design/cv.pdf",
        description: "BFF route handlers and lightweight webhook endpoints.",
      },
      {
        name: "PostgreSQL",
        score: 64,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://nusrat.design/cv.pdf",
        description: "Basic schema modeling and SQL reporting queries.",
      },
      {
        name: "Docker",
        score: 62,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://nusrat.design/cv.pdf",
        description: "Containerized frontend preview deployments.",
      },
      {
        name: "Tailwind CSS",
        score: 94,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/nusrat-jahan-demo/a11y-design-kit",
        description: "High-contrast dark/light themes and responsive grid layouts.",
      },
    ],
  },
  {
    email: "tester.dev4@talentgraph.test",
    name: "Imran Kabir",
    headline: "Mobile Flutter & Dart Engineer",
    links: {
      github: "https://github.com/imran-kabir-demo",
      linkedin: "https://linkedin.com/in/imran-kabir-demo",
    },
    education: [
      {
        institution: "IUT",
        degree: "B.Sc. in Computer Science & Engineering",
        startDate: "2020",
        endDate: "2024",
      },
    ],
    repos: [
      {
        repoName: "courier-sync-mobile",
        repoUrl: "https://github.com/imran-kabir-demo/courier-sync-mobile",
        languages: { Dart: 94, Swift: 6 },
        dependencies: { flutter_riverpod: "2.6.1", go_router: "14.6.0" },
        stargazers: 31,
      },
    ],
    skills: [
      {
        name: "TypeScript",
        score: 64,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/imran-kabir-demo/cv",
        description: "Shared OpenAPI client types and simple admin scripts.",
      },
      {
        name: "React",
        score: 70,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/imran-kabir-demo/cv",
        description: "Companion web portal views built in React.",
      },
      {
        name: "Next.js",
        score: 67,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/imran-kabir-demo/cv",
        description: "Landing pages and deep-link fallback routes.",
      },
      {
        name: "Node.js",
        score: 73,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/imran-kabir-demo/cv",
        description: "Push notification relays and REST mock servers.",
      },
      {
        name: "PostgreSQL",
        score: 69,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/imran-kabir-demo/cv",
        description: "Relational data sync contracts and SQLite-to-Postgres parity.",
      },
      {
        name: "Docker",
        score: 66,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/imran-kabir-demo/cv",
        description: "Local backend containers for mobile integration testing.",
      },
      {
        name: "Flutter",
        score: 94,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/imran-kabir-demo/courier-sync-mobile",
        description: "Custom animations, camera/audio permissions, and clean state management.",
      },
      {
        name: "REST API",
        score: 80,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/imran-kabir-demo/courier-sync-mobile",
        description: "Retry interceptors, token refresh queues, and multipart uploads.",
      },
    ],
  },
  {
    email: "tester.dev5@talentgraph.test",
    name: "Zarin Tasnim",
    headline: "Full-Stack & DevOps Engineer",
    links: {
      github: "https://github.com/zarin-tasnim-demo",
      linkedin: "https://linkedin.com/in/zarin-tasnim-demo",
    },
    education: [
      {
        institution: "SUST",
        degree: "B.Sc. in Computer Science & Engineering",
        startDate: "2019",
        endDate: "2023",
      },
    ],
    repos: [
      {
        repoName: "cloud-deploy-kit",
        repoUrl: "https://github.com/zarin-tasnim-demo/cloud-deploy-kit",
        languages: { TypeScript: 55, Shell: 25, Python: 20 },
        dependencies: { express: "5.2.1", zod: "4.4.3" },
        stargazers: 46,
      },
    ],
    skills: [
      {
        name: "TypeScript",
        score: 73,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/zarin-tasnim-demo/cloud-deploy-kit",
        description: "CLI automation tooling and typed deployment manifests.",
      },
      {
        name: "React",
        score: 75,
        evidenceType: "CV_PARSED",
        sourceUrl: "https://github.com/zarin-tasnim-demo/resume",
        description: "Status dashboards and deployment history views.",
      },
      {
        name: "Node.js",
        score: 85,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/zarin-tasnim-demo/cloud-deploy-kit",
        description: "Webhook orchestration APIs and health monitoring services.",
      },
      {
        name: "PostgreSQL",
        score: 82,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/zarin-tasnim-demo/cloud-deploy-kit",
        description: "Zero-downtime migration pipelines and automated backups.",
      },
      {
        name: "Docker",
        score: 94,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/zarin-tasnim-demo/cloud-deploy-kit",
        description: "Multi-arch builds, layer caching, and compose orchestration.",
      },
      {
        name: "Python",
        score: 86,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/zarin-tasnim-demo/cloud-deploy-kit",
        description: "Infrastructure validation scripts and observability collectors.",
      },
      {
        name: "REST API",
        score: 84,
        evidenceType: "GITHUB_REPO",
        sourceUrl: "https://github.com/zarin-tasnim-demo/cloud-deploy-kit",
        description: "OpenAPI specs, webhook signing, and resilient retries.",
      },
    ],
  },
];

const TEMPLATES: SeedTemplateInput[] = [
  {
    key: "quick_walkthrough",
    companyName: "TalentGraph Labs Ltd.",
    recruiterEmail: "recruiter@talentgraph.test",
    title: "Quick Feedback Walkthrough Assessment",
    description:
      "Always-open 5-minute assessment built for real user testing and feedback across mobile and web. Covers approachable software engineering fundamentals with generous timers.",
    questions: [
      makeMcq(
        "Which HTTP status code best indicates that a client request succeeded and created a new resource on the server?",
        75,
        [
          { id: "opt_a", text: "200 OK" },
          { id: "opt_b", text: "201 Created", isCorrect: true },
          { id: "opt_c", text: "204 No Content" },
          { id: "opt_d", text: "304 Not Modified" },
        ],
      ),
      makeMcq(
        "When storing user passwords in a backend database, what is the recommended security practice?",
        75,
        [
          { id: "opt_a", text: "Encrypt them using reversible Base64 encoding" },
          { id: "opt_b", text: "Store them in plaintext inside a private table" },
          { id: "opt_c", text: "Hash them with a slow adaptive algorithm like bcrypt or Argon2", isCorrect: true },
          { id: "opt_d", text: "Hash them once with MD5 without a salt" },
        ],
      ),
      makeMcq(
        "In Git, which command creates a new branch and immediately switches to it?",
        75,
        [
          { id: "opt_a", text: "git switch -c feature/feedback", isCorrect: true },
          { id: "opt_b", text: "git branch --move feature/feedback" },
          { id: "opt_c", text: "git merge feature/feedback" },
          { id: "opt_d", text: "git init feature/feedback" },
        ],
      ),
      makeMcq(
        "Why do engineers add an index to a frequently filtered database column (such as user email)?",
        75,
        [
          { id: "opt_a", text: "To reduce the total disk space used by the table" },
          { id: "opt_b", text: "To speed up read lookups without scanning every row", isCorrect: true },
          { id: "opt_c", text: "To automatically back up the column to cloud storage" },
          { id: "opt_d", text: "To bypass transaction isolation rules" },
        ],
      ),
    ],
  },
  {
    key: "fullstack_ts",
    companyName: "TalentGraph Labs Ltd.",
    recruiterEmail: "recruiter@talentgraph.test",
    title: "Full-Stack TypeScript & API Engineering Assessment",
    description:
      "Always-open 12-minute assessment covering TypeScript type safety, PostgreSQL transactions, REST API reliability, and Node.js backend design.",
    questions: [
      makeMcq(
        "What is the main advantage of TypeScript's `unknown` type over `any` for external API payloads?",
        120,
        [
          { id: "opt_a", text: "`unknown` executes faster in V8 at runtime" },
          { id: "opt_b", text: "`unknown` forces type narrowing before property access", isCorrect: true },
          { id: "opt_c", text: "`unknown` automatically validates JSON against Zod schemas" },
          { id: "opt_d", text: "`unknown` disables null checks for nested objects" },
        ],
      ),
      makeMcq(
        "Which database mechanism best prevents two concurrent requests from both creating a duplicate assessment attempt for the same application?",
        120,
        [
          { id: "opt_a", text: "A frontend button disabled state only" },
          { id: "opt_b", text: "A 100ms setTimeout delay before inserting" },
          { id: "opt_c", text: "A UNIQUE constraint on `applicationId` combined with row locking", isCorrect: true },
          { id: "opt_d", text: "Logging the attempt ID in Redis without checking errors" },
        ],
      ),
      makeMcq(
        "When designing an idempotent POST endpoint for payment or submission retries, what should the server do when it receives the same idempotency key twice?",
        120,
        [
          { id: "opt_a", text: "Create a second record and merge them asynchronously" },
          { id: "opt_b", text: "Return the original result without applying the side effect again", isCorrect: true },
          { id: "opt_c", text: "Drop the TCP connection silently" },
          { id: "opt_d", text: "Return HTTP 500 Internal Server Error" },
        ],
      ),
      makeMcq(
        "In Node.js/Express, why is `async` error handling centralized in global error-handling middleware?",
        120,
        [
          { id: "opt_a", text: "To ensure consistent HTTP status codes and avoid leaking stack traces", isCorrect: true },
          { id: "opt_b", text: "To bypass JSON parsing on POST requests" },
          { id: "opt_c", text: "To run database migrations automatically on every error" },
          { id: "opt_d", text: "To convert all 4xx errors into 200 OK responses" },
        ],
      ),
      makeMcq(
        "What does Prisma's `select` option help prevent when returning user records from an API?",
        120,
        [
          { id: "opt_a", text: "CSS layout shifts on the client" },
          { id: "opt_b", text: "Accidentally exposing sensitive columns like password hashes or tokens", isCorrect: true },
          { id: "opt_c", text: "Foreign key constraint errors on inserts" },
          { id: "opt_d", text: "CORS preflight failures in browsers" },
        ],
      ),
      makeMcq(
        "In a REST API serving a large applicant table, which combination best protects database latency?",
        120,
        [
          { id: "opt_a", text: "Return all rows and paginate in the browser" },
          { id: "opt_b", text: "Server-side pagination with bounded `limit` and indexed sorting", isCorrect: true },
          { id: "opt_c", text: "Run one SQL query per row inside a JavaScript loop" },
          { id: "opt_d", text: "Disable connection pooling for every request" },
        ],
      ),
    ],
  },
  {
    key: "frontend_react",
    companyName: "Apex Systems Bangladesh",
    recruiterEmail: "recruiter.apex@talentgraph.test",
    title: "Frontend React & Next.js Architecture Assessment",
    description:
      "Always-open 10-minute assessment focused on React rendering, Next.js App Router patterns, accessibility, and responsive layout stability.",
    questions: [
      makeMcq(
        "In React, why should you avoid using array index as a `key` for a list that users can reorder or filter?",
        120,
        [
          { id: "opt_a", text: "Array indexes are invalid syntax in JSX" },
          { id: "opt_b", text: "It can mismatch component state and DOM elements across renders", isCorrect: true },
          { id: "opt_c", text: "It prevents Tailwind classes from applying" },
          { id: "opt_d", text: "It causes TypeScript strict mode to fail compilation" },
        ],
      ),
      makeMcq(
        "In the Next.js App Router, when must a component include the `\"use client\"` directive at the top of the file?",
        120,
        [
          { id: "opt_a", text: "Whenever it renders standard HTML tags like `<section>`" },
          { id: "opt_b", text: "Whenever it uses browser-only hooks like `useState`, `useEffect`, or event handlers", isCorrect: true },
          { id: "opt_c", text: "Whenever it fetches data on the server" },
          { id: "opt_d", text: "Whenever it imports a TypeScript interface" },
        ],
      ),
      makeMcq(
        "Which CSS approach cleanly prevents page-level horizontal overflow while still letting wide data tables scroll horizontally?",
        120,
        [
          { id: "opt_a", text: "Set `overflow-x: clip` on the page wrapper and `overflow-x: auto` around the table", isCorrect: true },
          { id: "opt_b", text: "Set `position: fixed` on every table cell" },
          { id: "opt_c", text: "Use `display: none` on screens under 1024px" },
          { id: "opt_d", text: "Set `width: 1440px` on the `<body>` tag" },
        ],
      ),
      makeMcq(
        "What is the primary accessibility benefit of pairing `<label htmlFor=\"email\">` with `<input id=\"email\">`?",
        120,
        [
          { id: "opt_a", text: "It encrypts the email input before submission" },
          { id: "opt_b", text: "It links the field for screen readers and expands the click/tap target", isCorrect: true },
          { id: "opt_c", text: "It prevents duplicate email addresses in Postgres" },
          { id: "opt_d", text: "It removes the need for server-side validation" },
        ],
      ),
      makeMcq(
        "Which Core Web Vital measures unexpected visual movement of page elements while loading?",
        120,
        [
          { id: "opt_a", text: "TTFB (Time to First Byte)" },
          { id: "opt_b", text: "LCP (Largest Contentful Paint)" },
          { id: "opt_c", text: "CLS (Cumulative Layout Shift)", isCorrect: true },
          { id: "opt_d", text: "INP (Interaction to Next Paint)" },
        ],
      ),
    ],
  },
  {
    key: "mobile_flutter",
    companyName: "Apex Systems Bangladesh",
    recruiterEmail: "recruiter.apex@talentgraph.test",
    title: "Mobile Flutter & Systems Foundations Assessment",
    description:
      "Always-open 10-minute assessment covering Flutter widget lifecycle, Riverpod state management, network resilience, and mobile permissions.",
    questions: [
      makeMcq(
        "In Flutter, which method is called exactly once when a `StatefulWidget`'s `State` object is first inserted into the tree?",
        120,
        [
          { id: "opt_a", text: "`build()`" },
          { id: "opt_b", text: "`initState()`", isCorrect: true },
          { id: "opt_c", text: "`didUpdateWidget()`" },
          { id: "opt_d", text: "`setState()`" },
        ],
      ),
      makeMcq(
        "Why should you check `if (!mounted) return;` after an `await` inside a Flutter `State` method before calling `setState` or using `Navigator`?",
        120,
        [
          { id: "opt_a", text: "To reduce APK binary size" },
          { id: "opt_b", text: "Because the widget may have been disposed while the async operation ran", isCorrect: true },
          { id: "opt_c", text: "To force dark mode repainting" },
          { id: "opt_d", text: "To flush the Dio HTTP cache" },
        ],
      ),
      makeMcq(
        "In Riverpod, what is the practical difference between `ref.watch` and `ref.read`?",
        120,
        [
          { id: "opt_a", text: "`ref.watch` rebuilds on provider changes; `ref.read` reads once for callbacks/actions", isCorrect: true },
          { id: "opt_b", text: "`ref.read` is only for iOS builds" },
          { id: "opt_c", text: "`ref.watch` bypasses error handling" },
          { id: "opt_d", text: "They behave identically in all widgets" },
        ],
      ),
      makeMcq(
        "When storing JWT access and refresh tokens on a mobile device, where should they be persisted?",
        120,
        [
          { id: "opt_a", text: "Hardcoded in `app_config.dart`" },
          { id: "opt_b", text: "Platform-encrypted secure storage (Keychain / EncryptedSharedPreferences)", isCorrect: true },
          { id: "opt_c", text: "A public text file in the Downloads folder" },
          { id: "opt_d", text: "As query parameters in crash logs" },
        ],
      ),
      makeMcq(
        "When a mobile assessment fails to submit due to a temporary network timeout, what is the safest UX behavior?",
        120,
        [
          { id: "opt_a", text: "Show a fake success receipt and close the screen" },
          { id: "opt_b", text: "Silently discard all saved answers" },
          { id: "opt_c", text: "Show a clear error message and let the user retry submission", isCorrect: true },
          { id: "opt_d", text: "Force-quit the application immediately" },
        ],
      ),
    ],
  },
];

const JOBS: SeedJobInput[] = [
  {
    key: "quick_walkthrough_job",
    companyName: "TalentGraph Labs Ltd.",
    recruiterEmail: "recruiter@talentgraph.test",
    title: "[User Testing] Quick Walkthrough — Software Engineer",
    description:
      "Dedicated sandbox role for real user testing and feedback. Apply in one click and open the TalentGraph Mobile App to complete the 5-minute always-open walkthrough assessment (open through 2030).",
    status: "ACTIVE",
    assessmentKey: "quick_walkthrough",
    workArrangement: "REMOTE",
    location: "Remote (Global / Bangladesh)",
    jobType: "FULL_TIME",
    experienceLevel: "MID",
    responsibilities: [
      "Test the end-to-end application flow on web and mobile.",
      "Complete the 4-question always-open walkthrough assessment inside the mobile app.",
      "Report any UX, timer, camera/audio permission, or navigation feedback.",
    ],
    eligibilityNotes: "Open to all testers. Assessment window stays open through Dec 31, 2030.",
    requirements: [
      { skillName: "TypeScript", weight: 30, minThreshold: 50, isPreferred: false },
      { skillName: "Node.js", weight: 25, minThreshold: 50, isPreferred: false },
      { skillName: "PostgreSQL", weight: 25, minThreshold: 50, isPreferred: false },
      { skillName: "REST API", weight: 20, minThreshold: 40, isPreferred: true },
    ],
  },
  {
    key: "fullstack_ts_job",
    companyName: "TalentGraph Labs Ltd.",
    recruiterEmail: "recruiter@talentgraph.test",
    title: "Full-Stack TypeScript Engineer",
    description:
      "Build evidence-grounded hiring workflows across Next.js, Express, PostgreSQL, and Prisma. Includes an always-open 12-minute technical assessment.",
    status: "ACTIVE",
    assessmentKey: "fullstack_ts",
    workArrangement: "HYBRID",
    location: "Dhaka, Bangladesh",
    jobType: "FULL_TIME",
    experienceLevel: "MID",
    responsibilities: [
      "Design and ship end-to-end TypeScript features spanning API and UI.",
      "Model safe relational transactions and idempotent workflows in PostgreSQL.",
      "Collaborate on automated contract and integration tests.",
    ],
    eligibilityNotes: "2+ years of experience with TypeScript and relational databases preferred.",
    requirements: [
      { skillName: "TypeScript", weight: 30, minThreshold: 70, isPreferred: false },
      { skillName: "Node.js", weight: 25, minThreshold: 65, isPreferred: false },
      { skillName: "PostgreSQL", weight: 25, minThreshold: 65, isPreferred: false },
      { skillName: "React", weight: 20, minThreshold: 60, isPreferred: true },
    ],
  },
  {
    key: "frontend_react_job",
    companyName: "Apex Systems Bangladesh",
    recruiterEmail: "recruiter.apex@talentgraph.test",
    title: "Frontend Engineer (React & Next.js)",
    description:
      "Craft accessible, responsive dark/light product interfaces with React 19, Next.js App Router, and Tailwind CSS. Includes an always-open 10-minute assessment.",
    status: "ACTIVE",
    assessmentKey: "frontend_react",
    workArrangement: "REMOTE",
    location: "Remote (Bangladesh)",
    jobType: "FULL_TIME",
    experienceLevel: "MID",
    responsibilities: [
      "Build mobile-first dashboards and data-dense tables with clean responsive UX.",
      "Optimize Core Web Vitals, accessibility, and keyboard navigation.",
      "Partner with backend engineers on typed API integrations.",
    ],
    eligibilityNotes: "Portfolio or GitHub evidence of React/Next.js projects encouraged.",
    requirements: [
      { skillName: "React", weight: 35, minThreshold: 70, isPreferred: false },
      { skillName: "Next.js", weight: 30, minThreshold: 65, isPreferred: false },
      { skillName: "TypeScript", weight: 20, minThreshold: 60, isPreferred: false },
      { skillName: "Tailwind CSS", weight: 15, minThreshold: 50, isPreferred: true },
    ],
  },
  {
    key: "mobile_flutter_job",
    companyName: "Apex Systems Bangladesh",
    recruiterEmail: "recruiter.apex@talentgraph.test",
    title: "Mobile Engineer (Flutter)",
    description:
      "Own our Android and iOS candidate assessment app built with Flutter, Riverpod, and Dio. Includes an always-open 10-minute mobile foundations assessment.",
    status: "ACTIVE",
    assessmentKey: "mobile_flutter",
    workArrangement: "HYBRID",
    location: "Dhaka, Bangladesh",
    jobType: "FULL_TIME",
    experienceLevel: "ENTRY",
    responsibilities: [
      "Develop resilient mobile flows including offline retry and permission checks.",
      "Maintain clean Riverpod state management and widget test coverage.",
      "Polish dark/light contrast and mobile ergonomics across screen sizes.",
    ],
    eligibilityNotes: "Open to early-career engineers with shipped Flutter apps or repos.",
    requirements: [
      { skillName: "Flutter", weight: 40, minThreshold: 65, isPreferred: false },
      { skillName: "REST API", weight: 30, minThreshold: 60, isPreferred: false },
      { skillName: "TypeScript", weight: 15, minThreshold: 40, isPreferred: true },
      { skillName: "Docker", weight: 15, minThreshold: 40, isPreferred: true },
    ],
  },
  {
    key: "backend_devops_job",
    companyName: "TalentGraph Labs Ltd.",
    recruiterEmail: "recruiter@talentgraph.test",
    title: "Senior Backend & DevOps Engineer",
    description:
      "Scale background sync pipelines, container infrastructure, and observability services. Apply-only role (no assessment attached) for testing direct applications and template attachment.",
    status: "ACTIVE",
    assessmentKey: null,
    workArrangement: "REMOTE",
    location: "Remote",
    jobType: "FULL_TIME",
    experienceLevel: "SENIOR",
    responsibilities: [
      "Architect reliable distributed workers and Postgres-backed queues.",
      "Harden Docker container builds and CI/CD deployment workflows.",
      "Drive API latency and reliability improvements across production services.",
    ],
    eligibilityNotes: "No assessment required to apply. SkillGraph evidence is prioritized.",
    requirements: [
      { skillName: "Node.js", weight: 30, minThreshold: 75, isPreferred: false },
      { skillName: "PostgreSQL", weight: 30, minThreshold: 75, isPreferred: false },
      { skillName: "Docker", weight: 25, minThreshold: 70, isPreferred: false },
      { skillName: "Python", weight: 15, minThreshold: 55, isPreferred: true },
    ],
  },
  {
    key: "swe_intern_job",
    companyName: "Apex Systems Bangladesh",
    recruiterEmail: "recruiter.apex@talentgraph.test",
    title: "Software Engineering Intern (Full-Stack)",
    description:
      "Mentored engineering internship shipping real product features across web APIs and UI. Apply-only role with no assessment attached.",
    status: "ACTIVE",
    assessmentKey: null,
    workArrangement: "ONSITE",
    location: "Dhaka, Bangladesh",
    jobType: "INTERNSHIP",
    experienceLevel: "ENTRY",
    responsibilities: [
      "Pair with senior engineers on scoped bug fixes and UI enhancements.",
      "Write unit tests and participate in structured code reviews.",
      "Learn production deployment and observability fundamentals.",
    ],
    eligibilityNotes: "Final-year students and recent graduates welcome.",
    requirements: [
      { skillName: "TypeScript", weight: 30, minThreshold: 40, isPreferred: false },
      { skillName: "React", weight: 30, minThreshold: 40, isPreferred: false },
      { skillName: "Node.js", weight: 20, minThreshold: 35, isPreferred: true },
      { skillName: "PostgreSQL", weight: 20, minThreshold: 35, isPreferred: true },
    ],
  },
];

const APPLICATIONS: SeedApplicationInput[] = [
  // Primary QA Candidate: Sadia Noor — covers Ready to Start (x2), Decision Pending, Result Published, + 2 unapplied jobs
  {
    candidateEmail: "tester.candidate@talentgraph.test",
    jobKey: "quick_walkthrough_job",
    status: "ASSESSMENT_PENDING",
    matchExplanation:
      "Strong verified match across TypeScript, Node.js, PostgreSQL, and REST API. Ready to start the 5-minute walkthrough assessment.",
  },
  {
    candidateEmail: "tester.candidate@talentgraph.test",
    jobKey: "mobile_flutter_job",
    status: "ASSESSMENT_PENDING",
    matchExplanation:
      "High verified Flutter and REST API score from GitHub evidence. Ready to start the 10-minute mobile foundations assessment.",
  },
  {
    candidateEmail: "tester.candidate@talentgraph.test",
    jobKey: "frontend_react_job",
    status: "UNDER_REVIEW",
    matchExplanation:
      "Verified React, Next.js, TypeScript, and Tailwind CSS evidence exceeds role thresholds. Assessment submitted and awaiting recruiter review.",
    attempt: {
      status: "COMPLETED",
      correctCount: 4,
      isScorePublished: false,
      reviewVerdict: "PENDING",
      startedMinutesAgo: 180,
      durationMinutes: 7,
    },
  },
  {
    candidateEmail: "tester.candidate@talentgraph.test",
    jobKey: "fullstack_ts_job",
    status: "SHORTLISTED",
    matchExplanation:
      "Verified full-stack skill profile and strong published assessment result (50/60). Shortlisted for next round.",
    attempt: {
      status: "REVIEWED",
      correctCount: 5,
      isScorePublished: true,
      reviewVerdict: "NO_VIOLATION",
      reviewerEmail: "recruiter@talentgraph.test",
      reviewReason:
        "Session reviewed cleanly with consistent timing and no integrity concerns. Score published.",
      startedMinutesAgo: 1440,
      durationMinutes: 9,
      addAssessmentEvidenceSkillName: "TypeScript",
    },
  },
  // Mehedi Hasan — flagged COMPLETED attempt for recruiter integrity review QA
  {
    candidateEmail: "tester.dev2@talentgraph.test",
    jobKey: "fullstack_ts_job",
    status: "UNDER_REVIEW",
    matchExplanation:
      "Top verified backend and PostgreSQL evidence. Assessment completed with one automated app-switch flag awaiting manual review.",
    attempt: {
      status: "COMPLETED",
      correctCount: 4,
      isScorePublished: false,
      reviewVerdict: "PENDING",
      startedMinutesAgo: 240,
      durationMinutes: 8,
      integrityFlag: {
        type: "TAB_OR_APP_SWITCH",
        description:
          "Candidate switched away from the active mobile assessment window.",
      },
    },
  },
  {
    candidateEmail: "tester.dev2@talentgraph.test",
    jobKey: "backend_devops_job",
    status: "APPLIED",
    matchExplanation:
      "Exceptional verified PostgreSQL, Node.js, and Docker scores exceeding all senior role thresholds.",
  },
  // Ayesha Rahman — alternate pre-seeded candidate
  {
    candidateEmail: "candidate.cred@talentgraph.test",
    jobKey: "quick_walkthrough_job",
    status: "ASSESSMENT_PENDING",
    matchExplanation:
      "Verified TypeScript, Node.js, and PostgreSQL profile. Walkthrough assessment ready to start.",
  },
  {
    candidateEmail: "candidate.cred@talentgraph.test",
    jobKey: "fullstack_ts_job",
    status: "UNDER_REVIEW",
    matchExplanation:
      "Strong full-stack match across required skills. Assessment submitted and pending recruiter decision.",
    attempt: {
      status: "COMPLETED",
      correctCount: 5,
      isScorePublished: false,
      reviewVerdict: "PENDING",
      startedMinutesAgo: 360,
      durationMinutes: 10,
    },
  },
  // Nusrat Jahan — published top frontend score
  {
    candidateEmail: "tester.dev3@talentgraph.test",
    jobKey: "frontend_react_job",
    status: "SHORTLISTED",
    matchExplanation:
      "Outstanding verified React, Next.js, and Tailwind CSS portfolio paired with a perfect 50/50 assessment score.",
    attempt: {
      status: "REVIEWED",
      correctCount: 5,
      isScorePublished: true,
      reviewVerdict: "NO_VIOLATION",
      reviewerEmail: "recruiter.apex@talentgraph.test",
      reviewReason: "Clean attempt with strong answers across all frontend prompts.",
      startedMinutesAgo: 2880,
      durationMinutes: 8,
    },
  },
  // Imran Kabir — completed mobile attempt awaiting Apex recruiter review
  {
    candidateEmail: "tester.dev4@talentgraph.test",
    jobKey: "mobile_flutter_job",
    status: "UNDER_REVIEW",
    matchExplanation:
      "Strong verified Flutter evidence. Completed the mobile foundations assessment and queued for review.",
    attempt: {
      status: "COMPLETED",
      correctCount: 4,
      isScorePublished: false,
      reviewVerdict: "PENDING",
      startedMinutesAgo: 120,
      durationMinutes: 7,
    },
  },
  // Zarin Tasnim — non-assessment pipeline states
  {
    candidateEmail: "tester.dev5@talentgraph.test",
    jobKey: "backend_devops_job",
    status: "INTERVIEW",
    matchExplanation:
      "Strong verified Docker, Node.js, PostgreSQL, and Python profile. Moved directly to technical interview.",
  },
  {
    candidateEmail: "tester.dev5@talentgraph.test",
    jobKey: "swe_intern_job",
    status: "APPLIED",
    matchExplanation:
      "Solid verified TypeScript, React, and Node.js foundation matching internship expectations.",
  },
];

// ─── Main Runner ──────────────────────────────────────────────────────────────

const main = async () => {
  try {
    await prisma.$connect();
    await seedSuperAdmin();

    const hashedPassword = await bcrypt.hash(
      TEST_PASSWORD,
      config.bcrypt_salt_rounds,
    );

    // 1. Seed verified companies
    const companyByName = new Map<string, { id: string; name: string }>();
    for (const companyData of COMPANIES) {
      const company = await findOrCreateCompany(companyData);
      companyByName.set(company.name, { id: company.id, name: company.name });
    }

    // 2. Seed recruiters
    const recruiterByEmail = new Map<
      string,
      { userId: string; recruiterProfileId: string; companyId: string; name: string }
    >();
    for (const rec of RECRUITERS) {
      const company = companyByName.get(rec.companyName);
      if (!company) throw new Error(`Missing seeded company: ${rec.companyName}`);

      const user = await ensureCredentialUser({
        email: rec.email,
        name: rec.name,
        role: "RECRUITER",
        hashedPassword,
      });

      const profile = await prisma.recruiterProfile.upsert({
        where: { userId: user.id },
        update: {
          name: rec.name,
          companyId: company.id,
        },
        create: {
          userId: user.id,
          name: rec.name,
          companyId: company.id,
        },
      });

      recruiterByEmail.set(rec.email, {
        userId: user.id,
        recruiterProfileId: profile.id,
        companyId: company.id,
        name: rec.name,
      });
    }

    // 3. Load skill taxonomy into lookup map
    const allSkills = await prisma.skill.findMany();
    const skillByName = new Map(allSkills.map((s) => [s.name, s]));

    // 4. Seed 6 verified candidates, GitHubRepos, CandidateSkills, and Evidence
    const candidateByEmail = new Map<
      string,
      {
        userId: string;
        candidateId: string;
        name: string;
        skills: Array<{
          skillId: string;
          overallScore: number;
          evidence: Array<{ type: EvidenceType }>;
        }>;
      }
    >();

    for (const cand of CANDIDATES) {
      const user = await ensureCredentialUser({
        email: cand.email,
        name: cand.name,
        role: "CANDIDATE",
        hashedPassword,
      });

      const profile = await prisma.candidateProfile.upsert({
        where: { userId: user.id },
        update: {
          name: cand.name,
          headline: cand.headline,
          links: cand.links,
          education: cand.education,
          githubSyncCount: Math.max(1, cand.repos.length),
        },
        create: {
          userId: user.id,
          name: cand.name,
          headline: cand.headline,
          links: cand.links,
          education: cand.education,
          githubSyncCount: Math.max(1, cand.repos.length),
        },
      });

      for (const repo of cand.repos) {
        await prisma.gitHubRepo.upsert({
          where: {
            candidateId_repoUrl: {
              candidateId: profile.id,
              repoUrl: repo.repoUrl,
            },
          },
          update: {
            repoName: repo.repoName,
            isSelected: true,
            languages: repo.languages,
            dependencies: repo.dependencies,
            stargazers: repo.stargazers,
            lastCommitAt: new Date(),
          },
          create: {
            candidateId: profile.id,
            repoName: repo.repoName,
            repoUrl: repo.repoUrl,
            isSelected: true,
            lastSyncCommitSha: "seed0001abcd",
            languages: repo.languages,
            dependencies: repo.dependencies,
            stargazers: repo.stargazers,
            lastCommitAt: new Date(),
          },
        });
      }

      const seededSkillInputs: Array<{
        skillId: string;
        overallScore: number;
        evidence: Array<{ type: EvidenceType }>;
      }> = [];

      for (const s of cand.skills) {
        const skill = skillByName.get(s.name);
        if (!skill) throw new Error(`Missing skill in taxonomy: ${s.name}`);

        const candidateSkill = await prisma.candidateSkill.upsert({
          where: {
            candidateId_skillId: {
              candidateId: profile.id,
              skillId: skill.id,
            },
          },
          update: {
            overallScore: s.score,
          },
          create: {
            candidateId: profile.id,
            skillId: skill.id,
            overallScore: s.score,
          },
        });

        await ensureEvidence({
          candidateSkillId: candidateSkill.id,
          type: s.evidenceType,
          sourceUrl: s.sourceUrl,
          description: s.description,
          extractedScore: s.score,
          metadata: {
            seededForUserTesting: true,
            skill: s.name,
          },
        });

        const evidenceRows = await prisma.evidence.findMany({
          where: { candidateSkillId: candidateSkill.id },
          select: { type: true },
        });

        seededSkillInputs.push({
          skillId: skill.id,
          overallScore: candidateSkill.overallScore,
          evidence: evidenceRows,
        });
      }

      candidateByEmail.set(cand.email, {
        userId: user.id,
        candidateId: profile.id,
        name: cand.name,
        skills: seededSkillInputs,
      });
    }

    // 5. Seed 4 always-open assessment templates (do NOT delete/recreate questions if they already exist)
    const templateByKey = new Map<
      string,
      {
        id: string;
        title: string;
        description: string;
        overallDurationSecs: number;
        startsAt: Date | null;
        endsAt: Date | null;
        questions: Array<{
          id: string;
          text: string;
          options: Prisma.JsonValue;
          correctAnswer: string;
          points: number;
          timeLimitSecs: number;
        }>;
      }
    >();

    for (const tpl of TEMPLATES) {
      const company = companyByName.get(tpl.companyName);
      const recruiter = recruiterByEmail.get(tpl.recruiterEmail);
      if (!company || !recruiter) {
        throw new Error(`Missing company/recruiter for template: ${tpl.title}`);
      }

      const existing = await prisma.assessmentTemplate.findFirst({
        where: { companyId: company.id, title: tpl.title },
        include: { questions: true },
      });

      if (existing) {
        let questions = existing.questions;
        if (questions.length === 0) {
          for (const q of tpl.questions) {
            const best = q.options.reduce((a, b) => (b.marks > a.marks ? b : a));
            const createdQ = await prisma.question.create({
              data: {
                templateId: existing.id,
                text: q.text,
                type: "MULTIPLE_CHOICE",
                options: q.options as unknown as Prisma.InputJsonValue,
                correctAnswer: best.marks > 0 ? best.id : "",
                points: Math.max(0, best.marks),
                timeLimitSecs: q.timeLimitSecs,
              },
            });
            questions = [...questions, createdQ];
          }
        }

        const durationSecs = computeOverallDurationSecs(questions);
        const updated = await prisma.assessmentTemplate.update({
          where: { id: existing.id },
          data: {
            description: tpl.description,
            startsAt: ALWAYS_OPEN_STARTS_AT,
            endsAt: ALWAYS_OPEN_ENDS_AT,
            overallDurationSecs: durationSecs,
          },
          include: { questions: true },
        });
        templateByKey.set(tpl.key, updated);
      } else {
        const durationSecs = computeOverallDurationSecs(tpl.questions);
        const created = await prisma.assessmentTemplate.create({
          data: {
            companyId: company.id,
            createdById: recruiter.recruiterProfileId,
            title: tpl.title,
            description: tpl.description,
            overallDurationSecs: durationSecs,
            startsAt: ALWAYS_OPEN_STARTS_AT,
            endsAt: ALWAYS_OPEN_ENDS_AT,
            questions: {
              create: tpl.questions.map((q) => {
                const best = q.options.reduce((a, b) => (b.marks > a.marks ? b : a));
                return {
                  text: q.text,
                  type: "MULTIPLE_CHOICE",
                  options: q.options as unknown as Prisma.InputJsonValue,
                  correctAnswer: best.marks > 0 ? best.id : "",
                  points: Math.max(0, best.marks),
                  timeLimitSecs: q.timeLimitSecs,
                };
              }),
            },
          },
          include: { questions: true },
        });
        templateByKey.set(tpl.key, created);
      }
    }

    // 6. Seed 6 ACTIVE jobs with weighted JobSkillRequirements
    const jobByKey = new Map<
      string,
      {
        id: string;
        title: string;
        assessmentKey: string | null;
        requirements: Array<{
          skillId: string;
          weight: number;
          minThreshold: number;
          isPreferred: boolean;
          skill: { id: string; name: string; category: string };
        }>;
      }
    >();

    for (const jobData of JOBS) {
      const company = companyByName.get(jobData.companyName);
      const recruiter = recruiterByEmail.get(jobData.recruiterEmail);
      if (!company || !recruiter) {
        throw new Error(`Missing company/recruiter for job: ${jobData.title}`);
      }

      const assessmentId = jobData.assessmentKey
        ? (templateByKey.get(jobData.assessmentKey)?.id ?? null)
        : null;

      const existingJob = await prisma.job.findFirst({
        where: { companyId: company.id, title: jobData.title },
      });

      const job = existingJob
        ? await prisma.job.update({
            where: { id: existingJob.id },
            data: {
              recruiterId: recruiter.recruiterProfileId,
              description: jobData.description,
              status: jobData.status,
              assessmentId,
              workArrangement: jobData.workArrangement,
              location: jobData.location,
              jobType: jobData.jobType,
              experienceLevel: jobData.experienceLevel,
              responsibilities: jobData.responsibilities,
              eligibilityNotes: jobData.eligibilityNotes,
              closesAt: JOB_CLOSES_AT,
            },
          })
        : await prisma.job.create({
            data: {
              companyId: company.id,
              recruiterId: recruiter.recruiterProfileId,
              title: jobData.title,
              description: jobData.description,
              status: jobData.status,
              assessmentId,
              workArrangement: jobData.workArrangement,
              location: jobData.location,
              jobType: jobData.jobType,
              experienceLevel: jobData.experienceLevel,
              responsibilities: jobData.responsibilities,
              eligibilityNotes: jobData.eligibilityNotes,
              closesAt: JOB_CLOSES_AT,
            },
          });

      const requirements: Array<{
        skillId: string;
        weight: number;
        minThreshold: number;
        isPreferred: boolean;
        skill: { id: string; name: string; category: string };
      }> = [];

      for (const req of jobData.requirements) {
        const skill = skillByName.get(req.skillName);
        if (!skill) throw new Error(`Missing skill for job requirement: ${req.skillName}`);

        await prisma.jobSkillRequirement.upsert({
          where: {
            jobId_skillId: {
              jobId: job.id,
              skillId: skill.id,
            },
          },
          update: {
            weight: req.weight,
            minThreshold: req.minThreshold,
            isPreferred: req.isPreferred,
          },
          create: {
            jobId: job.id,
            skillId: skill.id,
            weight: req.weight,
            minThreshold: req.minThreshold,
            isPreferred: req.isPreferred,
          },
        });

        requirements.push({
          skillId: skill.id,
          weight: req.weight,
          minThreshold: req.minThreshold,
          isPreferred: req.isPreferred,
          skill: {
            id: skill.id,
            name: skill.name,
            category: skill.category,
          },
        });
      }

      jobByKey.set(jobData.key, {
        id: job.id,
        title: job.title,
        assessmentKey: jobData.assessmentKey,
        requirements,
      });
    }

    // 7. Seed Applications & designated pre-seeded AssessmentAttempts safely
    // (Never overwrite an application that already has an attempt.)
    let createdApplications = 0;
    let createdAttempts = 0;

    for (const appInput of APPLICATIONS) {
      const candidate = candidateByEmail.get(appInput.candidateEmail);
      const job = jobByKey.get(appInput.jobKey);
      if (!candidate || !job) {
        throw new Error(
          `Missing candidate/job for application: ${appInput.candidateEmail} -> ${appInput.jobKey}`,
        );
      }

      const existingApp = await prisma.application.findUnique({
        where: {
          jobId_candidateId: {
            jobId: job.id,
            candidateId: candidate.candidateId,
          },
        },
        include: {
          assessmentAttempt: { select: { id: true } },
        },
      });

      const match = computeDeterministicMatch(job.requirements, candidate.skills);

      let applicationId: string;
      if (existingApp) {
        applicationId = existingApp.id;
        // Pitfall guard: if a real tester already took the attempt, leave status & attempt untouched.
        if (existingApp.assessmentAttempt) {
          continue;
        }
      } else {
        const createdApp = await prisma.application.create({
          data: {
            jobId: job.id,
            candidateId: candidate.candidateId,
            status: appInput.status,
            matchScore: match.matchScore,
            perSkillBreakdown: match.perSkillBreakdown as unknown as Prisma.InputJsonValue,
            matchExplanation: appInput.matchExplanation,
          },
        });
        applicationId = createdApp.id;
        createdApplications += 1;
      }

      if (!appInput.attempt || !job.assessmentKey) continue;

      const template = templateByKey.get(job.assessmentKey);
      if (!template || template.questions.length === 0) continue;

      const existingAttempt = await prisma.assessmentAttempt.findUnique({
        where: { applicationId },
        select: { id: true },
      });
      if (existingAttempt) continue;

      const snapshotQuestions: ISnapshotQuestion[] = template.questions.map((q) => {
        const options = parseMcqOptions(q.options);
        const optionMaxMarks =
          options.length > 0 ? Math.max(0, ...options.map((o) => o.marks)) : 0;
        const maxMarks = optionMaxMarks > 0 ? optionMaxMarks : Math.max(0, q.points);
        return {
          id: q.id,
          text: q.text,
          timeLimitSecs: q.timeLimitSecs,
          maxMarks,
          options,
        };
      });

      const maxPossibleScore = snapshotQuestions.reduce((sum, q) => sum + q.maxMarks, 0);
      const configSnapshot: IAttemptConfigSnapshot = {
        templateId: template.id,
        title: template.title,
        description: template.description,
        overallDurationSecs: template.overallDurationSecs,
        startsAt: ALWAYS_OPEN_STARTS_AT.toISOString(),
        endsAt: ALWAYS_OPEN_ENDS_AT.toISOString(),
        maxPossibleScore,
        questions: snapshotQuestions,
      };

      const startedAt = new Date(Date.now() - appInput.attempt.startedMinutesAgo * 60_000);
      const completedAt = new Date(
        startedAt.getTime() + appInput.attempt.durationMinutes * 60_000,
      );
      const reviewerId = appInput.attempt.reviewerEmail
        ? (recruiterByEmail.get(appInput.attempt.reviewerEmail)?.recruiterProfileId ?? null)
        : null;

      let totalScore = 0;
      const answerRows = snapshotQuestions.map((q, idx) => {
        const shouldAnswerCorrectly = idx < appInput.attempt!.correctCount;
        const winningOpt =
          q.options.find((o) => o.marks > 0) ?? q.options[0];
        const wrongOpt =
          q.options.find((o) => o.marks <= 0) ?? q.options[0];
        const chosen = shouldAnswerCorrectly ? winningOpt : wrongOpt;
        const score = chosen ? chosen.marks : 0;
        totalScore += score;

        return {
          questionId: q.id,
          providedAnswer: chosen?.id ?? "",
          isCorrect: score > 0,
          score,
          timeTakenSecs: Math.min(
            Math.max(25, Math.floor((appInput.attempt!.durationMinutes * 60) / snapshotQuestions.length) * (idx + 1)),
            template.overallDurationSecs,
          ),
        };
      });

      const createdAttempt = await prisma.assessmentAttempt.create({
        data: {
          applicationId,
          status: appInput.attempt.status,
          totalScore,
          isScorePublished: appInput.attempt.isScorePublished,
          scorePublishedAt: appInput.attempt.isScorePublished ? completedAt : null,
          configSnapshot: configSnapshot as unknown as Prisma.InputJsonValue,
          reviewVerdict: appInput.attempt.reviewVerdict,
          reviewerId,
          reviewReason: appInput.attempt.reviewReason ?? null,
          reviewedAt:
            appInput.attempt.reviewVerdict !== "PENDING" ? completedAt : null,
          startedAt,
          completedAt,
          answers: {
            create: answerRows,
          },
        },
      });
      createdAttempts += 1;

      if (appInput.attempt.integrityFlag) {
        const existingFlag = await prisma.integrityFlag.findFirst({
          where: {
            attemptId: createdAttempt.id,
            type: appInput.attempt.integrityFlag.type,
          },
          select: { id: true },
        });
        if (!existingFlag) {
          await prisma.integrityFlag.create({
            data: {
              attemptId: createdAttempt.id,
              type: appInput.attempt.integrityFlag.type,
              description: appInput.attempt.integrityFlag.description,
              timestamp: new Date(startedAt.getTime() + 120_000),
            },
          });
        }
      }

      if (appInput.attempt.addAssessmentEvidenceSkillName) {
        const targetSkill = skillByName.get(appInput.attempt.addAssessmentEvidenceSkillName);
        if (targetSkill) {
          const cs = await prisma.candidateSkill.findUnique({
            where: {
              candidateId_skillId: {
                candidateId: candidate.candidateId,
                skillId: targetSkill.id,
              },
            },
            select: { id: true },
          });
          if (cs) {
            const pct = maxPossibleScore > 0 ? Math.round((totalScore / maxPossibleScore) * 100) : 0;
            await ensureEvidence({
              candidateSkillId: cs.id,
              type: "ASSESSMENT_RESULT",
              sourceUrl: `talentgraph://assessment-attempt/${createdAttempt.id}`,
              description: `Scored ${totalScore}/${maxPossibleScore} on ${template.title}.`,
              extractedScore: pct,
              metadata: {
                attemptId: createdAttempt.id,
                templateId: template.id,
                seededForUserTesting: true,
              },
            });
          }
        }
      }
    }

    // 8. Seed realistic Notifications
    const sadia = candidateByEmail.get("tester.candidate@talentgraph.test");
    const farhana = recruiterByEmail.get("recruiter@talentgraph.test");
    const tariq = recruiterByEmail.get("recruiter.apex@talentgraph.test");

    if (sadia) {
      await ensureNotification({
        userId: sadia.userId,
        category: "ASSESSMENT",
        title: "Walkthrough Assessment Ready to Start",
        message:
          "Your 5-minute Quick Feedback Walkthrough Assessment is open on the TalentGraph Mobile App through Dec 31, 2030.",
        targetUrl: "/candidate/assessments",
      });
      await ensureNotification({
        userId: sadia.userId,
        category: "ASSESSMENT",
        title: "Assessment Score Published: Full-Stack TypeScript Engineer",
        message:
          "TalentGraph Labs Ltd. published your assessment score (50/60) and shortlisted your application.",
        targetUrl: "/candidate/applications",
      });
      await ensureNotification({
        userId: sadia.userId,
        category: "APPLICATION_STATUS",
        title: "Application Update: Frontend Engineer (React & Next.js)",
        message:
          "Your submission to Apex Systems Bangladesh is now UNDER_REVIEW.",
        targetUrl: "/candidate/applications",
        isRead: true,
      });
    }

    if (farhana) {
      await ensureNotification({
        userId: farhana.userId,
        category: "ASSESSMENT",
        title: "Flagged Attempt Awaiting Review",
        message:
          "Mehedi Hasan completed Full-Stack TypeScript & API Engineering Assessment with 1 integrity flag.",
        targetUrl: "/recruiter/assessments",
      });
      await ensureNotification({
        userId: farhana.userId,
        category: "APPLICATION",
        title: "New Application: [User Testing] Quick Walkthrough",
        message:
          "Sadia Noor applied to [User Testing] Quick Walkthrough — Software Engineer.",
        targetUrl: "/recruiter/jobs",
      });
    }

    if (tariq) {
      await ensureNotification({
        userId: tariq.userId,
        category: "ASSESSMENT",
        title: "Assessment Submissions Ready for Review",
        message:
          "Sadia Noor (Frontend) and Imran Kabir (Mobile) have completed assessments awaiting your verdict.",
        targetUrl: "/recruiter/assessments",
      });
    }

    console.log("\n=== User Testing Seed Completed ===");
    console.log(`Password for all seeded credential accounts: ${TEST_PASSWORD}`);
    console.log(
      `Always-open assessment window: ${ALWAYS_OPEN_STARTS_AT.toISOString()} -> ${ALWAYS_OPEN_ENDS_AT.toISOString()}`,
    );
    console.log(`Companies ensured: ${companyByName.size}`);
    console.log(`Recruiters ensured: ${recruiterByEmail.size}`);
    console.log(`Verified candidates ensured: ${candidateByEmail.size}`);
    console.log(`Always-open templates ensured: ${templateByKey.size}`);
    console.log(`Active jobs ensured: ${jobByKey.size}`);
    console.log(`New applications created this run: ${createdApplications}`);
    console.log(`New pre-seeded attempts created this run: ${createdAttempts}`);

    console.log("\nSeeded Accounts:");
    console.log("  Primary QA Candidate : tester.candidate@talentgraph.test");
    console.log("  Alternate Candidate  : candidate.cred@talentgraph.test");
    console.log("  Flagged Candidate    : tester.dev2@talentgraph.test");
    console.log("  Recruiter (TG Labs)  : recruiter@talentgraph.test");
    console.log("  Recruiter (Apex BD)  : recruiter.apex@talentgraph.test");
    console.log(`  System Admin         : ${config.system_admin_email}`);

    console.log("\nAlways-Open Assessments:");
    for (const tpl of TEMPLATES) {
      const saved = templateByKey.get(tpl.key);
      if (saved) {
        console.log(
          `  - ${saved.title}: ${saved.questions.length} MCQs, ${Math.round(saved.overallDurationSecs / 60)} min (${saved.overallDurationSecs}s)`,
        );
      }
    }
    console.log("");
  } finally {
    await prisma.$disconnect();
  }
};

main().catch((err) => {
  console.error("User testing seed failed:", err);
  process.exit(1);
});
