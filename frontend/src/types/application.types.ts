import type {
  CandidateIntegrityHistory,
  CandidateIntegritySummary,
} from "./assessment.types";
import type { CompanyVerificationStatus } from "./auth.types";
import type { JobStatus, JobType, WorkArrangement } from "./job.types";
import type { EvidenceType, SkillPercentileResult } from "./skill.types";

export type ApplicationStatus =
  | "APPLIED"
  | "ASSESSMENT_PENDING"
  | "UNDER_REVIEW"
  | "SHORTLISTED"
  | "INTERVIEW"
  | "REJECTED";

export type RecruiterPipelineStatus =
  | "UNDER_REVIEW"
  | "SHORTLISTED"
  | "INTERVIEW"
  | "REJECTED";

export interface SkillBreakdownItem {
  skillId: string;
  skillName: string;
  category: string;
  weight: number;
  normalizedWeight: number;
  minThreshold: number;
  isPreferred: boolean;
  candidateScore: number;
  evidenceCount: number;
  evidenceTypes: EvidenceType[];
  metThreshold: boolean;
  contribution: number;
  maxContribution: number;
  status: "VERIFIED" | "BELOW_THRESHOLD" | "UNVERIFIED";
  rawScore?: number;
  poolMax?: number;
  denominator?: number;
  verifiedPoolCount?: number;
  weightedContribution?: number;
}

export interface PoolRelativeSkillBreakdownItem extends SkillBreakdownItem {
  rawScore: number;
  poolMax: number;
  denominator: number;
  verifiedPoolCount: number;
  weightedContribution: number;
}

