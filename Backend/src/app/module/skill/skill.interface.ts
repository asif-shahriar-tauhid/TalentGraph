import type { EvidenceType } from "../../../generated/prisma/client";

export interface ISkillSearchFilter {
  searchTerm?: string;
  q?: string;
  category?: string;
  limit?: string | number;
}

export interface IEvidenceBreakdown {
  total: number;
  CV_PARSED: number;
  GITHUB_REPO: number;
  ASSESSMENT_RESULT: number;
}

export interface ISkillGraphNode {
  skillId: string;
  name: string;
  category: string;
  aliases: string[];
  overallScore: number;
  isVerified: boolean;
  evidenceCount: number;
  evidenceBreakdown: IEvidenceBreakdown;
  dossier?: unknown;
  scoredByModel?: string | null;
  isFallbackScored?: boolean;
  rubricVersion?: string | null;
  lastSyncedAt?: Date | null;
}

export interface ISkillPercentileResult {
  skillId: string;
  skillName: string;
  percentile: number | null;
  isAvailable: boolean;
  eligibleCohortSize: number;
  minCohortRequired: number;
  badge?: string;
}

export interface ISkillGapItem {
  skillId: string;
  skillName: string;
  category: string;
  weight: number;
  minThreshold: number;
  isPreferred: boolean;
  candidateScore: number;
  isVerified: boolean;
  evidenceCount: number;
  metThreshold: boolean;
  gap: number;
  recommendation: string;
  percentile: ISkillPercentileResult;
}

export interface IJobSkillGapResponse {
  job: {
    id: string;
    title: string;
    companyName: string;
  };
  summary: {
    totalRequirements: number;
    metRequirements: number;
    missingEvidenceCount: number;
    hasEnoughCohortData: boolean;
  };
  gaps: ISkillGapItem[];
}

export interface IEvidenceItemSummary {
  id: string;
  type: EvidenceType;
  sourceUrl: string;
  description: string;
  extractedScore: number;
  metadata: unknown;
  createdAt: Date;
}
