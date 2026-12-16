import { z } from "zod";
import { buildGitHubPermalink } from "./diffParser";
import { resolveCanonicalSkill } from "./skillDetector";
import { hasSkillScopedTests } from "./testDetector";
import {
  type IAggregatedCandidateSkill,
  type ICanonicalSkillRecord,
  type IGitMetricsBreakdown,
  type IHunkEntry,
  type IRepoDigest,
  type IRepoGitMetricsInput,
  type IRepoHardFacts,
  type IRepoSkillDigest,
  type IRubricScores,
  type ISkillDossierPayload,
  type IValidatedEvidenceItem,
  MAX_EVIDENCE_PER_SKILL_PER_REPO,
  MAX_PRIMARY_SKILLS_PER_REPO,
  ROOT_LAYOUT_DIRS,
  RUBRIC_VERSION,
  clamp,
  getLanguageFamily,
  getTopLevelDir,
  isDockerComposePath,
  isDockerfilePath,
  isGithubWorkflowPath,
  normalizeRepoFilePath,
  round2,
} from "./types";

// Strict Zod schema for LLM Repo Extraction output
const rubricDimensionSchema = z
  .number()
  .finite()
  .min(0)
  .max(10)
  .transform((v) => Math.round(v));

const observedGapsSchema = z
  .object({
    codeQuality: z.string().trim().max(200).optional(),
    logicalProblemSolving: z.string().trim().max(200).optional(),
    topicDepth: z.string().trim().max(200).optional(),
    engineeringRigor: z.string().trim().max(200).optional(),
    architectureCreativity: z.string().trim().max(200).optional(),
  })
  .optional();

const rawEvidenceRefSchema = z.object({
  hunkId: z.string().trim().min(1).max(32),
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  title: z.string().trim().min(2).max(140),
  reasoning: z.string().trim().min(5).max(400),
});

const rawSkillExtractionSchema = z.object({
  canonicalSkillName: z.string().trim().min(1).max(80),
  rubric: z.object({
    observedGaps: observedGapsSchema,
    codeQuality: rubricDimensionSchema,
    logicalProblemSolving: rubricDimensionSchema,
    topicDepth: rubricDimensionSchema,
    engineeringRigor: rubricDimensionSchema,
    architectureCreativity: rubricDimensionSchema,
  }),
  dossier: z.object({
    qualitySummary: z.string().trim().min(10).max(600),
    architecturalThinking: z.string().trim().min(10).max(500),
    logicalDepth: z.string().trim().min(10).max(500),
    creativityHighlights: z.string().trim().min(5).max(400),
    demonstratedConcepts: z.array(z.string().trim().min(1).max(80)).max(15).default([]),
    limitations: z.array(z.string().trim().min(1).max(200)).max(8).default([]),
  }),
  evidences: z.array(rawEvidenceRefSchema).min(1).max(MAX_EVIDENCE_PER_SKILL_PER_REPO),
});

export const repoExtractionResponseSchema = z.object({
  repoSummary: z.string().trim().min(5).max(600),
  skills: z.array(rawSkillExtractionSchema).max(MAX_PRIMARY_SKILLS_PER_REPO),
});

export type TRepoExtractionOutput = z.infer<typeof repoExtractionResponseSchema>;

/**
 * Boilerplate / single-dump guard: only flags repos with <= 2 total commits
 * where almost no substantive custom logic exists (never penalizes Squash PRs
 * in multi-commit repos).
 */
export const isLikelyBoilerplateDump = (metrics: IRepoGitMetricsInput): boolean =>
  metrics.totalRepoCommits <= 2 &&
  metrics.authoredLinesTotal < 60 &&
  metrics.authoredFilesCount <= 2;

/**
 * Deterministic 25.0-point Continuous Git & Evidence Metrics.
 */
