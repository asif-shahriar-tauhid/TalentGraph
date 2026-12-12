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
