export const RUBRIC_VERSION = "v2";
export const DIGEST_PIPELINE_VERSION = "v2.7";
export const MAX_SELECTED_REPOS = 6;
export const MAX_PRIMARY_SKILLS_PER_REPO = 8;
export const MAX_EVIDENCE_PER_SKILL_PER_REPO = 4;
export const STUCK_SYNC_TIMEOUT_MS = 10 * 60 * 1000;

// Approximate char budgets (1 token ≈ 3.8–4 chars for source code)
export const MAX_PROMPT_CHARS = 76_000; // ~19k–20k tokens for Gemini / OpenRouter
export const MAX_COMPACT_PROMPT_CHARS = 16_000; // ~4k tokens for tighter-TPM fallback (Groq)

export const LOGIC_DENSITY_PATTERN =
  /(?:async |await |transaction|Promise|fetch\(|export |class |function |try \{|catch|throw |if \(|for \(|while \(|switch \(|reduce\(|crypto|SELECT |CREATE |=> \{)/;

export const round2 = (value: number): number =>
  Number.isFinite(value) ? Number(value.toFixed(2)) : 0;

export const clamp = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
};

export interface ICanonicalSkillRecord {
  id: string;
  name: string;
  aliases: string[];
  category: string;
}

export interface IHunkEntry {
  hunkId: string;
  repoUrl: string;
  commitSha: string;
  filePath: string;
  /** Exact 1-based line numbers authored by the candidate in this hunk. */
  authoredLines: number[];
  minLine: number;
  maxLine: number;
  /** Numbered lines formatted as `752 [A] ...` or `751 [C] ...`. */
  renderedBlock: string;
}

export interface IRepoGitMetricsInput {
  candidateCommits: number;
  totalRepoCommits: number;
  activeSpanDays: number;
  lastAuthoredAt: Date | null;
  authoredLinesTotal: number;
  authoredFilesCount: number;
  isSoloRepo: boolean;
}

export interface IValidatedEvidenceItem {
  repoName: string;
  repoUrl: string;
  commitSha: string;
  filePath: string;
  startLine: number;
  endLine: number;
  permalink: string;
  title: string;
  reasoning: string;
}

export interface IRubricScores {
  codeQuality: number;
  logicalProblemSolving: number;
  topicDepth: number;
  engineeringRigor: number;
  architectureCreativity: number;
}

export interface IGitMetricsBreakdown {
  authoredSubstance: number;
  iterativeDepth: number;
  verifiedConceptBreadth: number;
  recency: number;
  total: number;
}

export interface ISkillDossierPayload {
  rubricVersion: string;
  qualitySummary: string;
  architecturalThinking: string;
  logicalDepth: string;
  creativityHighlights: string;
  demonstratedConcepts: string[];
  limitations: string[];
  rubricBreakdown: IRubricScores;
  rubricScore: number; // 0..75
  gitMetricsBreakdown: IGitMetricsBreakdown; // 0..25
  multiRepoBonus: number; // 0..8
  finalScore: number; // 0..100
  repoCount: number;
  verifiedEvidenceCount: number;
  topPermalinks: Array<{
    repoName: string;
    filePath: string;
    startLine: number;
    endLine: number;
    permalink: string;
    title: string;
  }>;
}

export interface IRepoHardFacts {
  hasTestFiles: boolean;
  testFileCount: number;
  authoredHunkCount: number;
  totalCodeFiles: number;
  authoredLanguages?: string[];
  testFilePaths?: string[];
  detectedSkills?: string[];
  repoStackHints?: string[];
}

export interface IRepoSkillDigest {
  skillId: string;
  skillName: string;
  rubric: IRubricScores;
  rubricScore: number; // 0..75
  gitMetrics: IGitMetricsBreakdown; // 0..25
  repoSkillScore: number; // 0..100
  evidenceCapApplied: 6 | 10;
  qualitySummary: string;
  architecturalThinking: string;
  logicalDepth: string;
  creativityHighlights: string;
  demonstratedConcepts: string[];
  limitations: string[];
  evidences: IValidatedEvidenceItem[];
}

export interface IRepoDigest {
  rubricVersion: string;
  repoName: string;
  repoUrl: string;
  headCommitSha: string;
  analyzedAt: string;
  scoredByModel: string;
  provider: string;
  isFallbackScored: boolean;
  isSoloRepo: boolean;
  warnings: string[];
  repoSummary: string;
  gitMetrics: {
    candidateCommits: number;
    totalRepoCommits: number;
    activeSpanDays: number;
    lastAuthoredAt: string | null;
    authoredLinesTotal: number;
    authoredFilesCount: number;
  };
  skills: IRepoSkillDigest[];
}

export interface IAggregatedCandidateSkill {
  skillId: string;
  skillName: string;
  overallScore: number;
  scoredByModel: string;
  isFallbackScored: boolean;
  rubricVersion: string;
  dossier: ISkillDossierPayload;
  evidences: Array<IValidatedEvidenceItem & { extractedScore: number }>;
}

const IGNORED_PATH_PATTERNS: RegExp[] = [
  /(^|\/)(node_modules|vendor|dist|build|out|\.next|\.nuxt|\.svelte-kit|\.git|coverage|__pycache__|\.venv|venv|target|Pods|DerivedData|\.gradle|\.dart_tool)\//i,
  /(^|\/)(src\/generated|generated|migrations|prisma\/migrations)\//i,
  /\.(?:g|freezed)\.dart$/i,
  /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|Gemfile\.lock|composer\.lock|pubspec\.lock|go\.sum)$/i,
  /\.(min\.(js|css)|map|snap|png|jpe?g|gif|webp|ico|svg|pdf|docx?|xlsx?|zip|tar|gz|mp4|mp3|wav|woff2?|ttf|eot|otf|exe|dll|so|dylib|jar|apk|ipa|db|sqlite3?)$/i,
  /(^|\/)(\.env(\..+)?|\.DS_Store|Thumbs\.db|LICENSE(\..*)?|\.gitignore|\.eslintignore|\.prettierignore)$/i,
];

const LOW_SIGNAL_CONFIG_PATTERN =
  /(^|\/)(tsconfig.*\.json|eslint\.config\..*|prettier.*|babel\.config\..*|postcss\.config\..*|tailwind\.config\..*|next\.config\..*|vite\.config\..*|jest\.config\..*|vitest\.config\..*|package\.json|pubspec\.yaml|README\.md)$/i;

export const normalizeRepoFilePath = (filePath: string): string =>
  filePath.replace(/\\/g, "/").replace(/^\/+/, "");

export const isIgnoredRepoFile = (filePath: string): boolean => {
  const normalized = normalizeRepoFilePath(filePath);
  if (!normalized) return true;
  return IGNORED_PATH_PATTERNS.some((pattern) => pattern.test(normalized));
};

export const isLowSignalConfigFile = (filePath: string): boolean =>
  LOW_SIGNAL_CONFIG_PATTERN.test(filePath.replace(/\\/g, "/"));

export const isDockerfilePath = (filePath: string): boolean => {
  const p = normalizeRepoFilePath(filePath);
  return /(^|\/)dockerfile(\.[^/]+)?$/i.test(p) || /\.dockerfile$/i.test(p);
};

export const isDockerComposePath = (filePath: string): boolean => {
  const p = normalizeRepoFilePath(filePath);
  return /(^|\/)(?:docker-)?compose(?:\.[^/]+)?\.ya?ml$/i.test(p);
};

export const isGithubWorkflowPath = (filePath: string): boolean => {
  const p = normalizeRepoFilePath(filePath);
  return /(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/i.test(p);
};

export const EXTENSION_TO_CANONICAL_LANGUAGE: Record<string, string> = {
  ".dart": "Dart",
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".mts": "TypeScript",
  ".cts": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".py": "Python",
  ".java": "Java",
  ".kt": "Kotlin",
  ".kts": "Kotlin",
  ".go": "Go",
  ".rs": "Rust",
  ".cpp": "C++",
  ".cc": "C++",
  ".cxx": "C++",
  ".hpp": "C++",
  ".hh": "C++",
  ".hxx": "C++",
  ".c": "C",
  ".cs": "C#",
  ".sql": "SQL",
  ".swift": "Swift",
  ".php": "PHP",
  ".rb": "Ruby",
};

export const ROOT_LAYOUT_DIRS = new Set([
  "src",
  "lib",
  "app",
  "pkg",
  "cmd",
  "internal",
  "test",
  "tests",
  "__tests__",
  "spec",
  "specs",
]);

export const getTopLevelDir = (filePath: string): string | null => {
  const normalized = normalizeRepoFilePath(filePath);
  const slashIdx = normalized.indexOf("/");
  if (slashIdx <= 0) return null;
  return normalized.slice(0, slashIdx);
};

export const getLanguageFamily = (filePath: string): string | null => {
  const normalized = normalizeRepoFilePath(filePath);
  const baseName = normalized.slice(normalized.lastIndexOf("/") + 1);
  const lastDot = baseName.lastIndexOf(".");
  if (lastDot <= 0) return null;

  const ext = baseName.slice(lastDot).toLowerCase();
  const canonical = EXTENSION_TO_CANONICAL_LANGUAGE[ext];
  if (!canonical) return null;
  if (canonical === "TypeScript" || canonical === "JavaScript") return "js-ts";
  if (canonical === "C" || canonical === "C++") return "c-cpp";
  return canonical;
};

export const extractAuthoredSnippet = (hunk: IHunkEntry): string => {
  const lines = hunk.renderedBlock.split(/\r?\n/);
  const explicitAuthored = lines
    .filter((line) => /^\d+\s+\[A\]\s?/.test(line))
    .map((line) => line.replace(/^\d+\s+\[A\]\s?/, ""));

  if (explicitAuthored.length > 0) {
    return explicitAuthored.join("\n");
  }

  return lines
    .filter((line) => !/^\d+\s+\[C\]\s?/.test(line) && !/^\[HUNK_\d+\]\s+FILE:/.test(line))
    .join("\n");
};

export const extractHunkBody = (hunk: IHunkEntry): string =>
  hunk.renderedBlock
    .split(/\r?\n/)
    .filter((line) => !/^\[HUNK_\d+\]\s+FILE:/.test(line))
    .map((line) => line.replace(/^\d+\s+\[[AC]\]\s?/, ""))
    .join("\n");
