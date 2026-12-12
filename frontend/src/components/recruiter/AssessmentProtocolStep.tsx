"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  LoaderCircle,
  Plus,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { gooeyToast } from "@/components/ui/goey-toaster";
import {
  useAssessmentTemplates,
  useCreateAssessmentTemplate,
  useUpdateAssessmentTemplate,
} from "@/hooks";
import type {
  AssessmentQuestionInput,
  AssessmentTemplateItem,
  AssessmentTemplateSummary,
} from "@/types";
import {
  formatAssessmentDuration,
  formatAssessmentWindow,
  type JobWizardDraft,
} from "./jobWizardDraft";

type ProtocolMode = "none" | "existing" | "create";

type OptionBuilderDraft = {
  key: string;
  text: string;
  marksInput: string;
};

type QuestionBuilderDraft = {
  key: string;
  text: string;
  timeLimitInput: string;
  options: OptionBuilderDraft[];
};

interface AssessmentProtocolStepProps {
  draft: JobWizardDraft;
  onUpdateDraft: (patch: Partial<JobWizardDraft>) => void;
  isCompanyVerified: boolean;
  isCreatingJob: boolean;
  onBack: () => void;
  onSaveDraft: () => void;
  onPublish: () => void;
  onPreview: () => void;
}

const cardClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417] p-4 sm:p-5";
const inputClass =
  "min-h-9 w-full min-w-0 rounded-md border border-slate-300 bg-white dark:border-[#30343C] dark:bg-[#111316] px-3 py-2 text-xs text-[#090D16] dark:text-white outline-none placeholder:text-slate-500 dark:placeholder:text-[#71717A] focus:border-[#F97316] focus:ring-1 focus:ring-[#F97316]";
const quietButtonClass =
  "inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white dark:border-[#30343C] dark:bg-[#191C21] px-3 py-1.5 text-xs font-medium text-[#090D16] dark:text-[#D4D4D8] transition-colors hover:bg-slate-100 dark:hover:bg-[#242830] disabled:opacity-50";

let builderCounter = 1;
const nextKey = (prefix: string) => `${prefix}-${builderCounter++}`;

