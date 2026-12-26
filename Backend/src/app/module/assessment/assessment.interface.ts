import type {
  IntegrityReviewVerdict,
  SubscriptionTier,
} from "../../../generated/prisma/client";

export interface IMcqOption {
  id: string;
  text: string;
  marks: number; // default 0; supports positive (e.g. 10, 8), zero (0), or negative (e.g. -2)
}

export interface ISanitizedMcqOption {
  id: string;
  text: string;
}

export interface IQuestionInput {
  text: string;
  timeLimitSecs: number;
  options: Array<{
    id?: string;
    text: string;
    marks?: number;
  }>;
}

export interface ICreateTemplatePayload {
  title: string;
  description: string;
  startsAt: string | Date;
  questions: IQuestionInput[];
}

export interface IUpdateTemplatePayload {
  title?: string;
  description?: string;
  startsAt?: string | Date;
  questions?: IQuestionInput[];
}

export interface ISnapshotQuestion {
  id: string;
  text: string;
  timeLimitSecs: number;
  maxMarks: number;
  options: IMcqOption[];
}

export interface IAttemptConfigSnapshot {
  templateId: string;
  title: string;
  description: string;
  overallDurationSecs: number;
  startsAt?: string;
  endsAt?: string;
  maxPossibleScore: number;
  questions: ISnapshotQuestion[];
}

export interface ISubmitAnswerPayload {
  questionId: string;
  selectedOptionId: string;
  timeTakenSecs: number;
}

export interface ICreateIntegrityFlagPayload {
  type: string;
  description: string;
  audioSnapshotId?: string;
  timestamp?: string;
}

export interface ICreateRecruiterIntegrityFlagPayload {
  type: string;
  description: string;
  snapshotId?: string;
  audioSnapshotId?: string;
}

export interface IExitAttemptPayload {
  reason?: string;
  flagType?: string;
}

export interface IReviewAttemptPayload {
  reviewVerdict: Exclude<IntegrityReviewVerdict, "PENDING">;
  reviewReason: string;
}

export interface IPublishScorePayload {
  publish: boolean;
}

export type AiQuestionDifficulty = "EASY" | "MEDIUM" | "HARD" | "MIXED";

export interface IAiQuizLimitsResponse {
  subscriptionTier: SubscriptionTier;
  isPaidTier: boolean;
  maxQuestions: number;
  freeTierMaxQuestions: number;
  paidTierMaxQuestions: number;
  defaultMarksPerQuestion: number;
  defaultTimeLimitSecs: number;
}

export interface IAiGenerateQuestionsPayload {
  prompt: string;
  questionCount: number;
  difficulty?: AiQuestionDifficulty;
  marksPerQuestion?: number;
  defaultTimeLimitSecs?: number;
  jobId?: string;
}

export interface IGeneratedMcqQuestion {
  text: string;
  timeLimitSecs: number;
  options: Array<{
    text: string;
    marks: number;
  }>;
}

export interface IAiGenerateQuestionsResponse {
  questions: IGeneratedMcqQuestion[];
  meta: {
    subscriptionTier: SubscriptionTier;
    isPaidTier: boolean;
    maxQuestions: number;
    requestedCount: number;
    generatedCount: number;
    difficulty: AiQuestionDifficulty;
    marksPerQuestion: number;
    provider: string;
    model: string;
  };
}