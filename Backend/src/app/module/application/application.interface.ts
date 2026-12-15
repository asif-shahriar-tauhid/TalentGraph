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