export interface CandidateAssessmentAttemptSummary {
  id: string;
  status: "STARTED" | "COMPLETED" | "REVIEWED";
  totalScore: number | null;
  isScorePublished: boolean;
  scorePublishedAt?: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface CandidateApplicationItem {
  id: string;
  jobId: string;
  candidateId: string;
  status: ApplicationStatus;
  cvSnapshotUrl: string;
  matchScore: number;
  perSkillBreakdown: SkillBreakdownItem[];
  createdAt: string;
  updatedAt: string;
  job: {
    id: string;
    title: string;
    status: JobStatus;
    location: string | null;
    workArrangement: WorkArrangement | null;
    jobType: JobType | null;
    assessmentId: string | null;
    assessment: {
      id: string;
      title: string;
      description: string;
      overallDurationSecs: number;
      startsAt?: string | null;
      endsAt?: string | null;
      serverNow?: string;
      questionCount: number;
      maxPossibleScore: number;
    } | null;
    company: {
      id: string;
      name: string;
      logoUrl: string;
      verificationStatus: CompanyVerificationStatus;
    };
  };
  assessmentAttempts: CandidateAssessmentAttemptSummary[];
}

export interface CandidateApplicationDetail {
  id: string;
  jobId: string;
  candidateId: string;
  status: ApplicationStatus;
  cvSnapshotUrl: string;
  matchScore: number;
  perSkillBreakdown: SkillBreakdownItem[];
  createdAt: string;
  updatedAt: string;
  job: {
    id: string;
    title: string;
    description: string;
    status: JobStatus;
    location: string | null;
    workArrangement: WorkArrangement | null;
    jobType: JobType | null;
    assessmentId: string | null;
    company: {
      id: string;
      name: string;
      website: string;
      logoUrl: string;
      verificationStatus: CompanyVerificationStatus;
    };
    requirements: Array<{
      id: string;
      skillId: string;
      weight: number;
      minThreshold: number;
      isPreferred: boolean;
      skill: { id: string; name: string; category: string };
    }>;
  };
  assessmentAttempts: CandidateAssessmentAttemptSummary[];
  hasEnoughCohortData: boolean;
  percentiles: SkillPercentileResult[];
}

export interface ApplicationPercentilesResponse {
  applicationId: string;
  jobId: string;
  hasEnoughCohortData: boolean;
  percentiles: SkillPercentileResult[];
}

export interface RecruiterApplicantItem {
  rank: number;
  id: string;
  jobId: string;
  candidateId: string;
  status: ApplicationStatus;
  cvSnapshotUrl: string;
  matchScore: number;
  liveWeightedScore?: number;
  perSkillBreakdown: SkillBreakdownItem[];
  createdAt: string;
  updatedAt: string;
  candidate: {
    id: string;
    name: string;
    headline: string;
    links: Record<string, string>;
    user: {
      id: string;
      email: string;
      imageUrl: string;
      isAssessmentBanned: boolean;
    };
  };
  _count: {
    assessmentAttempts: number;
  };
  integritySummary?: CandidateIntegritySummary;
}

export interface RecruiterJobApplicantsResponse {
  job: {
    id: string;
    title: string;
    status: JobStatus;
    requirements: Array<{
      id: string;
      skillId: string;
      weight: number;
      minThreshold: number;
      isPreferred: boolean;
      skill: { id: string; name: string; category: string };
    }>;
  };
  applicants: RecruiterApplicantItem[];
}

export interface RecruiterApplicationDetail {
  id: string;
  jobId: string;
  candidateId: string;
  status: ApplicationStatus;
  cvSnapshotUrl: string;
  matchScore: number;
  perSkillBreakdown: SkillBreakdownItem[];
  createdAt: string;
  updatedAt: string;
  job: {
    id: string;
    title: string;
    status: JobStatus;
    companyId: string;
    requirements: Array<{
      id: string;
      skillId: string;
      weight: number;
      minThreshold: number;
      isPreferred: boolean;
      skill: { id: string; name: string; category: string };
    }>;
  };
  candidate: {
    id: string;
    userId: string;
    name: string;
    headline: string;
    education: unknown;
    links: Record<string, string>;
    cvUrl: string;
    user: {
      id: string;
      email: string;
      imageUrl: string;
      isAssessmentBanned: boolean;
    };
    skills: Array<{
      id: string;
      skillId: string;
      overallScore: number;
      skill: { id: string; name: string; category: string };
      evidence: Array<{
        id: string;
        type: EvidenceType;
        sourceUrl: string;
        description: string;
        extractedScore: number;
        metadata: unknown;
        createdAt: string;
      }>;
    }>;
    githubRepos: Array<{
      id: string;
      repoName: string;
      repoUrl: string;
      stargazers: number;
      languages: Record<string, unknown>;
      lastSyncCommitSha: string | null;
      lastCommitAt: string | null;
    }>;
  };
  assessmentAttempts: Array<{
    id: string;
    status: "STARTED" | "COMPLETED" | "REVIEWED";
    totalScore: number;
    reviewVerdict: "PENDING" | "NO_VIOLATION" | "CONFIRMED_VIOLATION";
    startedAt: string;
    completedAt: string | null;
  }>;
  integrityHistory?: CandidateIntegrityHistory;
}

export interface CandidateApplicationFilter {
  status?: ApplicationStatus;
  page?: number;
  limit?: number;
}

export interface RecruiterApplicantFilter {
  status?: ApplicationStatus;
  searchTerm?: string;
  sortBy?: string;
  page?: number;
  limit?: number;
}

export interface CompareCandidatesPayload {
  candidateAId: string;
  candidateBId: string;
}

export interface ComparisonSkillItem {
  skillId: string;
  skillName: string;
  candidateAScore: number;
  candidateBScore: number;
  winnerCandidateId: string | null;
  reasoning: string;
}

export interface ComparisonPermalinkRef {
  candidateId: string;
  repoName: string;
  filePath: string;
  permalink: string;
  label: string;
}

export interface CandidateComparisonVerdict {
  winnerCandidateId: string | null;
  isTie: boolean;
  summary: string;
  skillComparisons: ComparisonSkillItem[];
  strengthsA: string[];
  strengthsB: string[];
  risksOrGapsA: string[];
  risksOrGapsB: string[];
  verifiedPermalinks: ComparisonPermalinkRef[];
}

export interface ComparisonCandidateSummary {
  candidateId: string;
  applicationId: string;
  name: string;
  headline: string;
  imageUrl: string | null;
  status: ApplicationStatus;
  liveWeightedScore: number;
  perSkillBreakdown: PoolRelativeSkillBreakdownItem[];
}

export interface CandidateComparisonResponse {
  jobId: string;
  jobTitle: string;
  candidateA: ComparisonCandidateSummary;
  candidateB: ComparisonCandidateSummary;
  verdict: CandidateComparisonVerdict;
  cached: boolean;
  provider: string;
  modelUsed: string;
  rubricVersion: string;
}

export interface RecruiterThroughputSeries {
  labels: string[];
  approved: number[];
  flagged: number[];
  approvedTotal: number;
  flaggedTotal: number;
}

export interface RecruiterDashboardEvent {
  id: string;
  kind: "APPLICATION" | "PIPELINE" | "ASSESSMENT" | "INTEGRITY";
  tone: "warning" | "success" | "neutral";
  title: string;
  detail: string;
  timestamp: string;
  href: string;
}

export interface RecruiterDashboardSummaryResponse {
  summary: {
    activeJobs: number;
    totalJobs: number;
    totalApplicants: number;
    pendingReviews: number;
    shortlistedCount: number;
    inPipelineCount: number;
  };
  pipeline: {
    underReview: number;
    shortlisted: number;
    interview: number;
    rejected: number;
  };
  throughput: Record<"7D" | "30D" | "90D", RecruiterThroughputSeries>;
  recentEvents: RecruiterDashboardEvent[];
}