const createInitialQuestions = (): QuestionBuilderDraft[] => [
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

const getTemplateQuestionCount = (
  template: AssessmentTemplateSummary | AssessmentTemplateItem,
): number => {
  if ("questions" in template && Array.isArray(template.questions)) {
    return template.questions.length;
  }
  return template.questionCount ?? template._count?.questions ?? 0;
};

export default function AssessmentProtocolStep({
  draft,
  onUpdateDraft,
  isCompanyVerified,
  isCreatingJob,
  onBack,
  onSaveDraft,
  onPublish,
  onPreview,
}: AssessmentProtocolStepProps) {
  const [mode, setMode] = useState<ProtocolMode>(() =>
    draft.assessmentId ? "existing" : "none",
  );

  // Existing templates state
  const {
    data: templatesRes,
    isLoading: isTemplatesLoading,
    isError: isTemplatesError,
    refetch: refetchTemplates,
  } = useAssessmentTemplates(true);
  const { mutate: updateTemplate, isPending: isUpdatingTemplate } =
    useUpdateAssessmentTemplate();
  const { mutate: createTemplate, isPending: isCreatingTemplate } =
    useCreateAssessmentTemplate();

  const [schedulingTemplateId, setSchedulingTemplateId] = useState<
    string | null
  >(null);
  const [legacyStartsAtInput, setLegacyStartsAtInput] = useState("");
  const [legacyScheduleError, setLegacyScheduleError] = useState<string | null>(
    null,
  );

  // Create new template builder state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [questions, setQuestions] = useState<QuestionBuilderDraft[]>(() =>
    createInitialQuestions(),
  );
  const [builderError, setBuilderError] = useState<string | null>(null);

  const templates = templatesRes?.data ?? [];

  const clearAttachedAssessment = () => {
    onUpdateDraft({
      assessmentId: null,
      assessmentTitle: null,
      assessmentStartsAt: null,
      assessmentEndsAt: null,
      assessmentDurationSecs: null,
      assessmentQuestionCount: null,
    });
  };

  const attachTemplate = (
    template: AssessmentTemplateSummary | AssessmentTemplateItem,
    fallbackQuestionCount?: number,
  ) => {
    const questionCount =
      getTemplateQuestionCount(template) || fallbackQuestionCount || 0;
    onUpdateDraft({
      assessmentId: template.id,
      assessmentTitle: template.title,
      assessmentStartsAt: template.startsAt,
      assessmentEndsAt: template.endsAt,
      assessmentDurationSecs: template.overallDurationSecs,
      assessmentQuestionCount: questionCount,
    });
  };

  const handleModeChange = (nextMode: ProtocolMode) => {
    setMode(nextMode);
    if (nextMode === "none") {
      clearAttachedAssessment();
    }
  };

  // Live window calculation for Create New Scheduled Assessment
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
      ? new Date(startsAtDate.getTime() + totalDurationSecs * 1000).toISOString()
      : null;
  const computedStartsAtIso = isStartsAtValid
    ? startsAtDate.toISOString()
    : null;
  const liveWindowLabel = formatAssessmentWindow(
    computedStartsAtIso,
    computedEndsAtIso,
  );

  // Legacy template scheduling preview
  const legacyStartsDate = legacyStartsAtInput
    ? new Date(legacyStartsAtInput)
    : null;
  const isLegacyStartsValid =
    legacyStartsDate !== null && !Number.isNaN(legacyStartsDate.getTime());

  const handleSaveLegacySchedule = (template: AssessmentTemplateSummary) => {
    if (!legacyStartsAtInput || !isLegacyStartsValid || !legacyStartsDate) {
      setLegacyScheduleError("Please select a valid start date and time.");
      return;
    }
    setLegacyScheduleError(null);
    updateTemplate(
      {
        templateId: template.id,
        payload: { startsAt: legacyStartsDate.toISOString() },
      },
      {
        onSuccess: (res) => {
          const updated = res.data;
          attachTemplate(updated, getTemplateQuestionCount(template));
          setSchedulingTemplateId(null);
          setLegacyStartsAtInput("");
        },
      },
    );
  };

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

  const handleCreateAndAttach = () => {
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
          attachTemplate(created, mappedQuestions.length);
          setTitle("");
          setDescription("");
          setStartsAtLocal("");
          setQuestions(createInitialQuestions());
          setMode("existing");
        },
      },
    );
  };

  const attachedWindowLabel = formatAssessmentWindow(
    draft.assessmentStartsAt,
    draft.assessmentEndsAt,
  );

  return (
    <section className={`${cardClass} space-y-5`}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
        <div>
          <h2 className="text-base font-bold text-[#090D16] dark:text-white">
            Step 4: Assessment Protocol
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
            Optionally attach a scheduled MCQ assessment. Scheduled exams open
            at a fixed start time and hard auto-close when total question time
            expires.
          </p>
        </div>
        {draft.assessmentId ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="size-3.5 shrink-0" />
            Assessment Attached
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300">
            <ShieldCheck className="size-3.5 shrink-0 text-[#F97316]" />
            SkillGraph Only
          </span>
        )}
      </div>

      {draft.assessmentId && (
        <div className="flex flex-col gap-3 rounded-xl border border-emerald-300 bg-emerald-50/90 p-4 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-100 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="text-sm font-bold">
                {draft.assessmentTitle || "Attached Scheduled Assessment"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-emerald-900 dark:text-emerald-200">
              {typeof draft.assessmentQuestionCount === "number" && (
                <span>
                  {draft.assessmentQuestionCount}{" "}
                  {draft.assessmentQuestionCount === 1
                    ? "question"
                    : "questions"}
                </span>
              )}
              {typeof draft.assessmentDurationSecs === "number" && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5 shrink-0" />
                  {formatAssessmentDuration(draft.assessmentDurationSecs)} total
                </span>
              )}
              {attachedWindowLabel && (
                <span className="inline-flex items-center gap-1 font-medium">
                  <CalendarClock className="size-3.5 shrink-0" />
                  {attachedWindowLabel}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleModeChange("none")}
            className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-400/60 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-[#0B0C0E] dark:text-emerald-200 dark:hover:bg-emerald-950/60"
          >
            Detach
          </button>
        </div>
      )}

      {/* 3-Mode Selector */}
      <div
        role="radiogroup"
        aria-label="Assessment protocol mode"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <button
          type="button"
          role="radio"
          aria-checked={mode === "none"}
          onClick={() => handleModeChange("none")}
          className={`min-w-0 rounded-xl border p-3.5 text-left transition-colors ${
            mode === "none"
              ? "border-[#F97316] bg-orange-50 dark:bg-[#241911]"
              : "border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:hover:border-white/20"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <ShieldCheck
              className={`size-4 shrink-0 ${
                mode === "none"
                  ? "text-[#F97316]"
                  : "text-slate-500 dark:text-zinc-400"
              }`}
            />
            {mode === "none" && (
              <span className="rounded bg-[#F97316] px-1.5 py-0.5 text-[10px] font-bold text-[#18181B]">
                Selected
              </span>
            )}
          </div>
          <p className="mt-2 text-xs font-bold text-[#090D16] dark:text-white">
            No Assessment (SkillGraph Only)
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
            Evaluate candidates deterministically from SkillGraph evidence with
            no timed exam.
          </p>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={mode === "existing"}
          onClick={() => handleModeChange("existing")}
          className={`min-w-0 rounded-xl border p-3.5 text-left transition-colors ${
            mode === "existing"
              ? "border-[#F97316] bg-orange-50 dark:bg-[#241911]"
              : "border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:hover:border-white/20"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <Layers
              className={`size-4 shrink-0 ${
                mode === "existing"
                  ? "text-[#F97316]"
                  : "text-slate-500 dark:text-zinc-400"
              }`}
            />
            {mode === "existing" && (
              <span className="rounded bg-[#F97316] px-1.5 py-0.5 text-[10px] font-bold text-[#18181B]">
                Selected
              </span>
            )}
          </div>
          <p className="mt-2 text-xs font-bold text-[#090D16] dark:text-white">
            Select Existing Scheduled Template
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
            Choose an existing company template or schedule a legacy template
            before attaching.
          </p>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={mode === "create"}
          onClick={() => handleModeChange("create")}
          className={`min-w-0 rounded-xl border p-3.5 text-left transition-colors ${
            mode === "create"
              ? "border-[#F97316] bg-orange-50 dark:bg-[#241911]"
              : "border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:hover:border-white/20"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <ClipboardList
              className={`size-4 shrink-0 ${
                mode === "create"
                  ? "text-[#F97316]"
                  : "text-slate-500 dark:text-zinc-400"
              }`}
            />
            {mode === "create" && (
              <span className="rounded bg-[#F97316] px-1.5 py-0.5 text-[10px] font-bold text-[#18181B]">
                Selected
              </span>
            )}
          </div>
          <p className="mt-2 text-xs font-bold text-[#090D16] dark:text-white">
            Create New Scheduled Assessment
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
            Build timed MCQs with a mandatory start window and automatic
            duration calculation.
          </p>
        </button>
      </div>

      {/* Mode 1: No Assessment */}
      {mode === "none" && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300">
          <p className="font-semibold text-[#090D16] dark:text-white">
            SkillGraph-Only Evaluation Active
          </p>
          <p className="mt-1 leading-relaxed">
            No assessment template will be attached (`assessmentId: null`).
            Applicants are scored exclusively using your deterministic Step 3
            skill weights and thresholds against their verified GitHub and CV
            evidence.
          </p>
        </div>
      )}

      {/* Mode 2: Existing Scheduled Templates */}
      {mode === "existing" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              Company Assessment Templates ({templates.length})
            </h3>
            <button
              type="button"
              onClick={() => setMode("create")}
              className={quietButtonClass}
            >
              <Plus className="size-3.5 text-[#F97316]" />
              New Scheduled Assessment
            </button>
          </div>

          {isTemplatesLoading ? (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-400">
              <LoaderCircle className="size-4 animate-spin text-[#F97316]" />
              Loading company assessment templates...
            </div>
          ) : isTemplatesError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
              <span>Could not load assessment templates.</span>
              <button
                type="button"
                onClick={() => refetchTemplates()}
                className={quietButtonClass}
              >
                <RefreshCw className="size-3.5" />
                Retry
              </button>
            </div>
          ) : templates.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-white/10 dark:bg-[#0B0C0E]">
              <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                No assessment templates yet
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                Create a scheduled MCQ assessment template to attach it to this
                role.
              </p>
              <button
                type="button"
                onClick={() => setMode("create")}
                className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] hover:bg-[#EA580C]"
              >
                <Plus className="size-3.5" />
                Create Scheduled Assessment
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {templates.map((template) => {
                const isAttached = draft.assessmentId === template.id;
                const questionCount = getTemplateQuestionCount(template);
                const windowLabel = formatAssessmentWindow(
                  template.startsAt,
                  template.endsAt,
                );
                const isScheduled = Boolean(
                  template.startsAt && template.endsAt && windowLabel,
                );
                const isSchedulingThis = schedulingTemplateId === template.id;

                const legacyEndsPreview =
                  isSchedulingThis && isLegacyStartsValid && legacyStartsDate
                    ? formatAssessmentWindow(
                        legacyStartsDate.toISOString(),
                        new Date(
                          legacyStartsDate.getTime() +
                            template.overallDurationSecs * 1000,
                        ).toISOString(),
                      )
                    : null;

                return (
                  <div
                    key={template.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isAttached
                        ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-500/50 dark:bg-emerald-950/25"
                        : "border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#0B0C0E]"
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-bold text-[#090D16] dark:text-white">
                            {template.title}
                          </h4>
                          {isScheduled ? (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300">
                              <CalendarClock className="size-3" />
                              Scheduled
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-300">
                              <AlertTriangle className="size-3" />
                              Unscheduled (Legacy)
                            </span>
                          )}
                        </div>

                        {template.description && (
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                            {template.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-zinc-300">
                          <span>
                            <strong>{questionCount}</strong>{" "}
                            {questionCount === 1 ? "question" : "questions"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3.5 text-slate-500 dark:text-zinc-400" />
                            {formatAssessmentDuration(
                              template.overallDurationSecs,
                            )}
                          </span>
                          {windowLabel ? (
                            <span className="inline-flex items-center gap-1 font-medium text-[#090D16] dark:text-zinc-100">
                              <CalendarClock className="size-3.5 text-[#F97316]" />
                              {windowLabel}
                            </span>
                          ) : (
                            <span className="text-amber-800 dark:text-amber-300">
                              Set a start window before attaching to a job.
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap gap-2">
                        {isScheduled ? (
                          <button
                            type="button"
                            onClick={() =>
                              isAttached
                                ? clearAttachedAssessment()
                                : attachTemplate(template)
                            }
                            className={
                              isAttached
                                ? "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                                : "inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-1.5 text-xs font-bold text-[#18181B] hover:bg-[#EA580C]"
                            }
                          >
                            {isAttached ? (
                              <>
                                <Check className="size-3.5" />
                                Attached (Detach)
                              </>
                            ) : (
                              "Attach to Job"
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSchedulingTemplateId(
                                isSchedulingThis ? null : template.id,
                              );
                              setLegacyStartsAtInput("");
                              setLegacyScheduleError(null);
                            }}
                            className={quietButtonClass}
                          >
                            <CalendarClock className="size-3.5 text-[#F97316]" />
                            {isSchedulingThis ? "Cancel" : "Schedule Window"}
                          </button>
                        )}
                      </div>
                    </div>

                    {isSchedulingThis && !isScheduled && (
                      <div className="mt-3 space-y-2.5 border-t border-slate-200 pt-3 dark:border-white/10">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
                          <div>
                            <label
                              htmlFor={`legacy-start-${template.id}`}
                              className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
                            >
                              Mandatory Start Date &amp; Time *
                            </label>
                            <input
                              id={`legacy-start-${template.id}`}
                              type="datetime-local"
                              required
                              className={inputClass}
                              value={legacyStartsAtInput}
                              onChange={(e) => {
                                setLegacyStartsAtInput(e.target.value);
                                setLegacyScheduleError(null);
                              }}
                            />
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={isUpdatingTemplate}
                              onClick={() => handleSaveLegacySchedule(template)}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-1.5 text-xs font-bold text-[#18181B] hover:bg-[#EA580C] disabled:opacity-50"
                            >
                              {isUpdatingTemplate ? (
                                <LoaderCircle className="size-3.5 animate-spin" />
                              ) : (
                                <Check className="size-3.5" />
                              )}
                              Save Schedule &amp; Attach
                            </button>
                          </div>
                        </div>
                        {legacyEndsPreview && (
                          <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                            Resulting window:{" "}
                            <strong className="text-[#090D16] dark:text-white">
                              {legacyEndsPreview}
                            </strong>{" "}
                            (hard auto-close after{" "}
                            {formatAssessmentDuration(
                              template.overallDurationSecs,
                            )}
                            ).
                          </p>
                        )}
                        {legacyScheduleError && (
                          <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                            {legacyScheduleError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Mode 3: Create New Scheduled Assessment */}
      {mode === "create" && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#0B0C0E]">
          <div className="border-b border-slate-200 pb-3 dark:border-white/10">
            <h3 className="text-sm font-bold text-[#090D16] dark:text-white">
              Create Scheduled MCQ Assessment
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
              Total exam duration and hard auto-close time are calculated
              automatically from your question timers.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="assessment-title"
                className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
              >
                Assessment Title * (min 2 chars)
              </label>
              <input
                id="assessment-title"
                required
                className={inputClass}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setBuilderError(null);
                }}
                placeholder="e.g. Backend Distributed Systems Screening"
              />
            </div>

            <div>
              <label
                htmlFor="assessment-starts-at"
                className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
              >
                Mandatory Start Date &amp; Time *
              </label>
              <input
                id="assessment-starts-at"
                type="datetime-local"
                required
                className={inputClass}
                value={startsAtLocal}
                onChange={(e) => {
                  setStartsAtLocal(e.target.value);
                  setBuilderError(null);
                }}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="assessment-description"
              className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
            >
              Description / Candidate Instructions (optional)
            </label>
            <textarea
              id="assessment-description"
              rows={2}
              className={`${inputClass} resize-y`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Outline topics covered, negative marking rules, and proctoring expectations..."
            />
          </div>

          {/* MCQ Questions Builder */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                MCQ Questions ({questions.length})
              </h4>
              <button
                type="button"
                disabled={questions.length >= 100}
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
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#121417]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-white/10">
                    <span className="font-mono text-xs font-bold text-[#090D16] dark:text-white">
                      Question {qIdx + 1}
                    </span>
                    <button
                      type="button"
                      disabled={questions.length <= 1}
                      onClick={() => removeQuestion(q.key)}
                      className={quietButtonClass}
                    >
                      <Trash2 className="size-3.5 text-red-500" />
                      Remove Question
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`q-text-${q.key}`}
                        className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
                      >
                        Question Prompt *
                      </label>
                      <input
                        id={`q-text-${q.key}`}
                        required
                        className={inputClass}
                        value={q.text}
                        onChange={(e) => {
                          updateQuestion(q.key, { text: e.target.value });
                          setBuilderError(null);
                        }}
                        placeholder="Enter the MCQ prompt..."
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`q-time-${q.key}`}
                        className="mb-1 block text-xs font-semibold text-[#090D16] dark:text-white"
                      >
                        Time Limit (sec, min 5) *
                      </label>
                      <input
                        id={`q-time-${q.key}`}
                        type="number"
                        min={5}
                        max={3600}
                        step={1}
                        required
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
                        disabled={q.options.length >= 10}
                        onClick={() => addOption(q.key)}
                        className={quietButtonClass}
                      >
                        <Plus className="size-3.5" />
                        Add Option
                      </button>
                    </div>

                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => (
                        <div
                          key={opt.key}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-white/10 dark:bg-[#0B0C0E] sm:grid-cols-12 sm:items-end"
                        >
                          <div className="sm:col-span-8">
                            <label
                              htmlFor={`opt-text-${opt.key}`}
                              className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-zinc-400"
                            >
                              Option {optIdx + 1} Text *
                            </label>
                            <input
                              id={`opt-text-${opt.key}`}
                              required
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
                          <div className="sm:col-span-3">
                            <label
                              htmlFor={`opt-marks-${opt.key}`}
                              className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-zinc-400"
                            >
                              Marks (supports negative)
                            </label>
                            <input
                              id={`opt-marks-${opt.key}`}
                              type="number"
                              step="any"
                              required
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
                              disabled={q.options.length <= 2}
                              onClick={() => removeOption(q.key, opt.key)}
                              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-[#30343C] dark:bg-[#191C21] dark:text-red-400 dark:hover:bg-red-950/30"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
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
                Total Exam Duration:{" "}
                {formatAssessmentDuration(totalDurationSecs)} ({totalDurationSecs}
                s)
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
                Select a mandatory start date and time above to compute the
                exact Start → End window and hard auto-close timestamp.
              </p>
            )}
          </div>

          {builderError && (
            <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
              {builderError}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={isCreatingTemplate}
              onClick={handleCreateAndAttach}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] hover:bg-[#EA580C] disabled:opacity-50"
            >
              {isCreatingTemplate ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              Create &amp; Attach Assessment
            </button>
          </div>
        </div>
      )}

      {/* Step Footer Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
        <button type="button" onClick={onBack} className={quietButtonClass}>
          <ArrowLeft className="size-3.5" />
          Back to Weights
        </button>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isCreatingJob}
            onClick={onSaveDraft}
            className={quietButtonClass}
          >
            <Save className="size-3.5" />
            Save as Draft
          </button>
          <button
            type="button"
            onClick={onPreview}
            className={quietButtonClass}
          >
            Preview &amp; Publish
            <ArrowRight className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={isCreatingJob || !isCompanyVerified}
            onClick={onPublish}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] hover:bg-[#EA580C] disabled:opacity-50"
          >
            <Rocket className="size-3.5" />
            {isCompanyVerified
              ? "Publish Job Now"
              : "Verification Required to Publish"}
          </button>
        </div>
      </div>
    </section>
  );
}