export const computeContinuousGitMetrics = (params: {
  gitMetrics: IRepoGitMetricsInput;
  verifiedEvidenceCount: number;
  demonstratedConceptsCount: number;
  authoredLinesOverride?: number;
  authoredFilesOverride?: number;
  now?: Date;
}): IGitMetricsBreakdown => {
  const now = params.now ?? new Date();
  const { gitMetrics } = params;

  // 1. Authored Substance (0.0 - 8.0): log-scaled authored lines + file breadth (skill-scoped when provided)
  const effectiveLines = params.authoredLinesOverride ?? gitMetrics.authoredLinesTotal;
  const effectiveFiles = params.authoredFilesOverride ?? gitMetrics.authoredFilesCount;
  const linePart = clamp(
    (Math.log10(Math.max(1, effectiveLines) + 1) / Math.log10(1501)) * 5.8,
    0,
    5.8,
  );
  const filePart = clamp(
    (Math.log10(Math.max(1, effectiveFiles) + 1) / Math.log10(21)) * 2.2,
    0,
    2.2,
  );
  const authoredSubstance = round2(clamp(linePart + filePart, 0, 8));

  // 2. Iterative Depth & Consistency (0.0 - 7.0)
  const commitPart = clamp(
    (Math.log10(Math.max(1, gitMetrics.candidateCommits) + 1) / Math.log10(41)) * 4.5,
    0,
    4.5,
  );
  const spanPart = clamp(
    (Math.log10(Math.max(1, gitMetrics.activeSpanDays) + 1) / Math.log10(91)) * 2.5,
    0,
    2.5,
  );
  const dumpFactor = isLikelyBoilerplateDump(gitMetrics) ? 0.35 : 1;
  const iterativeDepth = round2(clamp((commitPart + spanPart) * dumpFactor, 0, 7));

  // 3. Verified Concept Breadth (0.0 - 6.0)
  const conceptPart = clamp((Math.min(params.demonstratedConceptsCount, 8) / 8) * 3.8, 0, 3.8);
  const evidencePart = clamp((Math.min(params.verifiedEvidenceCount, 4) / 4) * 2.2, 0, 2.2);
  const verifiedConceptBreadth = round2(clamp(conceptPart + evidencePart, 0, 6));

  // 4. Recency (0.0 - 4.0): full 4.0 within 60 days, smooth exponential decay afterwards
  let recency = 1.5;
  if (gitMetrics.lastAuthoredAt) {
    const ageDays = Math.max(
      0,
      (now.getTime() - gitMetrics.lastAuthoredAt.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (ageDays <= 60) {
      recency = 4.0;
    } else {
      const decay = Math.exp(-(ageDays - 60) / 420);
      recency = round2(clamp(0.8 + 3.2 * decay, 0.8, 4.0));
    }
  }

  const total = round2(
    clamp(authoredSubstance + iterativeDepth + verifiedConceptBreadth + recency, 0, 25),
  );

  return {
    authoredSubstance,
    iterativeDepth,
    verifiedConceptBreadth,
    recency,
    total,
  };
};

const getNonLanguageBucket = (filePath: string): string | null => {
  const norm = normalizeRepoFilePath(filePath);
  if (isDockerfilePath(norm) || isDockerComposePath(norm)) return "docker";
  if (isGithubWorkflowPath(norm)) return "github-actions";
  if (/\.(?:html?|css|scss|sass|less)$/i.test(norm)) return "html-css";
  if (/\.tf$/i.test(norm)) return "terraform";
  if (/\.prisma$/i.test(norm)) return "prisma";
  if (/\.sh$/i.test(norm)) return "shell";
  const baseName = norm.slice(norm.lastIndexOf("/") + 1);
  const lastDot = baseName.lastIndexOf(".");
  if (lastDot > 0) return `ext:${baseName.slice(lastDot).toLowerCase()}`;
  return null;
};

/**
 * Computes skill-scoped authored line and file counts from relevant hunks so
 * lightly-authored skills in a monorepo do not inherit repo-wide authored substance.
 */
export const computeSkillScopedSubstanceInputs = (params: {
  canonical: ICanonicalSkillRecord;
  verifiedEvidences: IValidatedEvidenceItem[];
  hunks: IHunkEntry[];
  gitMetrics: IRepoGitMetricsInput;
}): { authoredLines: number; authoredFiles: number } => {
  const repoUniqueLines = new Set<string>();
  const repoUniqueFiles = new Set<string>();

  for (const hunk of params.hunks) {
    if (hunk.authoredLines.length === 0) continue;
    const normPath = normalizeRepoFilePath(hunk.filePath);
    repoUniqueFiles.add(normPath);
    for (const ln of hunk.authoredLines) {
      repoUniqueLines.add(`${normPath}:${ln}`);
    }
  }

  const totalRepoHunkLines = repoUniqueLines.size;
  const totalRepoHunkFiles = repoUniqueFiles.size;
  if (totalRepoHunkLines === 0 || totalRepoHunkFiles === 0) {
    return {
      authoredLines: params.gitMetrics.authoredLinesTotal,
      authoredFiles: params.gitMetrics.authoredFilesCount,
    };
  }

  const citedFiles = new Set<string>();
  const citedLangFamilies = new Set<string>();
  const citedNonLangBuckets = new Set<string>();
  const citedWorkspaceDirs = new Set<string>();

  for (const ev of params.verifiedEvidences) {
    const normPath = normalizeRepoFilePath(ev.filePath);
    citedFiles.add(normPath);
    const langFamily = getLanguageFamily(normPath);
    if (langFamily) {
      citedLangFamilies.add(langFamily);
    } else {
      const bucket = getNonLanguageBucket(normPath);
      if (bucket) citedNonLangBuckets.add(bucket);
    }
    const topDir = getTopLevelDir(normPath)?.toLowerCase();
    if (topDir && !ROOT_LAYOUT_DIRS.has(topDir)) {
      citedWorkspaceDirs.add(topDir);
    }
  }

  const isLanguageSkill = params.canonical.category.toLowerCase() === "language";
  const relevantHunks = params.hunks.filter((hunk) => {
    if (hunk.authoredLines.length === 0) return false;
    const normPath = normalizeRepoFilePath(hunk.filePath);
    if (citedFiles.has(normPath)) return true;

    const hunkLangFamily = getLanguageFamily(normPath);
    if (isLanguageSkill && citedLangFamilies.size > 0) {
      return hunkLangFamily !== null && citedLangFamilies.has(hunkLangFamily);
    }

    if (citedWorkspaceDirs.size > 0) {
      const hunkDir = getTopLevelDir(normPath)?.toLowerCase();
      if (!hunkDir || !citedWorkspaceDirs.has(hunkDir)) return false;
      if (citedLangFamilies.size > 0) {
        return hunkLangFamily !== null && citedLangFamilies.has(hunkLangFamily);
      }
      // Non-language evidence (Dockerfile, CSS, Terraform, etc.): NEVER inherit language hunks!
      if (hunkLangFamily !== null) return false;
      const hunkBucket = getNonLanguageBucket(normPath);
      return hunkBucket !== null && citedNonLangBuckets.has(hunkBucket);
    }

    if (citedLangFamilies.size > 0) {
      return hunkLangFamily !== null && citedLangFamilies.has(hunkLangFamily);
    }

    if (citedNonLangBuckets.size > 0 && hunkLangFamily === null) {
      const hunkBucket = getNonLanguageBucket(normPath);
      return hunkBucket !== null && citedNonLangBuckets.has(hunkBucket);
    }

    return false;
  });

  const skillUniqueLines = new Set<string>();
  const skillUniqueFiles = new Set<string>();
  for (const hunk of relevantHunks) {
    const normPath = normalizeRepoFilePath(hunk.filePath);
    skillUniqueFiles.add(normPath);
    for (const ln of hunk.authoredLines) {
      skillUniqueLines.add(`${normPath}:${ln}`);
    }
  }

  const skillHunkLines = skillUniqueLines.size;
  const skillHunkFiles = skillUniqueFiles.size;
  if (skillHunkLines === 0 || skillHunkFiles === 0) {
    return {
      authoredLines: params.gitMetrics.authoredLinesTotal,
      authoredFiles: params.gitMetrics.authoredFilesCount,
    };
  }

  const lineShare = skillHunkLines / totalRepoHunkLines;
  const fileShare = skillHunkFiles / totalRepoHunkFiles;

  const authoredLines =
    lineShare >= 1
      ? params.gitMetrics.authoredLinesTotal
      : Math.min(
          params.gitMetrics.authoredLinesTotal,
          Math.max(
            skillHunkLines,
            Math.min(
              skillHunkLines * 2,
              Math.round(params.gitMetrics.authoredLinesTotal * lineShare),
            ),
          ),
        );

  const authoredFiles =
    fileShare >= 1
      ? params.gitMetrics.authoredFilesCount
      : Math.min(
          params.gitMetrics.authoredFilesCount,
          Math.max(
            skillHunkFiles,
            Math.min(
              skillHunkFiles * 2,
              Math.round(params.gitMetrics.authoredFilesCount * fileShare),
            ),
          ),
        );

  return { authoredLines, authoredFiles };
};

/**
 * Anti-Hallucination Permalink Gate + Per-Skill Evidence Cap + 75/25 Deterministic Scoring.
 */
export const validateAndScoreRepoExtraction = (params: {
  repoName: string;
  repoUrl: string;
  extraction: TRepoExtractionOutput;
  hunks: IHunkEntry[];
  canonicalSkills: ICanonicalSkillRecord[];
  gitMetrics: IRepoGitMetricsInput;
  repoFacts?: IRepoHardFacts;
  now?: Date;
}): { skills: IRepoSkillDigest[]; droppedSkillNames: string[] } => {
  const hunkById = new Map(params.hunks.map((h) => [h.hunkId.toUpperCase(), h]));
  const skillsById = new Map<string, IRepoSkillDigest>();
  const droppedSkillNames: string[] = [];

  for (const rawSkill of params.extraction.skills.slice(0, MAX_PRIMARY_SKILLS_PER_REPO)) {
    const canonical = resolveCanonicalSkill(
      rawSkill.canonicalSkillName,
      params.canonicalSkills,
    );
    if (!canonical) {
      droppedSkillNames.push(`${rawSkill.canonicalSkillName} (non-canonical)`);
      continue;
    }

    // Anti-Hallucination Gate: verify every evidence hunkId + authored line overlap
    const verifiedEvidences: IValidatedEvidenceItem[] = [];
    const seenKeys = new Set<string>();

    for (const ref of rawSkill.evidences) {
      const hunk = hunkById.get(ref.hunkId.toUpperCase());
      if (!hunk) continue;

      if (!Number.isFinite(ref.startLine) || !Number.isFinite(ref.endLine)) continue;
      const startLine = Math.max(hunk.minLine, Math.min(ref.startLine, ref.endLine));
      const endLine = Math.min(hunk.maxLine, Math.max(ref.startLine, ref.endLine));
      if (startLine > endLine) continue;

      // Require at least 1 candidate-authored [A] line within the cited range
      const hasAuthoredOverlap = hunk.authoredLines.some(
        (ln) => ln >= startLine && ln <= endLine,
      );
      if (!hasAuthoredOverlap) continue;

      const dedupeKey = `${hunk.commitSha}:${hunk.filePath}:${startLine}-${endLine}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      verifiedEvidences.push({
        repoName: params.repoName,
        repoUrl: params.repoUrl,
        commitSha: hunk.commitSha,
        filePath: hunk.filePath,
        startLine,
        endLine,
        permalink: buildGitHubPermalink(
          params.repoUrl,
          hunk.commitSha,
          hunk.filePath,
          startLine,
          endLine,
        ),
        title: ref.title,
        reasoning: ref.reasoning,
      });
    }

    // Per-Skill Evidence Cap: 0 verified evidences => drop skill completely
    if (verifiedEvidences.length === 0) {
      droppedSkillNames.push(`${canonical.name} (0 verified evidences)`);
      continue;
    }

    const evidenceCapApplied: 6 | 10 = verifiedEvidences.length >= 2 ? 10 : 6;
    const capDim = (v: number) => clamp(Math.round(v), 0, evidenceCapApplied);
    const hasTestsInSkillScope = hasSkillScopedTests(verifiedEvidences, params.repoFacts);
    const engineeringRigorCap = hasTestsInSkillScope
      ? evidenceCapApplied
      : Math.min(evidenceCapApplied, 7);

    const rubric: IRubricScores = {
      codeQuality: capDim(rawSkill.rubric.codeQuality),
      logicalProblemSolving: capDim(rawSkill.rubric.logicalProblemSolving),
      topicDepth: capDim(rawSkill.rubric.topicDepth),
      engineeringRigor: clamp(Math.round(rawSkill.rubric.engineeringRigor), 0, engineeringRigorCap),
      architectureCreativity: capDim(rawSkill.rubric.architectureCreativity),
    };

    const rubricSum =
      rubric.codeQuality +
      rubric.logicalProblemSolving +
      rubric.topicDepth +
      rubric.engineeringRigor +
      rubric.architectureCreativity;
    const rubricScore = round2(clamp((rubricSum / 50) * 75, 0, 75));

    const uniqueConcepts = [
      ...new Set(rawSkill.dossier.demonstratedConcepts.map((c) => c.trim()).filter(Boolean)),
    ].slice(0, 12);

    const scopedSubstance = computeSkillScopedSubstanceInputs({
      canonical,
      verifiedEvidences,
      hunks: params.hunks,
      gitMetrics: params.gitMetrics,
    });

    const gitMetrics = computeContinuousGitMetrics({
      gitMetrics: params.gitMetrics,
      verifiedEvidenceCount: verifiedEvidences.length,
      demonstratedConceptsCount: uniqueConcepts.length,
      authoredLinesOverride: scopedSubstance.authoredLines,
      authoredFilesOverride: scopedSubstance.authoredFiles,
      now: params.now,
    });

    const repoSkillScore = round2(clamp(rubricScore + gitMetrics.total, 0, 100));

    const digest: IRepoSkillDigest = {
      skillId: canonical.id,
      skillName: canonical.name,
      rubric,
      rubricScore,
      gitMetrics,
      repoSkillScore,
      evidenceCapApplied,
      qualitySummary: rawSkill.dossier.qualitySummary,
      architecturalThinking: rawSkill.dossier.architecturalThinking,
      logicalDepth: rawSkill.dossier.logicalDepth,
      creativityHighlights: rawSkill.dossier.creativityHighlights,
      demonstratedConcepts: uniqueConcepts,
      limitations: [
        ...new Set(rawSkill.dossier.limitations.map((l) => l.trim()).filter(Boolean)),
      ].slice(0, 6),
      evidences: verifiedEvidences,
    };

    // Keep highest-scoring entry if LLM emitted aliases resolving to the same canonical skill
    const existing = skillsById.get(canonical.id);
    if (!existing || digest.repoSkillScore > existing.repoSkillScore) {
      skillsById.set(canonical.id, digest);
    }
  }

  return {
    skills: [...skillsById.values()].sort((a, b) => b.repoSkillScore - a.repoSkillScore),
    droppedSkillNames,
  };
};

/**
 * Multi-Repo Aggregation (Peak + Diminishing Breadth Bonus, max +8.0, cap 100.0).
 */
export const aggregateCandidateSkillsFromDigests = (
  digests: IRepoDigest[],
): IAggregatedCandidateSkill[] => {
  const bySkill = new Map<
    string,
    Array<{ digest: IRepoDigest; skill: IRepoSkillDigest; safeScore: number }>
  >();

  for (const digest of digests) {
    for (const skill of digest.skills) {
      const safeScore = round2(clamp(skill.repoSkillScore, 0, 100));
      const list = bySkill.get(skill.skillId) ?? [];
      list.push({ digest, skill, safeScore });
      bySkill.set(skill.skillId, list);
    }
  }

  const BREADTH_WEIGHTS = [3.5, 2.2, 1.3, 1.0, 0.5];
  const aggregated: IAggregatedCandidateSkill[] = [];

  for (const [skillId, entries] of bySkill.entries()) {
    const sorted = [...entries].sort((a, b) => b.safeScore - a.safeScore);
    const primary = sorted[0]!;
    const extras = sorted.slice(1);

    let bonus = 0;
    for (let i = 0; i < extras.length; i += 1) {
      const weight = BREADTH_WEIGHTS[i] ?? 0.5;
      bonus += weight * (extras[i]!.safeScore / 100);
    }
    const multiRepoBonus = round2(clamp(bonus, 0, 8));
    const finalScore = round2(clamp(primary.safeScore + multiRepoBonus, 0, 100));

    const allEvidences = sorted.flatMap(({ skill, safeScore }) =>
      skill.evidences.map((ev) => ({
        ...ev,
        extractedScore: safeScore,
      })),
    );

    const demonstratedConcepts = [
      ...new Set(sorted.flatMap(({ skill }) => skill.demonstratedConcepts)),
    ].slice(0, 15);

    const limitations = [
      ...new Set(sorted.flatMap(({ skill }) => skill.limitations)),
    ].slice(0, 8);

    const dossier: ISkillDossierPayload = {
      rubricVersion: RUBRIC_VERSION,
      qualitySummary: primary.skill.qualitySummary,
      architecturalThinking: primary.skill.architecturalThinking,
      logicalDepth: primary.skill.logicalDepth,
      creativityHighlights: primary.skill.creativityHighlights,
      demonstratedConcepts,
      limitations,
      rubricBreakdown: primary.skill.rubric,
      rubricScore: round2(clamp(primary.skill.rubricScore, 0, 75)),
      gitMetricsBreakdown: primary.skill.gitMetrics,
      multiRepoBonus,
      finalScore,
      repoCount: sorted.length,
      verifiedEvidenceCount: allEvidences.length,
      topPermalinks: allEvidences.slice(0, 6).map((ev) => ({
        repoName: ev.repoName,
        filePath: ev.filePath,
        startLine: ev.startLine,
        endLine: ev.endLine,
        permalink: ev.permalink,
        title: ev.title,
      })),
    };

    aggregated.push({
      skillId,
      skillName: primary.skill.skillName,
      overallScore: finalScore,
      scoredByModel: primary.digest.scoredByModel,
      isFallbackScored: sorted.some(({ digest }) => digest.isFallbackScored),
      rubricVersion: RUBRIC_VERSION,
      dossier,
      evidences: allEvidences,
    });
  }

  return aggregated.sort((a, b) => b.overallScore - a.overallScore);
};
