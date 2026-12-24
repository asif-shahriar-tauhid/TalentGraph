import "../../../test/setup";
import assert from "node:assert/strict";
import os from "node:os";
import { afterEach, describe, it } from "node:test";

const BASE = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://u:p@db:5432/app",
  JWT_ACCESS_SECRET: "prod_access_secret_value_0123456789",
  JWT_REFRESH_SECRET: "prod_refresh_secret_value_9876543210",
  SERVICE_API_KEY: "a-very-long-random-service-key-123456",
  SYSTEM_ADMIN_PASSWORD: "Str0ng&UniqueAdminPass",
  TOKEN_ENCRYPTION_KEY: "0123456789abcdef".repeat(4),
};

const saved = { ...process.env };
let n = 0;

const loadConfig = async (env: Record<string, string | undefined>) => {
  for (const k of [
    ...Object.keys(BASE),
    "FRONTEND_URL",
    "BACKEND_URL",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_CALLBACK_URL",
    "CHATBOT_ENABLED",
    "GEMINI_CHAT_MODELS",
  ]) {
    delete process.env[k];
  }
  Object.assign(process.env, BASE);
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  // Run from an empty dir so dotenv cannot pull values from the developer's real .env,
  // and bust the ESM cache (query string) so config re-validates the current env.
  const cwd = process.cwd();
  process.chdir(os.tmpdir());
  try {
    return (await import(`../index.ts?case=${n++}`)).default;
  } finally {
    process.chdir(cwd);
  }
};

afterEach(() => {
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
});

