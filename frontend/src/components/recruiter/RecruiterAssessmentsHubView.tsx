"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  FileWarning,
  Flag,
  LoaderCircle,
  Mic,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useState } from "react";
import {
  useAssessmentTemplates,
  usePublishTemplateScores,
  useRecruiterJobs,
  useTemplateAttempts,
  useUpdateJobAssessment,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import type {
  AssessmentTemplateSummary,
  AttemptStatus,
  IntegrityReviewVerdict,
  RecruiterAttemptSummary,
} from "@/types";
import AssessmentTemplateForm from "./AssessmentTemplateForm";
import {
  consumeAssessmentTemplateDraft,
  type AssessmentTemplateInitialDraft,
} from "./jobArchiveTemplate";
import {
  formatAssessmentDuration,
  formatAssessmentWindow,
} from "./jobWizardDraft";
import { CandidateIntegrityBadge } from "./CandidateIntegrityComponents";

type AttemptFilter = "ALL" | "PENDING_REVIEW" | "FLAGGED" | "REVIEWED";

const panelClass =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417] sm:p-5";
const subSurfaceClass =
  "rounded-lg border border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#161619]";
const quietButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#090D16] transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-200 dark:hover:bg-[#1E2127]";
const primaryCtaClass =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#F97316] px-3.5 py-1.5 text-xs font-semibold text-[#090D16] transition-colors hover:bg-[#E85D04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]";
const inputClass =
  "min-h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-[#090D16] placeholder:text-slate-500 focus-visible:border-[#F97316] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/30 dark:border-white/[0.1] dark:bg-[#0B0C0E] dark:text-white dark:placeholder:text-zinc-500";

const ATTEMPT_STATUS_BADGES: Record<AttemptStatus, string> = {
  STARTED:
    "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-300",
  COMPLETED:
    "border-amber-300/70 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
  REVIEWED:
    "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300",
};

const VERDICT_BADGES: Record<
  IntegrityReviewVerdict,
  { label: string; className: string }
