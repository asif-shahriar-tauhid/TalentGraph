import {
  type IHunkEntry,
  LOGIC_DENSITY_PATTERN,
  isDockerComposePath,
  isDockerfilePath,
  isGithubWorkflowPath,
  isIgnoredRepoFile,
  isLowSignalConfigFile,
} from "./types";

const SOLO_FILE_FULL_LINE_LIMIT = 420;
const SOLO_WINDOW_LINES = 140;
const MIN_SOLO_MIDDLE_REGION_LINES = 30;
const MAX_LINES_PER_DIFF_HUNK = 160;
const DIFF_SPLIT_WINDOW_LINES = 90;

/**
 * Ranks source files for Solo Repo `git/trees` selection so core logic files
 * are inspected first while still keeping 1-2 test files for Engineering Rigor.
 */
export const scoreSoloFilePriority = (filePath: string, sizeBytes?: number): number => {
  const p = filePath.replace(/\\/g, "/").toLowerCase();
  if (isIgnoredRepoFile(p)) return -1;
  if (sizeBytes !== undefined && (sizeBytes < 80 || sizeBytes > 120_000)) return -1;

  let score = 20;
  if (
    /\.(ts|tsx|js|jsx|py|go|rs|java|kt|cs|cpp|c|rb|php|dart|swift|sql|prisma|vue|svelte)$/.test(
      p,
    )
  ) {
    score += 40;
  } else if (
    isDockerfilePath(p) ||
    isDockerComposePath(p) ||
    isGithubWorkflowPath(p) ||
    /\.(graphql|proto|sh|tf)$/.test(p)
  ) {
    score += 25;
  } else if (/\.(html|htm|css|scss|sass|less)$/.test(p)) {
    score += 15;
  } else {
    return -1;
  }

  if (
    /(^|\/)(src|app|lib|server|api|core|domain|modules?|services?|controllers?|workers?|engine|models?|screens?|widgets?|components?)\//.test(
      p,
    )
  ) {
    score += 25;
  }
  if (
    /(service|controller|worker|engine|helper|hook|store|middleware|adapter|schema|router|route|repository|handler|resolver|usecase|bloc|provider)/.test(
      p,
    )
  ) {
    score += 20;
  }
  if (/(__tests__|\.test\.|\.spec\.)/.test(p)) {
    score -= 10; // Keep eligible, just slightly behind primary implementation files
  }
  if (isLowSignalConfigFile(p)) {
    score -= 35;
  }
  if (sizeBytes !== undefined && sizeBytes >= 600 && sizeBytes <= 25_000) {
    score += 10;
  }

  return score;
};

export const buildGitHubPermalink = (
  repoUrl: string,
  commitSha: string,
  filePath: string,
  startLine: number,
  endLine: number,
): string => {
  const cleanRepoUrl = repoUrl.replace(/\/+$/, "");
  const encodedPath = filePath
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const safeStart = Math.max(1, Math.floor(startLine));
  const safeEnd = Math.max(safeStart, Math.floor(endLine));
  return `${cleanRepoUrl}/blob/${commitSha}/${encodedPath}#L${safeStart}-L${safeEnd}`;
};

interface IPatchLineEntry {
  lineNum: number;
  isAuthored: boolean;
  rendered: string;
}

/**
 * Parses a unified GitHub patch for a commit authored by the candidate.
 * Produces numbered lines prefixed with `[A]` (candidate-authored addition)
 * or `[C]` (surrounding context), along with exact authored line numbers.
 */
