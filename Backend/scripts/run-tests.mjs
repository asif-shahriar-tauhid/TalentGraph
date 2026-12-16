import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, "..");
const srcRoot = path.join(backendRoot, "src");

const suiteArg = process.argv.find((arg) => arg.startsWith("--suite="));
const suite = suiteArg ? suiteArg.slice("--suite=".length) : "unit";

const VALID_SUITES = new Set(["unit", "integration", "contract"]);
if (!VALID_SUITES.has(suite)) {
  console.error(`Unknown --suite="${suite}". Expected unit, integration, or contract.`);
  process.exit(1);
}

/**
 * Recursively collects test file paths under `dir` matching the requested suite.
 * @param {string} dir
 * @returns {string[]}
 */
function collectTests(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "generated" || entry.name === "node_modules") continue;
      results.push(...collectTests(fullPath));
      continue;
    }
    if (!entry.isFile()) continue;

    const isIntegration = entry.name.endsWith(".integration.test.ts");
    const isContract = entry.name.endsWith(".contract.test.ts");
    const isTest = entry.name.endsWith(".test.ts");

    if (suite === "unit" && isTest && !isIntegration && !isContract) {
      results.push(fullPath);
    } else if (suite === "integration" && isIntegration) {
      results.push(fullPath);
    } else if (suite === "contract" && isContract) {
      results.push(fullPath);
    }
  }
  return results;
}

const files = collectTests(srcRoot);
if (files.length === 0) {
  console.error(`No test files found for suite "${suite}" under ${srcRoot}.`);
  process.exit(1);
}

const localTsx = path.join(
  backendRoot,
  "node_modules",
  ".bin",
  process.platform === "win32" ? "tsx.cmd" : "tsx",
);
const testFlags =
  suite === "unit" ? ["--test"] : ["--test", "--test-concurrency=1"];

const command = fs.existsSync(localTsx) ? localTsx : "npx";
const args = fs.existsSync(localTsx)
  ? [...testFlags, ...files]
  : ["tsx", ...testFlags, ...files];

const result = spawnSync(command, args, {
  cwd: backendRoot,
  stdio: "inherit",
  env: process.env,
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
