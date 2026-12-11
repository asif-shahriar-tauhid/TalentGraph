export type EvidenceType = "CV_PARSED" | "GITHUB_REPO" | "ASSESSMENT_RESULT";

export interface CanonicalSkill {
  id: string;
  name: string;
  aliases: string[];
  category: string;
}

export interface SkillSearchFilter {
  searchTerm?: string;
  q?: string;
  category?: string;
  limit?: number;
}

export interface EvidenceBreakdown {
  total: number;
  CV_PARSED: number;
  GITHUB_REPO: number;
  ASSESSMENT_RESULT: number;
}

export interface SkillGraphNode {
  skillId: string;
  name: string;
  category: string;
  aliases: string[];
  overallScore: number;
  isVerified: boolean;
  evidenceCount: number;
  evidenceBreakdown: EvidenceBreakdown;
}

export interface CandidateSkillGraphResponse {
  candidateId: string;
  totalSkills: number;
  verifiedSkillsCount: number;
  nodes: SkillGraphNode[];
}

export interface EvidenceItemSummary {
  id: string;
  type: EvidenceType;
  sourceUrl: string;
  description: string;
  extractedScore: number;
  metadata: unknown;
  createdAt: string;
}

export interface CandidateSkillEvidenceResponse {
  skill: CanonicalSkill;
  overallScore: number;
  isVerified: boolean;
  evidenceCount: number;
  evidenceBreakdown: EvidenceBreakdown;
  evidence: EvidenceItemSummary[];
}

export interface SkillPercentileResult {
  skillId: string;
  skillName: string;
  percentile: number | null;
  isAvailable: boolean;
  eligibleCohortSize: number;
  minCohortRequired: number;
}

export interface SkillGapItem {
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
  percentile: SkillPercentileResult;
}

export interface JobSkillGapResponse {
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
  gaps: SkillGapItem[];
}