export const extractHunksFromUnifiedPatch = (params: {
  repoUrl: string;
  commitSha: string;
  filePath: string;
  patch: string;
  nextHunkIndex: () => number;
}): IHunkEntry[] => {
  const lines = params.patch.split(/\r?\n/);
  const hunks: IHunkEntry[] = [];

  let currentNewLine = 0;
  let currentEntries: IPatchLineEntry[] = [];

  const emitSlice = (slice: IPatchLineEntry[]) => {
    const sliceAuthored = slice.filter((e) => e.isAuthored).map((e) => e.lineNum);
    if (sliceAuthored.length === 0) return;

    const sliceMin = slice[0]!.lineNum;
    const sliceMax = slice[slice.length - 1]!.lineNum;
    const idx = params.nextHunkIndex();
    const hunkId = `HUNK_${String(idx).padStart(2, "0")}`;

    hunks.push({
      hunkId,
      repoUrl: params.repoUrl,
      commitSha: params.commitSha,
      filePath: params.filePath,
      authoredLines: sliceAuthored,
      minLine: sliceMin,
      maxLine: sliceMax,
      renderedBlock: [
        `[${hunkId}] FILE: ${params.filePath} (lines ${sliceMin}-${sliceMax})`,
        ...slice.map((e) => e.rendered),
      ].join("\n"),
    });
  };

  const flush = () => {
    if (currentEntries.length === 0 || !currentEntries.some((e) => e.isAuthored)) {
      currentEntries = [];
      return;
    }

    if (currentEntries.length <= MAX_LINES_PER_DIFF_HUNK) {
      emitSlice(currentEntries);
    } else {
      const topSlice = currentEntries.slice(0, DIFF_SPLIT_WINDOW_LINES);
      const bottomStart = Math.max(
        DIFF_SPLIT_WINDOW_LINES,
        currentEntries.length - DIFF_SPLIT_WINDOW_LINES,
      );
      const bottomSlice = currentEntries.slice(bottomStart);
      emitSlice(topSlice);
      emitSlice(bottomSlice);
    }

    currentEntries = [];
  };

  for (const rawLine of lines) {
    if (rawLine.startsWith("diff --git ")) {
      flush();
      currentNewLine = 0;
      continue;
    }

    const headerMatch = rawLine.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (headerMatch) {
      flush();
      currentNewLine = Number(headerMatch[1]);
      continue;
    }

    if (currentNewLine <= 0) continue;
    if (rawLine.startsWith("\\ No newline at end of file")) continue;

    if (rawLine.startsWith("+")) {
      const code = rawLine.slice(1);
      currentEntries.push({
        lineNum: currentNewLine,
        isAuthored: true,
        rendered: `${currentNewLine} [A] ${code}`,
      });
      currentNewLine += 1;
    } else if (rawLine.startsWith("-")) {
      // Deletions do not advance new-file line numbers; skip to keep line numbers exact.
      continue;
    } else {
      const code = rawLine.startsWith(" ") ? rawLine.slice(1) : rawLine;
      currentEntries.push({
        lineNum: currentNewLine,
        isAuthored: false,
        rendered: `${currentNewLine} [C] ${code}`,
      });
      currentNewLine += 1;
    }
  }

  flush();
  return hunks;
};

/**
 * Formats a source file from a verified Solo Repo into one full hunk (<= 420 lines)
 * or up to 3 non-overlapping Smart Multi-Window hunks (Top + Highest-Complexity Middle + Bottom).
 */
