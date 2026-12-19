import { createHash } from "crypto";
import type { EvidenceType } from "../../../generated/prisma/client";
import type {
  ICandidateComparisonVerdict,
  IDeterministicMatchResult,
  IPoolRelativeApplicantResult,
  IPoolRelativeSkillBreakdownItem,
  IRecruiterThroughputSeries,
  ISkillBreakdownItem,
} from "./application.interface";

export const REQUIRED_BELOW_THRESHOLD_MULTIPLIER = 0.5;
export const POOL_RELATIVE_MIN_FLOOR = 60.0;
export const COMPARISON_RUBRIC_VERSION = "v2";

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
const clampScore = (value: number): number =>
  Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;

export interface IPoolRelativeRequirementInput {
  skillId: string;
  skillName?: string;
  category?: string;
  weight: number;
  minThreshold: number;
  isPreferred: boolean;
  skill?: {
    id?: string;
    name: string;
    category: string;
  };
}

export interface IPoolRelativeApplicantInput {
  applicationId: string;
  candidateId: string;
  createdAt: Date | string;
  skills: IMatchCandidateSkillInput[];
}

const createdAtMs = (value: Date | string): number =>
  value instanceof Date ? value.getTime() : new Date(value).getTime();

export interface ISkillContributionInput {
  normalizedWeight: number;
  minThreshold: number;
  isPreferred: boolean;
  rawScore: number;
  evidenceCount: number;
  denominator?: number;
}

export interface ISkillContributionResult {
  effectiveScore: number;
  metThreshold: boolean;
  status: ISkillBreakdownItem["status"];
  contribution: number;
}

/**
 * Single canonical skill scoring function shared across apply, notifications,
 * deterministic refresh, pool-relative ranking, and pairwise comparisons:
 *  - Business Rule #1: skills with 0 Evidence rows contribute 0 and are UNVERIFIED.
 *  - Required (!isPreferred) skills meeting minThreshold, and all preferred skills,
 *    receive full proportional credit `normalizedWeight * (effectiveScore / denominator)`.
 *  - Required skills below minThreshold receive 0.5x penalized proportional credit.
 */
export const scoreSkillRequirement = (
  input: ISkillContributionInput,
): ISkillContributionResult => {
  if (input.evidenceCount <= 0) {
    return {
      effectiveScore: 0,
      metThreshold: false,
      status: "UNVERIFIED",
      contribution: 0,
    };
  }

  const effectiveScore = clampScore(input.rawScore);
  const metThreshold = effectiveScore >= input.minThreshold;
  const safeDenominator =
    typeof input.denominator === "number" &&
    Number.isFinite(input.denominator) &&
    input.denominator > 0
      ? input.denominator
      : 100;
  const proportional =
    input.normalizedWeight * (effectiveScore / safeDenominator);

  if (input.isPreferred || metThreshold) {
    return {
      effectiveScore,
      metThreshold,
      status: "VERIFIED",
      contribution: proportional,
    };
  }

  return {
    effectiveScore,
    metThreshold: false,
    status: "BELOW_THRESHOLD",
    contribution: proportional * REQUIRED_BELOW_THRESHOLD_MULTIPLIER,
  };
};

/**
 * Deterministic, evidence-grounded match scoring (0-100) using denominator = 100.
 * Delegates per-skill evaluation to `scoreSkillRequirement`.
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

    const scored = scoreSkillRequirement({
      normalizedWeight,
      minThreshold: req.minThreshold,
      isPreferred: req.isPreferred,
      rawScore: cs?.overallScore ?? 0,
      evidenceCount,
      denominator: 100,
    });

    rawScoreTotal += scored.contribution;

    return {
      skillId: req.skillId,
      skillName: req.skill.name,
      category: req.skill.category,
      weight: req.weight,
      normalizedWeight: round2(normalizedWeight),
      minThreshold: req.minThreshold,
      isPreferred: req.isPreferred,
      candidateScore: round2(scored.effectiveScore),
      evidenceCount,
      evidenceTypes,
      metThreshold: scored.metThreshold,
      contribution: round2(scored.contribution),
      maxContribution: round2(normalizedWeight),
      status: scored.status,
    };
  });

  return {
    matchScore: round2(clampScore(rawScoreTotal)),
    perSkillBreakdown,
  };
};

/**
 * Computes live pool-relative weighted rankings across all applicants for a job.
 * Each skill's denominator is `max(poolMax, POOL_RELATIVE_MIN_FLOOR)` so weak or single-applicant
 * pools never yield inflated 100% scores, while delegating per-skill evaluation (including the
 * 0.5x required below-threshold penalty) to `scoreSkillRequirement`.
 */
