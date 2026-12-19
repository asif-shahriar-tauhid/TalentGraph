import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, "..");

const suiteArg = process.argv.find((arg) => arg.startsWith("--suite="));
const suite = suiteArg ? suiteArg.slice("--suite=".length) : "integration";
const VALID_SUITES = new Set(["integration", "contract", "load"]);
if (!VALID_SUITES.has(suite)) {
  console.error(`Unknown --suite="${suite}". Expected integration, contract, or load.`);
  process.exit(1);
}

const useExternalServices = Boolean(process.env.TEST_DATABASE_URL && process.env.TEST_REDIS_URL);
const keepContainers = process.env.KEEP_TEST_CONTAINERS === "1";

const databaseUrl =
  process.env.TEST_DATABASE_URL ||
  "postgresql://postgres:postgres@127.0.0.1:55432/talentgraph_test?schema=public";
const redisUrl = process.env.TEST_REDIS_URL || "redis://127.0.0.1:56379";

const run = (cmd, args, env = process.env) => {
  const res = spawnSync(cmd, args, {
    cwd: backendRoot,
    stdio: "inherit",
    env,
  });
  if (res.error) throw res.error;
  return res.status ?? 1;
};

const composeFile = path.join(backendRoot, "docker-compose.test.yml");

const testEnv = {
  ...process.env,
  NODE_ENV: "test",
  PORT: "0",
  DATABASE_URL: databaseUrl,
  REDIS_URL: redisUrl,
  REDIS_HOST: "127.0.0.1",
  REDIS_PORT: "56379",
  REDIS_USER: "",
  REDIS_PASSWORD: "",
  JWT_ACCESS_SECRET: "integration_test_access_secret_0123456789abcdef",
  JWT_REFRESH_SECRET: "integration_test_refresh_secret_fedcba9876543210",
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_REFRESH_EXPIRES_IN: "7d",
  BCRYPT_SALT_ROUNDS: "4",
  TOKEN_ENCRYPTION_KEY:
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  FRONTEND_URL: "http://localhost:3000",
  BACKEND_URL: "http://127.0.0.1:5000",
  MOBILE_CALLBACK_URL: "talentgraph://auth/callback",
  GITHUB_CLIENT_ID: "test-gh-client-id",
  GITHUB_CLIENT_SECRET: "test-gh-client-secret",
  GITHUB_CALLBACK_URL: "http://127.0.0.1:5000/api/v1/auth/github/callback",
  GOOGLE_CLIENT_ID: "test-google-client-id",
  GOOGLE_CLIENT_SECRET: "test-google-client-secret",
  GOOGLE_CALLBACK_URL: "http://127.0.0.1:5000/api/v1/auth/google/callback",
  CLOUDINARY_CLOUD_NAME: "testcloud",
  CLOUDINARY_API_KEY: "testkey",
  CLOUDINARY_API_SECRET: "testsecret",
  GEMINI_API_KEY: "test-gemini-key",
  GROQ_API_KEY: "test-groq-key",
  OPENROUTER_API_KEY: "test-openrouter-key",
  SMTP_USER: "",
  SMTP_PASSWORD: "",
};

let exitCode = 1;
let startedContainers = false;

try {
  if (!useExternalServices) {
    console.log("[test-infra] Starting Postgres (pgvector:pg17) & Redis containers...");
    const upStatus = run("docker", ["compose", "-f", composeFile, "up", "-d", "--wait"]);
    if (upStatus !== 0) {
      process.exit(upStatus);
    }
    startedContainers = true;
  } else {
    console.log("[test-infra] Using external TEST_DATABASE_URL and TEST_REDIS_URL.");
  }

  console.log("[test-infra] Applying Prisma migrations...");
  const localPrisma = path.join(
    backendRoot,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "prisma.cmd" : "prisma",
  );
  const migrateStatus = fs.existsSync(localPrisma)
    ? run(localPrisma, ["migrate", "deploy"], testEnv)
    : run("npx", ["prisma", "migrate", "deploy"], testEnv);

  if (migrateStatus !== 0) {
    process.exit(migrateStatus);
  }

  if (suite === "load") {
    const localTsx = path.join(
      backendRoot,
      "node_modules",
      ".bin",
      process.platform === "win32" ? "tsx.cmd" : "tsx",
    );
    exitCode = fs.existsSync(localTsx)
      ? run(localTsx, [path.join(backendRoot, "scripts", "load-test.ts")], testEnv)
      : run("npx", ["tsx", "scripts/load-test.ts"], testEnv);
  } else {
    exitCode = run("node", ["scripts/run-tests.mjs", `--suite=${suite}`], testEnv);
  }
} finally {
  if (startedContainers && !keepContainers) {
    console.log("[test-infra] Tearing down test containers...");
    run("docker", ["compose", "-f", composeFile, "down", "-v"]);
  }
}

process.exit(exitCode);