export const formatSoloFileAsHunks = (params: {
  repoUrl: string;
  commitSha: string;
  filePath: string;
  content: string;
  nextHunkIndex: () => number;
}): IHunkEntry[] => {
  const rawLines = params.content.split(/\r?\n/);
  const nonEmptyCount = rawLines.filter((l) => l.trim().length > 0).length;
  if (nonEmptyCount < 5) return [];

  const buildWindowHunk = (startLine: number, endLine: number): IHunkEntry | null => {
    const authoredLines: number[] = [];
    const rendered: string[] = [];

    for (let lineNum = startLine; lineNum <= endLine; lineNum += 1) {
      const text = rawLines[lineNum - 1] ?? "";
      if (text.trim().length > 0) {
        authoredLines.push(lineNum);
      }
      rendered.push(`${lineNum} [A] ${text}`);
    }

    if (authoredLines.length === 0) return null;

    const idx = params.nextHunkIndex();
    const hunkId = `HUNK_${String(idx).padStart(2, "0")}`;

    return {
      hunkId,
      repoUrl: params.repoUrl,
      commitSha: params.commitSha,
      filePath: params.filePath,
      authoredLines,
      minLine: startLine,
      maxLine: endLine,
      renderedBlock: [
        `[${hunkId}] FILE: ${params.filePath} (lines ${startLine}-${endLine})`,
        ...rendered,
      ].join("\n"),
    };
  };

  const totalLines = rawLines.length;
  if (totalLines <= SOLO_FILE_FULL_LINE_LIMIT) {
    const single = buildWindowHunk(1, totalLines);
    return single ? [single] : [];
  }

  const windows: Array<{ start: number; end: number }> = [
    { start: 1, end: SOLO_WINDOW_LINES },
  ];

  const midStartLine = SOLO_WINDOW_LINES + 1;
  const midEndLine = totalLines - SOLO_WINDOW_LINES;
  const midRegionLength = midEndLine - midStartLine + 1;

  if (midRegionLength >= MIN_SOLO_MIDDLE_REGION_LINES) {
    const winSize = Math.min(SOLO_WINDOW_LINES, midRegionLength);
    const logicPrefix = new Int32Array(totalLines + 1);
    const nonEmptyPrefix = new Int32Array(totalLines + 1);

    for (let lineNum = 1; lineNum <= totalLines; lineNum += 1) {
      const text = rawLines[lineNum - 1] ?? "";
      logicPrefix[lineNum] =
        logicPrefix[lineNum - 1]! + (LOGIC_DENSITY_PATTERN.test(text) ? 1 : 0);
      nonEmptyPrefix[lineNum] =
        nonEmptyPrefix[lineNum - 1]! + (text.trim().length > 0 ? 1 : 0);
    }

    let bestStart = midStartLine;
    let bestLogicCount = -1;
    let bestNonEmptyCount = -1;
    const maxStart = midEndLine - winSize + 1;

    for (let s = midStartLine; s <= maxStart; s += 1) {
      const e = s + winSize - 1;
      const logicCount = logicPrefix[e]! - logicPrefix[s - 1]!;
      const winNonEmpty = nonEmptyPrefix[e]! - nonEmptyPrefix[s - 1]!;
      if (
        logicCount > bestLogicCount ||
        (logicCount === bestLogicCount && winNonEmpty > bestNonEmptyCount)
      ) {
        bestLogicCount = logicCount;
        bestNonEmptyCount = winNonEmpty;
        bestStart = s;
      }
    }

    windows.push({ start: bestStart, end: bestStart + winSize - 1 });
  }

  windows.push({
    start: totalLines - SOLO_WINDOW_LINES + 1,
    end: totalLines,
  });

  const result: IHunkEntry[] = [];
  for (const w of windows) {
    const hunk = buildWindowHunk(w.start, w.end);
    if (hunk) result.push(hunk);
  }
  return result;
};

/**
 * Backward-compatible wrapper returning the primary hunk for a Solo Repo file.
 */
export const formatSoloFileAsHunk = (params: {
  repoUrl: string;
  commitSha: string;
  filePath: string;
  content: string;
  nextHunkIndex: () => number;
}): IHunkEntry | null => formatSoloFileAsHunks(params)[0] ?? null;

/**
 * Selects up to `maxFiles` files while balancing across top-level directories
 * in monorepo / multi-stack repositories and capping test files at `maxTestFiles`.
 */
export const selectDiverseFiles = <T extends { path: string; score: number }>(
  rankedFiles: T[],
  maxFiles = 10,
  maxTestFiles = 2,
): T[] => {
  if (maxFiles <= 0 || rankedFiles.length === 0) return [];

  const sorted = [...rankedFiles].sort((a, b) => b.score - a.score);
  const isTestFile = (p: string): boolean => /(__tests__|\.test\.|\.spec\.)/i.test(p);
  const isUiPresentationFile = (p: string): boolean => {
    if (isTestFile(p)) return false;
    const norm = p.replace(/\\/g, "/").replace(/^\/+/, "");
    return (
      /(^|\/)(presentation|screens?|pages?|widgets?|views?|components?)\//i.test(norm) ||
      /(^|\/)(app|main)\.(dart|tsx|jsx|vue|svelte)$/i.test(norm) ||
      /(_screen|_page|_widget|_view|_sheet)\.(dart|tsx|jsx)$/i.test(norm) ||
      /\.(vue|svelte)$/i.test(norm)
    );
  };

  const groups = new Map<string, T[]>();
  for (const file of sorted) {
    const normalized = file.path.replace(/\\/g, "/").replace(/^\/+/, "");
    const groupKey = normalized.includes("/")
      ? normalized.split("/")[0]!.toLowerCase()
      : "__root__";
    const list = groups.get(groupKey) ?? [];
    list.push(file);
    groups.set(groupKey, list);
  }

  for (const items of groups.values()) {
    if (items.length < 2 || isUiPresentationFile(items[0]!.path)) continue;
    const uiIdx = items.findIndex(
      (item, idx) => idx >= 1 && !isTestFile(item.path) && isUiPresentationFile(item.path),
    );
    if (uiIdx > 1) {
      const [uiItem] = items.splice(uiIdx, 1);
      if (uiItem) items.splice(1, 0, uiItem);
    }
  }

  const queues = [...groups.values()].map((items) => ({ items, cursor: 0 }));
  const selected: T[] = [];
  let testFileCount = 0;

  while (selected.length < maxFiles) {
    let madeProgress = false;

    for (const queue of queues) {
      if (selected.length >= maxFiles) break;

      while (queue.cursor < queue.items.length) {
        const candidate = queue.items[queue.cursor]!;
        queue.cursor += 1;

        const isTest = isTestFile(candidate.path);
        if (isTest && testFileCount >= maxTestFiles) {
          continue;
        }
        if (isTest) testFileCount += 1;

        selected.push(candidate);
        madeProgress = true;
        break;
      }
    }

    if (!madeProgress) break;
  }

  return selected;
};

