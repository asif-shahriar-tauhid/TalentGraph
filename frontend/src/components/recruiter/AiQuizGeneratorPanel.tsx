"use client";

import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  Lock,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import {
  useAiQuizLimits,
  useGenerateAiAssessmentQuestions,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import type {
  AiGeneratedMcqQuestion,
  AiGenerateQuestionsPayload,
  AiQuestionDifficulty,
} from "@/types";
import type { AssessmentTemplateFormJobContext } from "./AssessmentTemplateForm";

export type AiQuizApplyMode = "replace" | "append";

export interface AiQuizGeneratorPanelProps {
  jobContext?: AssessmentTemplateFormJobContext;
  hasExistingContent: boolean;
  existingQuestionCount: number;
  disabled?: boolean;
  onApplyQuestions: (
    questions: AiGeneratedMcqQuestion[],
    mode: AiQuizApplyMode,
  ) => void;
}

const PROMPT_MIN_LENGTH = 10;
const PROMPT_MAX_LENGTH = 1500;
const MARKS_MIN = 0.5;
const MARKS_MAX = 100;
const TIME_MIN = 15;
const TIME_MAX = 600;
const QUICK_PICK_COUNTS = [5, 10, 15, 20] as const;

const DIFFICULTY_OPTIONS: Array<{
  value: AiQuestionDifficulty;
  label: string;
}> = [
  { value: "MIXED", label: "Mixed" },
  { value: "EASY", label: "Easy" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HARD", label: "Hard" },
];

const inputClass =
  "min-h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#090D16] outline-none placeholder:text-slate-500 focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#30343C] dark:bg-[#111316] dark:text-white dark:placeholder:text-[#71717A]";

function buildJobPrompt(jobContext: AssessmentTemplateFormJobContext): string {
  const title = jobContext.title.trim();
  const skills = (jobContext.skills ?? [])
    .map((skill) => skill.trim())
    .filter((skill) => skill.length > 0);

  if (title && skills.length > 0) {
    return `Technical screening MCQ questions for the "${title}" role covering ${skills.join(", ")}. Focus on practical problem-solving, core concepts, debugging, and real-world trade-offs.`.slice(
      0,
      PROMPT_MAX_LENGTH,
    );
  }
  if (title) {
    return `Technical screening MCQ questions for the "${title}" role covering core concepts, practical problem-solving, architecture, and debugging.`.slice(
      0,
      PROMPT_MAX_LENGTH,
    );
  }
  return `Technical screening MCQ questions covering ${skills.join(", ")}. Focus on practical problem-solving, core concepts, debugging, and real-world trade-offs.`.slice(
    0,
    PROMPT_MAX_LENGTH,
  );
}

export default function AiQuizGeneratorPanel({
  jobContext,
  hasExistingContent,
  existingQuestionCount,
  disabled = false,
  onApplyQuestions,
}: AiQuizGeneratorPanelProps) {
  const panelId = useId();

  const [isOpen, setIsOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [questionCountInput, setQuestionCountInput] = useState("5");
  const [difficulty, setDifficulty] = useState<AiQuestionDifficulty>("MIXED");
  const [marksInput, setMarksInput] = useState("1");
  const [timeLimitInput, setTimeLimitInput] = useState("60");
  const [applyMode, setApplyMode] = useState<AiQuizApplyMode>("replace");
  const [localError, setLocalError] = useState<string | null>(null);
  const [lastAppliedBanner, setLastAppliedBanner] = useState<number | null>(
    null,
  );

  const {
    data: limitsRes,
    isLoading: isLimitsLoading,
    isError: isLimitsError,
  } = useAiQuizLimits(isOpen);
  const { mutate: generateQuestions, isPending: isGenerating } =
    useGenerateAiAssessmentQuestions();

  const limits = limitsRes?.data;
  const freeTierMaxQuestions = limits?.freeTierMaxQuestions ?? 10;
  const paidTierMaxQuestions = limits?.paidTierMaxQuestions ?? 20;
  const maxQuestions = limits?.maxQuestions ?? freeTierMaxQuestions;
  const isPaidTier = limits?.isPaidTier ?? false;

  const trimmedPrompt = prompt.trim();
  const isPromptValid =
    trimmedPrompt.length >= PROMPT_MIN_LENGTH &&
    trimmedPrompt.length <= PROMPT_MAX_LENGTH;

  const parsedQuestionCount =
    questionCountInput.trim() === "" ? Number.NaN : Number(questionCountInput);
  const isQuestionCountInt = Number.isInteger(parsedQuestionCount);
  const isQuestionCountValid =
    isQuestionCountInt &&
    parsedQuestionCount >= 1 &&
    parsedQuestionCount <= maxQuestions;

  const parsedMarks =
    marksInput.trim() === "" ? Number.NaN : Number(marksInput);
  const isMarksValid =
    Number.isFinite(parsedMarks) &&
    parsedMarks >= MARKS_MIN &&
    parsedMarks <= MARKS_MAX;

  const parsedTimeLimit =
    timeLimitInput.trim() === "" ? Number.NaN : Number(timeLimitInput);
  const isTimeLimitValid =
    Number.isInteger(parsedTimeLimit) &&
    parsedTimeLimit >= TIME_MIN &&
    parsedTimeLimit <= TIME_MAX;

  const hasJobContextForPrompt = Boolean(
    jobContext?.title?.trim() ||
      (jobContext?.skills ?? []).some((s) => s.trim().length > 0),
  );

  const questionCountError =
    questionCountInput.trim() !== "" && !isQuestionCountValid
      ? !isQuestionCountInt || parsedQuestionCount < 1
        ? "Enter a whole number of questions (at least 1)."
        : `Your ${isPaidTier ? "paid" : "Free"} plan allows up to ${maxQuestions} AI questions per request.`
      : null;

  const marksError =
    marksInput.trim() !== "" && !isMarksValid
      ? `Marks must be between ${MARKS_MIN} and ${MARKS_MAX}.`
      : null;

  const timeLimitError =
    timeLimitInput.trim() !== "" && !isTimeLimitValid
      ? `Time limit must be a whole number between ${TIME_MIN} and ${TIME_MAX} seconds.`
      : null;

  const canGenerate =
    !disabled &&
    !isGenerating &&
    isPromptValid &&
    isQuestionCountValid &&
    isMarksValid &&
    isTimeLimitValid;

  const effectiveApplyMode: AiQuizApplyMode = hasExistingContent
    ? applyMode
    : "replace";

  const handleFillFromJob = () => {
    if (!jobContext) return;
    setPrompt(buildJobPrompt(jobContext));
    setLocalError(null);
  };

  const handleGenerate = () => {
    if (!canGenerate) return;
    setLocalError(null);

    const resolvedJobId =
      jobContext?.id && jobContext.id !== "draft" ? jobContext.id : undefined;

    const payload: AiGenerateQuestionsPayload = {
      prompt: trimmedPrompt,
      questionCount: parsedQuestionCount,
      difficulty,
      marksPerQuestion: parsedMarks,
      defaultTimeLimitSecs: parsedTimeLimit,
      ...(resolvedJobId ? { jobId: resolvedJobId } : {}),
    };

    generateQuestions(payload, {
      onSuccess: (res) => {
        const generated = res.data?.questions ?? [];
        if (generated.length === 0) {
          setLocalError("The AI service returned no questions. Please try again.");
          return;
        }
        onApplyQuestions(generated, effectiveApplyMode);
        setLastAppliedBanner(generated.length);
        setLocalError(null);
        setIsOpen(false);
      },
      onError: (err: unknown) => {
        setLocalError(
          getApiErrorMessage(
            err,
            "Could not generate AI assessment questions. Please try again.",
          ),
        );
      },
    });
  };

  return (
    <div className="min-w-0 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#121417]">
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-bold text-[#090D16] dark:text-white">
            AI Quiz Builder
          </p>
          <p className="text-[11px] text-slate-600 dark:text-zinc-400">
            Draft editable 4-option MCQs from a topic or job skills and review
            before saving.
          </p>
        </div>

        <button
          type="button"
          disabled={disabled || isGenerating}
          aria-expanded={isOpen}
          aria-controls={`${panelId}-body`}
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-orange-300 bg-orange-50 px-3.5 py-1.5 text-xs font-bold text-[#B94F0B] transition-colors hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#F97316]/40 dark:bg-[#241911] dark:text-[#FDBA74] dark:hover:bg-[#332216]"
        >
          <Sparkles aria-hidden="true" className="size-3.5 text-[#F97316]" />
          Generate with AI
          {isOpen ? (
            <ChevronUp aria-hidden="true" className="size-3.5" />
          ) : (
            <ChevronDown aria-hidden="true" className="size-3.5" />
          )}
        </button>
      </div>

      {lastAppliedBanner !== null && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-200"
        >
          <div className="flex min-w-0 items-start gap-2">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
            />
            <p className="min-w-0 font-medium">
              {lastAppliedBanner} AI question
              {lastAppliedBanner === 1 ? "" : "s"} added below — review and edit
              any question, option, or mark before saving
            </p>
          </div>
          <button
            type="button"
            aria-label="Dismiss AI generation notice"
            onClick={() => setLastAppliedBanner(null)}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-emerald-800 transition-colors hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      )}

      {isOpen && (
        <section
          id={`${panelId}-body`}
          aria-label="Generate assessment questions with AI"
          className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#0B0C0E]"
        >
          {/* Plan Tier Header Badge */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {isLimitsLoading ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-white/10 dark:bg-[#191C21] dark:text-zinc-300">
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-3 animate-spin"
                  />
                  Checking plan limits...
                </span>
              ) : isPaidTier ? (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/45 dark:text-emerald-300">
                  <Sparkles aria-hidden="true" className="size-3" />
                  Paid Plan · Up to {maxQuestions} AI questions
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/45 dark:text-amber-200">
                    <Sparkles aria-hidden="true" className="size-3" />
                    Free Plan · Up to {maxQuestions} AI questions
                  </span>
                  <Link
                    href="/recruiter/billing"
                    className="text-xs font-semibold text-[#E85D04] underline underline-offset-2 transition-colors hover:text-[#B94F0B] dark:text-[#FDBA74] dark:hover:text-[#FB923C]"
                  >
                    Upgrade for up to {paidTierMaxQuestions} questions
                  </Link>
                </>
              )}
            </div>

            {isLimitsError && (
              <span className="text-[11px] text-amber-800 dark:text-amber-300">
                Unable to verify plan limits; using up to {freeTierMaxQuestions}{" "}
                questions.
              </span>
            )}
          </div>

          {/* Prompt Input */}
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={`${panelId}-prompt`}
                className="text-xs font-semibold text-[#090D16] dark:text-white"
              >
                Quiz Topic &amp; Requirements *
              </label>
              {hasJobContextForPrompt && (
                <button
                  type="button"
                  disabled={disabled || isGenerating}
                  onClick={handleFillFromJob}
                  className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#090D16] transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#30343C] dark:bg-[#191C21] dark:text-zinc-200 dark:hover:bg-[#242830]"
                >
                  <Wand2
                    aria-hidden="true"
                    className="size-3 text-[#F97316]"
                  />
                  Fill from Job Skills
                </button>
              )}
            </div>

            <textarea
              id={`${panelId}-prompt`}
              rows={3}
              minLength={PROMPT_MIN_LENGTH}
              maxLength={PROMPT_MAX_LENGTH}
              disabled={disabled || isGenerating}
              className={`${inputClass} resize-y`}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                setLocalError(null);
              }}
              placeholder="e.g., TypeScript generics, Node.js REST API security, and PostgreSQL indexing for junior backend engineers"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span
                className={
                  trimmedPrompt.length > 0 && !isPromptValid
                    ? "font-medium text-amber-800 dark:text-amber-300"
                    : "text-slate-500 dark:text-zinc-400"
                }
              >
                {trimmedPrompt.length < PROMPT_MIN_LENGTH
                  ? `Min ${PROMPT_MIN_LENGTH} characters required`
                  : "Describe role level, stack, and topics to test"}
              </span>
              <span className="font-mono text-slate-600 dark:text-zinc-400">
                {trimmedPrompt.length} / {PROMPT_MAX_LENGTH} chars
              </span>
            </div>
          </div>

          {/* Responsive Controls Row */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor={`${panelId}-question-count`}
                className="block text-xs font-semibold text-[#090D16] dark:text-white"
              >
                Questions (1–{maxQuestions})
              </label>
              <input
                id={`${panelId}-question-count`}
                type="number"
                min={1}
                max={maxQuestions}
                step={1}
                disabled={disabled || isGenerating}
                className={inputClass}
                value={questionCountInput}
                onChange={(e) => {
                  setQuestionCountInput(e.target.value);
                  setLocalError(null);
                }}
              />
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PICK_COUNTS.map((count) => {
                  const isLocked = count > maxQuestions;
                  const isSelected =
                    isQuestionCountInt && parsedQuestionCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={disabled || isGenerating || isLocked}
                      title={
                        isLocked
                          ? `Upgrade for up to ${paidTierMaxQuestions} AI questions`
                          : `Set ${count} questions`
                      }
                      onClick={() => {
                        setQuestionCountInput(String(count));
                        setLocalError(null);
                      }}
                      className={`inline-flex min-h-7 items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        isSelected
                          ? "border-[#F97316] bg-orange-50 text-[#B94F0B] dark:bg-[#241911] dark:text-[#FDBA74]"
                          : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:bg-slate-100 dark:border-[#30343C] dark:bg-[#191C21] dark:text-zinc-300 dark:hover:bg-[#242830]"
                      }`}
                    >
                      {isLocked && (
                        <Lock aria-hidden="true" className="size-2.5" />
                      )}
                      {count}
                    </button>
                  );
                })}
              </div>
              {questionCountError && (
                <p className="text-[11px] font-medium text-red-700 dark:text-red-400">
                  {questionCountError}
                </p>
              )}
            </div>

            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor={`${panelId}-difficulty`}
                className="block text-xs font-semibold text-[#090D16] dark:text-white"
              >
                Difficulty
              </label>
              <select
                id={`${panelId}-difficulty`}
                disabled={disabled || isGenerating}
                className={inputClass}
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as AiQuestionDifficulty)
                }
              >
                {DIFFICULTY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor={`${panelId}-marks`}
                className="block text-xs font-semibold text-[#090D16] dark:text-white"
              >
                Marks / Correct Option
              </label>
              <input
                id={`${panelId}-marks`}
                type="number"
                min={MARKS_MIN}
                max={MARKS_MAX}
                step="0.5"
                disabled={disabled || isGenerating}
                className={inputClass}
                value={marksInput}
                onChange={(e) => {
                  setMarksInput(e.target.value);
                  setLocalError(null);
                }}
              />
              <p className="text-[11px] leading-snug text-slate-500 dark:text-zinc-400">
                Only the correct option receives marks; wrong options are set
                to 0.
              </p>
              {marksError && (
                <p className="text-[11px] font-medium text-red-700 dark:text-red-400">
                  {marksError}
                </p>
              )}
            </div>

            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor={`${panelId}-time-limit`}
                className="block text-xs font-semibold text-[#090D16] dark:text-white"
              >
                Time / Question (sec)
              </label>
              <input
                id={`${panelId}-time-limit`}
                type="number"
                min={TIME_MIN}
                max={TIME_MAX}
                step={5}
                disabled={disabled || isGenerating}
                className={inputClass}
                value={timeLimitInput}
                onChange={(e) => {
                  setTimeLimitInput(e.target.value);
                  setLocalError(null);
                }}
              />
              {timeLimitError && (
                <p className="text-[11px] font-medium text-red-700 dark:text-red-400">
                  {timeLimitError}
                </p>
              )}
            </div>
          </div>

          {/* Apply Mode Toggle (only when recruiter already wrote questions) */}
          {hasExistingContent && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-white/10">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Apply Mode:
              </span>
              <div
                role="radiogroup"
                aria-label="How to apply generated questions"
                className="inline-flex flex-wrap gap-1.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={applyMode === "replace"}
                  disabled={disabled || isGenerating}
                  onClick={() => setApplyMode("replace")}
                  className={`min-h-8 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    applyMode === "replace"
                      ? "border-[#F97316] bg-orange-50 text-[#B94F0B] dark:bg-[#241911] dark:text-[#FDBA74]"
                      : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:bg-slate-100 dark:border-[#30343C] dark:bg-[#191C21] dark:text-zinc-300 dark:hover:bg-[#242830]"
                  }`}
                >
                  Replace existing ({existingQuestionCount})
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={applyMode === "append"}
                  disabled={disabled || isGenerating}
                  onClick={() => setApplyMode("append")}
                  className={`min-h-8 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    applyMode === "append"
                      ? "border-[#F97316] bg-orange-50 text-[#B94F0B] dark:bg-[#241911] dark:text-[#FDBA74]"
                      : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:bg-slate-100 dark:border-[#30343C] dark:bg-[#191C21] dark:text-zinc-300 dark:hover:bg-[#242830]"
                  }`}
                >
                  Append to list
                </button>
              </div>
            </div>
          )}

          {localError && (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200"
            >
              {localError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => setIsOpen(false)}
              className="inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-[#30343C] dark:bg-[#191C21] dark:text-[#D4D4D8] dark:hover:bg-[#242830]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!canGenerate}
              onClick={handleGenerate}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-1.5 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#EA580C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-3.5 animate-spin"
                  />
                  Generating questions...
                </>
              ) : (
                <>
                  <Sparkles aria-hidden="true" className="size-3.5" />
                  Generate Questions
                </>
              )}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
