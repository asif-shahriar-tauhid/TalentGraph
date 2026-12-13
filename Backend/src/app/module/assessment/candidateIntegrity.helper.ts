import type { IntegrityReviewVerdict, Prisma } from "../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";

export interface ICandidateIntegritySummary {
  totalFlags: number;
  confirmedViolations: number;
  flaggedAttemptsCount: number;
}

export interface ICandidateIntegrityAttemptStat {
  attemptId: string;
  reviewVerdict: IntegrityReviewVerdict;
  flagCount: number;
}

export interface CandidateIntegritySummaryEntry {
  attempts: ICandidateIntegrityAttemptStat[];
}

export interface ICandidateIntegrityIncidentFlag {
  id: string;
  type: string;
  description: string;
  timestamp: Date;
  snapshotId: string | null;
  audioSnapshotId: string | null;
  snapshot: {
    id: string;
    imageUrl: string;
    elapsedSecs: number;
    timestamp: Date;
  } | null;
  audioSnapshot: {
    id: string;
    audioUrl: string;
    durationSecs: number;
    elapsedSecs: number;
    timestamp: Date;
  } | null;
  flaggedBy: {
    recruiterProfileId: string;
    name: string;
  } | null;
}

export interface ICandidateIntegrityIncident {
  attemptId: string;
  assessmentTitle: string;
  jobTitle: string;
  companyName: string;
  isSameCompany: boolean;
  startedAt: Date;
  completedAt: Date | null;
  reviewVerdict: IntegrityReviewVerdict;
  reviewReason: string | null;
  reviewedAt: Date | null;
  flags: ICandidateIntegrityIncidentFlag[];
}

export interface ICandidateIntegrityHistory {
  summary: ICandidateIntegritySummary;
  incidents: ICandidateIntegrityIncident[];
}

const extractConfigSnapshotTitle = (raw: Prisma.JsonValue): string | null => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const title = (raw as Record<string, unknown>).title;
  if (typeof title !== "string") {
    return null;
  }
  const trimmed = title.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * Summarizes integrity stats for a candidate, optionally excluding a specific attemptId
 * so callers can show prior/other-attempt counts alongside an active attempt review.
 */
export const summarizeCandidateIntegrity = (
  entry: CandidateIntegritySummaryEntry | undefined,
  excludeAttemptId?: string,
): ICandidateIntegritySummary => {
  if (!entry) {
    return {
      totalFlags: 0,
      confirmedViolations: 0,
      flaggedAttemptsCount: 0,
    };
  }

  let totalFlags = 0;
  let confirmedViolations = 0;
  let flaggedAttemptsCount = 0;

  for (const stat of entry.attempts) {
    if (excludeAttemptId && stat.attemptId === excludeAttemptId) {
      continue;
    }
    totalFlags += stat.flagCount;
    if (stat.reviewVerdict === "CONFIRMED_VIOLATION") {
      confirmedViolations += 1;
    }
    flaggedAttemptsCount += 1;
  }

  return {
    totalFlags,
    confirmedViolations,
    flaggedAttemptsCount,
  };
};

/**
 * Batches platform-wide integrity attempt stats across ALL companies for a list of candidateProfileIds.
 */
export const getCandidateIntegritySummaryMap = async (
  candidateIds: string[],
): Promise<Map<string, CandidateIntegritySummaryEntry>> => {
  const uniqueIds = Array.from(new Set(candidateIds.filter((id) => Boolean(id))));
  const result = new Map<string, CandidateIntegritySummaryEntry>();

  if (uniqueIds.length === 0) {
    return result;
  }

  const rows = await prisma.assessmentAttempt.findMany({
    where: {
      application: { candidateId: { in: uniqueIds } },
      OR: [
        { integrityFlags: { some: {} } },
        { reviewVerdict: "CONFIRMED_VIOLATION" },
      ],
    },
    select: {
      id: true,
      reviewVerdict: true,
      application: {
        select: { candidateId: true },
      },
      _count: {
        select: { integrityFlags: true },
      },
    },
  });

  for (const row of rows) {
    const candidateId = row.application?.candidateId;
    if (!candidateId) continue;

    let entry = result.get(candidateId);
    if (!entry) {
      entry = { attempts: [] };
      result.set(candidateId, entry);
    }

    entry.attempts.push({
      attemptId: row.id,
      reviewVerdict: row.reviewVerdict,
      flagCount: row._count.integrityFlags,
    });
  }

  return result;
};