const NOISE_COMMIT_PREFIX_PATTERN =
  /^(docs|chore|style|ci|build|format|lint)(\(.+\))?:/i;
const NOISE_COMMIT_KEYWORD_PATTERN = /\b(typo|readme|prettier|formatting)\b/i;

const isNoiseCommitMessage = (message?: string): boolean => {
  const firstLine = (message ?? "").split(/\r?\n/)[0]?.trim() ?? "";
  if (!firstLine) return false;
  return (
    NOISE_COMMIT_PREFIX_PATTERN.test(firstLine) ||
    NOISE_COMMIT_KEYWORD_PATTERN.test(firstLine)
  );
};

const pickRecentAndSpread = <U>(items: U[], count: number): U[] => {
  if (count <= 0) return [];
  if (items.length <= count) return items;

  const recentCount = Math.min(10, count);
  const picked = items.slice(0, recentCount);
  const spreadCount = count - recentCount;
  if (spreadCount === 0) return picked;

  const rest = items.slice(recentCount);
  if (spreadCount === 1) {
    picked.push(rest[Math.floor((rest.length - 1) / 2)]!);
    return picked;
  }

  for (let i = 0; i < spreadCount; i += 1) {
    const idx = Math.round((i * (rest.length - 1)) / (spreadCount - 1));
    picked.push(rest[idx]!);
  }
  return picked;
};

/**
 * Samples up to `limit` commits from a reverse-chronological list, deprioritizing
 * formatting/docs/chore noise when substantive commits are available and combining
 * recent commits with evenly spaced historical commits.
 */
export const sampleSpreadCommits = <
  T extends { sha: string; commit?: { message?: string } },
>(
  commits: T[],
  limit = 18,
): T[] => {
  if (limit <= 0) return [];
  if (commits.length <= limit) return commits;

  const indexed = commits.map((item, originalIndex) => ({
    item,
    originalIndex,
  }));
  const substantive = indexed.filter(
    ({ item }) => !isNoiseCommitMessage(item.commit?.message),
  );
  const noise = indexed.filter(({ item }) => isNoiseCommitMessage(item.commit?.message));

  if (substantive.length >= limit) {
    return pickRecentAndSpread(substantive, limit).map((e) => e.item);
  }

  const fillNoise = pickRecentAndSpread(noise, limit - substantive.length);
  return [...substantive, ...fillNoise]
    .sort((a, b) => a.originalIndex - b.originalIndex)
    .map((e) => e.item);
};

/**
 * Formats a HEAD file annotated by git blame into 1 full hunk (<= 420 lines) or up to
 * 3 non-overlapping 140-line windows selected by candidate-authored logic density.
 */
