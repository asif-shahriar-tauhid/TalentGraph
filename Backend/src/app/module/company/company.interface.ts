export interface ICreateCompanyPayload {
  name: string;
  description?: string;
  website?: string;
  logoUrl?: string;
}

export interface IUpdateCompanyPayload {
  name?: string;
  description?: string;
  website?: string;
}

export interface IVerificationDocumentInput {
  label?: string;
  url: string;
  fileName?: string;
}

export interface IStoredVerificationDocument {
  id: string;
  label: string;
  url: string;
  publicId?: string;
  resourceType?: "image" | "raw";
  fileName: string;
  mimeType?: string;
  uploadedAt: string;
}

export interface IAffiliationProofInput {
  officialEmail?: string;
  registrationReference?: string;
  affiliationRole?: string;
  notes?: string;
  [key: string]: unknown;
}

export interface ISubmitVerificationPayload {
  documents?: IVerificationDocumentInput[];
  documentLabels?: string[];
  officialEmail?: string;
  registrationReference?: string;
  affiliationRole?: string;
  notes?: string;
  recruiterAffiliationProof?: IAffiliationProofInput;
}