/**
 * Fetches full platform-wide integrity history (including cross-company snapshots,
 * audio evidence, flags, and verdicts) for a single candidateProfileId.
 */
export const getCandidateIntegrityHistory = async (
  candidateProfileId: string,
  options: { viewerCompanyId: string; excludeAttemptId?: string },
): Promise<ICandidateIntegrityHistory> => {
  const attempts = await prisma.assessmentAttempt.findMany({
    where: {
      ...(options.excludeAttemptId ? { id: { not: options.excludeAttemptId } } : {}),
      application: { candidateId: candidateProfileId },
      OR: [
        { integrityFlags: { some: {} } },
        { reviewVerdict: "CONFIRMED_VIOLATION" },
      ],
    },
    orderBy: { startedAt: "desc" },
    include: {
      application: {
        select: {
          job: {
            select: {
              id: true,
              title: true,
              companyId: true,
              company: {
                select: {
                  id: true,
                  name: true,
                },
              },
              assessment: {
                select: {
                  id: true,
                  title: true,
                },
              },
            },
          },
        },
      },
      integrityFlags: {
        orderBy: { timestamp: "asc" },
        include: {
          snapshot: {
            select: {
              id: true,
              imageUrl: true,
              elapsedSecs: true,
              timestamp: true,
            },
          },
          audioSnapshot: {
            select: {
              id: true,
              audioUrl: true,
              durationSecs: true,
              elapsedSecs: true,
              timestamp: true,
            },
          },
          flaggedByRecruiter: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
    },
  });

  let totalFlags = 0;
  let confirmedViolations = 0;

  const incidents: ICandidateIntegrityIncident[] = attempts.map((attempt) => {
    const job = attempt.application.job;
    const assessmentTitle =
      job.assessment?.title ||
      extractConfigSnapshotTitle(attempt.configSnapshot) ||
      job.title;

    const flags: ICandidateIntegrityIncidentFlag[] = attempt.integrityFlags.map((f) => ({
      id: f.id,
      type: f.type,
      description: f.description,
      timestamp: f.timestamp,
      snapshotId: f.snapshotId,
      audioSnapshotId: f.audioSnapshotId,
      snapshot: f.snapshot
        ? {
            id: f.snapshot.id,
            imageUrl: f.snapshot.imageUrl,
            elapsedSecs: f.snapshot.elapsedSecs,
            timestamp: f.snapshot.timestamp,
          }
        : null,
      audioSnapshot: f.audioSnapshot
        ? {
            id: f.audioSnapshot.id,
            audioUrl: f.audioSnapshot.audioUrl,
            durationSecs: f.audioSnapshot.durationSecs,
            elapsedSecs: f.audioSnapshot.elapsedSecs,
            timestamp: f.audioSnapshot.timestamp,
          }
        : null,
      flaggedBy: f.flaggedByRecruiter
        ? {
            recruiterProfileId: f.flaggedByRecruiter.id,
            name: f.flaggedByRecruiter.name,
          }
        : null,
    }));

    totalFlags += flags.length;
    if (attempt.reviewVerdict === "CONFIRMED_VIOLATION") {
      confirmedViolations += 1;
    }

    return {
      attemptId: attempt.id,
      assessmentTitle,
      jobTitle: job.title,
      companyName: job.company.name,
      isSameCompany: job.companyId === options.viewerCompanyId,
      startedAt: attempt.startedAt,
      completedAt: attempt.completedAt,
      reviewVerdict: attempt.reviewVerdict,
      reviewReason: attempt.reviewReason,
      reviewedAt: attempt.reviewedAt,
      flags,
    };
  });

  return {
    summary: {
      totalFlags,
      confirmedViolations,
      flaggedAttemptsCount: incidents.length,
    },
    incidents,
  };
};
