import type {
  BackgroundJobStatus,
  CompanyVerificationStatus,
  IntegrityReviewVerdict,
} from "../../../generated/prisma/client";

export interface ICompanyVerificationFilter {
  status?: CompanyVerificationStatus | "ALL";
  searchTerm?: string;
  page?: string | number;
  limit?: string | number;
  sortOrder?: "asc" | "desc";
}

export interface IVerifyCompanyPayload {
  notes?: string;
}

export interface IRejectCompanyPayload {
  rejectionReason: string;
}

export interface IRequestCompanyInfoPayload {
  reason: string;
}

export interface IIntegrityAuditFilter {
  verdict?: IntegrityReviewVerdict;
  page?: string | number;
  limit?: string | number;
}

export interface IBackgroundJobFilter {
  type?: string;
  status?: BackgroundJobStatus;
  correlationId?: string;
  page?: string | number;
  limit?: string | number;
}

export interface IComponentHealth {
  status: "up" | "down" | "unconfigured";
  latencyMs?: number;
  error?: string;
}
