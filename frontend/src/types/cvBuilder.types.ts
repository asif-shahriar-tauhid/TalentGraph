import type { SubscriptionTier } from "./auth.types";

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

export interface CvRepoOverrideInput {
  liveDemoUrl?: string;
  customNote?: string;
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

export interface CvProjectItem {
  name: string;
  description?: string;
  repoUrl?: string;
  liveDemoUrl?: string;
  techStack: string[];
  highlights: string[];
}

export type CvDraftProject = CvProjectItem;

export interface CvAchievementItem {
  title: string;
  issuer?: string;
  date?: string;
  description?: string;
  proofUrl?: string;
}

export type CvDraftAchievement = CvAchievementItem;

/** Strictly score-free, ATS-ready CV document. */
export interface CvDraft {
  header: CvHeader;
  summary: string;
  skillGroups: CvSkillGroup[];
  experience: CvExperienceItem[];
  projects: CvProjectItem[];
  education: CvEducationItem[];
  achievements: CvAchievementItem[];
  languages?: CvLanguageItem[];
  extraLinks: CvExtraLinkInput[];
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

export interface CvSyncedSkillItem {
  name: string;
  category: string;
}

export interface CvQuotaStatus {
  tier: SubscriptionTier;
  limit: number;
  used: number;
  remaining: number;
  resetAt: string | null;
}

export interface CvBootstrapProfile {
  fullName: string;
  headline: string;
  email: string;
  education: CvEducationItem[];
  links: Record<string, string>;
}

export interface CvBootstrapData {
  profile: CvBootstrapProfile;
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

export interface CvExportRequestInput {
  draft: CvDraft;
  fileName?: string;
}

export interface CvSaveToProfileInput extends CvExportRequestInput {
  format?: CvExportFormat;
}

export interface CvSaveToProfileResponseData {
  cvUrl: string;
  fileName: string;
  format: CvExportFormat;
}
