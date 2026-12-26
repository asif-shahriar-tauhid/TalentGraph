import config from "../../config";
import { prisma } from "../../lib/prisma";
import { type Clock, systemClock } from "../../shared/clock";
import { isJobOpen } from "../../shared/policies/jobPolicy";
import { PAYMENT_PLANS, type PaymentPlanCode } from "../payment/payment.plans";
import { EmailService, isEmailEnabled } from "./email.service";
import type { DigestJobItem } from "./email.templates";
import {
  resolveUnsubscribeSecret,
  signJobDigestUnsubscribeToken,
} from "./email.unsubscribe";

const DAY_MS = 24 * 60 * 60 * 1000;
const INITIAL_DELAY_MS = 30_000;
const WORKER_INTERVAL_MS = 6 * 60 * 60 * 1000;
const DEFAULT_DIGEST_BATCH_SIZE = 20;
const DEFAULT_SEND_DELAY_MS = 500;

let workerStarted = false;
let tickInFlight = false;
let initialTimer: NodeJS.Timeout | null = null;
let intervalTimer: NodeJS.Timeout | null = null;
let warnedMissingDigestSecret = false;

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const _emailWorkerInternals = {
  resetWarnings: () => {
    warnedMissingDigestSecret = false;
  },
};

export const formatIsoWeek = (date: Date): string => {
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
};

export interface CandidateMatchSkill {
  skillId: string;
  skillName?: string;
  overallScore?: number;
}

export interface DigestCandidateJob {
  id: string;
  title: string;
  status: "DRAFT" | "PENDING_VERIFICATION" | "ACTIVE" | "CLOSED" | "ARCHIVED";
  closesAt: Date | null;
  workArrangement?: string | null;
  location?: string | null;
  createdAt: Date;
  company: { name: string };
  requirements: Array<{
    skillId: string;
    weight: number;
    skill: { id: string; name: string };
  }>;
}

export interface MatchedDigestJob {
  id: string;
  title: string;
  companyName: string;
  locationOrRemote: string;
  matchedSkills: string[];
  matchWeightSum: number;
  createdAt: Date;
}

export const matchJobsForCandidate = (params: {
  candidateSkills: CandidateMatchSkill[];
  openJobs: DigestCandidateJob[];
  appliedJobIds: Set<string>;
  previouslySentJobIds: Set<string>;
  now: Date;
  maxJobs?: number;
}): MatchedDigestJob[] => {
  const maxJobs = params.maxJobs ?? 5;
  const candidateSkillIds = new Set(params.candidateSkills.map((s) => s.skillId));
  if (candidateSkillIds.size === 0) return [];

  const matched: MatchedDigestJob[] = [];

  for (const job of params.openJobs) {
    if (!isJobOpen({ status: job.status, closesAt: job.closesAt }, params.now)) {
      continue;
    }
    if (params.appliedJobIds.has(job.id) || params.previouslySentJobIds.has(job.id)) {
      continue;
    }

    const matchedSkills: string[] = [];
    let matchWeightSum = 0;

    for (const req of job.requirements) {
      if (candidateSkillIds.has(req.skillId)) {
        matchedSkills.push(req.skill.name);
        matchWeightSum += Number.isFinite(req.weight) ? req.weight : 0;
      }
    }

    if (matchedSkills.length === 0) continue;

    const locationParts = [job.workArrangement, job.location]
      .filter((part): part is string => Boolean(part && part.trim()))
      .map((part) => part.trim());
    const locationOrRemote =
      locationParts.length > 0 ? locationParts.join(" · ") : "Location unspecified";

    matched.push({
      id: job.id,
      title: job.title,
      companyName: job.company.name,
      locationOrRemote,
      matchedSkills,
      matchWeightSum,
      createdAt: job.createdAt,
    });
  }

  matched.sort((a, b) => {
    if (b.matchWeightSum !== a.matchWeightSum) return b.matchWeightSum - a.matchWeightSum;
    if (b.matchedSkills.length !== a.matchedSkills.length) {
      return b.matchedSkills.length - a.matchedSkills.length;
    }
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  return matched.slice(0, maxJobs);
};

const formatUtcDate = (date: Date): string =>
  date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

const resolvePlanName = (tier: string, isCompany: boolean): string => {
  const candidates: PaymentPlanCode[] = isCompany
    ? ["RECRUITER_STARTER", "RECRUITER_GROWTH", "RECRUITER_PAY_PER_JOB"]
    : ["CANDIDATE_PREMIUM"];
  for (const code of candidates) {
    if (PAYMENT_PLANS[code].targetTier === tier) {
      return PAYMENT_PLANS[code].name;
    }
  }
  return tier;
};

export const runSubscriptionExpiryReminders = async (deps?: {
  clock?: Clock;
  daysWindow?: number;
}): Promise<{ checked: number; sent: number; skipped?: boolean }> => {
  if (!isEmailEnabled()) {
    return { checked: 0, sent: 0, skipped: true };
  }

  const now = (deps?.clock ?? systemClock).now();
  const daysWindow = Math.max(
    1,
    Math.floor(deps?.daysWindow ?? config.subscription_expiry_reminder_days),
  );
  const windowEnd = new Date(now.getTime() + daysWindow * DAY_MS);

  // Strictly query real Subscription rows; never inspect migrated zero-Subscription profiles.
  const expiringSubscriptions = await prisma.subscription.findMany({
    where: {
      status: "ACTIVE",
      currentPeriodEnd: {
        gt: now,
        lte: windowEnd,
      },
    },
    include: {
      candidate: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              isDeleted: true,
              status: true,
            },
          },
        },
      },
      company: {
        include: {
          recruiters: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  role: true,
                  isDeleted: true,
                  status: true,
                },
              },
            },
          },
        },
      },
    },
  });

  let sent = 0;

  for (const sub of expiringSubscriptions) {
    const msLeft = sub.currentPeriodEnd.getTime() - now.getTime();
    const daysLeft = Math.max(1, Math.ceil(msLeft / DAY_MS));
    const expiryDateText = formatUtcDate(sub.currentPeriodEnd);

    if (sub.candidate?.user) {
      const user = sub.candidate.user;
      if (user.isDeleted || user.status !== "ACTIVE" || !user.email) continue;
      const result = await EmailService.sendSubscriptionExpiringSoon({
        userId: user.id,
        to: user.email,
        recipientName: user.name,
        planName: resolvePlanName(sub.tier, false),
        daysLeft,
        expiryDateText,
        subscriptionUrl: "/candidate/subscription",
        idempotencyKey: `sub_expiring:${sub.id}:${daysWindow}d`,
      });
      if (result.status === "SENT") sent += 1;
      continue;
    }

    if (sub.company?.recruiters?.length) {
      const primaryRecruiter =
        sub.company.recruiters.find(
          (r) => r.user.role === "RECRUITER" && !r.user.isDeleted && r.user.status === "ACTIVE",
        ) ??
        sub.company.recruiters.find((r) => !r.user.isDeleted && r.user.status === "ACTIVE");

      if (!primaryRecruiter?.user.email) continue;
      const user = primaryRecruiter.user;
      const result = await EmailService.sendSubscriptionExpiringSoon({
        userId: user.id,
        to: user.email,
        recipientName: user.name,
        planName: resolvePlanName(sub.tier, true),
        daysLeft,
        expiryDateText,
        subscriptionUrl: "/recruiter/billing",
        idempotencyKey: `sub_expiring:${sub.id}:${daysWindow}d`,
      });
      if (result.status === "SENT") sent += 1;
    }
  }

  return { checked: expiringSubscriptions.length, sent };
};

