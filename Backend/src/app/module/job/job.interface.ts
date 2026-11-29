import type { JobStatus } from "../../../generated/prisma/client";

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
}

export interface IUpdateJobPayload {
  title?: string;
  description?: string;
  assessmentId?: string | null;
  status?: Extract<JobStatus, "DRAFT" | "ACTIVE" | "CLOSED" | "ARCHIVED">;
}

export interface ISetJobRequirementsPayload {
  requirements: IJobSkillRequirementInput[];
}

export interface IParseJDPayload {
  title?: string;
  description: string;
}

export interface IPublicJobFilter {
  searchTerm?: string;
  category?: string;
  skills?: string;
  companyId?: string;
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
  suggestedRequirements: IParsedJDRequirement[];
}
