import apiClient from "@/lib/apiClient";
import type {
  ApiResponse,
  CandidateSkillEvidenceResponse,
  CandidateSkillGraphResponse,
  CanonicalSkill,
  JobSkillGapResponse,
  SkillSearchFilter,
} from "@/types";
import { buildQueryParams } from "./queryUtils";

export const searchSkills = async (
  filters?: SkillSearchFilter,
): Promise<ApiResponse<CanonicalSkill[]>> => {
  return apiClient("/skills", {
    method: "GET",
    query: buildQueryParams(filters),
  });
};

export const getCandidateSkillGraph = async (): Promise<
  ApiResponse<CandidateSkillGraphResponse>
> => {
  return apiClient("/candidate/skillgraph", {
    method: "GET",
  });
};

export const getCandidateSkillEvidence = async (
  skillId: string,
): Promise<ApiResponse<CandidateSkillEvidenceResponse>> => {
  return apiClient(`/candidate/skillgraph/skills/${encodeURIComponent(skillId)}`, {
    method: "GET",
  });
};

export const getSkillGapsForJob = async (
  jobId: string,
): Promise<ApiResponse<JobSkillGapResponse>> => {
  return apiClient(`/candidate/skills/gaps/${encodeURIComponent(jobId)}`, {
    method: "GET",
  });
};
