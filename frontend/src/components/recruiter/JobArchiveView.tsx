"use client";

import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  CopyPlus,
  Eye,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import { getAssessmentTemplateById } from "@/api/assessment.api";
import { gooeyToast } from "@/components/ui/goey-toaster";
import { usePermanentDeleteJob, useRecruiterJobs } from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import { useAuth } from "@/providers/authProvider";
import type { AssessmentTemplateItem, JobItem } from "@/types";
import {
  buildAssessmentDraftFromArchivedJob,
  buildJobWizardDraftFromArchivedJob,
  saveAssessmentTemplateDraft,
} from "./jobArchiveTemplate";
import {
  formatAssessmentDuration,
  saveJobWizardDraft,
} from "./jobWizardDraft";

const PAGE_LIMIT = 10;

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";
const subSurfaceClass =
  "rounded-lg border border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#0B0C0E]";
const quietButtonClass =
  "inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.1] dark:bg-[#171A1F] dark:text-zinc-200 dark:hover:bg-[#1F242D]";
const primaryButtonClass =
  "inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-1.5 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:cursor-not-allowed disabled:opacity-50";
const dangerButtonClass =
  "inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-500/35 dark:bg-red-950/35 dark:text-red-200 dark:hover:bg-red-950/55";
const inputClass =
  "min-h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-[#090D16] placeholder:text-slate-500 focus-visible:border-[#F97316] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/30 dark:border-white/[0.1] dark:bg-[#0B0C0E] dark:text-white dark:placeholder:text-zinc-500";

