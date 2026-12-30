"use client";

import {
  CalendarClock,
  Check,
  Clock,
  LoaderCircle,
  Plus,
  Trash2,
} from "lucide-react";
import { useId, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { gooeyToast } from "@/components/ui/goey-toaster";
import { useCreateAssessmentTemplate } from "@/hooks";
import type {
  AiGeneratedMcqQuestion,
  AssessmentQuestionInput,
  AssessmentTemplateItem,
} from "@/types";
import AiQuizGeneratorPanel, {
  type AiQuizApplyMode,
} from "./AiQuizGeneratorPanel";
import {
  formatAssessmentDuration,
  formatAssessmentWindow,
} from "./jobWizardDraft";

export interface OptionBuilderDraft {
  key: string;
  text: string;
  marksInput: string;
}

export interface QuestionBuilderDraft {
  key: string;
  text: string;
  timeLimitInput: string;
  options: OptionBuilderDraft[];
}

export interface AssessmentTemplateFormJobContext {
  id: string;
  title: string;
  skills?: string[];
}

export interface AssessmentTemplateFormQuestionsSlotHelpers {
  questions: QuestionBuilderDraft[];
  setQuestions: Dispatch<SetStateAction<QuestionBuilderDraft[]>>;
  appendQuestions: (items: QuestionBuilderDraft[]) => void;
  replaceQuestions: (items: QuestionBuilderDraft[]) => void;
  jobContext?: AssessmentTemplateFormJobContext;
}

export interface AssessmentTemplateFormInitialDraft {
  title?: string;
  description?: string;
  startsAtLocal?: string;
  questions?: QuestionBuilderDraft[];
}

export interface AssessmentTemplateFormProps {
  submitLabel?: string;
  onCreated: (
    template: AssessmentTemplateItem,
    meta: { questionCount: number },
  ) => void;
  onCancel?: () => void;
  jobContext?: AssessmentTemplateFormJobContext;
  initialDraft?: AssessmentTemplateFormInitialDraft;
  isSubmittingExternal?: boolean;
  renderQuestionsHeaderSlot?: (
    helpers: AssessmentTemplateFormQuestionsSlotHelpers,
  ) => ReactNode;
}

const inputClass =
  "min-h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#090D16] outline-none placeholder:text-slate-500 focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] dark:border-[#30343C] dark:bg-[#111316] dark:text-white dark:placeholder:text-[#71717A]";
const quietButtonClass =
  "inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#30343C] dark:bg-[#191C21] dark:text-[#D4D4D8] dark:hover:bg-[#242830]";

let builderCounter = 1;
const nextKey = (prefix: string) => `${prefix}-${builderCounter++}`;

export function createInitialAssessmentQuestions(): QuestionBuilderDraft[] {
  return [
    {
      key: nextKey("q"),
      text: "",
      timeLimitInput: "60",
      options: [
        { key: nextKey("opt"), text: "", marksInput: "10" },
        { key: nextKey("opt"), text: "", marksInput: "0" },
      ],
    },
  ];
}

function hasRealQuestionContent(questions: QuestionBuilderDraft[]): boolean {
  if (questions.length > 1) return true;
  const first = questions[0];
  if (!first) return false;
  if (first.text.trim().length > 0) return true;
  return first.options.some((opt) => opt.text.trim().length > 0);
}

function mapAiQuestionsToDrafts(
  generated: AiGeneratedMcqQuestion[],
): QuestionBuilderDraft[] {
  return generated.map((question) => ({
    key: nextKey("q"),
    text: question.text,
    timeLimitInput: String(question.timeLimitSecs),
    options: question.options.map((option) => ({
      key: nextKey("opt"),
      text: option.text,
      marksInput: String(option.marks),
    })),
  }));
}

export default function AssessmentTemplateForm({
  submitLabel = "Create Assessment",
  onCreated,
  onCancel,
  jobContext,
  initialDraft,
  isSubmittingExternal = false,
  renderQuestionsHeaderSlot,
}: AssessmentTemplateFormProps) {
  const formId = useId();
  const { mutate: createTemplate, isPending: isCreatingTemplate } =
    useCreateAssessmentTemplate();

  const [title, setTitle] = useState(() => initialDraft?.title ?? "");
  const [description, setDescription] = useState(
    () => initialDraft?.description ?? "",
  );
  const [startsAtLocal, setStartsAtLocal] = useState(
    () => initialDraft?.startsAtLocal ?? "",
  );
  const [questions, setQuestions] = useState<QuestionBuilderDraft[]>(() =>
    initialDraft?.questions && initialDraft.questions.length > 0
      ? initialDraft.questions
      : createInitialAssessmentQuestions(),
  );
  const [builderError, setBuilderError] = useState<string | null>(null);

  const isBusy = isCreatingTemplate || isSubmittingExternal;

  const totalDurationSecs = questions.reduce((sum, q) => {
    const parsed = Number(q.timeLimitInput);
    if (!Number.isInteger(parsed) || parsed <= 0) return sum;
    return sum + parsed;
  }, 0);

  const startsAtDate = startsAtLocal ? new Date(startsAtLocal) : null;
  const isStartsAtValid =
    startsAtDate !== null && !Number.isNaN(startsAtDate.getTime());
  const computedEndsAtIso =
    isStartsAtValid && totalDurationSecs > 0
      ? new Date(
          startsAtDate.getTime() + totalDurationSecs * 1000,
        ).toISOString()
      : null;
  const computedStartsAtIso = isStartsAtValid
    ? startsAtDate.toISOString()
    : null;
  const liveWindowLabel = formatAssessmentWindow(
    computedStartsAtIso,
    computedEndsAtIso,
  );

  const addQuestion = () => {
    if (questions.length >= 100) return;
    setQuestions((prev) => [
      ...prev,
      {
        key: nextKey("q"),
        text: "",
        timeLimitInput: "60",
        options: [
          { key: nextKey("opt"), text: "", marksInput: "10" },
          { key: nextKey("opt"), text: "", marksInput: "0" },
        ],
      },
    ]);
  };

  const appendQuestions = (items: QuestionBuilderDraft[]) => {
    if (items.length === 0) return;
    setQuestions((prev) => [...prev, ...items].slice(0, 100));
    setBuilderError(null);
  };

  const replaceQuestions = (items: QuestionBuilderDraft[]) => {
    if (items.length === 0) return;
    setQuestions(items.slice(0, 100));
    setBuilderError(null);
  };

  const handleApplyAiQuestions = (
    generated: AiGeneratedMcqQuestion[],
    mode: AiQuizApplyMode,
  ) => {
    const mapped = mapAiQuestionsToDrafts(generated);
    if (mapped.length === 0) return;
    if (mode === "append") {
      appendQuestions(mapped);
    } else {
      replaceQuestions(mapped);
    }
  };

  const removeQuestion = (qKey: string) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((q) => q.key !== qKey));
  };

  const updateQuestion = (
    qKey: string,
    patch: Partial<Pick<QuestionBuilderDraft, "text" | "timeLimitInput">>,
  ) => {
    setQuestions((prev) =>
      prev.map((q) => (q.key === qKey ? { ...q, ...patch } : q)),
    );
  };

  const addOption = (qKey: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.key !== qKey || q.options.length >= 10) return q;
        return {
          ...q,
          options: [
            ...q.options,
            { key: nextKey("opt"), text: "", marksInput: "0" },
          ],
        };
      }),
    );
  };

  const removeOption = (qKey: string, optKey: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.key !== qKey || q.options.length <= 2) return q;
        return {
          ...q,
          options: q.options.filter((o) => o.key !== optKey),
        };
      }),
    );
  };

  const updateOption = (
    qKey: string,
    optKey: string,
    patch: Partial<Pick<OptionBuilderDraft, "text" | "marksInput">>,
  ) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.key !== qKey) return q;
        return {
          ...q,
          options: q.options.map((o) =>
            o.key === optKey ? { ...o, ...patch } : o,
          ),
        };
      }),
    );
  };

  const handleSubmit = () => {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2) {
      const msg = "Assessment title must be at least 2 characters.";
      setBuilderError(msg);
      gooeyToast.error("Invalid Title", { description: msg });
      return;
    }

    if (!startsAtLocal || !isStartsAtValid || !startsAtDate) {
      const msg = "A mandatory scheduled start date and time is required.";
      setBuilderError(msg);
      gooeyToast.error("Start Window Required", { description: msg });
      return;
    }

    if (questions.length < 1) {
      const msg = "Add at least 1 MCQ question.";
      setBuilderError(msg);
      gooeyToast.error("Questions Required", { description: msg });
      return;
    }

    const mappedQuestions: AssessmentQuestionInput[] = [];
    for (let i = 0; i < questions.length; i += 1) {
      const q = questions[i];
      const qLabel = `Question ${i + 1}`;
      const trimmedText = q.text.trim();
      if (!trimmedText) {
        const msg = `${qLabel} text is required.`;
        setBuilderError(msg);
        gooeyToast.error("Incomplete Question", { description: msg });
        return;
      }

      const timeLimit = Number(q.timeLimitInput);
      if (
        !Number.isInteger(timeLimit) ||
        timeLimit < 5 ||
        timeLimit > 3600
      ) {
        const msg = `${qLabel} time limit must be a whole number between 5 and 3600 seconds.`;
        setBuilderError(msg);
        gooeyToast.error("Invalid Time Limit", { description: msg });
        return;
      }

      if (q.options.length < 2) {
        const msg = `${qLabel} must have at least 2 MCQ options.`;
        setBuilderError(msg);
        gooeyToast.error("Options Required", { description: msg });
        return;
      }

      const mappedOptions = [];
      for (let j = 0; j < q.options.length; j += 1) {
        const opt = q.options[j];
        const optText = opt.text.trim();
        if (!optText) {
          const msg = `${qLabel}, Option ${j + 1} text cannot be empty.`;
          setBuilderError(msg);
          gooeyToast.error("Empty Option", { description: msg });
          return;
        }
        const marks = Number(opt.marksInput);
        if (opt.marksInput.trim() === "" || !Number.isFinite(marks)) {
          const msg = `${qLabel}, Option ${j + 1} marks must be a valid number.`;
          setBuilderError(msg);
          gooeyToast.error("Invalid Marks", { description: msg });
          return;
        }
        mappedOptions.push({ text: optText, marks });
      }

      mappedQuestions.push({
        text: trimmedText,
        timeLimitSecs: timeLimit,
        options: mappedOptions,
      });
    }

    setBuilderError(null);
    createTemplate(
      {
        title: trimmedTitle,
        description: description.trim(),
        startsAt: startsAtDate.toISOString(),
        questions: mappedQuestions,
      },
      {
        onSuccess: (res) => {
          const created = res.data;
          setTitle("");
          setDescription("");
          setStartsAtLocal("");
          setQuestions(createInitialAssessmentQuestions());
          onCreated(created, { questionCount: mappedQuestions.length });
        },
      },
    );
  };

  return (
    <div className="min-w-0 space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor={`${formId}-title`}
            className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
          >
            Assessment Title * (min 2 chars)
          </label>
          <input
            id={`${formId}-title`}
            required
            disabled={isBusy}
            className={inputClass}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setBuilderError(null);
            }}
            placeholder="e.g. Backend Distributed Systems Screening"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor={`${formId}-starts-at`}
            className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
          >
            Mandatory Start Date &amp; Time *
          </label>
          <input
            id={`${formId}-starts-at`}
            type="datetime-local"
            required
            disabled={isBusy}
            className={inputClass}
            value={startsAtLocal}
            onChange={(e) => {
              setStartsAtLocal(e.target.value);
              setBuilderError(null);
            }}
          />
        </div>
      </div>

      <div className="min-w-0">
        <label
          htmlFor={`${formId}-description`}
          className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
        >
          Description / Candidate Instructions (optional)
        </label>
        <textarea
          id={`${formId}-description`}
          rows={2}
          disabled={isBusy}
          className={`${inputClass} resize-y`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Outline topics covered, negative marking rules, and proctoring expectations..."
        />
      </div>

      {/* Tiered AI Quiz Generator */}
      <AiQuizGeneratorPanel
        jobContext={jobContext}
        hasExistingContent={hasRealQuestionContent(questions)}
        existingQuestionCount={questions.length}
        disabled={isBusy}
        onApplyQuestions={handleApplyAiQuestions}
      />

      {/* Extensible slot above the Questions list */}
      {renderQuestionsHeaderSlot?.({
        questions,
        setQuestions,
        appendQuestions,
        replaceQuestions,
        jobContext,
      })}

      {/* MCQ Questions Builder */}
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            MCQ Questions ({questions.length})
          </h4>
          <button
            type="button"
            disabled={isBusy || questions.length >= 100}
            onClick={addQuestion}
            className={quietButtonClass}
          >
            <Plus className="size-3.5 text-[#F97316]" />
            Add Question
          </button>
        </div>

        <div className="space-y-3">
          {questions.map((q, qIdx) => (
            <div
              key={q.key}
              className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#121417]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-white/10">
                <span className="font-mono text-xs font-bold text-[#090D16] dark:text-white">
                  Question {qIdx + 1}
                </span>
                <button
                  type="button"
                  disabled={isBusy || questions.length <= 1}
                  onClick={() => removeQuestion(q.key)}
                  className={quietButtonClass}
                >
                  <Trash2 className="size-3.5 text-red-500" />
                  Remove Question
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="min-w-0 sm:col-span-3">
                  <label
                    htmlFor={`${formId}-q-text-${q.key}`}
                    className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
                  >
                    Question Prompt *
                  </label>
                  <input
                    id={`${formId}-q-text-${q.key}`}
                    required
                    disabled={isBusy}
                    className={inputClass}
                    value={q.text}
                    onChange={(e) => {
                      updateQuestion(q.key, { text: e.target.value });
                      setBuilderError(null);
                    }}
                    placeholder="Enter the MCQ prompt..."
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor={`${formId}-q-time-${q.key}`}
                    className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
                  >
                    Time Limit (sec, min 5) *
                  </label>
                  <input
                    id={`${formId}-q-time-${q.key}`}
                    type="number"
                    min={5}
                    max={3600}
                    step={1}
                    required
                    disabled={isBusy}
                    className={inputClass}
                    value={q.timeLimitInput}
                    onChange={(e) => {
                      updateQuestion(q.key, {
                        timeLimitInput: e.target.value,
                      });
                      setBuilderError(null);
                    }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-zinc-400">
                    MCQ Options ({q.options.length} / min 2)
                  </span>
                  <button
                    type="button"
                    disabled={isBusy || q.options.length >= 10}
                    onClick={() => addOption(q.key)}
                    className={quietButtonClass}
                  >
                    <Plus className="size-3.5" />
                    Add Option
                  </button>
                </div>

                <div className="space-y-2">
                  {q.options.map((opt, optIdx) => {
                    const parsedMarks =
                      opt.marksInput.trim() === ""
                        ? Number.NaN
                        : Number(opt.marksInput);
                    const isPositiveCorrect =
                      Number.isFinite(parsedMarks) && parsedMarks > 0;

                    return (
                      <div
                        key={opt.key}
                        className={`grid grid-cols-1 gap-2 rounded-lg border p-2.5 sm:grid-cols-12 sm:items-end ${
                          isPositiveCorrect
                            ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-500/40 dark:bg-emerald-950/25"
                            : "border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#0B0C0E]"
                        }`}
                      >
                        <div className="min-w-0 sm:col-span-8">
                          <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
                            <label
                              htmlFor={`${formId}-opt-text-${opt.key}`}
                              className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400"
                            >
                              Option {optIdx + 1} Text *
                            </label>
                            {isPositiveCorrect && (
                              <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-300">
                                <Check
                                  aria-hidden="true"
                                  className="size-2.5"
                                />
                                Correct Answer
                              </span>
                            )}
                          </div>
                          <input
                            id={`${formId}-opt-text-${opt.key}`}
                            required
                            disabled={isBusy}
                            className={inputClass}
                            value={opt.text}
                            onChange={(e) => {
                              updateOption(q.key, opt.key, {
                                text: e.target.value,
                              });
                              setBuilderError(null);
                            }}
                            placeholder={`Option ${optIdx + 1}`}
                          />
                        </div>
                        <div className="min-w-0 sm:col-span-3">
                          <label
                            htmlFor={`${formId}-opt-marks-${opt.key}`}
                            className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-zinc-400"
                          >
                            Marks (supports negative)
                          </label>
                          <input
                            id={`${formId}-opt-marks-${opt.key}`}
                            type="number"
                            step="any"
                            required
                            disabled={isBusy}
                            className={inputClass}
                            value={opt.marksInput}
                            onChange={(e) => {
                              updateOption(q.key, opt.key, {
                                marksInput: e.target.value,
                              });
                              setBuilderError(null);
                            }}
                          />
                        </div>
                        <div className="flex justify-end sm:col-span-1">
                          <button
                            type="button"
                            aria-label={`Remove option ${optIdx + 1}`}
                            disabled={isBusy || q.options.length <= 2}
                            onClick={() => removeOption(q.key, opt.key)}
                            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-red-600 transition-colors hover:bg-red-50 disabled:opacity-40 dark:border-[#30343C] dark:bg-[#191C21] dark:text-red-400 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Calculated Window Summary */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-white/10 dark:bg-[#121417]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            Live Calculated Window Summary
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#090D16] dark:text-white">
            <Clock className="size-3.5 text-[#F97316]" />
            Total Exam Duration: {formatAssessmentDuration(totalDurationSecs)}{" "}
            ({totalDurationSecs}s)
          </span>
        </div>

        {liveWindowLabel ? (
          <div className="mt-2 space-y-1">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[#090D16] dark:text-white">
              <CalendarClock className="size-4 shrink-0 text-[#F97316]" />
              {liveWindowLabel}
            </p>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              Hard auto-close at{" "}
              <strong>
                {computedEndsAtIso
                  ? new Intl.DateTimeFormat(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(new Date(computedEndsAtIso))
                  : "—"}
              </strong>
              . Candidates cannot start or submit answers after this cutoff.
            </p>
          </div>
        ) : (
          <p className="mt-2 text-xs text-slate-600 dark:text-zinc-400">
            Select a mandatory start date and time above to compute the exact
            Start → End window and hard auto-close timestamp.
          </p>
        )}
      </div>

      {builderError && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200"
        >
          {builderError}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className={quietButtonClass}
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={isBusy}
          onClick={handleSubmit}
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#EA580C] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isBusy ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <Check className="size-3.5" />
          )}
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
