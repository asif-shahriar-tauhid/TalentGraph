"use client";

import {
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Download,
  Eye,
  LoaderCircle,
  Smartphone,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  useCandidateApplications,
  useCandidateAttemptResult,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import { useAuth } from "@/providers/authProvider";
import type { CandidateApplicationItem } from "@/types";

const MOBILE_APP_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_MOBILE_APP_DOWNLOAD_URL?.trim() ||
  "https://github.com/asif-shahriar-tauhid/TalentGraph/releases/tag/v1.0%2C1";

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatScoreNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function getScheduleStatus(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  nowMs: number,
): {
  label: "Scheduled" | "Open on Mobile App" | "Window Closed";
  badgeClass: string;
} {
  const startMs = startsAt ? new Date(startsAt).getTime() : NaN;
  const endMs = endsAt ? new Date(endsAt).getTime() : NaN;

  if (Number.isFinite(startMs) && nowMs < startMs) {
    return {
      label: "Scheduled",
      badgeClass:
        "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-300",
    };
  }
  if (Number.isFinite(endMs) && nowMs >= endMs) {
    return {
      label: "Window Closed",
      badgeClass:
        "border-slate-300 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300",
    };
  }
  return {
    label: "Open on Mobile App",
    badgeClass:
      "border-orange-300/70 bg-orange-50 text-[#B94F0B] dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-[#FDBA74]",
  };
}

function ScoreBreakdownModal({
  attemptId,
  onClose,
}: {
  attemptId: string;
  onClose: () => void;
}) {
  const resultQuery = useCandidateAttemptResult(attemptId, Boolean(attemptId));
  const detail = resultQuery.data?.data ?? null;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const percentage =
    detail &&
    detail.totalScore !== null &&
    detail.maxPossibleScore !== null &&
    detail.maxPossibleScore > 0
      ? Math.round((detail.totalScore / detail.maxPossibleScore) * 100)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/65 p-3 sm:p-6"
      onClick={onClose}
    >
      <section
        aria-labelledby="candidate-score-breakdown-title"
        aria-modal="true"
        className="my-auto w-full max-w-3xl min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#121417] sm:p-6"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-white/10">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              Published Assessment Result
            </p>
            <h2
              className="mt-1 break-words text-lg font-bold text-[#090D16] dark:text-white sm:text-xl"
              id="candidate-score-breakdown-title"
            >
              {detail?.job.title || "Score Breakdown"}
            </h2>
          </div>
          <button
            aria-label="Close score breakdown"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-[#161619] dark:text-zinc-300 dark:hover:bg-white/10"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        {resultQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600 dark:text-zinc-400">
            <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
            <span>Loading score breakdown...</span>
          </div>
        ) : resultQuery.isError || !detail ? (
          <div
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
            role="alert"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {getApiErrorMessage(
                resultQuery.error,
                "Could not load your assessment score breakdown.",
              )}
            </span>
          </div>
        ) : !detail.isScorePublished || detail.totalScore === null ? (
          <div className="mt-4 rounded-xl border border-amber-300/70 bg-amber-50 p-4 text-sm text-amber-900 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
            Your marks are still pending release by the recruiter.
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-emerald-300/70 bg-emerald-50 p-3.5 dark:border-[#1A3D2C] dark:bg-[#13281E]">
                <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  Total Score
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-900 dark:text-emerald-200">
                  {formatScoreNumber(detail.totalScore)}
                  {detail.maxPossibleScore !== null && (
                    <span className="text-sm font-medium opacity-80">
                      {" "}
                      / {formatScoreNumber(detail.maxPossibleScore)}
                    </span>
                  )}
                </p>
                {percentage !== null && (
                  <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    {percentage}%
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/10 dark:bg-[#0B0C0E]">
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Questions Answered
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-[#090D16] dark:text-white">
                  {detail.answeredCount} / {detail.totalQuestions}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/10 dark:bg-[#0B0C0E]">
                <p className="text-xs text-slate-600 dark:text-zinc-400">
                  Published At
                </p>
                <p className="mt-1 font-mono text-xs font-semibold text-[#090D16] dark:text-white">
                  {formatDateTime(detail.scorePublishedAt)}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                Per-Question Breakdown
              </h3>

              {detail.answers.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-zinc-400">
                  No answers were recorded for this assessment attempt.
                </p>
              ) : (
                <ul className="max-h-[48vh] space-y-3 overflow-y-auto pr-1">
                  {detail.answers.map((ans, index) => (
                    <li
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/10 dark:bg-[#0B0C0E]"
                      key={ans.questionId}
                    >
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <p className="break-words text-sm font-semibold text-[#090D16] dark:text-white">
                          Q{index + 1}. {ans.questionText}
                        </p>
                        <span className="inline-flex shrink-0 items-center self-start rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#090D16] dark:border-white/10 dark:bg-[#121417] dark:text-white">
                          {ans.score !== null ? formatScoreNumber(ans.score) : "—"}
                          {ans.maxMarks !== null
                            ? ` / ${formatScoreNumber(ans.maxMarks)} pts`
                            : " pts"}
                        </span>
                      </div>

                      <p className="mt-2 text-xs text-slate-700 dark:text-zinc-300">
                        <span className="font-semibold">Your answer:</span>{" "}
                        {ans.selectedOptionText || "—"}
                      </p>

                      {ans.options.length > 0 && (
                        <ul className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {ans.options.map((opt) => {
                            const isSelected = opt.id === ans.selectedOptionId;
                            return (
                              <li
                                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                  isSelected
                                    ? "border-[#F97316]/60 bg-orange-50 font-medium text-[#090D16] dark:border-[#F97316]/50 dark:bg-[#F97316]/10 dark:text-white"
                                    : "border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-[#121417] dark:text-zinc-300"
                                }`}
                                key={opt.id}
                              >
                                <span className="min-w-0 break-words">
                                  {opt.text}
                                </span>
                                {typeof opt.marks === "number" && (
                                  <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                                    {opt.marks > 0 ? `+${opt.marks}` : opt.marks}{" "}
                                    pts
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function CandidateAssessmentsView() {
  const { user } = useAuth();
  const [nowMs] = useState(() => Date.now());
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(
    null,
  );

  const {
    data: applicationsRes,
    isLoading,
    isError,
  } = useCandidateApplications({ limit: 50 }, Boolean(user));

  const assessmentApplications = useMemo<CandidateApplicationItem[]>(() => {
    const apps = applicationsRes?.data ?? [];
    return apps.filter(
      (app) => Boolean(app.job.assessment) || app.assessmentAttempts.length > 0,
    );
  }, [applicationsRes?.data]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1200px] space-y-6 overflow-x-clip px-2 py-6 sm:px-4">
      <div className="flex justify-center">
        <section
          aria-labelledby="mobile-assessment-title"
          className="w-full max-w-2xl min-w-0 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-white/10 dark:bg-[#121417] sm:p-8"
          data-tour="candidate-assessments-hub"
        >
          <div className="flex min-w-0 flex-col items-center">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-[#F97316]/30 bg-[#F97316]/10 text-[#E85D04] dark:text-[#F97316]">
              <Smartphone aria-hidden="true" className="size-7" />
            </div>

            <span className="mt-4 inline-flex max-w-full items-center rounded-full border border-[#F97316]/30 bg-[#F97316]/10 px-3 py-1 text-xs font-semibold tracking-wide text-[#B94F0B] dark:text-[#FDBA74]">
              TalentGraph Mobile App
            </span>

            <h1
              className="mt-3 break-words text-2xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-3xl"
              id="mobile-assessment-title"
            >
              Take Assessments on the TalentGraph Mobile App
            </h1>

            <p className="mt-2.5 max-w-lg break-words text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
              All technical assessments must be opened and completed inside the
              TalentGraph Mobile App. Once your recruiter publishes marks, you
              can inspect your scores and question breakdown below.
            </p>

            <div className="mt-6 flex w-full justify-center">
              <a
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#F97316] px-6 py-2.5 text-sm font-semibold text-[#18181B] shadow-md shadow-[#F97316]/20 transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#121417] sm:w-auto"
                data-tour="candidate-mobile-apk-download"
                download="TalentGraph.apk"
                href={MOBILE_APP_DOWNLOAD_URL}
                rel="noopener noreferrer"
                target="_blank"
              >
                <Download aria-hidden="true" className="size-4 shrink-0" />
                <span>Download Mobile App</span>
              </a>
            </div>
          </div>
        </section>
      </div>

      <section
        aria-labelledby="my-assessments-heading"
        className="w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#121417] sm:p-6"
      >
        <div className="flex flex-col gap-1 border-b border-slate-200 pb-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              className="flex items-center gap-2 text-lg font-bold text-[#090D16] dark:text-white"
              id="my-assessments-heading"
            >
              <ClipboardList
                aria-hidden="true"
                className="size-5 shrink-0 text-[#F97316]"
              />
              <span>My Assessments &amp; Marks</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
              Track your scheduled assessments, submission status, and published
              results.
            </p>
          </div>
          <span className="self-start rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-[#161619] dark:text-zinc-300 sm:self-auto">
            {assessmentApplications.length}{" "}
            {assessmentApplications.length === 1 ? "Assessment" : "Assessments"}
          </span>
        </div>

        {isError ? (
          <div
            className="mt-4 flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
            role="alert"
          >
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            <span>Could not load your assessments right now.</span>
          </div>
        ) : isLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600 dark:text-zinc-400">
            <LoaderCircle className="size-5 animate-spin text-[#F97316]" />
            <span>Loading assessments...</span>
          </div>
        ) : assessmentApplications.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-10 text-center dark:border-white/10 dark:bg-[#0B0C0E]">
            <Award
              aria-hidden="true"
              className="mx-auto mb-2 size-6 text-slate-500 dark:text-zinc-400"
            />
            <p className="text-sm font-semibold text-[#090D16] dark:text-white">
              No assessments assigned yet
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
              When you apply to a role with a technical assessment, its schedule
              and marks will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
            {assessmentApplications.map((app) => {
              const assessment = app.job.assessment;
              const latestAttempt = app.assessmentAttempts[0] ?? null;
              const isPublished = Boolean(
                latestAttempt?.isScorePublished &&
                  latestAttempt.totalScore !== null,
              );
              const maxScore = assessment?.maxPossibleScore ?? null;
              const pct =
                isPublished &&
                latestAttempt &&
                latestAttempt.totalScore !== null &&
                maxScore !== null &&
                maxScore > 0
                  ? Math.round((latestAttempt.totalScore / maxScore) * 100)
                  : null;
              const scheduleStatus = getScheduleStatus(
                assessment?.startsAt,
                assessment?.endsAt,
                nowMs,
              );

              return (
                <article
                  className="flex min-w-0 flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/10 dark:bg-[#0B0C0E]"
                  key={app.id}
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="break-words text-base font-bold text-[#090D16] dark:text-white">
                          {app.job.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-zinc-400">
                          {app.job.company.name}
                          {assessment?.title ? ` · ${assessment.title}` : ""}
                        </p>
                      </div>

                      {isPublished ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300">
                          <CheckCircle2 aria-hidden="true" className="size-3" />
                          Marks Published
                        </span>
                      ) : latestAttempt ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
                          <Clock3 aria-hidden="true" className="size-3" />
                          Submitted · Marks Pending Release
                        </span>
                      ) : (
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${scheduleStatus.badgeClass}`}
                        >
                          {scheduleStatus.label}
                        </span>
                      )}
                    </div>

                    {(assessment?.startsAt || assessment?.endsAt) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400">
                        <CalendarClock
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-[#F97316]"
                        />
                        <span className="font-mono">
                          {formatDateTime(assessment.startsAt)} –{" "}
                          {formatDateTime(assessment.endsAt)}
                        </span>
                      </div>
                    )}
                  </div>

                  {isPublished &&
                  latestAttempt &&
                  latestAttempt.totalScore !== null ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-white/10">
                      <div>
                        <p className="font-mono text-lg font-bold text-[#090D16] dark:text-white">
                          {formatScoreNumber(latestAttempt.totalScore)}
                          {maxScore !== null && maxScore > 0
                            ? ` / ${formatScoreNumber(maxScore)}`
                            : " pts"}
                          {pct !== null && (
                            <span className="ml-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              ({pct}%)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                          Published {formatDateTime(latestAttempt.scorePublishedAt)}
                        </p>
                      </div>

                      <button
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-1.5 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]"
                        onClick={() => setSelectedAttemptId(latestAttempt.id)}
                        type="button"
                      >
                        <Eye aria-hidden="true" className="size-3.5" />
                        <span>View Breakdown</span>
                      </button>
                    </div>
                  ) : latestAttempt ? (
                    <div className="border-t border-slate-200 pt-3 text-xs text-slate-600 dark:border-white/10 dark:text-zinc-400">
                      <p>
                        {latestAttempt.completedAt
                          ? `Submitted ${formatDateTime(latestAttempt.completedAt)}.`
                          : `Started ${formatDateTime(latestAttempt.startedAt)}.`}{" "}
                        Your marks will appear here once released by the
                        recruiter.
                      </p>
                    </div>
                  ) : (
                    <div className="border-t border-slate-200 pt-3 text-xs text-slate-600 dark:border-white/10 dark:text-zinc-400">
                      <p>
                        {scheduleStatus.label === "Scheduled"
                          ? "Open the TalentGraph Mobile App when the scheduled window begins."
                          : scheduleStatus.label === "Open on Mobile App"
                            ? "The exam window is currently open. Start it from the TalentGraph Mobile App."
                            : "This assessment window has closed."}
                      </p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {selectedAttemptId && (
        <ScoreBreakdownModal
          attemptId={selectedAttemptId}
          onClose={() => setSelectedAttemptId(null)}
        />
      )}
    </div>
  );
}
