import assert from "node:assert/strict";
import type { Server } from "node:http";
import bcrypt from "bcryptjs";
import app from "../../app";
import config from "../../app/config";
import { transporter } from "../../app/lib/nodemailer";
import { prisma } from "../../app/lib/prisma";
import { redisClient } from "../../app/lib/redis";
import { jwtUtils } from "../../app/utils/jwt";
import type { Role, UserStatus } from "../../generated/prisma/enums";

export interface CapturedEmail {
  to: unknown;
  subject: unknown;
  html?: unknown;
  text?: unknown;
}

export interface TestServerHandle {
  baseUrl: string;
  prisma: typeof prisma;
  redisClient: typeof redisClient;
  sentEmails: CapturedEmail[];
  resetState: () => Promise<void>;
  close: () => Promise<void>;
}

const assertSafeTestDatabase = () => {
  const parsed = new URL(config.database_url);
  const host = parsed.hostname.toLowerCase();
  const dbName = parsed.pathname.replace(/^\//, "").toLowerCase();
  const isLocalHost = host === "127.0.0.1" || host === "localhost";
  const isTestDb = dbName.includes("test") || dbName.includes("ci");
  assert.ok(
    isLocalHost && isTestDb,
    `Refusing to TRUNCATE non-test database: host=${host} db=${dbName}`,
  );
};

export const MINIMAL_PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
  "utf8",
);

export const MINIMAL_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

export const MINIMAL_M4A_BYTES = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
  0x4d, 0x34, 0x41, 0x20, 0x00, 0x00, 0x00, 0x00,
  0x4d, 0x34, 0x41, 0x20, 0x6d, 0x70, 0x34, 0x32,
]);

export async function startTestServer(): Promise<TestServerHandle> {
  assertSafeTestDatabase();

  await prisma.$connect();
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }

  const sentEmails: CapturedEmail[] = [];
  const origSendMail = transporter.sendMail.bind(transporter);
  (transporter as unknown as { sendMail: (mail: Record<string, unknown>) => Promise<{ messageId: string }> }).sendMail =
    async (mail: Record<string, unknown>) => {
      sentEmails.push({
        to: mail.to,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });
      return { messageId: `fake-msg-${sentEmails.length}` };
    };

  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind ephemeral HTTP server address.");
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const resetState = async () => {
    sentEmails.length = 0;
    const rows = await prisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    `;
    if (rows.length > 0) {
      const tableList = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`);
    }
    await redisClient.flushDb();
  };

  const close = async () => {
    (transporter as unknown as { sendMail: typeof origSendMail }).sendMail = origSendMail;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
      server.closeIdleConnections?.();
    });
    await prisma.$disconnect();
    if (redisClient.isOpen) {
      await redisClient.quit();
    }
  };

  return {
    baseUrl,
    prisma,
    redisClient,
    sentEmails,
    resetState,
    close,
  };
}

export const signAccessToken = (user: {
  id: string;
  email: string;
  role: Role;
  status?: UserStatus;
}): string => {
  return jwtUtils.createToken(
    {
      userId: user.id,
      email: user.email,
      role: user.role,
      status: user.status ?? "ACTIVE",
    },
    config.jwt_access_secret,
    config.jwt_access_expires_in,
  );
};

export async function seedCandidate(overrides: {
  name?: string;
  email?: string;
  password?: string;
  cvUrl?: string;
  subscriptionTier?: "FREE" | "PREMIUM";
  githubId?: string;
  githubToken?: string;
  status?: UserStatus;
} = {}) {
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const email = overrides.email ?? `candidate_${unique}@example.com`;
  const passwordHash = overrides.password
    ? await bcrypt.hash(overrides.password, config.bcrypt_salt_rounds)
    : null;

  const user = await prisma.user.create({
    data: {
      name: overrides.name ?? "Test Candidate",
      email,
      password: passwordHash,
      role: "CANDIDATE",
      status: overrides.status ?? "ACTIVE",
      authProvider: overrides.githubId ? "GITHUB" : "CREDENTIAL",
      emailVerified: true,
      githubId: overrides.githubId ?? null,
      githubToken: overrides.githubToken ?? null,
      candidateProfile: {
        create: {
          name: overrides.name ?? "Test Candidate",
          cvUrl: overrides.cvUrl ?? "",
          subscriptionTier: overrides.subscriptionTier ?? "FREE",
        },
      },
    },
    include: { candidateProfile: true },
  });

  return {
    user,
    profile: user.candidateProfile!,
    accessToken: signAccessToken(user),
  };
}

