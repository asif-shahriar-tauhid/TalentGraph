import type { ApplicationStatus, EvidenceType } from "../../../generated/prisma/client";

export interface ICreateApplicationPayload {
  jobId: string;
}

export type TRecruiterPipelineStatus = Extract<
  ApplicationStatus,
  "UNDER_REVIEW" | "SHORTLISTED" | "INTERVIEW" | "REJECTED"
>;

export interface IUpdateApplicationStatusPayload {
  status: TRecruiterPipelineStatus;
}

export interface ICandidateApplicationFilter {
  status?: ApplicationStatus;
  page?: string | number;
  limit?: string | number;
}

export interface IApplicantFilter {
  status?: ApplicationStatus;
  searchTerm?: string;
  sortBy?: string;
  page?: string | number;
  limit?: string | number;
}

export interface ISkillBreakdownItem {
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
}

export interface IDeterministicMatchResult {
  matchScore: number;
  perSkillBreakdown: ISkillBreakdownItem[];
}

export interface IPoolRelativeSkillBreakdownItem extends ISkillBreakdownItem {
  rawScore: number;
  poolMax: number;
  denominator: number;
  verifiedPoolCount: number;
  weightedContribution: number;
}

export interface IPoolRelativeApplicantResult {
  applicationId: string;
  candidateId: string;
  createdAt: Date | string;
  weightedScore: number;
  perSkillBreakdown: IPoolRelativeSkillBreakdownItem[];
}

export interface ICompareCandidatesPayload {
  candidateAId: string;
  candidateBId: string;
}

export interface IComparisonSkillItem {
  skillId: string;
  skillName: string;
  candidateAScore: number;
  candidateBScore: number;
  winnerCandidateId: string | null;
  reasoning: string;
}

export interface IComparisonPermalinkRef {
  candidateId: string;
  repoName: string;
  filePath: string;
  permalink: string;
  label: string;
}

export interface ICandidateComparisonVerdict {
  winnerCandidateId: string | null;
  isTie: boolean;
  summary: string;
  skillComparisons: IComparisonSkillItem[];
  strengthsA: string[];
  strengthsB: string[];
  risksOrGapsA: string[];
  risksOrGapsB: string[];
  verifiedPermalinks: IComparisonPermalinkRef[];
}

export interface IComparisonCandidateSummary {
  candidateId: string;
  applicationId: string;
  name: string;
  headline: string;
  imageUrl: string | null;
  status: ApplicationStatus;
  liveWeightedScore: number;
  perSkillBreakdown: IPoolRelativeSkillBreakdownItem[];
}

export interface ICandidateComparisonResponse {
  jobId: string;
  jobTitle: string;
  candidateA: IComparisonCandidateSummary;
  candidateB: IComparisonCandidateSummary;
  verdict: ICandidateComparisonVerdict;
  cached: boolean;
  provider: string;
  modelUsed: string;
  rubricVersion: string;
}

export interface IRecruiterThroughputSeries {
  labels: string[];
  approved: number[];
  flagged: number[];
  approvedTotal: number;
  flaggedTotal: number;
}

export interface IRecruiterDashboardEvent {
  id: string;
  kind: "APPLICATION" | "PIPELINE" | "ASSESSMENT" | "INTEGRITY";
  tone: "warning" | "success" | "neutral";
  title: string;
  detail: string;
  timestamp: string;
  href: string;
}

export interface IRecruiterDashboardResponse {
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
  throughput: Record<"7D" | "30D" | "90D", IRecruiterThroughputSeries>;
  recentEvents: IRecruiterDashboardEvent[];
}
