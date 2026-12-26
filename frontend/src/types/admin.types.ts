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
