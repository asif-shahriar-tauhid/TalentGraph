import type { IntegrityReviewVerdict } from "./assessment.types";
import type { CompanyVerificationStatus, SubscriptionTier, UserRole } from "./auth.types";
import type { AffiliationProof, StoredVerificationDocument } from "./company.types";

export type BackgroundJobStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";

export interface AdminCompanyVerificationItem {
  id: string;
  name: string;
  description: string;
  website: string;
  logoUrl: string;
  verificationStatus: CompanyVerificationStatus;
  rejectionReason: string | null;
  verificationDocuments?: StoredVerificationDocument[];
  recruiterAffiliationProof?: AffiliationProof | null;
  subscriptionTier: SubscriptionTier;
  createdAt: string;
  updatedAt: string;
  recruiters: Array<{
    id: string;
    userId: string;
    name: string;
    user: {
      id: string;
      email: string;
      role: UserRole;
      status: "ACTIVE" | "BLOCKED" | "DELETED";
    };
  }>;
  _count: {
    recruiters: number;
    jobs: number;
  };
}

export interface AdminCompanyVerificationDetail {
  id: string;
  name: string;
  description: string;
  website: string;
  logoUrl: string;
  verificationStatus: CompanyVerificationStatus;
  rejectionReason: string | null;
  verificationDocuments?: StoredVerificationDocument[];
  recruiterAffiliationProof?: AffiliationProof | null;
  subscriptionTier: SubscriptionTier;
  createdAt: string;
  updatedAt: string;
  recruiters: Array<{
    id: string;
    userId: string;
    name: string;
    user: {
      id: string;
      name: string;
      email: string;
      role: UserRole;
      status: "ACTIVE" | "BLOCKED" | "DELETED";
      emailVerified: boolean;
      createdAt: string;
    };
  }>;
  _count: {
    recruiters: number;
    jobs: number;
  };
}

export interface CompanyVerificationFilter {
  status?: CompanyVerificationStatus | "ALL";
  searchTerm?: string;
  page?: number;
  limit?: number;
  sortOrder?: "asc" | "desc";
}

export interface VerifyCompanyPayload {
  notes?: string;
}

export interface RejectCompanyPayload {
  rejectionReason: string;
}

export interface RequestCompanyInfoPayload {
  reason: string;
}

export interface IntegrityAuditSnapshot {
  id: string;
  imageUrl?: string | null;
  url?: string | null;
  elapsedSecs?: number | null;
  timestamp?: string | null;
}

export interface IntegrityAuditAudioSnapshot {
  id: string;
  audioUrl?: string | null;
  url?: string | null;
  durationSecs?: number | null;
  elapsedSecs?: number | null;
  timestamp?: string | null;
}

export interface IntegrityAuditFlag {
  id: string;
  type?: string;
  description?: string;
  timestamp?: string | null;
  snapshot?: IntegrityAuditSnapshot | null;
  audioSnapshot?: IntegrityAuditAudioSnapshot | null;
}

export interface IntegrityAuditItem {
  id: string;
  applicationId: string;
  status: "STARTED" | "COMPLETED" | "REVIEWED";
  totalScore: number;
  reviewVerdict: IntegrityReviewVerdict;
  reviewedAt: string | null;
  startedAt: string;
  completedAt: string | null;
  application: {
    id: string;
    job: {
      id: string;
      title: string;
      company: {
        id: string;
        name: string;
      };
    };
    candidate: {
      id: string;
      name: string;
      user: {
        id: string;
        email: string;
        isAssessmentBanned: boolean;
      };
    };
  };
  snapshots?: IntegrityAuditSnapshot[];
  audioSnapshots?: IntegrityAuditAudioSnapshot[];
  integrityFlags?: IntegrityAuditFlag[];
  proctoring?: {
    snapshots?: IntegrityAuditSnapshot[];
    audioSnapshots?: IntegrityAuditAudioSnapshot[];
    integrityFlags?: IntegrityAuditFlag[];
  } | null;
  _count: {
    integrityFlags: number;
    snapshots: number;
    audioSnapshots: number;
  };
}

export interface IntegrityAuditListResponse {
  audits: IntegrityAuditItem[];
  summary: {
    bannedCandidatesCount: number;
  };
}

export interface IntegrityAuditFilter {
  verdict?: IntegrityReviewVerdict;
  page?: number;
  limit?: number;
}

export interface BackgroundJobItem {
  id: string;
  type: string;
  correlationId: string | null;
  status: BackgroundJobStatus;
  retryCount: number;
  errorSummary: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackgroundJobTelemetry {
  counts: Record<BackgroundJobStatus, number>;
  total: number;
  failureRatePercent: number;
}

export interface BackgroundJobListResponse {
  jobs: BackgroundJobItem[];
  telemetry: BackgroundJobTelemetry;
}

export interface BackgroundJobFilter {
  type?: string;
  status?: BackgroundJobStatus;
  correlationId?: string;
  page?: number;
  limit?: number;
}

export interface ComponentHealth {
  status: "up" | "down" | "unconfigured";
  latencyMs?: number;
  error?: string;
}

export interface SystemHealthResponse {
  status: "ok" | "degraded" | "unhealthy";
  timestamp: string;
  uptimeSeconds: number;
  components: {
    database: ComponentHealth;
    redis: ComponentHealth;
    cloudinary: ComponentHealth;
    smtp: ComponentHealth;
  };
}

export type JobModerationAction = "APPROVE" | "REQUEST_REVISION" | "SUSPEND";
export type JobComplianceFlag =
  | "UNVERIFIED_COMPANY"
  | "INVALID_WEIGHTS"
  | "EXTERNAL_LINKS";
export type AdminJobStatus =
  | "DRAFT"
  | "PENDING_VERIFICATION"
  | "ACTIVE"
  | "CLOSED"
  | "ARCHIVED";

export interface AdminJobCompliance {
  companyVerified: boolean;
  weightsValid: boolean;
  weightSum: number;
  hasExternalLinks: boolean;
  deadlineOpen: boolean;
  flags: JobComplianceFlag[];
}

export interface AdminJobModerationItem {
  id: string;
  title: string;
  description: string;
  status: AdminJobStatus;
  workArrangement: string | null;
  location: string | null;
  jobType: string | null;
  experienceLevel: string | null;
  eligibilityNotes: string | null;
  closesAt: string | null;
  createdAt: string;
  updatedAt: string;
  company: {
    id: string;
    name: string;
    website: string;
    verificationStatus: CompanyVerificationStatus;
  };
  recruiter: {
    id: string;
    name: string;
    user: {
      id: string;
      email: string;
      status: "ACTIVE" | "BLOCKED" | "DELETED";
    };
  };
  requirements: Array<{
    weight: number;
    minThreshold: number;
    isPreferred: boolean;
    skill: {
      name: string;
    };
  }>;
  _count: {
    applications: number;
    requirements: number;
  };
  compliance: AdminJobCompliance;
}

export interface AdminJobModerationSummary {
  totalJobs: number;
  activeJobs: number;
  unverifiedCompanyDrafts: number;
  archivedOrClosed: number;
  flaggedOnPage: number;
}

export interface AdminJobModerationListResponse {
  jobs: AdminJobModerationItem[];
  summary: AdminJobModerationSummary;
}

export interface AdminJobModerationFilter {
  status?: AdminJobStatus | "ALL";
  searchTerm?: string;
  page?: number;
  limit?: number;
}

export interface ModerateJobPayload {
  action: JobModerationAction;
  reason: string;
}