export const computePoolRelativeRanking = (
  requirements: IPoolRelativeRequirementInput[],
  applicants: IPoolRelativeApplicantInput[],
  sortBy?: string,
): IPoolRelativeApplicantResult[] => {
  if (requirements.length === 0) {
    return applicants
      .map((app) => ({
        applicationId: app.applicationId,
        candidateId: app.candidateId,
        createdAt: app.createdAt,
        weightedScore: 0,
        perSkillBreakdown: [],
      }))
      .sort((a, b) => createdAtMs(a.createdAt) - createdAtMs(b.createdAt));
  }

  const totalWeight = requirements.reduce(
    (sum, req) => sum + (req.weight > 0 ? req.weight : 1),
    0,
  );

  const applicantSkillMaps = applicants.map((app) => ({
    app,
    skillMap: new Map(app.skills.map((cs) => [cs.skillId, cs])),
  }));

  const poolStatsBySkill = new Map<
    string,
    { poolMax: number; denominator: number; verifiedPoolCount: number }
  >();

  for (const req of requirements) {
    let poolMax = 0;
    let verifiedPoolCount = 0;

    for (const { skillMap } of applicantSkillMaps) {
      const cs = skillMap.get(req.skillId);
      if (cs && cs.evidence.length > 0) {
        verifiedPoolCount += 1;
        const clamped = clampScore(cs.overallScore);
        if (clamped > poolMax) {
          poolMax = clamped;
        }
      }
    }

    poolStatsBySkill.set(req.skillId, {
      poolMax: round2(poolMax),
      denominator: round2(Math.max(poolMax, POOL_RELATIVE_MIN_FLOOR)),
      verifiedPoolCount,
    });
  }

  const results: IPoolRelativeApplicantResult[] = applicantSkillMaps.map(
    ({ app, skillMap }) => {
      let rawWeightedTotal = 0;
      const perSkillBreakdown: IPoolRelativeSkillBreakdownItem[] =
        requirements.map((req) => {
          const rawWeight = req.weight > 0 ? req.weight : 1;
          const normalizedWeight = (rawWeight / totalWeight) * 100;
          const cs = skillMap.get(req.skillId);
          const evidence = cs?.evidence ?? [];
          const evidenceCount = evidence.length;
          const evidenceTypes = [...new Set(evidence.map((e) => e.type))];
          const stats = poolStatsBySkill.get(req.skillId)!;

          const scored = scoreSkillRequirement({
            normalizedWeight,
            minThreshold: req.minThreshold,
            isPreferred: req.isPreferred,
            rawScore: cs?.overallScore ?? 0,
            evidenceCount,
            denominator: stats.denominator,
          });

          rawWeightedTotal += scored.contribution;
          const weightedContribution = round2(scored.contribution);

          return {
            skillId: req.skillId,
            skillName: req.skillName ?? req.skill?.name ?? "",
            category: req.category ?? req.skill?.category ?? "",
            weight: req.weight,
            normalizedWeight: round2(normalizedWeight),
            minThreshold: req.minThreshold,
            isPreferred: req.isPreferred,
            rawScore: round2(scored.effectiveScore),
            candidateScore: round2(scored.effectiveScore),
            evidenceCount,
            evidenceTypes,
            metThreshold: scored.metThreshold,
            poolMax: stats.poolMax,
            denominator: stats.denominator,
            verifiedPoolCount: stats.verifiedPoolCount,
            weightedContribution,
            contribution: weightedContribution,
            maxContribution: round2(normalizedWeight),
            status: scored.status,
          };
        });

      const weightedScore = round2(clampScore(rawWeightedTotal));

      return {
        applicationId: app.applicationId,
        candidateId: app.candidateId,
        createdAt: app.createdAt,
        weightedScore,
        perSkillBreakdown,
      };
    },
  );

  const trimmedSortBy = typeof sortBy === "string" ? sortBy.trim() : "";
  const sortBySkillId =
    trimmedSortBy &&
    trimmedSortBy !== "overall" &&
    requirements.some((req) => req.skillId === trimmedSortBy)
      ? trimmedSortBy
      : null;

  results.sort((a, b) => {
    if (sortBySkillId) {
      const aSkill =
        a.perSkillBreakdown.find((s) => s.skillId === sortBySkillId)?.rawScore ??
        0;
      const bSkill =
        b.perSkillBreakdown.find((s) => s.skillId === sortBySkillId)?.rawScore ??
        0;
      if (bSkill !== aSkill) {
        return bSkill - aSkill;
      }
    }

    if (b.weightedScore !== a.weightedScore) {
      return b.weightedScore - a.weightedScore;
    }

    return createdAtMs(a.createdAt) - createdAtMs(b.createdAt);
  });

  return results;
};