export async function seedRecruiterWithCompany(overrides: {
  companyName?: string;
  verificationStatus?: "DRAFT" | "PENDING" | "VERIFIED" | "REJECTED";
  email?: string;
} = {}) {
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const company = await prisma.company.create({
    data: {
      name: overrides.companyName ?? `Acme Corp ${unique}`,
      description: "Verified test company",
      website: "https://acme.example.com",
      verificationStatus: overrides.verificationStatus ?? "VERIFIED",
    },
  });

  const user = await prisma.user.create({
    data: {
      name: "Test Recruiter",
      email: overrides.email ?? `recruiter_${unique}@example.com`,
      role: "RECRUITER",
      status: "ACTIVE",
      emailVerified: true,
      recruiterProfile: {
        create: {
          name: "Test Recruiter",
          companyId: company.id,
        },
      },
    },
    include: { recruiterProfile: true },
  });

  return {
    user,
    recruiter: user.recruiterProfile!,
    company,
    accessToken: signAccessToken(user),
  };
}

export async function seedSkill(name = `TypeScript_${Math.random().toString(36).slice(2, 7)}`) {
  return prisma.skill.create({
    data: {
      name,
      category: "Programming Language",
      aliases: [name.toLowerCase()],
    },
  });
}

export async function seedAssessmentTemplate(params: {
  companyId: string;
  recruiterId: string;
  startsAt?: Date;
  endsAt?: Date;
  title?: string;
}) {
  const now = Date.now();
  const startsAt = params.startsAt ?? new Date(now - 60_000);
  const endsAt = params.endsAt ?? new Date(now + 30 * 60_000);

  return prisma.assessmentTemplate.create({
    data: {
      companyId: params.companyId,
      createdById: params.recruiterId,
      title: params.title ?? "Systems Engineering Quiz",
      description: "Automated test assessment",
      overallDurationSecs: 300,
      startsAt,
      endsAt,
      questions: {
        create: [
          {
            text: "Which protocol guarantees consensus under crash faults?",
            type: "MULTIPLE_CHOICE",
            options: [
              { id: "opt_a", text: "Raft", marks: 10 },
              { id: "opt_b", text: "UDP", marks: 0 },
            ],
            correctAnswer: "opt_a",
            points: 10,
            timeLimitSecs: 120,
          },
          {
            text: "Which HTTP status code indicates an unauthenticated request?",
            type: "MULTIPLE_CHOICE",
            options: [
              { id: "opt_1", text: "401", marks: 10 },
              { id: "opt_2", text: "200", marks: 0 },
            ],
            correctAnswer: "opt_1",
            points: 10,
            timeLimitSecs: 120,
          },
        ],
      },
    },
    include: { questions: true },
  });
}

export async function seedJob(params: {
  companyId: string;
  recruiterId: string;
  skillId: string;
  assessmentId?: string | null;
  status?: "DRAFT" | "ACTIVE" | "CLOSED" | "ARCHIVED";
  closesAt?: Date | null;
  title?: string;
}) {
  return prisma.job.create({
    data: {
      companyId: params.companyId,
      recruiterId: params.recruiterId,
      title: params.title ?? "Senior Backend Engineer",
      description:
        "Build resilient distributed services and clean TypeScript APIs with real PostgreSQL persistence.",
      status: params.status ?? "ACTIVE",
      assessmentId: params.assessmentId ?? null,
      workArrangement: "REMOTE",
      location: "Remote",
      jobType: "FULL_TIME",
      experienceLevel: "SENIOR",
      responsibilities: ["Design backend APIs", "Write integration tests"],
      closesAt: params.closesAt ?? null,
      requirements: {
        create: [
          {
            skillId: params.skillId,
            weight: 100,
            minThreshold: 60,
            isPreferred: false,
          },
        ],
      },
    },
    include: {
      company: true,
      assessment: { include: { questions: true } },
      requirements: { include: { skill: true } },
    },
  });
}
