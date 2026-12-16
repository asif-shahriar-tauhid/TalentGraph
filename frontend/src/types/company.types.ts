import type { CompanyVerificationStatus, SubscriptionTier, UserRole } from "./auth.types";

export interface StoredVerificationDocument {
  id: string;
  label: string;
  url: string;
  publicId?: string;
  resourceType?: "image" | "raw";
  fileName: string;
  mimeType?: string;
  uploadedAt: string;
}

export interface AffiliationProof {
  officialEmail?: string;
  registrationReference?: string;
  affiliationRole?: string;
  notes?: string;
  [key: string]: unknown;
}

export interface CompanyRecruiterMember {
  id: string;
  userId: string;
  name: string;
  user: {
    email: string;
    role: UserRole;
    status: "ACTIVE" | "BLOCKED" | "DELETED";
    imageUrl?: string;
  };
}

export interface CompanyProfile {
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
  createdAt?: string;
  updatedAt?: string;
  recruiters?: CompanyRecruiterMember[];
  _count?: {
    recruiters: number;
    jobs: number;
  };
}

export interface CreateCompanyPayload {
  name: string;
  description?: string;
  website?: string;
  logoUrl?: string;
}

export interface UpdateCompanyPayload {
  name?: string;
  description?: string;
  website?: string;
}

export interface VerificationDocumentInput {
  label?: string;
  url: string;
  fileName?: string;
}

export interface SubmitVerificationPayload {
  files?: File[];
  documents?: VerificationDocumentInput[];
  documentLabels?: string[];
  officialEmail?: string;
  registrationReference?: string;
  affiliationRole?: string;
  notes?: string;
}
