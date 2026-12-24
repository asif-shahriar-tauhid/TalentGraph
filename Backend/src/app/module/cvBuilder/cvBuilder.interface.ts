import type { SubscriptionTier } from "../../../generated/prisma/client";

export const FREE_MONTHLY_CV_LIMIT = 3;
export const PREMIUM_MONTHLY_CV_LIMIT = 6;
export const MAX_CV_REPOS = 30;

const PAID_CV_TIERS = new Set<SubscriptionTier>([
  "PREMIUM",
  "PRO",
  "TEAM",
  "STARTER",
  "GROWTH",
  "PAY_PER_JOB",
]);

export const getMonthlyCvGenerationLimit = (
  tier: SubscriptionTier | null | undefined,
): number => {
  if (tier && PAID_CV_TIERS.has(tier)) {
    return PREMIUM_MONTHLY_CV_LIMIT;
  }
  return FREE_MONTHLY_CV_LIMIT;
};

export interface CvEducationItem {
  institution: string;
  degree?: string;
  fieldOfStudy?: string;
  startDate?: string;
  endDate?: string;
  current?: boolean;
  result?: string;
  description?: string;
}

export interface CvExperienceItem {
  company: string;
  role: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  current?: boolean;
  bullets: string[];
}

export interface CvProjectInput {
  repoUrl?: string;
  repoName: string;
  liveDemoUrl?: string;
  customNote?: string;
  techStack?: string[];
}

export interface CvAchievementInput {
  title: string;
  issuer?: string;
  date?: string;
  description?: string;
  proofUrl?: string;
}

export interface CvExtraLinkInput {
  label: string;
  url: string;
}

export interface CvLanguageItem {
  language: string;
  proficiency?: string;
}

export interface CvRepoOverrideInput {
  liveDemoUrl?: string;
  customNote?: string;
}

export interface CvGenerateRequestInput {
  targetRole?: string;
  phone?: string;
  location?: string;
  customSummaryNote?: string;
  selectedRepoUrls: string[];
  extraProjects: CvProjectInput[];
  repoOverrides: Record<string, CvRepoOverrideInput>;
  experience: CvExperienceItem[];
  educationOverride?: CvEducationItem[];
  extraSkills: string[];
  achievements: CvAchievementInput[];
  languages?: CvLanguageItem[];
  extraLinks: CvExtraLinkInput[];
}

export interface CvHeaderLink {
  label: string;
  url: string;
}

export interface CvHeader {
  fullName: string;
  headline?: string;
  email: string;
  phone?: string;
  location?: string;
  links: CvHeaderLink[];
}

export interface CvSkillGroup {
  category: string;
  skills: string[];
}

export interface CvDraftProject {
  name: string;
  description?: string;
  repoUrl?: string;
  liveDemoUrl?: string;
  techStack: string[];
  highlights: string[];
}

export interface CvDraftAchievement {
  title: string;
  issuer?: string;
  date?: string;
  description?: string;
  proofUrl?: string;
}

/** Strictly score-free, ATS-ready CV document. */
export interface CvDraft {
  header: CvHeader;
  summary: string;
  skillGroups: CvSkillGroup[];
  experience: CvExperienceItem[];
  projects: CvDraftProject[];
  education: CvEducationItem[];
  achievements: CvDraftAchievement[];
  languages?: CvLanguageItem[];
  extraLinks: CvExtraLinkInput[];
}

export interface CvExportRequestInput {
  draft: CvDraft;
  fileName?: string;
}

export interface CvSyncedSkillItem {
  name: string;
  category: string;
}

export interface CvSyncedRepoSkillFact {
  skillName: string;
  qualitySummary?: string;
  architecturalThinking?: string;
  demonstratedConcepts: string[];
  evidenceTitles: string[];
}

export interface CvSyncedRepoFact {
  repoName: string;
  repoUrl: string;
  languages: string[];
  dependencies: string[];
  stargazers: number;
  lastSyncedAt: string | null;
  hasSyncedAnalysis: boolean;
  repoSummary?: string;
  skills: CvSyncedRepoSkillFact[];
}

export interface CvQuotaStatus {
  tier: SubscriptionTier;
  limit: number;
  used: number;
  remaining: number;
  resetAt: string | null;
}

export type CvProfileMissingField = "name" | "email" | "headline" | "education";

export interface CvProfileReadiness {
  isComplete: boolean;
  missingFields: CvProfileMissingField[];
}

export interface CvBootstrapRepoItem {
  id: string;
  repoName: string;
  repoUrl: string;
  isSelected: boolean;
  hasSyncedAnalysis: boolean;
  lastSyncedAt: string | null;
  languages: string[];
  dependencies: string[];
  stargazers: number;
  summaryPreview: string | null;
}

export interface CvBootstrapData {
  profile: {
    fullName: string;
    headline: string;
    email: string;
    education: CvEducationItem[];
    links: Record<string, string>;
  };
  profileReadiness: CvProfileReadiness;
  syncedSkills: CvSyncedSkillItem[];
  repos: CvBootstrapRepoItem[];
  quota: CvQuotaStatus;
  latestDraft: CvDraft | null;
}

export interface CvGenerateResponseData {
  draft: CvDraft;
  usedFallback: boolean;
  provider: string | null;
  model: string | null;
  quota: CvQuotaStatus;
}

export type CvExportFormat = "pdf" | "docx";

export interface CvExportBufferResult {
  buffer: Buffer;
  fileName: string;
  contentType: string;
}

export interface CvSaveToProfileInput extends CvExportRequestInput {
  format?: CvExportFormat;
}

export interface CvSaveToProfileResponseData {
  cvUrl: string;
  fileName: string;
  format: CvExportFormat;
}
