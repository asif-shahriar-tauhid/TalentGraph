export {
  DIGEST_PIPELINE_VERSION,
  MAX_COMPACT_PROMPT_CHARS,
  MAX_EVIDENCE_PER_SKILL_PER_REPO,
  MAX_PRIMARY_SKILLS_PER_REPO,
  MAX_PROMPT_CHARS,
  MAX_SELECTED_REPOS,
  RUBRIC_VERSION,
  STUCK_SYNC_TIMEOUT_MS,
  isIgnoredRepoFile,
  isLowSignalConfigFile,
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
} from "./evidence/types";

export {
  buildGitHubPermalink,
  extractHunksFromUnifiedPatch,
  formatBlameFileAsHunks,
  formatSoloFileAsHunk,
  formatSoloFileAsHunks,
  sampleSpreadCommits,
  scoreSoloFilePriority,
  selectDiverseFiles,
} from "./evidence/diffParser";

export {
  detectCandidateSkills,
  extractAuthoredLanguages,
  extractRepoStackHints,
  resolveCanonicalSkill,
  selectManifestPaths,
} from "./evidence/skillDetector";

export {
  collectCandidateTestFilePaths,
  extractTestDirsSummary,
  hasSkillScopedTests,
  isRepoTestFile,
} from "./evidence/testDetector";

export {
  aggregateCandidateSkillsFromDigests,
  computeContinuousGitMetrics,
  computeSkillScopedSubstanceInputs,
  isLikelyBoilerplateDump,
  repoExtractionResponseSchema,
  validateAndScoreRepoExtraction,
  type TRepoExtractionOutput,
} from "./evidence/substanceCalculator";

export {
  buildRepoExtractionPrompts,
  neutralizeUntrustedDelimiters,
  orderHunksBalancedByWorkspace,
} from "./evidence/promptPacker";
