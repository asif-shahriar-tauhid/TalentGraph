import {
  EXTENSION_TO_CANONICAL_LANGUAGE,
  type ICanonicalSkillRecord,
  type IHunkEntry,
  extractAuthoredSnippet,
  isDockerComposePath,
  isDockerfilePath,
  isGithubWorkflowPath,
  isIgnoredRepoFile,
  normalizeRepoFilePath,
} from "./types";

const MANIFEST_FILE_PATTERN =
  /(^|\/)(package\.json|requirements\.txt|pyproject\.toml|pubspec\.yaml|pom\.xml|build\.gradle(\.kts)?|go\.mod|cargo\.toml|composer\.json|[^/]+\.csproj)$/i;
const MANIFEST_TEST_DIR_PATTERN =
  /(^|\/)(__tests__|tests?|spec|fixtures?|examples?|samples?|e2e)\//i;

/**
 * Selects up to `maxManifests` root and workspace dependency manifest paths
 * from a repository tree, prioritizing shallowest directory depth first.
 */
export const selectManifestPaths = (blobPaths: string[], maxManifests = 6): string[] => {
  if (maxManifests <= 0) return [];

  const unique = new Set<string>();
  const candidates: Array<{ path: string; depth: number }> = [];

  for (const rawPath of blobPaths) {
    const normalized = normalizeRepoFilePath(rawPath);
    if (!normalized) continue;
    if (isIgnoredRepoFile(normalized) || MANIFEST_TEST_DIR_PATTERN.test(normalized)) {
      continue;
    }
    if (!MANIFEST_FILE_PATTERN.test(normalized)) continue;
    if (unique.has(normalized)) continue;
    unique.add(normalized);

    const depth = normalized.split("/").length - 1;
    candidates.push({ path: normalized, depth });
  }

  return candidates
    .sort((a, b) => {
      if (a.depth !== b.depth) return a.depth - b.depth;
      return a.path.localeCompare(b.path);
    })
    .slice(0, maxManifests)
    .map((c) => c.path);
};

const MAX_REPO_STACK_HINTS = 15;

const PACKAGE_JSON_SKILL_MAP: ReadonlyArray<[string, string]> = [
  ["react", "React"],
  ["next", "Next.js"],
  ["vue", "Vue"],
  ["@angular/core", "Angular"],
  ["svelte", "Svelte"],
  ["express", "Express"],
  ["@nestjs/core", "NestJS"],
  ["fastify", "Fastify"],
  ["@prisma/client", "Prisma"],
  ["prisma", "Prisma"],
  ["mongoose", "MongoDB"],
  ["typeorm", "TypeORM"],
  ["drizzle-orm", "Drizzle ORM"],
  ["tailwindcss", "Tailwind CSS"],
  ["graphql", "GraphQL"],
  ["@apollo/server", "GraphQL"],
  ["redis", "Redis"],
  ["ioredis", "Redis"],
  ["pg", "PostgreSQL"],
  ["mysql2", "MySQL"],
  ["firebase", "Firebase"],
  ["firebase-admin", "Firebase"],
  ["@supabase/supabase-js", "Supabase"],
  ["react-native", "React Native"],
  ["socket.io", "WebSockets"],
];

const PYTHON_SKILL_MAP: ReadonlyArray<[string, string]> = [
  ["django", "Django"],
  ["fastapi", "FastAPI"],
  ["flask", "Flask"],
  ["torch", "PyTorch"],
  ["pytorch", "PyTorch"],
  ["tensorflow", "TensorFlow"],
  ["scikit-learn", "Scikit-learn"],
  ["sklearn", "Scikit-learn"],
  ["pandas", "Pandas"],
  ["numpy", "NumPy"],
  ["sqlalchemy", "SQLAlchemy"],
  ["celery", "Celery"],
  ["langchain", "LangChain"],
];

const PUBSPEC_SKILL_MAP: ReadonlyArray<[string, string]> = [
  ["flutter", "Flutter"],
  ["dio", "REST API"],
  ["flutter_bloc", "BLoC"],
  ["bloc", "BLoC"],
  ["riverpod", "Riverpod"],
  ["flutter_riverpod", "Riverpod"],
  ["firebase_core", "Firebase"],
];

