import type { SubscriptionTier } from "./auth.types";

export interface AssessmentMcqOptionInput {
  id?: string;
  text: string;
  marks: number;
}

export interface AssessmentMcqOption {
  id: string;
  text: string;
  marks: number;
}

export interface AssessmentQuestionInput {
  text: string;
  timeLimitSecs: number;
  options: AssessmentMcqOptionInput[];
}

export interface AssessmentTemplateQuestion {
  id: string;
  templateId?: string;
  text: string;
  type?: string;
  timeLimitSecs: number;
  points?: number;
  maxMarks?: number;
  correctAnswer?: string;
  options: AssessmentMcqOption[];
}

export interface CreateAssessmentTemplatePayload {
  title: string;
  description: string;
  startsAt: string;
  questions: AssessmentQuestionInput[];
}

export interface UpdateAssessmentTemplatePayload {
  title?: string;
  description?: string;
  startsAt?: string;
  questions?: AssessmentQuestionInput[];
}

export interface AssessmentTemplateJobSummary {
  id: string;
  title: string;
  status: string;
}

export interface AssessmentTemplateSummary {
  id: string;
  title: string;
  description: string;
  overallDurationSecs: number;
  startsAt: string | null;
  endsAt: string | null;
  questionCount?: number;
  attachedJobCount?: number;
  maxPossibleScore?: number;
  jobs?: AssessmentTemplateJobSummary[];
  attemptCount?: number;
  completedAttemptCount?: number;
  publishedScoreCount?: number;
  pendingReviewCount?: number;
  flagCount?: number;
  snapshotCount?: number;
  _count?: {
    questions?: number;
    jobs?: number;
  };
}

export interface AssessmentTemplateItem extends AssessmentTemplateSummary {
  companyId?: string;
  createdById?: string;
  questions: AssessmentTemplateQuestion[];
}

export interface DeleteAssessmentTemplateResponse {
  id: string;
  deleted: boolean;
}

export type AttemptStatus = "STARTED" | "COMPLETED" | "REVIEWED";

export type IntegrityReviewVerdict =
  | "PENDING"
  | "NO_VIOLATION"
  | "CONFIRMED_VIOLATION";

export interface CandidateIntegritySummary {
  totalFlags: number;
  confirmedViolations: number;
  flaggedAttemptsCount: number;
}

export interface CandidateIntegrityIncidentFlag {
  id: string;
  type: string;
  description: string;
  timestamp: string;
  snapshotId: string | null;
  audioSnapshotId: string | null;
  snapshot: {
    id: string;
    imageUrl: string;
    elapsedSecs: number;
    timestamp: string;
  } | null;
  audioSnapshot: {
    id: string;
    audioUrl: string;
    durationSecs: number;
    elapsedSecs: number;
    timestamp: string;
  } | null;
  flaggedBy: {
    recruiterProfileId: string;
    name: string;
  } | null;
}

export interface CandidateIntegrityIncident {
  attemptId: string;
  assessmentTitle: string;
  jobTitle: string;
  companyName: string;
  isSameCompany: boolean;
  startedAt: string;
  completedAt: string | null;
  reviewVerdict: IntegrityReviewVerdict;
  reviewReason: string | null;
  reviewedAt: string | null;
  flags: CandidateIntegrityIncidentFlag[];
}

export interface CandidateIntegrityHistory {
  summary: CandidateIntegritySummary;
  incidents: CandidateIntegrityIncident[];
}

export interface RecruiterAttemptCandidate {
  candidateProfileId: string;
  userId: string;
  name: string;
  email: string;
  headline: string;
}

export interface RecruiterAttemptSummary {
  attemptId: string;
  applicationId: string;
  applicationStatus: string;
  job: {
    id: string;
    title: string;
  };
  candidate: RecruiterAttemptCandidate;
  status: AttemptStatus;
  totalScore: number;
  maxPossibleScore: number;
  isScorePublished: boolean;
  reviewVerdict: IntegrityReviewVerdict;
  startedAt: string;
  completedAt: string | null;
  counts: {
    answers: number;
    snapshots: number;
    audioSnapshots: number;
    integrityFlags: number;
  };
  priorIntegrity?: CandidateIntegritySummary;
}

export interface RecruiterTemplateAttemptsResponse {
  template: {
    id: string;
    title: string;
    description: string;
    overallDurationSecs: number;
    startsAt: string | null;
    endsAt: string | null;
    questionCount: number;
    maxPossibleScore: number;
    jobs: AssessmentTemplateJobSummary[];
  };
  attempts: RecruiterAttemptSummary[];
}

export interface RecruiterAttemptSnapshot {
  id: string;
  imageUrl: string;
  elapsedSecs: number;
  timestamp: string;
}

export interface RecruiterAttemptAudioSnapshot {
  id: string;
  audioUrl: string;
  durationSecs: number;
  elapsedSecs: number;
  timestamp: string;
}