> = {
  PENDING: {
    label: "Pending Review",
    className:
      "border-amber-300/70 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
  },
  NO_VIOLATION: {
    label: "No Violation",
    className:
      "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300",
  },
  CONFIRMED_VIOLATION: {
    label: "Confirmed Violation",
    className:
      "border-red-300 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300",
  },
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function getQuestionCount(template: AssessmentTemplateSummary): number {
  return template.questionCount ?? template._count?.questions ?? 0;
}

export default function RecruiterAssessmentsHubView() {
  const searchParams = useSearchParams();
  const selectedTemplateId = searchParams.get("templateId")?.trim() || null;

  if (selectedTemplateId) {
    return (
      <TemplateAttemptsView
        key={selectedTemplateId}
        templateId={selectedTemplateId}
      />
    );
  }

  return <AssessmentsOverview />;
}

function AssessmentsOverview() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const fromArchive = searchParams.get("fromArchive") === "1";
  const {
    data: templatesRes,
    isLoading,
    isError,
    refetch,
  } = useAssessmentTemplates(Boolean(user));
  const [search, setSearch] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [prefilledArchiveDraft, setPrefilledArchiveDraft] =
    useState<AssessmentTemplateInitialDraft | null>(null);

  useEffect(() => {
    if (!fromArchive) return undefined;
    const raf = window.requestAnimationFrame(() => {
      const draft = consumeAssessmentTemplateDraft();
      if (draft) {
        setPrefilledArchiveDraft(draft);
        setIsCreateModalOpen(true);
      } else {
        setIsCreateModalOpen(true);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [fromArchive]);

  const closeCreateModal = () => {
    setIsCreateModalOpen(false);
    setPrefilledArchiveDraft(null);
    if (fromArchive || searchParams.get("create") === "1") {
      router.replace("/recruiter/assessments");
    }
  };

  const templates = useMemo(() => templatesRes?.data ?? [], [templatesRes?.data]);
  const normalizedSearch = search.trim().toLowerCase();

  const filteredTemplates = useMemo(() => {
    if (!normalizedSearch) return templates;
    return templates.filter((template) => {
      const jobTitles = (template.jobs ?? []).map((job) => job.title).join(" ");
      return [template.title, template.description, jobTitles]
        .join(" ")
        .toLowerCase()
        .includes(normalizedSearch);
    });
  }, [normalizedSearch, templates]);

  const totals = useMemo(() => {
    return templates.reduce(
      (acc, template) => {
        acc.attempts += template.attemptCount ?? 0;
        acc.pendingReviews += template.pendingReviewCount ?? 0;
        acc.flags += template.flagCount ?? 0;
        return acc;
      },
      { attempts: 0, pendingReviews: 0, flags: 0 },
    );
  }, [templates]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header className="border-b border-slate-200 pb-4 dark:border-white/[0.08]">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              <span>RECRUITER</span>
              <span aria-hidden="true">/</span>
              <span>Assessment Reviews</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
              Assessment Reviews
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Inspect scheduled company assessments, review candidate proctoring
              evidence, and publish verified scores.
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center xl:justify-end">
            <label className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
              <Search
                aria-hidden="true"
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400"
              />
              <span className="sr-only">Filter assessments</span>
              <input
                className={`${inputClass} min-h-9 pl-9 pr-3`}
                onChange={(e) => setSearch(e.currentTarget.value)}
                placeholder="Search assessments or jobs..."
                type="search"
                value={search}
              />
            </label>
            <button
              className={quietButtonClass}
              onClick={() => void refetch()}
              type="button"
            >
              <RefreshCw aria-hidden="true" className="size-3.5" />
              Refresh
            </button>
            <button
              className={primaryCtaClass}
              onClick={() => setIsCreateModalOpen(true)}
              type="button"
            >
              <Plus aria-hidden="true" className="size-4" />
              New Assessment
            </button>
          </div>
        </div>
      </header>

      <section
        aria-label="Assessment review summary metrics"
        className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        data-tour="recruiter-assessments-review"
      >
        <MetricCard
          badge="Templates"
          detail="Created by your company"
          Icon={ClipboardList}
          label="Total Assessments"
          tone="brand"
          value={String(templates.length)}
        />
        <MetricCard
          badge="Submissions"
          detail="Across all assessments"
          Icon={Users}
          label="Total Attempts"
          tone="neutral"
          value={String(totals.attempts)}
        />
        <MetricCard
          badge={totals.pendingReviews > 0 ? "Action Needed" : "Clear"}
          detail="Completed awaiting verdict"
          Icon={AlertTriangle}
          label="Pending Reviews"
          tone={totals.pendingReviews > 0 ? "warning" : "success"}
          value={String(totals.pendingReviews)}
        />
        <MetricCard
          badge={totals.flags > 0 ? "Review Evidence" : "Clean"}
          detail="Auto & manual integrity alerts"
          Icon={Flag}
          label="Total Flags"
          tone={totals.flags > 0 ? "danger" : "neutral"}
          value={String(totals.flags)}
        />
      </section>

      {isError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>
            Could not load company assessments. Verify your recruiter profile is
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
        <div className={`${panelClass} flex min-h-[260px] items-center justify-center`}>
          <div className="flex flex-col items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
            <LoaderCircle className="size-6 animate-spin text-[#F97316]" />
            <span>Loading company assessments...</span>
          </div>
        </div>
      ) : !isError && templates.length === 0 ? (
        <section className={`${panelClass} py-12 text-center`}>
          <div className="mx-auto flex max-w-md flex-col items-center">
            <div className="mb-3 flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-[#F8FAFC] text-[#F97316] dark:border-white/[0.08] dark:bg-[#161619]">
              <ShieldCheck aria-hidden="true" className="size-5" />
            </div>
            <h2 className="text-base font-semibold text-[#090D16] dark:text-white">
              No assessments created yet
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              Create a job posting and configure a scheduled assessment template
              to begin reviewing candidate attempts and proctoring snapshots.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button
                className={primaryCtaClass}
                onClick={() => setIsCreateModalOpen(true)}
                type="button"
              >
                <Plus aria-hidden="true" className="size-4" />
                New Assessment
              </button>
              <Link
                className={quietButtonClass}
                data-tour="recruiter-assessments-empty-cta"
                href="/recruiter/jobs/new"
              >
                <BriefcaseBusiness aria-hidden="true" className="size-3.5" />
                Create Job &amp; Assessment
              </Link>
            </div>
          </div>
        </section>
      ) : !isError && filteredTemplates.length === 0 ? (
        <section className={`${panelClass} py-10 text-center`}>
          <p className="text-sm font-medium text-[#090D16] dark:text-white">
            No assessments match &ldquo;{search.trim()}&rdquo;
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
            Try searching by assessment title, description, or attached job role.
          </p>
          <button
            className={`${quietButtonClass} mt-4`}
            onClick={() => setSearch("")}
            type="button"
          >
            Clear Search
          </button>
        </section>
      ) : !isError ? (
        <section
          aria-label="Created assessments"
          className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2"
        >
          {filteredTemplates.map((template, index) => (
            <AssessmentTemplateCard
              isFirst={index === 0}
              key={template.id}
              template={template}
            />
          ))}
        </section>
      ) : null}

      <CreateStandaloneAssessmentModal
        initialDraft={prefilledArchiveDraft}
        isOpen={isCreateModalOpen}
        onClose={closeCreateModal}
      />
    </div>
  );
}

function CreateStandaloneAssessmentModal({
  initialDraft,
  isOpen,
  onClose,
}: {
  initialDraft?: AssessmentTemplateInitialDraft | null;
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen) return null;

  return (
    <CreateStandaloneAssessmentModalContent
      initialDraft={initialDraft}
      onClose={onClose}
    />
  );
}

function CreateStandaloneAssessmentModalContent({
  initialDraft,
  onClose,
}: {
  initialDraft?: AssessmentTemplateInitialDraft | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const selectId = useId();
  const [selectedJobId, setSelectedJobId] = useState("");

  const { data: jobsRes, isLoading: isJobsLoading } = useRecruiterJobs(
    { limit: 50 },
    Boolean(user),
  );
  const { mutate: updateJobAssessment, isPending: isAttaching } =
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

  const eligibleJobs = useMemo(
    () =>
      (jobsRes?.data ?? []).filter(
        (job) =>
          (job.status === "ACTIVE" || job.status === "DRAFT") &&
          (job.assessmentAttemptCount ?? 0) === 0,
      ),
    [jobsRes?.data],
  );

  const selectedJob = eligibleJobs.find((j) => j.id === selectedJobId) ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="standalone-assessment-modal-title"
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
              ASSESSMENT HUB · NEW TEMPLATE
            </p>
            <h2
              id="standalone-assessment-modal-title"
              className="mt-0.5 flex flex-wrap items-center gap-2 text-lg font-bold text-[#090D16] dark:text-white"
            >
              <ClipboardList
                aria-hidden="true"
                className="size-4 shrink-0 text-[#F97316]"
              />
              <span>Create New Scheduled Assessment</span>
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close new assessment modal"
            onClick={onClose}
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-[#090D16] transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-white dark:hover:bg-[#1C1E24]"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
          {initialDraft && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/30 dark:text-amber-100"
            >
              <p className="font-semibold">
                Pre-filled from archived role:{" "}
                <span className="font-bold">{initialDraft.sourceJobTitle}</span>
              </p>
              <p className="mt-1 leading-relaxed text-amber-900 dark:text-amber-200/90">
                {initialDraft.clonedFromTemplateTitle
                  ? `Cloned questions from "${initialDraft.clonedFromTemplateTitle}". `
                  : "Pre-seeded with the archived role's skill context. "}
                Saving creates a brand-new assessment template — the archived
                job and any original template remain untouched. Choose a fresh
                start date and time below.
              </p>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/[0.08] dark:bg-[#0B0C0E]">
            <label
              htmlFor={selectId}
              className="mb-1.5 block text-xs font-semibold text-[#090D16] dark:text-white"
            >
              Immediately attach to a job (optional)
            </label>
            <select
              id={selectId}
              disabled={isJobsLoading || isAttaching}
              className={inputClass}
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
            >
              <option value="">
                {isJobsLoading
                  ? "Loading eligible jobs..."
                  : "Do not attach yet (save as reusable template)"}
              </option>
              {eligibleJobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title} ({job.status})
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-zinc-400">
              Only ACTIVE or DRAFT jobs with no started assessment attempts are
              listed here.
            </p>
          </div>

          <AssessmentTemplateForm
            key={
              initialDraft
                ? `${initialDraft.sourceJobTitle}-${initialDraft.clonedFromTemplateTitle ?? "skills"}`
                : "blank"
            }
            submitLabel={
              selectedJobId
                ? "Create & Attach Assessment"
                : "Create Assessment"
            }
            initialDraft={initialDraft ?? undefined}
            jobContext={
              selectedJob
                ? {
                    id: selectedJob.id,
                    title: selectedJob.title,
                    skills: selectedJob.requirements.map((r) => r.skill.name),
                  }
                : initialDraft?.jobContext
            }
            isSubmittingExternal={isAttaching}
            onCancel={onClose}
            onCreated={(created) => {
              if (selectedJobId) {
                updateJobAssessment(
                  {
                    jobId: selectedJobId,
                    payload: { assessmentId: created.id },
                  },
                  {
                    onSuccess: () => onClose(),
                  },
                );
                return;
              }
              onClose();
            }}
          />
        </div>
      </div>
    </div>
  );
}

function AssessmentTemplateCard({
  template,
  isFirst = false,
}: {
  template: AssessmentTemplateSummary;
  isFirst?: boolean;
}) {
  const windowLabel = formatAssessmentWindow(template.startsAt, template.endsAt);
  const questionCount = getQuestionCount(template);
  const jobs = template.jobs ?? [];
  const attemptCount = template.attemptCount ?? 0;
  const snapshotCount = template.snapshotCount ?? 0;
  const flagCount = template.flagCount ?? 0;
  const pendingReviewCount = template.pendingReviewCount ?? 0;
  const completedAttemptCount = template.completedAttemptCount ?? 0;
  const publishedScoreCount = template.publishedScoreCount ?? 0;
  const allCompletedPublished =
    completedAttemptCount > 0 && publishedScoreCount >= completedAttemptCount;

  return (
    <article className={`${panelClass} flex flex-col justify-between gap-4`}>
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-[#090D16] dark:text-white">
              {template.title}
            </h2>
            {template.description ? (
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                {template.description}
              </p>
            ) : (
              <p className="mt-1 text-xs italic text-slate-500 dark:text-zinc-500">
                No assessment description provided.
              </p>
            )}
          </div>

          {windowLabel ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 font-mono text-[11px] font-medium text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
              <CalendarClock aria-hidden="true" className="size-3.5 text-[#F97316]" />
              <span>{windowLabel}</span>
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-300/70 bg-amber-50 px-2.5 py-1 font-mono text-[11px] font-medium text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
              <CalendarClock aria-hidden="true" className="size-3.5" />
              <span>Unscheduled</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
            <Clock aria-hidden="true" className="size-3 text-[#F97316]" />
            {formatAssessmentDuration(template.overallDurationSecs)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
            <ClipboardList aria-hidden="true" className="size-3 text-slate-500 dark:text-zinc-400" />
            {questionCount} {questionCount === 1 ? "question" : "questions"}
          </span>
          {typeof template.maxPossibleScore === "number" &&
            template.maxPossibleScore > 0 && (
              <span className="inline-flex items-center rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
                Max {template.maxPossibleScore} pts
              </span>
            )}
          {completedAttemptCount > 0 && (
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                allCompletedPublished
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300"
                  : "border-amber-300/70 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200"
              }`}
            >
              {allCompletedPublished ? (
                <>
                  <Eye aria-hidden="true" className="size-3" />
                  All Published
                </>
              ) : (
                <>
                  <EyeOff aria-hidden="true" className="size-3" />
                  Published {publishedScoreCount} / {completedAttemptCount}
                </>
              )}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {jobs.length > 0 ? (
            jobs.map((job) => (
              <span
                key={job.id}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-[#090D16] dark:border-white/[0.08] dark:bg-[#0B0C0E] dark:text-zinc-200"
              >
                <BriefcaseBusiness
                  aria-hidden="true"
                  className="size-3 text-slate-500 dark:text-zinc-400"
                />
                <span className="max-w-[200px] truncate">{job.title}</span>
                <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                  {job.status}
                </span>
              </span>
            ))
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-[11px] text-slate-500 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-400">
              No attached jobs
            </span>
          )}
        </div>
      </div>

      <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-white/[0.08]">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatPill label="Attempts" tone="neutral" value={attemptCount} />
          <StatPill label="Snapshots" tone="neutral" value={snapshotCount} />
          <StatPill
            label="Flags"
            tone={flagCount > 0 ? "danger" : "neutral"}
            value={flagCount}
          />
          <StatPill
            label="Pending Review"
            tone={pendingReviewCount > 0 ? "warning" : "neutral"}
            value={pendingReviewCount}
          />
        </div>

        <div className="flex items-center justify-end">
          <Link
            className={`${primaryCtaClass} w-full sm:w-auto`}
            data-tour={isFirst ? "recruiter-assessment-open-btn" : undefined}
            href={`/recruiter/assessments?templateId=${encodeURIComponent(template.id)}`}
          >
            <span>Open Candidate Attempts</span>
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    </article>
  );
}

function TemplateAttemptsView({ templateId }: { templateId: string }) {
  const { user } = useAuth();
  const {
    data: response,
    isLoading,
    isError,
    refetch,
  } = useTemplateAttempts(templateId, Boolean(user));
  const publishTemplateMutation = usePublishTemplateScores();
  const [activeFilter, setActiveFilter] = useState<AttemptFilter>("ALL");
  const [search, setSearch] = useState("");
  const [nowMs] = useState(() => Date.now());
  const [confirmPublishAction, setConfirmPublishAction] = useState<
    "publish" | "unpublish" | null
  >(null);

  const template = response?.data?.template;
  const attempts = useMemo(
    () => response?.data?.attempts ?? [],
    [response?.data?.attempts],
  );

  const completedAttempts = useMemo(
    () =>
      attempts.filter(
        (a) => a.status === "COMPLETED" || a.status === "REVIEWED",
      ),
    [attempts],
  );
  const publishedCount = useMemo(
    () => completedAttempts.filter((a) => a.isScorePublished).length,
    [completedAttempts],
  );
  const allCompletedPublished =
    completedAttempts.length > 0 && publishedCount === completedAttempts.length;
  const endsAtMs = template?.endsAt ? new Date(template.endsAt).getTime() : null;
  const isWindowStillOpen = Boolean(
    endsAtMs !== null && Number.isFinite(endsAtMs) && nowMs < endsAtMs,
  );
  const publishDisabledReason = isWindowStillOpen
    ? "Marks can be published after the assessment window ends"
    : completedAttempts.length === 0
      ? "No completed attempts available to publish"
      : undefined;

  const filterCounts = useMemo(() => {
    return {
      ALL: attempts.length,
      PENDING_REVIEW: attempts.filter(
        (a) => a.status !== "STARTED" && a.reviewVerdict === "PENDING",
      ).length,
      FLAGGED: attempts.filter((a) => a.counts.integrityFlags > 0).length,
      REVIEWED: attempts.filter(
        (a) => a.status === "REVIEWED" || a.reviewVerdict !== "PENDING",
      ).length,
    };
  }, [attempts]);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredAttempts = useMemo(() => {
    return attempts.filter((attempt) => {
      const matchesFilter =
        activeFilter === "ALL" ||
        (activeFilter === "PENDING_REVIEW" &&
          attempt.status !== "STARTED" &&
          attempt.reviewVerdict === "PENDING") ||
        (activeFilter === "FLAGGED" && attempt.counts.integrityFlags > 0) ||
        (activeFilter === "REVIEWED" &&
          (attempt.status === "REVIEWED" ||
            attempt.reviewVerdict !== "PENDING"));

      if (!matchesFilter) return false;
      if (!normalizedSearch) return true;

      return [
        attempt.candidate.name,
        attempt.candidate.email,
        attempt.candidate.headline,
        attempt.job.title,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedSearch);
    });
  }, [activeFilter, attempts, normalizedSearch]);

  const windowLabel = template
    ? formatAssessmentWindow(template.startsAt, template.endsAt)
    : null;

  const FILTER_CHIPS: Array<{ label: string; value: AttemptFilter }> = [
    { label: "All", value: "ALL" },
    { label: "Pending Review", value: "PENDING_REVIEW" },
    { label: "Flagged", value: "FLAGGED" },
    { label: "Reviewed", value: "REVIEWED" },
  ];

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link className={quietButtonClass} href="/recruiter/assessments">
          <ArrowLeft aria-hidden="true" className="size-3.5" />
          <span>← Back to All Assessments</span>
        </Link>

        <button
          className={quietButtonClass}
          onClick={() => void refetch()}
          type="button"
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          Refresh Attempts
        </button>
      </div>

      {isError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>
            Could not load candidate attempts for this assessment. It may have
            been removed or belong to another company.
          </span>
          <div className="flex items-center gap-2">
            <button
              className={quietButtonClass}
              onClick={() => void refetch()}
              type="button"
            >
              Retry
            </button>
            <Link className={quietButtonClass} href="/recruiter/assessments">
              All Assessments
            </Link>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className={`${panelClass} flex min-h-[280px] items-center justify-center`}>
          <div className="flex flex-col items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
            <LoaderCircle className="size-6 animate-spin text-[#F97316]" />
            <span>Loading candidate attempts...</span>
          </div>
        </div>
      ) : template ? (
        <>
          <section className={`${panelClass} space-y-4`}>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
                  <span>RECRUITER</span>
                  <span aria-hidden="true">/</span>
                  <span>Assessment Reviews</span>
                  <span aria-hidden="true">/</span>
                  <span>Candidate Attempts</span>
                </div>
                <h1 className="text-xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
                  {template.title}
                </h1>
                {template.description && (
                  <p className="max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-zinc-400 sm:text-sm">
                    {template.description}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                {windowLabel ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
                    <CalendarClock aria-hidden="true" className="size-3.5 text-[#F97316]" />
                    <span>{windowLabel}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-300/70 bg-amber-50 px-2.5 py-1 font-mono text-xs font-medium text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
                    <CalendarClock aria-hidden="true" className="size-3.5" />
                    <span>Unscheduled</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 font-mono text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
                  <Clock aria-hidden="true" className="size-3.5 text-[#F97316]" />
                  {formatAssessmentDuration(template.overallDurationSecs)}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-orange-300/60 bg-orange-50 px-2.5 py-1 font-mono text-xs font-semibold text-[#B94F0B] dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-[#FB923C]">
                  <Users aria-hidden="true" className="size-3.5" />
                  {attempts.length} {attempts.length === 1 ? "Attempt" : "Attempts"}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-200 pt-3 dark:border-white/[0.08] lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Attached Jobs:
                </span>
                {template.jobs.length > 0 ? (
                  template.jobs.map((job) => (
                    <span
                      key={job.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-[#F8FAFC] px-2.5 py-0.5 text-xs font-medium text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-200"
                    >
                      <BriefcaseBusiness
                        aria-hidden="true"
                        className="size-3 text-slate-500 dark:text-zinc-400"
                      />
                      <span>{job.title}</span>
                      <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                        {job.status}
                      </span>
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-500 dark:text-zinc-400">
                    No jobs currently attached
                  </span>
                )}
              </div>

              <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center lg:justify-end">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold ${
                    allCompletedPublished
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300"
                      : "border-amber-300/70 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200"
                  }`}
                >
                  {allCompletedPublished ? (
                    <Eye aria-hidden="true" className="size-3.5" />
                  ) : (
                    <EyeOff aria-hidden="true" className="size-3.5" />
                  )}
                  <span>
                    {publishedCount} / {completedAttempts.length} Published
                  </span>
                </span>

                {allCompletedPublished ? (
                  <button
                    className={quietButtonClass}
                    disabled={publishTemplateMutation.isPending}
                    onClick={() => setConfirmPublishAction("unpublish")}
                    type="button"
                  >
                    {publishTemplateMutation.isPending ? (
                      <LoaderCircle
                        aria-hidden="true"
                        className="size-3.5 animate-spin"
                      />
                    ) : (
                      <EyeOff aria-hidden="true" className="size-3.5" />
                    )}
                    <span>Hide All Marks</span>
                  </button>
                ) : (
                  <button
                    className={`${primaryCtaClass} disabled:cursor-not-allowed disabled:opacity-50`}
                    disabled={
                      isWindowStillOpen ||
                      completedAttempts.length === 0 ||
                      publishTemplateMutation.isPending
                    }
                    onClick={() => setConfirmPublishAction("publish")}
                    title={publishDisabledReason}
                    type="button"
                  >
                    {publishTemplateMutation.isPending ? (
                      <LoaderCircle
                        aria-hidden="true"
                        className="size-3.5 animate-spin"
                      />
                    ) : (
                      <Eye aria-hidden="true" className="size-3.5" />
                    )}
                    <span>Publish All Marks</span>
                  </button>
                )}
              </div>
            </div>

            {!allCompletedPublished && isWindowStillOpen && (
              <p className="rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200">
                Marks can be published after the assessment window ends.
              </p>
            )}

            {confirmPublishAction !== null && (
              <div
                aria-labelledby="bulk-publish-confirm-title"
                className="flex flex-col gap-3 rounded-lg border border-orange-300/70 bg-orange-50 p-3.5 text-xs text-[#090D16] dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-zinc-100 sm:flex-row sm:items-center sm:justify-between"
                role="region"
              >
                <div className="min-w-0 space-y-0.5">
                  <p
                    className="font-semibold"
                    id="bulk-publish-confirm-title"
                  >
                    {confirmPublishAction === "publish"
                      ? `Publish marks for all ${completedAttempts.length} completed attempt${completedAttempts.length === 1 ? "" : "s"}?`
                      : `Hide marks for all ${publishedCount} published attempt${publishedCount === 1 ? "" : "s"}?`}
                  </p>
                  <p className="text-slate-700 dark:text-zinc-300">
                    {confirmPublishAction === "publish"
                      ? "Candidates with unpublished completed attempts will immediately see their marks and receive an in-app notification."
                      : "Candidates will no longer be able to view their assessment marks until you publish them again."}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    className={quietButtonClass}
                    disabled={publishTemplateMutation.isPending}
                    onClick={() => setConfirmPublishAction(null)}
                    type="button"
                  >
                    Cancel
                  </button>
                  <button
                    className={`${primaryCtaClass} disabled:cursor-not-allowed disabled:opacity-50`}
                    disabled={publishTemplateMutation.isPending}
                    onClick={() => {
                      publishTemplateMutation.mutate(
                        {
                          templateId,
                          payload: {
                            publish: confirmPublishAction === "publish",
                          },
                        },
                        {
                          onSettled: () => setConfirmPublishAction(null),
                        },
                      );
                    }}
                    type="button"
                  >
                    {publishTemplateMutation.isPending && (
                      <LoaderCircle
                        aria-hidden="true"
                        className="size-3.5 animate-spin"
                      />
                    )}
                    <span>Confirm</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className={`${panelClass} space-y-4`}>
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <div
                aria-label="Filter candidate attempts"
                className="flex min-w-0 gap-1.5 overflow-x-auto pb-1"
                role="tablist"
              >
                {FILTER_CHIPS.map(({ label, value }) => {
                  const isActive = activeFilter === value;
                  return (
                    <button
                      aria-selected={isActive}
                      className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors ${
                        isActive
                          ? "bg-[#F97316] font-semibold text-[#090D16]"
                          : "border border-slate-200 bg-[#F8FAFC] text-slate-700 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300 dark:hover:bg-[#1E2127]"
                      }`}
                      key={value}
                      onClick={() => setActiveFilter(value)}
                      role="tab"
                      type="button"
                    >
                      <span>{label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${
                          isActive
                            ? "bg-black/15 text-[#090D16]"
                            : "bg-slate-200/80 text-slate-700 dark:bg-white/[0.08] dark:text-zinc-300"
                        }`}
                      >
                        {filterCounts[value]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <label className="relative min-w-0 sm:w-72">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400"
                />
                <span className="sr-only">Filter candidate attempts</span>
                <input
                  className={`${inputClass} min-h-9 pl-9 pr-3`}
                  onChange={(e) => setSearch(e.currentTarget.value)}
                  placeholder="Filter candidate name, email, or job..."
                  type="search"
                  value={search}
                />
              </label>
            </div>

            {attempts.length === 0 ? (
              <div className={`${subSurfaceClass} px-4 py-12 text-center`}>
                <Users
                  aria-hidden="true"
                  className="mx-auto mb-2.5 size-6 text-slate-500 dark:text-zinc-400"
                />
                <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                  No candidate attempts yet
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                  Candidate submissions, webcam snapshots, and audio clips will
                  appear here once applicants start this assessment.
                </p>
              </div>
            ) : filteredAttempts.length === 0 ? (
              <div className={`${subSurfaceClass} px-4 py-10 text-center`}>
                <p className="text-sm font-medium text-[#090D16] dark:text-white">
                  No attempts match the current filter
                </p>
                <button
                  className={`${quietButtonClass} mt-3`}
                  onClick={() => {
                    setActiveFilter("ALL");
                    setSearch("");
                  }}
                  type="button"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="min-w-0 overflow-hidden rounded-lg border border-slate-200 dark:border-white/[0.08]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[960px] border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-400">
                        <th className="px-4 py-3">Candidate</th>
                        <th className="px-4 py-3">Job &amp; Timeline</th>
                        <th className="px-4 py-3">Score &amp; Visibility</th>
                        <th className="px-4 py-3">Status &amp; Verdict</th>
                        <th className="px-4 py-3">Proctoring Evidence</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs dark:divide-white/[0.08]">
                      {filteredAttempts.map((attempt) => (
                        <AttemptRow
                          key={attempt.attemptId}
                          attempt={attempt}
                          templateId={templateId}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function AttemptRow({
  attempt,
  templateId,
}: {
  attempt: RecruiterAttemptSummary;
  templateId: string;
}) {
  const verdict = VERDICT_BADGES[attempt.reviewVerdict];
  const hasFlags = attempt.counts.integrityFlags > 0;

  return (
    <tr className="transition-colors hover:bg-slate-50/80 dark:hover:bg-[#161619]/70">
      <td className="px-4 py-3.5 align-top">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="font-semibold text-[#090D16] dark:text-white">
            {attempt.candidate.name}
          </p>
          <CandidateIntegrityBadge
            context="other-exams"
            summary={attempt.priorIntegrity}
          />
        </div>
        <p className="mt-0.5 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
          {attempt.candidate.email}
        </p>
        {attempt.candidate.headline && (
          <p className="mt-1 line-clamp-1 max-w-[240px] text-[11px] text-slate-500 dark:text-zinc-500">
            {attempt.candidate.headline}
          </p>
        )}
      </td>

      <td className="px-4 py-3.5 align-top">
        <p className="font-medium text-[#090D16] dark:text-zinc-200">
          {attempt.job.title}
        </p>
        <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-zinc-400">
          Started: {formatDateTime(attempt.startedAt)}
        </p>
        <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-zinc-500">
          {attempt.completedAt
            ? `Ended: ${formatDateTime(attempt.completedAt)}`
            : "In progress"}
        </p>
      </td>

      <td className="px-4 py-3.5 align-top">
        <p className="font-mono text-sm font-bold text-[#090D16] dark:text-white">
          {attempt.totalScore} / {attempt.maxPossibleScore}
        </p>
        <span
          className={`mt-1.5 inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
            attempt.isScorePublished
              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300"
              : "border-slate-200 bg-[#F8FAFC] text-slate-600 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-400"
          }`}
        >
          {attempt.isScorePublished ? (
            <>
              <Eye aria-hidden="true" className="size-3" />
              Score Published
            </>
          ) : (
            <>
              <EyeOff aria-hidden="true" className="size-3" />
              Score Hidden
            </>
          )}
        </span>
      </td>

      <td className="px-4 py-3.5 align-top">
        <div className="flex flex-col items-start gap-1.5">
          <span
            className={`inline-flex rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${ATTEMPT_STATUS_BADGES[attempt.status]}`}
          >
            {attempt.status}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${verdict.className}`}
          >
            {attempt.reviewVerdict === "CONFIRMED_VIOLATION" ? (
              <ShieldAlert aria-hidden="true" className="size-3" />
            ) : attempt.reviewVerdict === "NO_VIOLATION" ? (
              <CheckCircle2 aria-hidden="true" className="size-3" />
            ) : (
              <FileWarning aria-hidden="true" className="size-3" />
            )}
            {verdict.label}
          </span>
        </div>
      </td>

      <td className="px-4 py-3.5 align-top">
        <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
          <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
            <Camera aria-hidden="true" className="size-3 text-slate-500 dark:text-zinc-400" />
            {attempt.counts.snapshots}
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300">
            <Mic aria-hidden="true" className="size-3 text-slate-500 dark:text-zinc-400" />
            {attempt.counts.audioSnapshots}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold ${
              hasFlags
                ? "border-red-300 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
                : "border-slate-200 bg-[#F8FAFC] text-slate-700 dark:border-white/[0.08] dark:bg-[#161619] dark:text-zinc-300"
            }`}
          >
            <Flag aria-hidden="true" className="size-3" />
            {attempt.counts.integrityFlags}
          </span>
        </div>
      </td>

      <td className="px-4 py-3.5 text-right align-top">
        <Link
          className={primaryCtaClass}
          href={`/recruiter/assessments/${encodeURIComponent(attempt.attemptId)}/review?templateId=${encodeURIComponent(templateId)}`}
        >
          <span>Inspect Snapshots &amp; Review</span>
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </Link>
      </td>
    </tr>
  );
}

function MetricCard({
  label,
  value,
  detail,
  badge,
  Icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  badge: string;
  Icon: LucideIcon;
  tone: "brand" | "neutral" | "warning" | "success" | "danger";
}) {
  const iconTone = {
    brand: "text-[#F97316]",
    neutral: "text-slate-500 dark:text-zinc-400",
    warning: "text-amber-600 dark:text-amber-400",
    success: "text-emerald-600 dark:text-emerald-400",
    danger: "text-red-600 dark:text-red-400",
  }[tone];

  return (
    <article className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-slate-600 dark:text-zinc-400">{label}</p>
          <p className="mt-1 font-mono text-xl font-bold text-[#090D16] dark:text-white">
            {value}
          </p>
        </div>
        <Icon aria-hidden="true" className={`size-5 shrink-0 ${iconTone}`} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200 pt-2 text-xs dark:border-white/[0.08]">
        <span className="truncate text-slate-600 dark:text-zinc-400">
          {detail}
        </span>
        <span className="shrink-0 rounded bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-slate-700 dark:bg-[#161619] dark:text-zinc-300">
          {badge}
        </span>
      </div>
    </article>
  );
}

function StatPill({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "neutral" | "warning" | "danger";
}) {
  const toneClass = {
    neutral:
      "border-slate-200 bg-[#F8FAFC] text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white",
    warning:
      "border-amber-300/70 bg-amber-50 text-amber-900 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
    danger:
      "border-red-300 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300",
  }[tone];

  return (
    <div className={`rounded-lg border px-2.5 py-2 ${toneClass}`}>
      <p className="text-[11px] opacity-80">{label}</p>
      <p className="mt-0.5 font-mono text-sm font-bold">{value}</p>
    </div>
  );
}