export function formatDate(value: string | null | undefined): string {
  if (!value || !value.trim()) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function getJobMetadataParts(job: JobItem): string[] {
  return [
    job.experienceLevel?.replace(/_/g, " "),
    job.jobType?.replace(/_/g, " "),
    job.workArrangement?.replace(/_/g, " "),
    job.location,
  ].filter((part): part is string => Boolean(part && part.trim().length > 0));
}

function getAssessmentQuestionCount(job: JobItem): number | null {
  if (!job.assessment) return null;
  if (typeof job.assessment.questionCount === "number") {
    return job.assessment.questionCount;
  }
  if (typeof job.assessment._count?.questions === "number") {
    return job.assessment._count.questions;
  }
  return null;
}

export default function JobArchiveView() {
  const { user } = useAuth();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [detailJob, setDetailJob] = useState<JobItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<JobItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [cloningAssessmentJobId, setCloningAssessmentJobId] = useState<
    string | null
  >(null);

  const trimmedSearch = search.trim();
  const {
    data: jobsRes,
    isLoading,
    isError,
    refetch,
  } = useRecruiterJobs(
    {
      status: "ARCHIVED",
      searchTerm: trimmedSearch || undefined,
      page,
      limit: PAGE_LIMIT,
    },
    Boolean(user),
  );
  const { mutate: permanentDeleteJob, isPending: isDeleting } =
    usePermanentDeleteJob();

  const archivedJobs = useMemo(() => jobsRes?.data ?? [], [jobsRes?.data]);
  const meta = jobsRes?.meta;
  const currentPage = meta?.page ?? page;
  const totalPages = Math.max(1, meta?.totalPages ?? 1);
  const totalArchived = meta?.total ?? archivedJobs.length;

  const handleUseForJobWizard = (job: JobItem) => {
    const draft = buildJobWizardDraftFromArchivedJob(job);
    saveJobWizardDraft(draft);
    gooeyToast.success("Draft Ready", {
      description: `Loaded "${job.title}" as a fresh draft in the Job Wizard.`,
    });
    router.push("/recruiter/jobs/new");
  };

  const handleUseForAssessment = async (job: JobItem) => {
    setCloningAssessmentJobId(job.id);
    let linkedTemplate: AssessmentTemplateItem | null = null;

    try {
      if (job.assessment?.id) {
        try {
          const response = await getAssessmentTemplateById(job.assessment.id);
          linkedTemplate = response.data ?? null;
        } catch {
          linkedTemplate = null;
          gooeyToast.error("Template Copy Fallback", {
            description:
              "Could not load original assessment questions. Pre-filled from role skills instead.",
          });
        }
      }

      const draft = buildAssessmentDraftFromArchivedJob(job, linkedTemplate);
      saveAssessmentTemplateDraft(draft);
      router.push("/recruiter/assessments?create=1&fromArchive=1");
    } finally {
      setCloningAssessmentJobId(null);
    }
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget || isDeleting) return;
    setDeleteError(null);
    const deletingJob = deleteTarget;

    permanentDeleteJob(deletingJob.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        setDeleteError(null);
        if (detailJob?.id === deletingJob.id) {
          setDetailJob(null);
        }
        if (archivedJobs.length === 1 && currentPage > 1) {
          setPage((prev) => Math.max(1, prev - 1));
        }
      },
      onError: (error: unknown) => {
        setDeleteError(
          getApiErrorMessage(
            error,
            "Could not permanently delete this archived job. Please try again.",
          ),
        );
      },
    });
  };

  return (
    <div
      className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip"
      data-tour="recruiter-archive-panel"
    >
      <header className="border-b border-slate-200 pb-4 dark:border-white/[0.08]">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              <span>RECRUITER</span>
              <span aria-hidden="true">/</span>
              <span>Job Archive</span>
            </div>
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
              <Archive
                aria-hidden="true"
                className="size-6 shrink-0 text-[#F97316]"
              />
              <span>Job Archive</span>
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Inspect archived roles, permanently delete unused openings, or
              reuse them as clean templates for new jobs and assessments.
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
            <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400"
              />
              <span className="sr-only">Search archived jobs</span>
              <input
                className={`${inputClass} min-h-9 pl-9 pr-3`}
                onChange={(e) => {
                  setSearch(e.currentTarget.value);
                  setPage(1);
                }}
                placeholder="Search archived jobs..."
                type="search"
                value={search}
              />
            </label>
            <button
              className={quietButtonClass}
              disabled={isLoading}
              onClick={() => void refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-3.5" />
              Refresh
            </button>
            <Link className={quietButtonClass} href="/recruiter/jobs">
              <ArrowLeft aria-hidden="true" className="size-3.5" />
              Back to Jobs
            </Link>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-zinc-400">
        <span>
          Showing{" "}
          <strong className="font-mono text-[#090D16] dark:text-white">
            {archivedJobs.length}
          </strong>{" "}
          of{" "}
          <strong className="font-mono text-[#090D16] dark:text-white">
            {totalArchived}
          </strong>{" "}
          archived {totalArchived === 1 ? "job" : "jobs"}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#121417] dark:text-zinc-300">
          Template reuse always creates a fresh draft — archived records stay
          unchanged.
        </span>
      </div>

      {isError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>
            Could not load archived jobs. Confirm your recruiter profile is
            linked to a company and try again.
          </span>
          <button
            className={quietButtonClass}
            onClick={() => void refetch()}
            type="button"
          >
            <RefreshCw aria-hidden="true" className="size-3.5" />
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div
          aria-label="Loading archived jobs"
          className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`${panelClass} animate-pulse space-y-4`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="h-5 w-2/3 rounded bg-slate-200 dark:bg-white/10" />
                <div className="h-5 w-20 rounded bg-slate-200 dark:bg-white/10" />
              </div>
              <div className="h-3.5 w-1/2 rounded bg-slate-200 dark:bg-white/10" />
              <div className="flex flex-wrap gap-2">
                <div className="h-6 w-24 rounded bg-slate-200 dark:bg-white/10" />
                <div className="h-6 w-20 rounded bg-slate-200 dark:bg-white/10" />
              </div>
              <div className="h-9 w-full rounded bg-slate-200 dark:bg-white/10" />
            </div>
          ))}
        </div>
      ) : !isError && archivedJobs.length === 0 ? (
        <section className={`${panelClass} py-12 text-center`}>
          <div className="mx-auto flex max-w-md flex-col items-center">
            <div className="mb-3 flex size-12 items-center justify-center rounded-xl border border-slate-200 bg-[#F8FAFC] text-[#F97316] dark:border-white/[0.08] dark:bg-[#0B0C0E]">
              <Archive aria-hidden="true" className="size-5" />
            </div>
            {trimmedSearch ? (
              <>
                <h2 className="text-base font-semibold text-[#090D16] dark:text-white">
                  No archived jobs match &ldquo;{trimmedSearch}&rdquo;
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                  Try a different title or description keyword, or clear your
                  search filter.
                </p>
                <button
                  className={`${quietButtonClass} mt-4`}
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  type="button"
                >
                  Clear Search
                </button>
              </>
            ) : (
              <>
                <h2 className="text-base font-semibold text-[#090D16] dark:text-white">
                  No archived jobs yet
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                  When you archive a job from Job Management, it appears here so
                  you can inspect details, reuse it as a template for new roles
                  or assessments, or permanently delete unused openings.
                </p>
                <Link
                  className={`${primaryButtonClass} mt-5`}
                  href="/recruiter/jobs"
                >
                  <BriefcaseBusiness aria-hidden="true" className="size-4" />
                  Go to Job Management
                </Link>
              </>
            )}
          </div>
        </section>
      ) : !isError ? (
        <>
          <section
            aria-label="Archived job postings"
            className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2"
          >
            {archivedJobs.map((job) => {
              const metadataParts = getJobMetadataParts(job);
              const questionCount = getAssessmentQuestionCount(job);
              const applicationCount = job._count?.applications ?? 0;
              const isCloningAssessment = cloningAssessmentJobId === job.id;

              return (
                <article
                  key={job.id}
                  className={`${panelClass} flex flex-col justify-between gap-4`}
                >
                  <div className="min-w-0 space-y-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <h2 className="break-words text-base font-bold tracking-tight text-[#090D16] dark:text-white">
                          {job.title}
                        </h2>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock
                              aria-hidden="true"
                              className="size-3.5 shrink-0"
                            />
                            Updated {formatDate(job.updatedAt)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Created {formatDate(job.createdAt)}</span>
                        </p>
                      </div>
                      <span className="inline-flex w-fit shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200">
                        <Archive aria-hidden="true" className="size-3" />
                        ARCHIVED
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-zinc-300">
                      {metadataParts.length > 0 ? (
                        <span className="inline-flex min-w-0 items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                          <MapPin
                            aria-hidden="true"
                            className="size-3 shrink-0 text-slate-500 dark:text-zinc-400"
                          />
                          <span className="truncate">
                            {metadataParts.join(" · ")}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-slate-500 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-zinc-400">
                          Location &amp; type unset
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-medium dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                        <Users
                          aria-hidden="true"
                          className="size-3 shrink-0 text-[#F97316]"
                        />
                        {applicationCount}{" "}
                        {applicationCount === 1 ? "application" : "applications"}
                      </span>
                    </div>

                    <div className={`${subSurfaceClass} space-y-2 p-3`}>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                        Skill Requirements &amp; Weights
                      </p>
                      {job.requirements.length === 0 ? (
                        <p className="text-xs text-amber-800 dark:text-amber-300">
                          No skill requirements configured
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {job.requirements.slice(0, 6).map((req) => (
                            <span
                              key={req.id}
                              className="inline-flex max-w-full items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#090D16] dark:border-white/[0.1] dark:bg-[#121417] dark:text-zinc-200"
                            >
                              <span className="truncate">{req.skill.name}</span>
                              <span className="shrink-0 text-slate-500 dark:text-zinc-400">
                                {req.weight}%
                              </span>
                            </span>
                          ))}
                          {job.requirements.length > 6 && (
                            <span className="inline-flex items-center rounded px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
                              +{job.requirements.length - 6} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className={`${subSurfaceClass} flex flex-wrap items-center justify-between gap-2 p-3 text-xs`}>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                          Linked Assessment
                        </p>
                        {job.assessment ? (
                          <p className="mt-0.5 truncate font-semibold text-[#090D16] dark:text-white">
                            {job.assessment.title}
                          </p>
                        ) : (
                          <p className="mt-0.5 text-slate-500 dark:text-zinc-400">
                            No linked assessment
                          </p>
                        )}
                      </div>
                      {job.assessment && (
                        <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-[11px] text-slate-700 dark:text-zinc-300">
                          {questionCount !== null && (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-950/35 dark:text-emerald-300">
                              <ClipboardList
                                aria-hidden="true"
                                className="size-3"
                              />
                              {questionCount}{" "}
                              {questionCount === 1 ? "question" : "questions"}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 dark:border-white/[0.1] dark:bg-[#121417]">
                            <Clock aria-hidden="true" className="size-3" />
                            {formatAssessmentDuration(
                              job.assessment.overallDurationSecs,
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-white/[0.08]">
                    <button
                      className={quietButtonClass}
                      onClick={() => setDetailJob(job)}
                      type="button"
                    >
                      <Eye aria-hidden="true" className="size-3.5" />
                      View Details
                    </button>
                    <button
                      className={primaryButtonClass}
                      onClick={() => handleUseForJobWizard(job)}
                      type="button"
                    >
                      <CopyPlus aria-hidden="true" className="size-3.5" />
                      Use as Job Template
                    </button>
                    <button
                      className={quietButtonClass}
                      disabled={isCloningAssessment}
                      onClick={() => void handleUseForAssessment(job)}
                      type="button"
                    >
                      {isCloningAssessment ? (
                        <LoaderCircle
                          aria-hidden="true"
                          className="size-3.5 animate-spin text-[#F97316]"
                        />
                      ) : (
                        <ClipboardList
                          aria-hidden="true"
                          className="size-3.5 text-[#F97316]"
                        />
                      )}
                      Use for Assessment
                    </button>
                    <button
                      className={`${dangerButtonClass} ml-auto`}
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(job);
                      }}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                      Delete Permanently
                    </button>
                  </div>
                </article>
              );
            })}
          </section>

          {totalPages > 1 && (
            <nav
              aria-label="Archived jobs pagination"
              className={`${panelClass} flex flex-wrap items-center justify-between gap-3 py-3`}
            >
              <span className="text-xs text-slate-600 dark:text-zinc-400">
                Page{" "}
                <strong className="font-mono text-[#090D16] dark:text-white">
                  {currentPage}
                </strong>{" "}
                of{" "}
                <strong className="font-mono text-[#090D16] dark:text-white">
                  {totalPages}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  className={quietButtonClass}
                  disabled={currentPage <= 1 || isLoading}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  type="button"
                >
                  <ChevronLeft aria-hidden="true" className="size-3.5" />
                  Previous
                </button>
                <button
                  className={quietButtonClass}
                  disabled={currentPage >= totalPages || isLoading}
                  onClick={() =>
                    setPage((prev) => Math.min(totalPages, prev + 1))
                  }
                  type="button"
                >
                  Next
                  <ChevronRight aria-hidden="true" className="size-3.5" />
                </button>
              </div>
            </nav>
          )}
        </>
      ) : null}

      {detailJob && (
        <ArchivedJobDetailModal
          isCloningAssessment={cloningAssessmentJobId === detailJob.id}
          job={detailJob}
          onClose={() => setDetailJob(null)}
          onUseForAssessment={() => void handleUseForAssessment(detailJob)}
          onUseForJobWizard={() => handleUseForJobWizard(detailJob)}
        />
      )}

      {deleteTarget && (
        <PermanentDeleteConfirmModal
          error={deleteError}
          isDeleting={isDeleting}
          job={deleteTarget}
          onCancel={() => {
            if (isDeleting) return;
            setDeleteTarget(null);
            setDeleteError(null);
          }}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
}

function ArchivedJobDetailModal({
  job,
  isCloningAssessment,
  onClose,
  onUseForJobWizard,
  onUseForAssessment,
}: {
  job: JobItem;
  isCloningAssessment: boolean;
  onClose: () => void;
  onUseForJobWizard: () => void;
  onUseForAssessment: () => void;
}) {
  const titleId = useId();
  const metadataParts = getJobMetadataParts(job);
  const questionCount = getAssessmentQuestionCount(job);
  const appCount = job._count?.applications ?? 0;
  const requirements = job.requirements ?? [];

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-4"
      onClick={onClose}
      role="dialog"
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-[#090D16] shadow-2xl dark:border-white/[0.1] dark:bg-[#121417] dark:text-[#F5F5F5]"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-white/[0.08] sm:px-5">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              ARCHIVED JOB · KEPT IN ARCHIVE
            </p>
            <h2
              className="mt-0.5 break-words text-lg font-bold text-[#090D16] dark:text-white"
              id={titleId}
            >
              {job.title}
            </h2>
          </div>
          <button
            aria-label="Close archived job details"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#090D16] hover:bg-slate-100 dark:border-white/[0.1] dark:bg-[#0B0C0E] dark:text-white dark:hover:bg-[#1C1E24]"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 text-xs sm:px-5 sm:py-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200">
              <Archive aria-hidden="true" className="size-3" />
              ARCHIVED
            </span>
            <span className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono dark:border-white/[0.08] dark:bg-[#0B0C0E]">
              Last updated {formatDate(job.updatedAt)}
            </span>
            <span className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono dark:border-white/[0.08] dark:bg-[#0B0C0E]">
              {appCount} {appCount === 1 ? "application" : "applications"}
            </span>
            {job.closesAt?.trim() && (
              <span className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono dark:border-white/[0.08] dark:bg-[#0B0C0E]">
                Deadline {formatDate(job.closesAt)}
              </span>
            )}
          </div>

          {metadataParts.length > 0 && (
            <p className="text-slate-700 dark:text-zinc-300">
              {metadataParts.join(" · ")}
            </p>
          )}

          <div className={`${subSurfaceClass} space-y-1.5 p-3.5`}>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              Description
            </h3>
            <p className="whitespace-pre-wrap leading-relaxed text-[#090D16] dark:text-zinc-200">
              {job.description}
            </p>
          </div>

          {job.responsibilities && job.responsibilities.length > 0 && (
            <div className={`${subSurfaceClass} space-y-1.5 p-3.5`}>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                Responsibilities
              </h3>
              <ul className="list-disc space-y-1 pl-4 text-[#090D16] dark:text-zinc-200">
                {job.responsibilities.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {job.eligibilityNotes && (
            <div className={`${subSurfaceClass} space-y-1.5 p-3.5`}>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                Eligibility Notes
              </h3>
              <p className="leading-relaxed text-[#090D16] dark:text-zinc-200">
                {job.eligibilityNotes}
              </p>
            </div>
          )}

          <div className={`${subSurfaceClass} space-y-2 p-3.5`}>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              Skill Requirements ({requirements.length})
            </h3>
            {requirements.length === 0 ? (
              <p className="text-amber-800 dark:text-amber-300">
                No skill requirements configured for this archived role.
              </p>
            ) : (
              <div className="space-y-1.5">
                {requirements.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-[#121417]"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="break-words font-semibold text-[#090D16] dark:text-white">
                        {req.skill.name}
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-white/10 dark:text-zinc-300">
                        {req.isPreferred ? "Preferred" : "Required"}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                      Weight: {req.weight}% · Min: {req.minThreshold}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={`${subSurfaceClass} space-y-1.5 p-3.5`}>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              Assessment Configuration
            </h3>
            {job.assessment ? (
              <div className="space-y-1">
                <p className="font-semibold text-[#090D16] dark:text-white">
                  {job.assessment.title}
                </p>
                {job.assessment.description && (
                  <p className="text-slate-600 dark:text-zinc-400">
                    {job.assessment.description}
                  </p>
                )}
                <p className="font-mono text-[11px] text-slate-700 dark:text-zinc-300">
                  Duration:{" "}
                  {formatAssessmentDuration(job.assessment.overallDurationSecs)}
                  {questionCount !== null
                    ? ` · ${questionCount} ${questionCount === 1 ? "question" : "questions"}`
                    : ""}
                </p>
              </div>
            ) : (
              <p className="text-slate-500 dark:text-zinc-400">
                No assessment template was linked to this role.
              </p>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 dark:border-white/[0.08] sm:px-5">
          <button
            className={quietButtonClass}
            onClick={onClose}
            type="button"
          >
            Keep Archived
          </button>
          <button
            className={quietButtonClass}
            disabled={isCloningAssessment}
            onClick={onUseForAssessment}
            type="button"
          >
            {isCloningAssessment ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-3.5 animate-spin text-[#F97316]"
              />
            ) : (
              <ClipboardList
                aria-hidden="true"
                className="size-3.5 text-[#F97316]"
              />
            )}
            Use for Assessment
          </button>
          <button
            className={primaryButtonClass}
            onClick={onUseForJobWizard}
            type="button"
          >
            Use as Job Template
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </button>
        </footer>
      </div>
    </div>
  );
}

function PermanentDeleteConfirmModal({
  job,
  error,
  isDeleting,
  onCancel,
  onConfirm,
}: {
  job: JobItem;
  error: string | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const hasApplications = (job._count?.applications ?? 0) > 0;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDeleting) onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDeleting, onCancel]);

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-4"
      onClick={onCancel}
      role="dialog"
    >
      <div
        className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-[#090D16] shadow-2xl dark:border-white/[0.1] dark:bg-[#121417] dark:text-[#F5F5F5]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-red-300 bg-red-50 text-red-700 dark:border-red-500/35 dark:bg-red-950/40 dark:text-red-300">
            <AlertTriangle aria-hidden="true" className="size-5" />
          </div>
          <div className="min-w-0">
            <h2
              className="text-base font-bold text-[#090D16] dark:text-white"
              id={titleId}
            >
              Delete archived job permanently?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              This action is <strong>irreversible</strong>. Deleting{" "}
              <strong className="break-words text-[#090D16] dark:text-white">
                &ldquo;{job.title}&rdquo;
              </strong>{" "}
              permanently removes the job record and its skill requirements from
              the database.
            </p>
          </div>
        </div>

        {hasApplications && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200">
            This job has <strong>{job._count.applications}</strong> linked{" "}
            {job._count.applications === 1 ? "application" : "applications"}.
            Permanent deletion is blocked by policy to preserve applicant and
            assessment records.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800 dark:border-red-500/35 dark:bg-red-950/35 dark:text-red-200"
          >
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            className={quietButtonClass}
            disabled={isDeleting}
            onClick={onCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isDeleting}
            onClick={onConfirm}
            type="button"
          >
            {isDeleting ? (
              <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
            ) : (
              <Trash2 aria-hidden="true" className="size-3.5" />
            )}
            {isDeleting ? "Deleting..." : "Delete Permanently"}
          </button>
        </div>
      </div>
    </div>
  );
}
