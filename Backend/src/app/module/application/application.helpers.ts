import type { EvidenceType } from "../../../generated/prisma/client";
import type {
  IDeterministicMatchResult,
  ISkillBreakdownItem,
} from "./application.interface";

export const REQUIRED_BELOW_THRESHOLD_MULTIPLIER = 0.5;

export interface IMatchRequirementInput {
  skillId: string;
  weight: number;
  minThreshold: number;
  isPreferred: boolean;
  skill: {
    id: string;
    name: string;
    category: string;
  };
}

export interface IMatchCandidateSkillInput {
  skillId: string;
  overallScore: number;
  evidence: Array<{ type: EvidenceType }>;
}

const round2 = (value: number): number => Number(value.toFixed(2));
const clampScore = (value: number): number => Math.min(100, Math.max(0, value));

/**
 * Deterministic, evidence-grounded match scoring (0-100):
 *  - Business Rule #1: skills with 0 Evidence rows contribute 0 and are marked UNVERIFIED.
 *  - Normalizes job skill weights to sum to 100.
 *  - Required (!isPreferred) skills meeting minThreshold, and all preferred skills, receive
 *    full proportional credit `(score / 100) * normalizedWeight`.
 *  - Required skills below minThreshold receive 0.5x penalized proportional credit.
 */
export const computeDeterministicMatch = (
  requirements: IMatchRequirementInput[],
  candidateSkills: IMatchCandidateSkillInput[],
): IDeterministicMatchResult => {
  if (requirements.length === 0) {
    return { matchScore: 0, perSkillBreakdown: [] };
  }

  const totalWeight = requirements.reduce(
    (sum, req) => sum + (req.weight > 0 ? req.weight : 1),
    0,
  );
  const candidateBySkill = new Map(
    candidateSkills.map((cs) => [cs.skillId, cs]),
  );

  let rawScoreTotal = 0;
  const perSkillBreakdown: ISkillBreakdownItem[] = requirements.map((req) => {
    const rawWeight = req.weight > 0 ? req.weight : 1;
    const normalizedWeight = (rawWeight / totalWeight) * 100;
    const cs = candidateBySkill.get(req.skillId);
    const evidence = cs?.evidence ?? [];
    const evidenceCount = evidence.length;
    const evidenceTypes = [...new Set(evidence.map((e) => e.type))];

    const effectiveScore =
      evidenceCount > 0 ? clampScore(cs!.overallScore) : 0;
    const metThreshold =
      evidenceCount > 0 && effectiveScore >= req.minThreshold;

    let status: ISkillBreakdownItem["status"];
    let contribution = 0;

    if (evidenceCount === 0) {
      status = "UNVERIFIED";
      contribution = 0;
    } else if (req.isPreferred || metThreshold) {
      status = "VERIFIED";
      contribution = (effectiveScore / 100) * normalizedWeight;
    } else {
      status = "BELOW_THRESHOLD";
      contribution =
        (effectiveScore / 100) *
        normalizedWeight *
        REQUIRED_BELOW_THRESHOLD_MULTIPLIER;
    }

    rawScoreTotal += contribution;

    return {
      skillId: req.skillId,
      skillName: req.skill.name,
      category: req.skill.category,
      weight: req.weight,
      normalizedWeight: round2(normalizedWeight),
      minThreshold: req.minThreshold,
      isPreferred: req.isPreferred,
      candidateScore: round2(effectiveScore),
      evidenceCount,
      evidenceTypes,
      metThreshold,
      contribution: round2(contribution),
      maxContribution: round2(normalizedWeight),
      status,
    };
  });

  return {
    matchScore: round2(Math.min(100, rawScoreTotal)),
    perSkillBreakdown,
  };
};