export const formatBlameFileAsHunks = (params: {
  repoUrl: string;
  commitSha: string;
  filePath: string;
  content: string;
  authoredLineNumbers: Set<number>;
  nextHunkIndex: () => number;
}): IHunkEntry[] => {
  if (params.authoredLineNumbers.size === 0) return [];

  const rawLines = params.content.split(/\r?\n/);
  const totalLines = rawLines.length;
  if (totalLines === 0) return [];

  const buildWindowHunk = (startLine: number, endLine: number): IHunkEntry | null => {
    const authoredLines: number[] = [];
    const rendered: string[] = [];

    for (let lineNum = startLine; lineNum <= endLine; lineNum += 1) {
      const text = rawLines[lineNum - 1] ?? "";
      const isAuthored = params.authoredLineNumbers.has(lineNum);
      if (isAuthored) {
        authoredLines.push(lineNum);
      }
      rendered.push(`${lineNum} ${isAuthored ? "[A]" : "[C]"} ${text}`);
    }

    if (authoredLines.length === 0) return null;

    const idx = params.nextHunkIndex();
    const hunkId = `HUNK_${String(idx).padStart(2, "0")}`;

    return {
      hunkId,
      repoUrl: params.repoUrl,
      commitSha: params.commitSha,
      filePath: params.filePath,
      authoredLines,
      minLine: startLine,
      maxLine: endLine,
      renderedBlock: [
        `[${hunkId}] FILE: ${params.filePath} (lines ${startLine}-${endLine})`,
        ...rendered,
      ].join("\n"),
    };
  };

  if (totalLines <= SOLO_FILE_FULL_LINE_LIMIT) {
    const single = buildWindowHunk(1, totalLines);
    return single ? [single] : [];
  }

  const authoredPrefix = new Int32Array(totalLines + 1);
  const densityPrefix = new Int32Array(totalLines + 1);

  for (let lineNum = 1; lineNum <= totalLines; lineNum += 1) {
    const isAuthored = params.authoredLineNumbers.has(lineNum);
    let densityWeight = 0;
    if (isAuthored) {
      const text = rawLines[lineNum - 1] ?? "";
      if (text.trim().length === 0) {
        densityWeight = 1;
      } else if (LOGIC_DENSITY_PATTERN.test(text)) {
        densityWeight = 6;
      } else {
        densityWeight = 2;
      }
    }
    authoredPrefix[lineNum] = authoredPrefix[lineNum - 1]! + (isAuthored ? 1 : 0);
    densityPrefix[lineNum] = densityPrefix[lineNum - 1]! + densityWeight;
  }

  const chosen: Array<{ start: number; end: number }> = [];

  for (let pass = 0; pass < 3; pass += 1) {
    const sortedChosen = [...chosen].sort((a, b) => a.start - b.start);
    const freeIntervals: Array<{ start: number; end: number }> = [];
    let cursor = 1;

    for (const win of sortedChosen) {
      if (cursor < win.start) {
        freeIntervals.push({ start: cursor, end: win.start - 1 });
      }
      cursor = Math.max(cursor, win.end + 1);
    }
    if (cursor <= totalLines) {
      freeIntervals.push({ start: cursor, end: totalLines });
    }

    let bestStart = -1;
    let bestEnd = -1;
    let bestDensity = -1;
    let bestAuthored = 0;

    for (const interval of freeIntervals) {
      const intervalLength = interval.end - interval.start + 1;
      if (intervalLength <= 0) continue;

      const winSize = Math.min(SOLO_WINDOW_LINES, intervalLength);
      const maxStart = interval.end - winSize + 1;

      for (let s = interval.start; s <= maxStart; s += 1) {
        const e = s + winSize - 1;
        const authoredCount = authoredPrefix[e]! - authoredPrefix[s - 1]!;
        if (authoredCount === 0) continue;

        const densityScore = densityPrefix[e]! - densityPrefix[s - 1]!;
        if (
          densityScore > bestDensity ||
          (densityScore === bestDensity && authoredCount > bestAuthored)
        ) {
          bestDensity = densityScore;
          bestAuthored = authoredCount;
          bestStart = s;
          bestEnd = e;
        }
      }
    }

    if (bestStart === -1) break;
    chosen.push({ start: bestStart, end: bestEnd });
  }

  chosen.sort((a, b) => a.start - b.start);

  const result: IHunkEntry[] = [];
  for (const w of chosen) {
    const hunk = buildWindowHunk(w.start, w.end);
    if (hunk) result.push(hunk);
  }
  return result;
};