export interface IComparisonRequirementHashInput {
  skillId: string;
  weight: number;
  minThreshold: number;
  isPreferred: boolean;
}

export interface IBuildComparisonCacheContextInput {
  jobId: string;
  candidateAId: string;
  candidateBId: string;
  syncVersionA: string;
  syncVersionB: string;
  requirements: IComparisonRequirementHashInput[];
  rubricVersion?: string;
}

export interface IComparisonCacheContext {
  jobId: string;
  swapped: boolean;
  canonicalCandidateAId: string;
  canonicalCandidateBId: string;
  canonicalSyncVersionA: string;
  canonicalSyncVersionB: string;
  jobWeightsHash: string;
  rubricVersion: string;
}

export interface ICandidateSyncRepoInput {
  repoName: string;
  lastSyncCommitSha: string | null;
  lastSyncedAt?: Date | string | null;
}

export interface ICandidateSyncSkillInput {
  skillId: string;
  overallScore: number;
  lastSyncedAt?: Date | string | null;
}

const compareCodeUnits = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

const normalizeIsoTimestamp = (
  value: Date | string | null | undefined,
): string => {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    return value;
  }
  return "";
};

/**
 * Builds deterministic canonical cache keys for pairwise candidate comparisons so
 * comparing (A, B) and (B, A) resolve to the same cache row.
 */
export const buildComparisonCacheContext = (
  params: IBuildComparisonCacheContextInput,
): IComparisonCacheContext => {
  const swapped = params.candidateAId > params.candidateBId;
  const canonicalCandidateAId = swapped ? params.candidateBId : params.candidateAId;
  const canonicalCandidateBId = swapped ? params.candidateAId : params.candidateBId;
  const canonicalSyncVersionA = swapped ? params.syncVersionB : params.syncVersionA;
  const canonicalSyncVersionB = swapped ? params.syncVersionA : params.syncVersionB;

  const normalizedRequirements = [...params.requirements]
    .sort((a, b) => compareCodeUnits(a.skillId, b.skillId))
    .map((req) => ({
      skillId: req.skillId,
      weight: Number(req.weight),
      minThreshold: Number(req.minThreshold),
      isPreferred: Boolean(req.isPreferred),
    }));

  const jobWeightsHash = createHash("sha256")
    .update(JSON.stringify(normalizedRequirements))
    .digest("hex");

  return {
    jobId: params.jobId,
    swapped,
    canonicalCandidateAId,
    canonicalCandidateBId,
    canonicalSyncVersionA,
    canonicalSyncVersionB,
    jobWeightsHash,
    rubricVersion: params.rubricVersion ?? COMPARISON_RUBRIC_VERSION,
  };
};

/**
 * Computes a deterministic SHA-256 fingerprint of a candidate's selected GitHub
 * repositories and verified skills so cached comparisons invalidate on new syncs.
 */
export const computeCandidateSyncVersion = (
  githubRepos: ICandidateSyncRepoInput[],
  skills: ICandidateSyncSkillInput[],
): string => {
  const repos = [...githubRepos]
    .sort((a, b) => compareCodeUnits(a.repoName, b.repoName))
    .map((repo) => ({
      repoName: repo.repoName,
      lastSyncCommitSha: repo.lastSyncCommitSha ?? "",
      lastSyncedAt: normalizeIsoTimestamp(repo.lastSyncedAt),
    }));

  const normalizedSkills = [...skills]
    .sort((a, b) => compareCodeUnits(a.skillId, b.skillId))
    .map((skill) => ({
      skillId: skill.skillId,
      overallScore: round2(clampScore(skill.overallScore)),
      lastSyncedAt: normalizeIsoTimestamp(skill.lastSyncedAt),
    }));

  return createHash("sha256")
    .update(JSON.stringify({ repos, skills: normalizedSkills }))
    .digest("hex");
};

