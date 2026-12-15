import { useQuery } from "@tanstack/react-query";
import {
  getCandidateSkillEvidence,
  getCandidateSkillGraph,
  getSkillGapsForJob,
  searchSkills,
} from "@/api/skill.api";
import type { SkillSearchFilter } from "@/types";

export const useSearchSkills = (
  filters?: SkillSearchFilter,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["skills", filters ?? {}],
    queryFn: () => searchSkills(filters),
    enabled,
    staleTime: 60_000,
  });
};

export const useCandidateSkillGraph = (enabled = true) => {
  return useQuery({
    queryKey: ["candidate-skillgraph"],
    queryFn: () => getCandidateSkillGraph(),
    enabled,
  });
};

export const useCandidateSkillEvidence = (
  skillId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["candidate-skill-evidence", skillId],
    queryFn: () => getCandidateSkillEvidence(skillId!),
    enabled: Boolean(skillId) && enabled,
  });
};

export const useSkillGapsForJob = (
  jobId?: string | null,
  enabled = true,
) => {
  return useQuery({
    queryKey: ["candidate-skill-gaps", jobId],
    queryFn: () => getSkillGapsForJob(jobId!),
    enabled: Boolean(jobId) && enabled,
    retry: false,
  });
};
