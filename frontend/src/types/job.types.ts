import type { CompanyVerificationStatus } from "./auth.types";
import type { CanonicalSkill } from "./skill.types";

export type WorkArrangement = "REMOTE" | "HYBRID" | "ONSITE";
export type JobType = "FULL_TIME" | "CONTRACT" | "PART_TIME" | "INTERNSHIP";
export type ExperienceLevel = "ENTRY" | "MID" | "SENIOR" | "STAFF";
export type JobStatus =
  | "DRAFT"
  | "PENDING_VERIFICATION"
  | "ACTIVE"
  | "CLOSED"
  | "ARCHIVED";

export interface JobSkillRequirementInput {
  skillId: string;
  weight: number;
  minThreshold: number;
  isPreferred?: boolean;
}

export interface JobRequirementItem {
  id: string;
  jobId: string;
  skillId: string;
  weight: number;
  minThreshold: number;
  isPreferred: boolean;
  skill: CanonicalSkill;
}

export interface JobCompanySummary {
  id: string;
  name: string;
  description: string;
  website: string;
  logoUrl: string;
  verificationStatus: CompanyVerificationStatus;
}

export interface JobAssessmentSummary {
  id: string;
  title: string;
  description: string;
  overallDurationSecs: number;
  startsAt?: string | null;
  endsAt?: string | null;
  questionCount?: number;
  _count?: {
    questions: number;
  };
}

export interface JobItem {
  id: string;
  companyId: string;
  recruiterId: string;
  title: string;
  description: string;
  status: JobStatus;
  assessmentId: string | null;
  assessmentAttemptCount?: number;
  workArrangement: WorkArrangement | null;
  location: string | null;
  jobType: JobType | null;
  experienceLevel: ExperienceLevel | null;
  responsibilities: string[];
  eligibilityNotes: string | null;
  closesAt: string | null;
  createdAt: string;
  updatedAt: string;
  company: JobCompanySummary;
  assessment: JobAssessmentSummary | null;
  requirements: JobRequirementItem[];
  _count: {
    applications: number;
    requirements: number;
  };
}

export interface CreateJobPayload {
  title: string;
  description: string;
  assessmentId?: string | null;
  status?: "DRAFT" | "ACTIVE";
  requirements?: JobSkillRequirementInput[];
  workArrangement?: WorkArrangement | null;
  location?: string | null;
  jobType?: JobType | null;
  experienceLevel?: ExperienceLevel | null;
  responsibilities?: string[];
  eligibilityNotes?: string | null;
  closesAt?: string | null;
}

export interface UpdateJobPayload {
  title?: string;
  description?: string;
  assessmentId?: string | null;
  status?: "DRAFT" | "ACTIVE" | "CLOSED" | "ARCHIVED";
  workArrangement?: WorkArrangement | null;
  location?: string | null;
  jobType?: JobType | null;
  experienceLevel?: ExperienceLevel | null;
  responsibilities?: string[];
  eligibilityNotes?: string | null;
  closesAt?: string | null;
}

export interface UpdateJobAssessmentPayload {
  assessmentId: string | null;
}

export interface UpdateJobAssessmentResponse {
  jobId: string;
  assessmentId: string | null;
  assessment: JobAssessmentSummary | null;
  promotedApplicantCount: number;
  revertedApplicantCount: number;
  notifiedApplicantCount: number;
}

export interface SetJobRequirementsPayload {
  requirements: JobSkillRequirementInput[];
}

export interface ParseJDPayload {
  title?: string;
  description: string;
}

export interface ParsedJDRequirement {
  skillId: string;
  skillName: string;
  category: string;
  matchedTerm: string;
  suggestedWeight: number;
  suggestedMinThreshold: number;
  isPreferred: boolean;
}

export interface ParsedJDResult {
  source: "gemini" | "taxonomy";
  experienceLevel: string;
  experienceLevelEnum: ExperienceLevel;
  suggestedRequirements: ParsedJDRequirement[];
}

export type PublicJobSortBy = "newest" | "most_applied" | "least_applied" | "best";

export type PublicJobTimeRange =
  | "1h"
  | "6h"
  | "12h"
  | "24h"
  | "week"
  | "month"
  | "year"
  | "all";

export interface PublicJobFilter {
  searchTerm?: string;
  category?: string;
  skills?: string;
  companyId?: string;
  workArrangement?: string;
  jobType?: string;
  experienceLevel?: string;
  sortBy?: PublicJobSortBy;
  timeRange?: PublicJobTimeRange;
  page?: number;
  limit?: number;
  sortOrder?: "asc" | "desc";
}

export interface RecruiterJobFilter {
  status?: JobStatus;
  searchTerm?: string;
  page?: number;
  limit?: number;
}

export interface DeleteJobResponse {
  id: string;
  status?: JobStatus;
  deleted: boolean;
  archived: boolean;
}