describe("config env validation", () => {
  it("accepts a complete production environment", async () => {
    const config = await loadConfig({});
    assert.equal(config.service_api_key, BASE.SERVICE_API_KEY);
  });

  it("fails fast when a required secret is missing", async () => {
    await assert.rejects(loadConfig({ JWT_ACCESS_SECRET: undefined }), /JWT_ACCESS_SECRET/);
    await assert.rejects(loadConfig({ DATABASE_URL: undefined }), /DATABASE_URL/);
  });

  it("refuses production without SERVICE_API_KEY (no hardcoded fallback)", async () => {
    await assert.rejects(loadConfig({ SERVICE_API_KEY: undefined }), /SERVICE_API_KEY/);
  });

  it("refuses production with the default admin password or weak service key", async () => {
    await assert.rejects(loadConfig({ SYSTEM_ADMIN_PASSWORD: undefined }), /SYSTEM_ADMIN_PASSWORD/);
    await assert.rejects(loadConfig({ SYSTEM_ADMIN_PASSWORD: "AdminPassword@123" }), /SYSTEM_ADMIN_PASSWORD/);
    await assert.rejects(loadConfig({ SERVICE_API_KEY: "short" }), /SERVICE_API_KEY/);
  });

  it("refuses identical or placeholder JWT secrets in production", async () => {
    await assert.rejects(
      loadConfig({ JWT_REFRESH_SECRET: BASE.JWT_ACCESS_SECRET }),
      /must differ/,
    );
    await assert.rejects(
      loadConfig({ JWT_ACCESS_SECRET: "your_super_secret_access_jwt_key_123" }),
      /placeholder/,
    );
  });

  it("never falls back to a public service key in development", async () => {
    const config = await loadConfig({ NODE_ENV: "development", SERVICE_API_KEY: undefined });
    assert.equal(config.service_api_key, "");
  });

  it("loads optional *_1 LLM backup keys and defaults them to empty strings when unset", async () => {
    const unset = await loadConfig({
      GEMINI_API_KEY_1: undefined,
      GROQ_API_KEY_1: undefined,
      OPENROUTER_API_KEY_1: undefined,
    });
    assert.equal(unset.gemini_api_key_fallback, "");
    assert.equal(unset.groq_api_key_fallback, "");
    assert.equal(unset.openrouter_api_key_fallback, "");

    const configured = await loadConfig({
      GEMINI_API_KEY_1: "backup-gemini-key",
      GROQ_API_KEY_1: "backup-groq-key",
      OPENROUTER_API_KEY_1: "backup-openrouter-key",
    });
    assert.equal(configured.gemini_api_key_fallback, "backup-gemini-key");
    assert.equal(configured.groq_api_key_fallback, "backup-groq-key");
    assert.equal(configured.openrouter_api_key_fallback, "backup-openrouter-key");
  });

  it("accepts GOOGLE_CALLBACK_URL matching primary_frontend_url in production without warning", async () => {
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    try {
      const config = await loadConfig({
        FRONTEND_URL: "https://talentgraph-frontend-ten.vercel.app,https://custom.example.com",
        BACKEND_URL: "https://talentgraph-backend-dl19.onrender.com",
        GOOGLE_CLIENT_ID: "123456-real.apps.googleusercontent.com",
        GOOGLE_CLIENT_SECRET: "GOCSPX-real-secret",
        GOOGLE_CALLBACK_URL:
          "https://talentgraph-frontend-ten.vercel.app/api/v1/auth/google/callback",
      });
      assert.equal(config.primary_frontend_url, "https://talentgraph-frontend-ten.vercel.app");
      assert.equal(
        config.google_callback_url,
        "https://talentgraph-frontend-ten.vercel.app/api/v1/auth/google/callback",
      );
      assert.equal(warnings.length, 0);
    } finally {
      console.warn = origWarn;
    }
  });

  it("allows GOOGLE_CALLBACK_URL matching explicit BACKEND_URL in production with a warning", async () => {
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "));
    };
    try {
      const config = await loadConfig({
        FRONTEND_URL: "https://talentgraph-frontend-ten.vercel.app",
        BACKEND_URL: "https://talentgraph-backend-dl19.onrender.com",
        GOOGLE_CALLBACK_URL:
          "https://talentgraph-backend-dl19.onrender.com/api/v1/auth/google/callback",
      });
      assert.equal(
        config.google_callback_url,
        "https://talentgraph-backend-dl19.onrender.com/api/v1/auth/google/callback",
      );
      assert.equal(warnings.length, 1);
      assert.match(
        warnings[0]!,
        /https:\/\/talentgraph-frontend-ten\.vercel\.app\/api\/v1\/auth\/google\/callback/,
      );
    } finally {
      console.warn = origWarn;
    }
  });

  it("rejects mismatched GOOGLE_CALLBACK_URL origins in production (including localhost fallback)", async () => {
    await assert.rejects(
      loadConfig({
        FRONTEND_URL: "https://talentgraph-frontend-ten.vercel.app",
        BACKEND_URL: "https://talentgraph-backend-dl19.onrender.com",
        GOOGLE_CALLBACK_URL: "https://evil.other.dev/api/v1/auth/google/callback",
      }),
      /GOOGLE_CALLBACK_URL origin/,
    );

    await assert.rejects(
      loadConfig({
        FRONTEND_URL: "https://talentgraph-frontend-ten.vercel.app",
        BACKEND_URL: undefined,
        GOOGLE_CALLBACK_URL: "http://localhost:5000/api/v1/auth/google/callback",
      }),
      /GOOGLE_CALLBACK_URL origin/,
    );

    await assert.rejects(
      loadConfig({
        FRONTEND_URL: "https://talentgraph-frontend-ten.vercel.app",
        BACKEND_URL: "https://talentgraph-backend-dl19.onrender.com",
        GOOGLE_CALLBACK_URL: "http://localhost:5000/api/v1/auth/google/callback",
      }),
      /GOOGLE_CALLBACK_URL origin/,
    );
  });

  it("rejects malformed or wrong-path GOOGLE_CALLBACK_URL in production", async () => {
    await assert.rejects(
      loadConfig({
        FRONTEND_URL: "https://talentgraph-frontend-ten.vercel.app",
        GOOGLE_CALLBACK_URL: "not-a-url",
      }),
      /GOOGLE_CALLBACK_URL must be a valid URL/,
    );

    await assert.rejects(
      loadConfig({
        FRONTEND_URL: "https://talentgraph-frontend-ten.vercel.app",
        GOOGLE_CALLBACK_URL: "https://talentgraph-frontend-ten.vercel.app/wrong/callback",
      }),
      /GOOGLE_CALLBACK_URL path must be \/api\/v1\/auth\/google\/callback/,
    );
  });

  it("rejects placeholder GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in production", async () => {
    await assert.rejects(
      loadConfig({
        GOOGLE_CLIENT_ID: "your_google_client_id",
      }),
      /GOOGLE_CLIENT_ID must not be a placeholder/,
    );

    await assert.rejects(
      loadConfig({
        GOOGLE_CLIENT_SECRET: "your_google_client_secret",
      }),
      /GOOGLE_CLIENT_SECRET must not be a placeholder/,
    );
  });

  it("allows localhost:5000 GOOGLE_CALLBACK_URL with localhost:3000 FRONTEND_URL in development", async () => {
    const config = await loadConfig({
      NODE_ENV: "development",
      FRONTEND_URL: "http://localhost:3000",
      GOOGLE_CALLBACK_URL: "http://localhost:5000/api/v1/auth/google/callback",
    });
    assert.equal(config.google_callback_url, "http://localhost:5000/api/v1/auth/google/callback");
  });

  it("parses CHATBOT_ENABLED kill switch defaulting to true", async () => {
    for (const enabledValue of [undefined, "", "   ", "true", "TRUE", "1", "yes", "on", "maybe"]) {
      const cfg = await loadConfig({ CHATBOT_ENABLED: enabledValue });
      assert.equal(
        cfg.chatbot_enabled,
        true,
        `Expected chatbot_enabled=true for CHATBOT_ENABLED=${JSON.stringify(enabledValue)}`,
      );
    }

    for (const disabledValue of ["false", "FALSE", "  False  ", "0", " 0 ", "no", "NO"]) {
      const cfg = await loadConfig({ CHATBOT_ENABLED: disabledValue });
      assert.equal(
        cfg.chatbot_enabled,
        false,
        `Expected chatbot_enabled=false for CHATBOT_ENABLED=${JSON.stringify(disabledValue)}`,
      );
    }
  });

  it("parses GEMINI_CHAT_MODELS CSV with trimming and default fallback", async () => {
    for (const unsetValue of [undefined, "", "  ,  , "]) {
      const cfg = await loadConfig({ GEMINI_CHAT_MODELS: unsetValue });
      assert.deepEqual(cfg.gemini_chat_models, [
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
      ]);
    }

    const custom = await loadConfig({
      GEMINI_CHAT_MODELS: "  gemini-3.1-flash-lite , , gemini-3.5-flash-lite  ",
    });
    assert.deepEqual(custom.gemini_chat_models, [
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
    ]);
  });
});