/**
 * Orients a canonically stored verdict back into the caller's requested (A, B) order.
 * Candidate UUIDs (`winnerCandidateId`) stay unchanged.
 */
export const orientVerdictForCaller = (
  verdict: ICandidateComparisonVerdict,
  swapped: boolean,
): ICandidateComparisonVerdict => {
  if (!swapped) {
    return verdict;
  }

  return {
    ...verdict,
    strengthsA: [...verdict.strengthsB],
    strengthsB: [...verdict.strengthsA],
    risksOrGapsA: [...verdict.risksOrGapsB],
    risksOrGapsB: [...verdict.risksOrGapsA],
    skillComparisons: verdict.skillComparisons.map((item) => ({
      ...item,
      candidateAScore: item.candidateBScore,
      candidateBScore: item.candidateAScore,
    })),
  };
};

/**
 * Keeps only verified GitHub permalinks present in `allowedPermalinks`, stripping
 * any hallucinated or external URLs and deduplicating by candidateId + URL.
 */
export const sanitizeVerdictPermalinks = (
  verdict: ICandidateComparisonVerdict,
  allowedPermalinks: ReadonlySet<string> | readonly string[],
): ICandidateComparisonVerdict => {
  const allowedSet = new Set(
    Array.from(allowedPermalinks, (url) => url.trim()).filter(Boolean),
  );

  const seen = new Set<string>();
  const verifiedPermalinks = verdict.verifiedPermalinks.reduce<
    ICandidateComparisonVerdict["verifiedPermalinks"]
  >((acc, item) => {
    const trimmedUrl = item.permalink.trim();
    if (!trimmedUrl || !allowedSet.has(trimmedUrl)) {
      return acc;
    }
    const dedupeKey = `${item.candidateId}::${trimmedUrl}`;
    if (seen.has(dedupeKey)) {
      return acc;
    }
    seen.add(dedupeKey);
    acc.push({
      ...item,
      permalink: trimmedUrl,
    });
    return acc;
  }, []);

  return {
    ...verdict,
    verifiedPermalinks,
  };
};

const THROUGHPUT_WINDOWS: Array<{
  key: "7D" | "30D" | "90D";
  days: number;
  labels: string[];
}> = [
  {
    key: "7D",
    days: 7,
    labels: ["6d ago", "5d ago", "4d ago", "3d ago", "2d ago", "Yesterday", "Today"],
  },
  {
    key: "30D",
    days: 30,
    labels: ["30d ago", "25d ago", "20d ago", "15d ago", "10d ago", "5d ago", "Today"],
  },
  {
    key: "90D",
    days: 90,
    labels: ["90d ago", "75d ago", "60d ago", "45d ago", "30d ago", "15d ago", "Today"],
  },
];

export const buildRecruiterThroughput = (
  records: Array<{ createdAt: Date; isFlagged: boolean; flaggedAt?: Date | null }>,
  now: Date,
): Record<"7D" | "30D" | "90D", IRecruiterThroughputSeries> => {
  const startOfTodayUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const daysAgo = (date: Date) =>
    Math.max(
      0,
      Math.floor(
        (startOfTodayUtc -
          Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())) /
          86_400_000,
      ),
    );

  const result = {} as Record<"7D" | "30D" | "90D", IRecruiterThroughputSeries>;

  for (const win of THROUGHPUT_WINDOWS) {
    const approved = Array.from({ length: 7 }, () => 0);
    const flagged = Array.from({ length: 7 }, () => 0);
    let approvedTotal = 0;
    let flaggedTotal = 0;

    for (const record of records) {
      const targetDate = record.isFlagged
        ? (record.flaggedAt ?? record.createdAt)
        : record.createdAt;
      const d = daysAgo(targetDate);
      if (d >= win.days) continue;

      const idx =
        win.days === 7
          ? 6 - d
          : Math.min(6, Math.max(0, 6 - Math.floor((d * 7) / win.days)));

      if (record.isFlagged) {
        flagged[idx] += 1;
        flaggedTotal += 1;
      } else {
        approved[idx] += 1;
        approvedTotal += 1;
      }
    }

    result[win.key] = {
      labels: win.labels,
      approved,
      flagged,
      approvedTotal,
      flaggedTotal,
    };
  }

  return result;
};
