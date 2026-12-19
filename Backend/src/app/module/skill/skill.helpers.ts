import type { EvidenceType } from "../../../generated/prisma/client";
import type { IEvidenceBreakdown, ISkillPercentileResult } from "./skill.interface";

export const MIN_COHORT_REQUIRED = 5;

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
 * - When `isVerified` is false (0 evidence), percentile is withheld (`null`,
 *   `isAvailable: false`, badge `"Unverified"`).
 * - When verified and eligibleCohortSize < MIN_COHORT_REQUIRED (5), percentile is withheld
 *   (`null`, `isAvailable: false`, badge `"Verified · Building peer pool"`) to avoid leaking
 *   small-cohort standings.
 * - When verified and eligibleCohortSize >= 5, computes strictly-lower peer percentile capped at 99.
 */
export const computeAnonymizedPercentile = (
  skillId: string,
  skillName: string,
  candidateScore: number,
  cohortScores: number[],
  minCohortRequired = MIN_COHORT_REQUIRED,
  isVerified = true,
): ISkillPercentileResult => {
  const eligibleCohortSize = cohortScores.length;

  if (!isVerified) {
    return {
      skillId,
      skillName,
      percentile: null,
      isAvailable: false,
      eligibleCohortSize,
      minCohortRequired,
      badge: "Unverified",
    };
  }

  if (eligibleCohortSize < minCohortRequired) {
    return {
      skillId,
      skillName,
      percentile: null,
      isAvailable: false,
      eligibleCohortSize,
      minCohortRequired,
      badge: "Verified · Building peer pool",
    };
  }

  const lowerCount = cohortScores.filter((s) => s < candidateScore).length;
  const percentile =
    eligibleCohortSize > 1
      ? Math.min(99, Math.floor((lowerCount / (eligibleCohortSize - 1)) * 100))
      : 0;

  return {
    skillId,
    skillName,
    percentile,
    isAvailable: true,
    eligibleCohortSize,
    minCohortRequired,
    badge: `Ahead of ${percentile}% of peers`,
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