/**
 * Safely parses root/workspace dependency manifests and repository tree paths
 * into a deduplicated, capped list of canonical stack hints. Never throws.
 */
export const extractRepoStackHints = (
  manifests: Array<{ path: string; content: string }>,
  treePaths?: string[],
): string[] => {
  const hints: string[] = [];
  const seen = new Set<string>();
  const addHint = (skill: string) => {
    if (!seen.has(skill)) {
      seen.add(skill);
      hints.push(skill);
    }
  };

  for (const manifest of manifests) {
    try {
      const normPath = normalizeRepoFilePath(manifest.path);
      const baseName = normPath.slice(normPath.lastIndexOf("/") + 1).toLowerCase();
      const content = manifest.content ?? "";
      if (!content.trim()) continue;

      if (baseName === "package.json") {
        const parsed = JSON.parse(content) as {
          dependencies?: Record<string, unknown>;
          devDependencies?: Record<string, unknown>;
          peerDependencies?: Record<string, unknown>;
        };
        const depKeys = new Set<string>();
        for (const section of [
          parsed.dependencies,
          parsed.devDependencies,
          parsed.peerDependencies,
        ]) {
          if (section && typeof section === "object" && !Array.isArray(section)) {
            for (const key of Object.keys(section)) {
              depKeys.add(key.toLowerCase());
            }
          }
        }
        for (const [pkg, skill] of PACKAGE_JSON_SKILL_MAP) {
          if (depKeys.has(pkg)) addHint(skill);
        }
      } else if (baseName === "requirements.txt" || baseName === "pyproject.toml") {
        const stripped = content
          .split(/\r?\n/)
          .map((line) => line.replace(/#.*$/, ""))
          .join("\n")
          .toLowerCase()
          .replace(/_/g, "-");
        for (const [pkg, skill] of PYTHON_SKILL_MAP) {
          const escaped = pkg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const pattern = new RegExp(
            `(?:^|[\\s,"'\\[])${escaped}(?=$|[\\s,"'\\]=<>!~;:])`,
            "m",
          );
          if (pattern.test(stripped)) addHint(skill);
        }
      } else if (baseName === "pubspec.yaml") {
        const stripped = content
          .split(/\r?\n/)
          .map((line) => line.replace(/#.*$/, ""))
          .join("\n");
        for (const [pkg, skill] of PUBSPEC_SKILL_MAP) {
          const escaped = pkg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          if (new RegExp(`(?:^|\\n)\\s*${escaped}\\s*:`, "i").test(stripped)) {
            addHint(skill);
          }
        }
        if (/\bsdk\s*:\s*flutter\b/i.test(stripped)) {
          addHint("Flutter");
        }
      } else if (
        baseName === "pom.xml" ||
        baseName === "build.gradle" ||
        baseName === "build.gradle.kts"
      ) {
        if (/spring-boot/i.test(content)) addHint("Spring Boot");
        if (/hibernate/i.test(content)) addHint("Hibernate");
        if (/androidx\.compose/i.test(content)) addHint("Jetpack Compose");
      } else if (baseName === "go.mod") {
        if (/gin-gonic\/gin/i.test(content)) addHint("Gin");
        if (/gofiber\/fiber/i.test(content)) addHint("Fiber");
        if (/gorm\.io\/gorm/i.test(content)) addHint("GORM");
      } else if (baseName === "cargo.toml") {
        const stripped = content
          .split(/\r?\n/)
          .map((line) => line.replace(/#.*$/, ""))
          .join("\n");
        if (/(?<![a-z0-9_-])actix-web(?![a-z0-9_-])/i.test(stripped)) addHint("Actix Web");
        if (/(?<![a-z0-9_-])axum(?![a-z0-9_-])/i.test(stripped)) addHint("Axum");
        if (/(?<![a-z0-9_-])tokio(?![a-z0-9_-])/i.test(stripped)) addHint("Tokio");
      } else if (baseName === "composer.json") {
        const parsed = JSON.parse(content) as {
          require?: Record<string, unknown>;
          "require-dev"?: Record<string, unknown>;
        };
        const keys = [
          ...Object.keys(
            parsed.require && typeof parsed.require === "object" ? parsed.require : {},
          ),
          ...Object.keys(
            parsed["require-dev"] && typeof parsed["require-dev"] === "object"
              ? parsed["require-dev"]
              : {},
          ),
        ].map((k) => k.toLowerCase());
        if (keys.includes("laravel/framework")) addHint("Laravel");
        if (keys.some((k) => k.startsWith("symfony/"))) addHint("Symfony");
      } else if (baseName.endsWith(".csproj")) {
        if (/Microsoft\.AspNetCore/i.test(content)) addHint("ASP.NET Core");
        if (/Microsoft\.EntityFrameworkCore/i.test(content)) addHint("Entity Framework");
      }
    } catch {
      // Malformed manifests must never fail repository analysis
    }
  }

  if (treePaths) {
    for (const rawPath of treePaths) {
      const normPath = normalizeRepoFilePath(rawPath);
      if (!normPath || isIgnoredRepoFile(normPath)) continue;

      if (isDockerfilePath(normPath) || isDockerComposePath(normPath)) {
        addHint("Docker");
      }
      if (isGithubWorkflowPath(normPath)) {
        addHint("GitHub Actions");
      }
      if (/\.tf$/i.test(normPath)) {
        addHint("Terraform");
      }
      if (/\.prisma$/i.test(normPath)) {
        addHint("Prisma");
      }
    }
  }

  return hints.slice(0, MAX_REPO_STACK_HINTS);
};

/**
 * Deterministically extracts deduplicated canonical programming languages from
 * hunks that contain candidate-authored `[A]` lines, ordered by authored line
 * frequency (then hunk frequency, then first appearance).
 */
export const extractAuthoredLanguages = (hunks: IHunkEntry[]): string[] => {
  const stats = new Map<
    string,
    { authoredLines: number; hunkCount: number; firstSeen: number }
  >();
  let seenCounter = 0;

  for (const hunk of hunks) {
    if (hunk.authoredLines.length === 0) continue;

    const normalized = hunk.filePath.replace(/\\/g, "/");
    const baseName = normalized.slice(normalized.lastIndexOf("/") + 1);
    const lastDot = baseName.lastIndexOf(".");
    if (lastDot <= 0) continue;

    const ext = baseName.slice(lastDot).toLowerCase();
    const language = EXTENSION_TO_CANONICAL_LANGUAGE[ext];
    if (!language) continue;

    const existing = stats.get(language);
    if (existing) {
      existing.authoredLines += hunk.authoredLines.length;
      existing.hunkCount += 1;
    } else {
      stats.set(language, {
        authoredLines: hunk.authoredLines.length,
        hunkCount: 1,
        firstSeen: seenCounter,
      });
      seenCounter += 1;
    }
  }

  return [...stats.entries()]
    .sort((a, b) => {
      if (b[1].authoredLines !== a[1].authoredLines) {
        return b[1].authoredLines - a[1].authoredLines;
      }
      if (b[1].hunkCount !== a[1].hunkCount) {
        return b[1].hunkCount - a[1].hunkCount;
      }
      return a[1].firstSeen - b[1].firstSeen;
    })
    .map(([language]) => language);
};

const FRAMEWORK_DETECTION_ORDER = [
  "Flutter",
  "React",
  "Next.js",
  "Vue",
  "Svelte",
  "Express",
  "Node.js",
  "Prisma",
  "MongoDB",
  "REST API",
  "Tailwind CSS",
  "HTML/CSS",
  "GraphQL",
  "Docker",
  "GitHub Actions",
  "Terraform",
  "SQL",
  "Shell/Bash",
] as const;

const stripCodeComments = (code: string): string =>
  code
    // Block comments /* ... */
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    // Single-line // comments (preserve URLs like https:// or http://)
    .replace(/(^|[^:])\/\/[^\r\n]*/gm, "$1");

const hasNonStaticRestFetch = (code: string): boolean => {
  const fetchPattern = /\bfetch\s*\(\s*([^)]*)/g;
  let match: RegExpExecArray | null;
  while ((match = fetchPattern.exec(code)) !== null) {
    const argPreview = (match[1] ?? "").trim();
    if (/["'`][^"'`]*\/graphql\b/i.test(argPreview)) continue;
    if (
      /["'`][^"'`]*\.(?:png|jpe?g|gif|webp|svg|ico|css|scss|woff2?|ttf|eot|otf|mp4|mp3|wav|pdf)(?:[?#][^"'`]*)?["'`]/i.test(
        argPreview,
      )
    ) {
      continue;
    }
    return true;
  }
  return false;
};

/**
 * Deterministically detects candidate-authored languages and frameworks/technologies
 * from hunks containing `[A]` lines (`authoredLines.length > 0`).
 */
export const detectCandidateSkills = (hunks: IHunkEntry[]): string[] => {
  const authoredHunks = hunks.filter((h) => h.authoredLines.length > 0);
  if (authoredHunks.length === 0) return [];

  const languages = extractAuthoredLanguages(authoredHunks);
  const detectedFrameworks = new Set<string>();

  for (const hunk of authoredHunks) {
    const normPath = normalizeRepoFilePath(hunk.filePath);
    const code = stripCodeComments(extractAuthoredSnippet(hunk));

    if (/\.dart$/i.test(normPath) && !isIgnoredRepoFile(normPath)) {
      if (
        /package:flutter\//i.test(code) ||
        /\b(?:StatelessWidget|StatefulWidget|ConsumerWidget|ConsumerStatefulWidget|HookWidget|BuildContext|ChangeNotifier)\b/.test(
          code,
        ) ||
        /\bWidget\s+build\s*\(/.test(code) ||
        /\bState\s*<[^>]+>/.test(code) ||
        /\b(?:Scaffold|MaterialApp|CupertinoApp|ThemeData|ListView\.builder|CustomScrollView)\s*\(/.test(
          code,
        ) ||
        /\b(?:Navigator|Theme|MediaQuery)\.of\s*\(/.test(code)
      ) {
        detectedFrameworks.add("Flutter");
      }
    }

    if (
      /from\s+["']react(?:-dom)?(?:\/[^"']*)?["']|require\(\s*["']react(?:-dom)?["']\s*\)|\bReact\.(?:FC|Component|createElement|Fragment|memo|forwardRef)\b|\b(?:useState|useEffect|useMemo|useCallback|useRef|useContext|useReducer|createContext)\s*(?:<|\()/.test(
        code,
      )
    ) {
      detectedFrameworks.add("React");
    }

    if (
      /from\s+["']next(?:\/[^"']*)?["']|require\(\s*["']next(?:\/[^"']*)?["']\s*\)|\b(?:NextRequest|NextResponse)\b/.test(
        code,
      ) ||
      /(?:^|\/)next\.config\./i.test(normPath)
    ) {
      detectedFrameworks.add("Next.js");
    }

    const hasExpress =
      /from\s+["']express["']|require\(\s*["']express["']\s*\)|\bexpress\s*\(\s*\)/.test(code);
    if (hasExpress) {
      detectedFrameworks.add("Express");
      detectedFrameworks.add("Node.js");
    }

    const isFrontendDir =
      /(^|\/)(frontend|client|web|public|components|pages|hooks|browser)\//i.test(normPath);
    if (
      hasExpress ||
      /from\s+["']node:[^"']+["']|require\(\s*["']node:[^"']+["']\s*\)|\b(?:process\.env|Buffer\.from|setImmediate|AbortSignal\.timeout|module\.exports)\b|\bRouter\s*\(\s*\)/.test(
        code,
      ) ||
      (!isFrontendDir &&
        /\.(ts|js|mjs|cjs)$/i.test(normPath) &&
        /(^|\/)(backend|server|api|workers?|services?|controllers?|middleware|routes?)\//i.test(
          normPath,
        ))
    ) {
      detectedFrameworks.add("Node.js");
    }

    if (
      /@prisma\/client|generated\/prisma|\bPrismaClient\b|\bprisma\.[a-zA-Z_]\w*\.(?:findMany|findUnique|findFirst|create|createMany|update|updateMany|upsert|delete|deleteMany|count|\$transaction|\$queryRaw)\b/.test(
        code,
      )
    ) {
      detectedFrameworks.add("Prisma");
    }

    if (
      /from\s+["'](?:mongoose|mongodb)["']|require\(\s*["'](?:mongoose|mongodb)["']\s*\)|\b(?:mongoose\.Schema|mongoose\.model|MongoClient)\b/.test(
        code,
      )
    ) {
      detectedFrameworks.add("MongoDB");
    }

    if (
      /package:dio\/|\bDio\s*\(|\baxios(?:\.[a-z]+)?\s*\(|\b(?:router|app)\.(?:get|post|put|patch|delete)\s*\(|\bres\.status\s*\(|\breq\.(?:body|params|query)\b/.test(
        code,
      ) ||
      hasNonStaticRestFetch(code)
    ) {
      detectedFrameworks.add("REST API");
    }

    if (
      /tailwindcss|@tailwind\b|tailwind-merge/.test(code) ||
      /className\s*=\s*["'][^"']*\b(?:flex|grid|px-\d|py-\d|bg-[a-z]+-\d{2,3}|text-[a-z]+-\d{2,3})\b/.test(
        code,
      )
    ) {
      detectedFrameworks.add("Tailwind CSS");
    }

    if (
      /from\s+["'](?:graphql|graphql-tag|@apollo\/|urql)["']|require\(\s*["'](?:graphql|@apollo\/|urql)["']\s*\)|\b(?:gql`|GraphQLSchema|buildSchema)\b/.test(
        code,
      )
    ) {
      detectedFrameworks.add("GraphQL");
    }

    if (
      !isIgnoredRepoFile(normPath) &&
      !/\.min\.css$/i.test(normPath) &&
      /\.(?:html?|css|scss|sass|less)$/i.test(normPath)
    ) {
      detectedFrameworks.add("HTML/CSS");
    }

    if (!isIgnoredRepoFile(normPath)) {
      if (isDockerfilePath(normPath) || isDockerComposePath(normPath)) {
        detectedFrameworks.add("Docker");
      }
      if (isGithubWorkflowPath(normPath)) {
        detectedFrameworks.add("GitHub Actions");
      }
      if (/\.tf$/i.test(normPath)) {
        detectedFrameworks.add("Terraform");
      }
      if (/\.vue$/i.test(normPath)) {
        detectedFrameworks.add("Vue");
      }
      if (/\.svelte$/i.test(normPath)) {
        detectedFrameworks.add("Svelte");
      }
      if (/\.prisma$/i.test(normPath)) {
        detectedFrameworks.add("Prisma");
      }
      if (/\.sql$/i.test(normPath)) {
        detectedFrameworks.add("SQL");
      }
      if (/\.sh$/i.test(normPath)) {
        detectedFrameworks.add("Shell/Bash");
      }
    }
  }

  const orderedFrameworks = FRAMEWORK_DETECTION_ORDER.filter((fw) =>
    detectedFrameworks.has(fw),
  );
  return [...new Set([...languages, ...orderedFrameworks])];
};

/**
 * Resolves an LLM-emitted skill name to a canonical DB Skill record via exact name or alias match.
 */
export const resolveCanonicalSkill = (
  rawName: string,
  canonicalSkills: ICanonicalSkillRecord[],
): ICanonicalSkillRecord | null => {
  const normalized = rawName.trim().toLowerCase();
  if (!normalized) return null;

  for (const skill of canonicalSkills) {
    if (skill.name.toLowerCase() === normalized) return skill;
  }

  for (const skill of canonicalSkills) {
    if (skill.aliases.some((alias) => alias.trim().toLowerCase() === normalized)) {
      return skill;
    }
  }

  // Punctuation-stripped fallback (e.g. "NodeJS" -> "Node.js", "NextJS" -> "Next.js")
  const compact = normalized.replace(/[^a-z0-9+#]/g, "");
  for (const skill of canonicalSkills) {
    if (skill.name.toLowerCase().replace(/[^a-z0-9+#]/g, "") === compact) {
      return skill;
    }
    if (
      skill.aliases.some(
        (alias) => alias.toLowerCase().replace(/[^a-z0-9+#]/g, "") === compact,
      )
    ) {
      return skill;
    }
  }

  return null;
};
