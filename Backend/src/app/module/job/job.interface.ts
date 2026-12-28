import type {
  ExperienceLevel,
  JobStatus,
  JobType,
  WorkArrangement,
} from "../../../generated/prisma/client";

export interface IJobSkillRequirementInput {
  skillId: string;
  weight: number;
  minThreshold: number;
  isPreferred?: boolean;
}

export interface ICreateJobPayload {
  title: string;
  description: string;
  assessmentId?: string | null;
  status?: Extract<JobStatus, "DRAFT" | "ACTIVE">;
  requirements?: IJobSkillRequirementInput[];
  workArrangement?: WorkArrangement | null;
  location?: string | null;
  jobType?: JobType | null;
  experienceLevel?: ExperienceLevel | null;
  responsibilities?: string[];
  eligibilityNotes?: string | null;
  closesAt?: string | Date | null;
}

export interface IUpdateJobPayload {
  title?: string;
  description?: string;
  assessmentId?: string | null;
  status?: Extract<JobStatus, "DRAFT" | "ACTIVE" | "CLOSED" | "ARCHIVED">;
  workArrangement?: WorkArrangement | null;
  location?: string | null;
  jobType?: JobType | null;
  experienceLevel?: ExperienceLevel | null;
  responsibilities?: string[];
  eligibilityNotes?: string | null;
  closesAt?: string | Date | null;
}

export interface IUpdateJobAssessmentPayload {
  assessmentId: string | null;
}

export interface IJobAssessmentSummary {
  id: string;
  title: string;
  description: string;
  overallDurationSecs: number;
  startsAt: Date | null;
  endsAt: Date | null;
  questionCount: number;
  _count: {
    questions: number;
  };
}

export interface IUpdateJobAssessmentResult {
  jobId: string;
  assessmentId: string | null;
  assessment: IJobAssessmentSummary | null;
  promotedApplicantCount: number;
  revertedApplicantCount: number;
  notifiedApplicantCount: number;
}

export interface ISetJobRequirementsPayload {
  requirements: IJobSkillRequirementInput[];
}

export interface IParseJDPayload {
  title?: string;
  description: string;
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

export interface IPublicJobFilter {
  searchTerm?: string;
  category?: string;
  skills?: string;
  companyId?: string;
  workArrangement?: string;
  jobType?: string;
  experienceLevel?: string;
  sortBy?: PublicJobSortBy | string;
  timeRange?: PublicJobTimeRange | string;
  page?: string | number;
  limit?: string | number;
  sortOrder?: "asc" | "desc";
}

export interface IRecruiterJobFilter {
  status?: JobStatus;
  searchTerm?: string;
  page?: string | number;
  limit?: string | number;
}

export interface ICanonicalSkill {
  id: string;
  name: string;
  aliases: string[];
  category: string;
}

export interface IParsedJDRequirement {
  skillId: string;
  skillName: string;
  category: string;
  matchedTerm: string;
  suggestedWeight: number;
  suggestedMinThreshold: number;
  isPreferred: boolean;
}

export interface IParsedJDResult {
  source: "gemini" | "taxonomy";
  experienceLevel: string;
  experienceLevelEnum: ExperienceLevel;
  suggestedRequirements: IParsedJDRequirement[];
}