export interface RecruiterIntegrityFlagItem {
  id: string;
  type: string;
  description: string;
  timestamp: string;
  snapshotId: string | null;
  audioSnapshotId: string | null;
  snapshot: RecruiterAttemptSnapshot | null;
  audioSnapshot: RecruiterAttemptAudioSnapshot | null;
  flaggedBy: {
    recruiterProfileId: string;
    name: string;
  } | null;
}

export interface RecruiterQuestionBreakdownItem {
  questionId: string;
  text: string;
  timeLimitSecs: number;
  maxMarks: number;
  options: AssessmentMcqOption[];
  answered: boolean;
  selectedOptionId: string | null;
  selectedOptionText: string | null;
  score: number;
  timeTakenSecs: number | null;
}

export interface RecruiterAttemptDetail {
  attemptId: string;
  applicationId: string;
  applicationStatus: string;
  job: {
    id: string;
    title: string;
  };
  candidate: RecruiterAttemptCandidate;
  status: AttemptStatus;
  totalScore: number;
  maxPossibleScore: number;
  isScorePublished: boolean;
  scorePublishedAt: string | null;
  reviewVerdict: IntegrityReviewVerdict;
  reviewerId: string | null;
  reviewReason: string | null;
  reviewedAt: string | null;
  startedAt: string;
  completedAt: string | null;
  endsAt?: string | null;
  questionBreakdown: RecruiterQuestionBreakdownItem[];
  proctoring: {
    snapshots: RecruiterAttemptSnapshot[];
    audioSnapshots: RecruiterAttemptAudioSnapshot[];
    integrityFlags: RecruiterIntegrityFlagItem[];
  };
  crossAssessmentIntegrity?: CandidateIntegrityHistory;
}

export interface CreateRecruiterIntegrityFlagPayload {
  type: string;
  description: string;
  snapshotId?: string;
  audioSnapshotId?: string;
}

export interface DeleteRecruiterIntegrityFlagResponse {
  deleted: boolean;
  id: string;
  attemptId: string;
}

export interface ReviewAttemptIntegrityPayload {
  reviewVerdict: Exclude<IntegrityReviewVerdict, "PENDING">;
  reviewReason: string;
}

export interface ReviewAttemptIntegrityResponse {
  id: string;
  status: AttemptStatus;
  reviewVerdict: IntegrityReviewVerdict;
  reviewReason: string | null;
  reviewerId: string | null;
  reviewedAt: string | null;
}

export interface PublishAttemptScorePayload {
  publish: boolean;
}

export interface PublishAttemptScoreResponse {
  id: string;
  totalScore: number;
  isScorePublished: boolean;
  scorePublishedAt: string | null;
}

export interface PublishTemplateScoresResponse {
  templateId: string;
  published: boolean;
  updatedCount: number;
}

export interface CandidateAttemptAnswerOption {
  id: string;
  text: string;
  marks?: number;
}

export interface CandidateAttemptAnswerItem {
  questionId: string;
  questionText: string;
  selectedOptionId: string;
  selectedOptionText: string;
  timeTakenSecs: number;
  score: number | null;
  maxMarks: number | null;
  options: CandidateAttemptAnswerOption[];
}

export interface CandidateAttemptResult {
  attemptId: string;
  applicationId: string;
  job: {
    id: string;
    title: string;
  };
  applicationStatus: string;
  status: AttemptStatus;
  startedAt: string;
  completedAt: string | null;
  isScorePublished: boolean;
  scorePublishedAt: string | null;
  totalScore: number | null;
  maxPossibleScore: number | null;
  totalQuestions: number;
  answeredCount: number;
  answers: CandidateAttemptAnswerItem[];
}

export type AiQuestionDifficulty = "EASY" | "MEDIUM" | "HARD" | "MIXED";

export interface AiQuizLimitsResponse {
  subscriptionTier: SubscriptionTier;
  isPaidTier: boolean;
  maxQuestions: number;
  freeTierMaxQuestions: number;
  paidTierMaxQuestions: number;
  defaultMarksPerQuestion: number;
  defaultTimeLimitSecs: number;
}

export interface AiGenerateQuestionsPayload {
  prompt: string;
  questionCount: number;
  difficulty?: AiQuestionDifficulty;
  marksPerQuestion?: number;
  defaultTimeLimitSecs?: number;
  jobId?: string;
}

export interface AiGeneratedMcqOption {
  text: string;
  marks: number;
}

export interface AiGeneratedMcqQuestion {
  text: string;
  timeLimitSecs: number;
  options: AiGeneratedMcqOption[];
}

export interface AiGenerateQuestionsMeta {
  subscriptionTier: SubscriptionTier;
  isPaidTier: boolean;
  maxQuestions: number;
  requestedCount: number;
  generatedCount: number;
  difficulty: AiQuestionDifficulty;
  marksPerQuestion: number;
  provider: string;
  model: string;
}

export interface AiGenerateQuestionsResponse {
  questions: AiGeneratedMcqQuestion[];
  meta: AiGenerateQuestionsMeta;
}