const extractSentJobIds = (metadata: unknown): string[] => {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return [];
  const rawIds = (metadata as Record<string, unknown>).jobIds;
  if (!Array.isArray(rawIds)) return [];
  return rawIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
};

export const runJobRecommendationDigests = async (deps?: {
  clock?: Clock;
  sleepFn?: (ms: number) => Promise<void>;
  maxBatchSize?: number;
  intervalDays?: number;
  enabled?: boolean;
  unsubscribeSecret?: string;
}): Promise<{
  processed: number;
  sent: number;
  skippedReason?: "disabled" | "missing_secret" | "email_disabled";
}> => {
  const enabled =
    deps?.enabled !== undefined
      ? deps.enabled
      : process.env.JOB_DIGEST_WORKER_ENABLED !== undefined
        ? process.env.JOB_DIGEST_WORKER_ENABLED.trim().toLowerCase() === "true"
        : config.job_digest_worker_enabled;

  if (!enabled) {
    return { processed: 0, sent: 0, skippedReason: "disabled" };
  }

  const secret = resolveUnsubscribeSecret(deps?.unsubscribeSecret);
  if (!secret) {
    if (!warnedMissingDigestSecret) {
      warnedMissingDigestSecret = true;
      console.warn(
        "[email.worker] EMAIL_UNSUBSCRIBE_SECRET is unset; job-recommendation digest emails are disabled.",
      );
    }
    return { processed: 0, sent: 0, skippedReason: "missing_secret" };
  }

  if (!isEmailEnabled()) {
    return { processed: 0, sent: 0, skippedReason: "email_disabled" };
  }

  const now = (deps?.clock ?? systemClock).now();
  const sleepFn = deps?.sleepFn ?? defaultSleep;
  const maxBatchSize = Math.max(1, Math.floor(deps?.maxBatchSize ?? DEFAULT_DIGEST_BATCH_SIZE));
  const intervalDays = Math.max(
    1,
    Math.floor(deps?.intervalDays ?? config.job_digest_interval_days),
  );
  const cutoff = new Date(now.getTime() - intervalDays * DAY_MS);

  const candidates = await prisma.user.findMany({
    where: {
      role: "CANDIDATE",
      status: "ACTIVE",
      isDeleted: false,
      jobRecommendationEmailsEnabled: true,
      OR: [{ lastJobDigestSentAt: null }, { lastJobDigestSentAt: { lte: cutoff } }],
    },
    take: maxBatchSize,
    orderBy: [{ lastJobDigestSentAt: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      candidateProfile: {
        select: {
          id: true,
          skills: {
            where: { evidence: { some: {} } },
            select: { skillId: true, overallScore: true },
          },
          applications: {
            select: { jobId: true },
          },
        },
      },
    },
  });

  if (candidates.length === 0) {
    return { processed: 0, sent: 0 };
  }

  const openJobs = await prisma.job.findMany({
    where: {
      status: "ACTIVE",
      company: { verificationStatus: "VERIFIED" },
      OR: [{ closesAt: null }, { closesAt: { gt: now } }],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      closesAt: true,
      workArrangement: true,
      location: true,
      createdAt: true,
      company: { select: { name: true } },
      requirements: {
        select: {
          skillId: true,
          weight: true,
          skill: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (openJobs.length === 0) {
    return { processed: candidates.length, sent: 0 };
  }

  const userIds = candidates.map((c) => c.id);
  const priorDeliveries = await prisma.emailDelivery.findMany({
    where: {
      userId: { in: userIds },
      template: "job_recommendation_digest",
      status: "SENT",
    },
    select: {
      userId: true,
      metadata: true,
    },
  });

  const sentJobIdsByUser = new Map<string, Set<string>>();
  for (const row of priorDeliveries) {
    if (!row.userId) continue;
    const set = sentJobIdsByUser.get(row.userId) ?? new Set<string>();
    for (const jobId of extractSentJobIds(row.metadata)) {
      set.add(jobId);
    }
    sentJobIdsByUser.set(row.userId, set);
  }

  const frontendBase = config.primary_frontend_url.replace(/\/+$/, "");
  const apiBase = (config.primary_frontend_url || config.backend_url).replace(/\/+$/, "");
  const weekBucket = formatIsoWeek(now);
  let sent = 0;

  for (const user of candidates) {
    const profile = user.candidateProfile;
    if (!profile || !user.email) continue;

    const appliedJobIds = new Set(profile.applications.map((a) => a.jobId));
    const previouslySentJobIds = sentJobIdsByUser.get(user.id) ?? new Set<string>();

    const matches = matchJobsForCandidate({
      candidateSkills: profile.skills,
      openJobs,
      appliedJobIds,
      previouslySentJobIds,
      now,
      maxJobs: 5,
    });

    if (matches.length === 0) continue;

    const token = signJobDigestUnsubscribeToken(user.id, {
      secret,
      nowMs: now.getTime(),
    });
    const unsubscribeUrl = `${apiBase}/api/v1/email-preferences/unsubscribe?token=${encodeURIComponent(token)}`;

    const digestJobs: DigestJobItem[] = matches.map((match) => ({
      title: match.title,
      companyName: match.companyName,
      locationOrRemote: match.locationOrRemote,
      matchedSkills: match.matchedSkills,
      jobUrl: `${frontendBase}/candidate/jobs/${encodeURIComponent(match.id)}`,
    }));

    const result = await EmailService.sendJobRecommendationDigest({
      userId: user.id,
      to: user.email,
      recipientName: user.name,
      jobs: digestJobs,
      jobIds: matches.map((m) => m.id),
      browseUrl: `${frontendBase}/candidate/jobs`,
      unsubscribeUrl,
      listUnsubscribeUrl: unsubscribeUrl,
      idempotencyKey: `job_digest:${user.id}:${weekBucket}`,
    });

    if (result.status === "SENT") {
      sent += 1;
      await prisma.user
        .update({
          where: { id: user.id },
          data: { lastJobDigestSentAt: now },
        })
        .catch(() => {});
      if (DEFAULT_SEND_DELAY_MS > 0) {
        await sleepFn(DEFAULT_SEND_DELAY_MS);
      }
    }
  }

  return { processed: candidates.length, sent };
};

const runTick = async () => {
  if (tickInFlight) return;
  tickInFlight = true;
  try {
    await runSubscriptionExpiryReminders();
    await runJobRecommendationDigests();
  } catch (err) {
    const code = (err as { code?: string; name?: string })?.code ??
      (err as { name?: string })?.name ??
      "UNKNOWN";
    console.warn(`[email.worker] Scheduled email tick failed (code=${code}).`);
  } finally {
    tickInFlight = false;
  }
};

export const startEmailWorkers = (): void => {
  if (workerStarted) return;
  workerStarted = true;

  initialTimer = setTimeout(() => {
    initialTimer = null;
    void runTick();
  }, INITIAL_DELAY_MS);
  initialTimer.unref();

  intervalTimer = setInterval(() => {
    void runTick();
  }, WORKER_INTERVAL_MS);
  intervalTimer.unref();
};

export const stopEmailWorkers = (): void => {
  workerStarted = false;
  if (initialTimer) {
    clearTimeout(initialTimer);
    initialTimer = null;
  }
  if (intervalTimer) {
    clearInterval(intervalTimer);
    intervalTimer = null;
  }
};
