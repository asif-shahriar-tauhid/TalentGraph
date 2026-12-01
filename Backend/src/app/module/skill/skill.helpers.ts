import type { EvidenceType } from "../../../generated/prisma/client";
import type { IEvidenceBreakdown, ISkillPercentileResult } from "./skill.interface";

export const MIN_COHORT_REQUIRED = 10;

export const buildEvidenceBreakdown = (
  evidenceList: Array<{ type: EvidenceType }>,
): IEvidenceBreakdown => {
  const breakdown: IEvidenceBreakdown = {
    total: evidenceList.length,
    CV_PARSED: 0,
    GITHUB_REPO: 0,
    ASSESSMENT_RESULT: 0,
  };

  for (const item of evidenceList) {
    if (item.type === "CV_PARSED") breakdown.CV_PARSED += 1;
    else if (item.type === "GITHUB_REPO") breakdown.GITHUB_REPO += 1;
    else if (item.type === "ASSESSMENT_RESULT") breakdown.ASSESSMENT_RESULT += 1;
  }

  return breakdown;
};

/**
 * Computes an anonymized skill percentile for a candidate against verified cohort scores.
 * Enforces Business Rule #5 & MobileApp's SkillPercentileModel: when eligibleCohortSize < 10,
 * percentile is withheld (`null`, `isAvailable: false`) to avoid leaking small-cohort standings.
 */
export const computeAnonymizedPercentile = (
  skillId: string,
  skillName: string,
  candidateScore: number,
  cohortScores: number[],
  minCohortRequired = MIN_COHORT_REQUIRED,
): ISkillPercentileResult => {
  const eligibleCohortSize = cohortScores.length;

  if (eligibleCohortSize < minCohortRequired) {
    return {
      skillId,
      skillName,
      percentile: null,
      isAvailable: false,
      eligibleCohortSize,
      minCohortRequired,
    };
  }

  const belowOrEqual = cohortScores.filter((score) => score <= candidateScore).length;
  const percentile = Math.round((belowOrEqual / eligibleCohortSize) * 100);

  return {
    skillId,
    skillName,
    percentile,
    isAvailable: true,
    eligibleCohortSize,
    minCohortRequired,
  };
};

export const buildGapRecommendation = (
  skillName: string,
  candidateScore: number,
  minThreshold: number,
  evidenceCount: number,
  isPreferred: boolean,
): string => {
  if (evidenceCount === 0) {
    return `No verified evidence found for ${skillName}. Upload an updated CV or sync a public GitHub repository demonstrating ${skillName} usage.`;
  }

  if (candidateScore < minThreshold) {
    const gap = Math.ceil(minThreshold - candidateScore);
    const label = isPreferred ? "preferred" : "required";
    return `Current ${skillName} score (${candidateScore.toFixed(0)}) is ${gap} points below the ${label} threshold (${minThreshold.toFixed(0)}). Add deeper project commits or complete a skill assessment to raise your verified score.`;
  }

  return `You meet the verified threshold for ${skillName} (${candidateScore.toFixed(0)} / ${minThreshold.toFixed(0)}).`;
};
