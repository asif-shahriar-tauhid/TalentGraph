import {
  type IRepoHardFacts,
  type IValidatedEvidenceItem,
  ROOT_LAYOUT_DIRS,
  getLanguageFamily,
  getTopLevelDir,
  isIgnoredRepoFile,
  normalizeRepoFilePath,
} from "./types";

const TEST_FILE_PATH_PATTERN =
  /(^|\/)(__tests__|tests?|spec)\/.*\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|cs|cpp|c|rb|php|dart|swift)$|(\.(test|spec)\.[a-z0-9]+$|_test\.[a-z0-9]+$|(^|\/)test_[^/]+\.py$)/i;

export const isRepoTestFile = (filePath: string): boolean => {
  const normalized = normalizeRepoFilePath(filePath);
  if (!normalized || isIgnoredRepoFile(normalized)) return false;
  return TEST_FILE_PATH_PATTERN.test(normalized);
};

/**
 * Summarizes top-level directories containing test files for compact prompt injection.
 */
export const extractTestDirsSummary = (testFilePaths: string[]): string => {
  if (testFilePaths.length === 0) return "none";

  const seenLower = new Set<string>();
  const dirs: string[] = [];

  for (const path of testFilePaths) {
    const dir = getTopLevelDir(path) ?? "root";
    const key = dir.toLowerCase();
    if (seenLower.has(key)) continue;
    seenLower.add(key);
    dirs.push(dir);
    if (dirs.length >= 6) break;
  }

  return dirs.length > 0 ? dirs.join(",") : "none";
};

/**
 * Determines whether a skill's verified evidences have automated tests in their
 * workspace/top-level directory (or matching language family for root-layout repos).
 */
export const hasSkillScopedTests = (
  verifiedEvidences: IValidatedEvidenceItem[],
  repoFacts?: IRepoHardFacts,
): boolean => {
  if (verifiedEvidences.some((ev) => isRepoTestFile(ev.filePath))) {
    return true;
  }

  if (repoFacts?.testFilePaths !== undefined) {
    if (repoFacts.testFilePaths.length === 0) return false;

    for (const ev of verifiedEvidences) {
      const evDir = getTopLevelDir(ev.filePath)?.toLowerCase() ?? null;
      const evLang = getLanguageFamily(ev.filePath);

      for (const testPath of repoFacts.testFilePaths) {
        const testDir = getTopLevelDir(testPath)?.toLowerCase() ?? null;
        if (evDir !== null && testDir !== null && evDir === testDir) {
          return true;
        }

        const evIsRootLayout = evDir === null || ROOT_LAYOUT_DIRS.has(evDir);
        const testIsRootLayout = testDir === null || ROOT_LAYOUT_DIRS.has(testDir);
        if (evIsRootLayout && testIsRootLayout) {
          const testLang = getLanguageFamily(testPath);
          if (evLang !== null && testLang === evLang) {
            return true;
          }
        }
      }
    }

    return false;
  }

  return repoFacts?.hasTestFiles !== false;
};
