"use client";

import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  LoaderCircle,
  Lock,
  Plus,
  RefreshCw,
  Unlink,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useAssessmentTemplates, useUpdateJobAssessment } from "@/hooks";
import type {
  AssessmentTemplateSummary,
  JobAssessmentSummary,
  JobStatus,
} from "@/types";
import AssessmentTemplateForm from "./AssessmentTemplateForm";
import {
  formatAssessmentDuration,
  formatAssessmentWindow,
} from "./jobWizardDraft";

export interface JobAssessmentManagerJob {
  id: string;
  title: string;
  status: JobStatus;
  assessmentId: string | null;
  assessment?: JobAssessmentSummary | null;
  assessmentAttemptCount?: number;
  skills?: string[];
}

export interface JobAssessmentManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  job: JobAssessmentManagerJob | null;
}

type ManagerTab = "existing" | "create";

const quietButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-[#191C21] dark:text-zinc-200 dark:hover:bg-[#242830]";

function getQuestionCount(
  item:
    | AssessmentTemplateSummary
    | JobAssessmentSummary
    | null
    | undefined,
): number {
  if (!item) return 0;
  return item.questionCount ?? item._count?.questions ?? 0;
}

export default function JobAssessmentManagerModal({
  isOpen,
  onClose,
  job,
}: JobAssessmentManagerModalProps) {
  if (!isOpen || !job) return null;

  return (
    <JobAssessmentManagerModalContent
      key={job.id}
      job={job}
      onClose={onClose}
    />
  );
}

function JobAssessmentManagerModalContent({
  job,
  onClose,
}: {
  job: JobAssessmentManagerJob;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<ManagerTab>("existing");
  const [confirmDetach, setConfirmDetach] = useState(false);
  const [nowMs] = useState(() => Date.now());

  const {
    data: templatesRes,
    isLoading: isTemplatesLoading,
    isError: isTemplatesError,
    refetch: refetchTemplates,
  } = useAssessmentTemplates(true);

  const { mutate: updateJobAssessment, isPending: isUpdating } =
    useUpdateJobAssessment();

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const templates = templatesRes?.data ?? [];
  const attemptCount = job.assessmentAttemptCount ?? 0;
  const isAttemptLocked = attemptCount > 0;
  const isEligibleStatus = job.status === "ACTIVE" || job.status === "DRAFT";
  const isReadOnly = isAttemptLocked || !isEligibleStatus;

  const currentAssessment =
    job.assessment ??
    (job.assessmentId
      ? templates.find((t) => t.id === job.assessmentId) ?? null
      : null);

  const currentWindowLabel = formatAssessmentWindow(
    currentAssessment?.startsAt,
    currentAssessment?.endsAt,
  );
  const currentQuestionCount = getQuestionCount(currentAssessment);

  const handleAttachTemplate = (templateId: string) => {
    if (isReadOnly || isUpdating || templateId === job.assessmentId) return;
    updateJobAssessment(
      {
        jobId: job.id,
        payload: { assessmentId: templateId },
      },
      {
        onSuccess: () => onClose(),
      },
    );
  };

  const handleDetach = () => {
    if (isReadOnly || isUpdating || !job.assessmentId) return;
    updateJobAssessment(
      {
        jobId: job.id,
        payload: { assessmentId: null },
      },
      {
        onSuccess: () => {
          setConfirmDetach(false);
          onClose();
        },
      },
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="job-assessment-manager-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-4"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-[#090D16] shadow-2xl dark:border-white/[0.1] dark:bg-[#121417] dark:text-[#F5F5F5]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-white/[0.08] sm:px-5">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              JOB ASSESSMENT PROTOCOL · {job.status}
            </p>
            <h2
              id="job-assessment-manager-title"
              className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-bold text-[#090D16] dark:text-white"
            >
              <ClipboardList
                aria-hidden="true"
                className="size-4 shrink-0 text-[#F97316]"
              />
              <span className="truncate">{job.title}</span>
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close assessment manager modal"
            onClick={onClose}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-white dark:hover:bg-[#1C1E24]"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
          {/* Lock / Eligibility Banners */}
          {isAttemptLocked && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-200"
            >
              <Lock
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300"
              />
              <div className="min-w-0 space-y-0.5">
                <p className="font-bold">
                  Assessment locked — candidates have already started taking
                  this exam
                </p>
                <p className="text-amber-900 dark:text-amber-200/90">
                  {attemptCount} {attemptCount === 1 ? "attempt has" : "attempts have"}{" "}
                  already been recorded for this job. Switching or detaching the
                  assessment is disabled to preserve exam integrity.
                </p>
              </div>
            </div>
          )}

          {!isAttemptLocked && !isEligibleStatus && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-slate-300 bg-slate-50 p-3.5 text-xs text-slate-800 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-zinc-300"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
              />
              <div className="min-w-0 space-y-0.5">
                <p className="font-bold text-[#090D16] dark:text-white">
                  Assessment changes disabled for {job.status} jobs
                </p>
                <p>
                  Assessments can only be attached, switched, or detached while
                  a job is ACTIVE or DRAFT.
                </p>
              </div>
            </div>
          )}

          {/* Currently Attached Assessment Card */}
          <section className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1.5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  Currently Attached Assessment
                </p>

                {job.assessmentId ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <CheckCircle2
                        aria-hidden="true"
                        className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      />
                      <h3 className="text-sm font-bold text-[#090D16] dark:text-white">
                        {currentAssessment?.title ?? "Attached Assessment"}
                      </h3>
                      {isAttemptLocked && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
                          <Lock aria-hidden="true" className="size-3" />
                          Locked
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-zinc-300">
                      {currentQuestionCount > 0 && (
                        <span>
                          <strong>{currentQuestionCount}</strong>{" "}
                          {currentQuestionCount === 1
                            ? "question"
                            : "questions"}
                        </span>
                      )}
                      {currentAssessment?.overallDurationSecs ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock
                            aria-hidden="true"
                            className="size-3.5 text-slate-500 dark:text-zinc-400"
                          />
                          {formatAssessmentDuration(
                            currentAssessment.overallDurationSecs,
                          )}
                        </span>
                      ) : null}
                      {currentWindowLabel && (
                        <span className="inline-flex items-center gap-1 font-medium text-[#090D16] dark:text-zinc-100">
                          <CalendarClock
                            aria-hidden="true"
                            className="size-3.5 text-[#F97316]"
                          />
                          {currentWindowLabel}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                      No assessment attached
                    </p>
                    <p className="text-xs text-slate-600 dark:text-zinc-400">
                      Applicants are currently evaluated using SkillGraph
                      evidence only. Attach an existing template or create a new
                      scheduled exam below.
                    </p>
                  </div>
                )}
              </div>

              {job.assessmentId && !confirmDetach && (
                <button
                  type="button"
                  disabled={isReadOnly || isUpdating}
                  onClick={() => setConfirmDetach(true)}
                  className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-500/40 dark:bg-[#191C21] dark:text-red-300 dark:hover:bg-red-950/35"
                >
                  <Unlink aria-hidden="true" className="size-3.5" />
                  Detach Assessment
                </button>
              )}
            </div>

            {confirmDetach && job.assessmentId && !isReadOnly && (
              <div
                role="region"
                aria-label="Confirm detach assessment"
                className="mt-3 flex flex-col gap-2.5 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-950 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-100 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="min-w-0">
                  Detach this assessment from <strong>{job.title}</strong>? Any
                  applicants in <span className="font-mono">ASSESSMENT_PENDING</span>{" "}
                  will revert to <span className="font-mono">APPLIED</span>.
                </p>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => setConfirmDetach(false)}
                    className={quietButtonClass}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={handleDetach}
                    className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isUpdating ? (
                      <LoaderCircle className="size-3.5 animate-spin" />
                    ) : (
                      <Unlink className="size-3.5" />
                    )}
                    Confirm Detach
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Tab Switcher */}
          <div
            role="tablist"
            aria-label="Assessment assignment mode"
            className="grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "existing"}
              onClick={() => setActiveTab("existing")}
              className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                activeTab === "existing"
                  ? "border-[#F97316] bg-orange-50 text-[#B94F0B] dark:bg-[#241911] dark:text-[#FDBA74]"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:bg-[#191C21]"
              }`}
            >
              <Layers aria-hidden="true" className="size-3.5" />
              Select Existing Template ({templates.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "create"}
              disabled={isReadOnly}
              onClick={() => setActiveTab("create")}
              className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                activeTab === "create"
                  ? "border-[#F97316] bg-orange-50 text-[#B94F0B] dark:bg-[#241911] dark:text-[#FDBA74]"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-300 dark:hover:bg-[#191C21]"
              }`}
            >
              <Plus aria-hidden="true" className="size-3.5" />
              Create &amp; Attach New Assessment
            </button>
          </div>

          {activeTab === "existing" && (
            <div className="space-y-3">
              {isTemplatesLoading ? (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-400">
                  <LoaderCircle className="size-4 animate-spin text-[#F97316]" />
                  Loading company assessment templates...
                </div>
              ) : isTemplatesError ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900 dark:border-red-500/40 dark:bg-red-950/30 dark:text-red-200">
                  <span>Could not load assessment templates.</span>
                  <button
                    type="button"
                    onClick={() => void refetchTemplates()}
                    className={quietButtonClass}
                  >
                    <RefreshCw className="size-3.5" />
                    Retry
                  </button>
                </div>
              ) : templates.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-6 text-center dark:border-white/10 dark:bg-[#0B0C0E]">
                  <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                    No assessment templates yet
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                    Create a scheduled MCQ assessment to attach it to this job.
                  </p>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("create")}
                      className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#EA580C]"
                    >
                      <Plus className="size-3.5" />
                      Create &amp; Attach New Assessment
                    </button>
                  )}
                </div>
              ) : (
                templates.map((template) => {
                  const isCurrent = template.id === job.assessmentId;
                  const questionCount = getQuestionCount(template);
                  const windowLabel = formatAssessmentWindow(
                    template.startsAt,
                    template.endsAt,
                  );
                  const endsAtMs = template.endsAt
                    ? new Date(template.endsAt).getTime()
                    : null;
                  const isWindowEndedForActive =
                    job.status === "ACTIVE" &&
                    endsAtMs !== null &&
                    Number.isFinite(endsAtMs) &&
                    endsAtMs <= nowMs;
                  const hasNoQuestions = questionCount < 1;
                  const disableAttach =
                    isCurrent ||
                    isReadOnly ||
                    isUpdating ||
                    isWindowEndedForActive ||
                    hasNoQuestions;

                  return (
                    <div
                      key={template.id}
                      className={`rounded-xl border p-4 transition-colors ${
                        isCurrent
                          ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-500/50 dark:bg-emerald-950/25"
                          : "border-slate-200 bg-[#F8FAFC] dark:border-white/10 dark:bg-[#0B0C0E]"
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-[#090D16] dark:text-white">
                              {template.title}
                            </h3>
                            {isCurrent && (
                              <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-300">
                                <CheckCircle2 className="size-3" />
                                Currently Attached
                              </span>
                            )}
                            {isWindowEndedForActive && !isCurrent && (
                              <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200">
                                <AlertTriangle className="size-3" />
                                Window Ended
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
                                Unscheduled template
                              </span>
                            )}
                          </div>

                          {isWindowEndedForActive && !isCurrent && (
                            <p className="text-[11px] text-amber-800 dark:text-amber-300">
                              Schedule window has already ended. Update its
                              start time or create a new assessment before
                              attaching to an active job.
                            </p>
                          )}

                          {hasNoQuestions && !isCurrent && (
                            <p className="text-[11px] text-amber-800 dark:text-amber-300">
                              This template has no questions yet and cannot be
                              attached to a job.
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={disableAttach}
                            onClick={() => handleAttachTemplate(template.id)}
                            className={
                              isCurrent
                                ? quietButtonClass
                                : "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-1.5 text-xs font-bold text-[#18181B] transition-colors hover:bg-[#EA580C] disabled:cursor-not-allowed disabled:opacity-50"
                            }
                          >
                            {isUpdating && !isCurrent ? (
                              <LoaderCircle className="size-3.5 animate-spin" />
                            ) : null}
                            {isCurrent
                              ? "Attached"
                              : job.assessmentId
                                ? "Switch to This"
                                : "Attach"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === "create" && !isReadOnly && (
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/10 dark:bg-[#0B0C0E]">
              <div className="mb-3 border-b border-slate-200 pb-2.5 dark:border-white/10">
                <h3 className="text-sm font-bold text-[#090D16] dark:text-white">
                  Create &amp; Attach New Scheduled Assessment
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                  Once created, this assessment will be attached to{" "}
                  <strong>{job.title}</strong> automatically.
                </p>
              </div>
              <AssessmentTemplateForm
                submitLabel="Create & Attach Assessment"
                jobContext={{
                  id: job.id,
                  title: job.title,
                  skills: job.skills,
                }}
                isSubmittingExternal={isUpdating}
                onCancel={() => setActiveTab("existing")}
                onCreated={(created) => {
                  updateJobAssessment(
                    {
                      jobId: job.id,
                      payload: { assessmentId: created.id },
                    },
                    {
                      onSuccess: () => onClose(),
                    },
                  );
                }}
              />
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 dark:border-white/[0.08] sm:px-5">
          <button
            type="button"
            onClick={onClose}
            className={quietButtonClass}
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
