"use client";

import {
  Archive,
  ArrowDownToLine,
  ArrowRight,
  BriefcaseBusiness,
  Calculator,
  CheckCircle2,
  Info,
  LoaderCircle,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  useDeleteOrArchiveJob,
  useMyCompany,
  usePaymentEntitlements,
  useRecruiterJobs,
  useUpdateJob,
} from "@/hooks";
import { getApiErrorMessage } from "@/hooks/hookUtils";
import {
  formatJobQuotaErrorMessage,
  getCompanyQuotaState,
  isJobQuotaExceededError,
} from "@/lib/jobQuota";
import JobQuotaAlert from "@/components/recruiter/JobQuotaAlert";
import { useAuth } from "@/providers/authProvider";
import { isClosingDateExpired } from "@/components/recruiter/jobWizardDraft";
import { downloadCsv } from "@/lib/csv";
import type { JobItem, JobStatus } from "@/types";

type StatusFilter = "ALL" | JobStatus;
type JobSort = "LATEST" | "OLDEST";

const STATUS_FILTERS: Array<{ label: string; value: StatusFilter }> = [
  { label: "All Jobs", value: "ALL" },
  { label: "Active", value: "ACTIVE" },
  { label: "Drafts", value: "DRAFT" },
  { label: "Closed", value: "CLOSED" },
  { label: "Archived", value: "ARCHIVED" },
];

const panelClass =
  "min-w-0 rounded-xl border border-border bg-card p-4 dark:border-[#25252A] dark:bg-[#151518] sm:p-5";
const quietButtonClass =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-secondary/60 px-3 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const inputClass =
  "min-h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const STATUS_STYLES: Record<JobStatus, string> = {
  ACTIVE:
    "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-300",
  DRAFT: "border-border bg-secondary text-muted-foreground",
  PENDING_VERIFICATION:
    "border-amber-300/60 bg-amber-50 text-amber-800 dark:border-[#44301B] dark:bg-[#2C2114] dark:text-amber-200",
  CLOSED: "border-border bg-secondary text-muted-foreground",
  ARCHIVED: "border-border bg-secondary text-muted-foreground",
};

export default function RecruiterJobsPage() {
  const { user } = useAuth();
  const { data: companyRes } = useMyCompany(Boolean(user));
  const { data: entitlementsRes } = usePaymentEntitlements(Boolean(user));
  const { data: jobsRes, isLoading, isError } = useRecruiterJobs(
    { limit: 100 },
    Boolean(user),
  );
  const { mutate: updateJob, isPending: isUpdating } = useUpdateJob();
  const { mutate: deleteOrArchiveJob, isPending: isDeleting } =
    useDeleteOrArchiveJob();

  const company = companyRes?.data ?? user?.recruiterProfile?.company;
  const quotaState = getCompanyQuotaState(entitlementsRes?.data);
  const canPublish = company?.verificationStatus === "VERIFIED";
  const allJobs = useMemo(() => jobsRes?.data ?? [], [jobsRes?.data]);

  const [publishError, setPublishError] = useState<{
    isQuota: boolean;
    message: string;
  } | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [levelFilter, setLevelFilter] = useState("ALL");
  const [sort, setSort] = useState<JobSort>("LATEST");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const activeJobsCount = allJobs.filter(
    (j) => j.status === "ACTIVE" && !isClosingDateExpired(j.closesAt),
  ).length;
  const totalApplicantsCount = allJobs.reduce(
    (sum, j) => sum + j._count.applications,
    0,
  );
  const configuredCount = allJobs.filter(
    (j) => j.requirements.length > 0,
  ).length;
  const normalizedSearch = search.trim().toLowerCase();

  const filteredJobs = useMemo(() => {
    return allJobs
      .filter((job) => {
        const matchesQuery =
          !normalizedSearch ||
          [
            job.title,
            job.id,
            job.experienceLevel ?? "",
            job.status,
            ...job.requirements.map((r) => r.skill.name),
          ]
            .join(" ")
            .toLowerCase()
            .includes(normalizedSearch);
        const matchesStatus =
          statusFilter === "ALL" || job.status === statusFilter;
        const matchesLevel =
          levelFilter === "ALL" || job.experienceLevel === levelFilter;
        return matchesQuery && matchesStatus && matchesLevel;
      })
      .sort((a, b) => {
        const diff =
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        return sort === "LATEST" ? diff : -diff;
      });
  }, [allJobs, levelFilter, normalizedSearch, sort, statusFilter]);

  const exportJobs = () =>
    downloadCsv("recruiter-job-postings.csv", [
      ["Job ID", "Title", "Level", "Skills", "Applicants", "Status"],
      ...filteredJobs.map((job) => [
        job.id,
        job.title,
        job.experienceLevel ?? "Unspecified",
        job.requirements
          .map((r) => `${r.skill.name}: ${r.weight}%`)
          .join("; "),
        String(job._count.applications),
        job.status,
      ]),
    ]);

  const countForStatus = (status: StatusFilter) =>
    status === "ALL"
      ? allJobs.length
      : allJobs.filter((j) => j.status === status).length;

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-5 overflow-x-clip">
      <header
        className="border-b border-slate-200 pb-4 dark:border-white/[0.08]"
        data-tour="recruiter-jobs-management"
      >
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              <span>RECRUITER</span>
              <span aria-hidden="true">/</span>
              <span>Job Postings</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
              Job Postings &amp; Skill Requirements
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Create, configure deterministic weights, publish, and manage
              company roles.
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
            <label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
              <Search
                aria-hidden="true"
                className="absolute left-2.5 top-1/2 size-[18px] -translate-y-1/2 text-slate-500 dark:text-zinc-400"
              />
              <span className="sr-only">Filter jobs</span>
              <input
                className={`${inputClass} min-h-9 pl-9 pr-3`}
                onChange={(e) => setSearch(e.currentTarget.value)}
                placeholder="Filter jobs, skills, or status..."
                type="search"
                value={search}
              />
            </label>
            <button
              className={quietButtonClass}
              onClick={exportJobs}
              type="button"
            >
              <ArrowDownToLine aria-hidden="true" className="size-4" />
              Export
            </button>
            <Link
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-[#D4621A] px-3.5 text-[13px] font-semibold text-[#18181B] transition-colors hover:bg-[#B94F0B] dark:hover:bg-[#E47735]"
              data-tour="recruiter-jobs-create-btn"
              href="/recruiter/jobs/new"
            >
              <Plus aria-hidden="true" className="size-[18px]" />
              <span>Create Job</span>
            </Link>
            <button
              aria-expanded={settingsOpen}
              aria-label="Job management settings"
              className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-zinc-400 dark:hover:bg-[#1F242D] dark:hover:text-white"
              onClick={() => setSettingsOpen((open) => !open)}
              type="button"
            >
              <Settings2 aria-hidden="true" className="size-[18px]" />
            </button>
          </div>
        </div>
        {settingsOpen && (
          <div className="mt-3 flex flex-col gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 text-xs text-slate-600 dark:border-white/[0.08] dark:bg-[#171A1F] dark:text-zinc-400 sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-start gap-2">
              <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              Publishing requires a verified company and at least one configured
              skill requirement.
            </span>
            <Link
              className="shrink-0 font-medium text-[#B94F0B] hover:underline dark:text-[#FB923C]"
              href="/recruiter/company"
            >
              Company verification
              <ArrowRight aria-hidden="true" className="ml-1 inline size-3.5" />
            </Link>
          </div>
        )}
      </header>

      <section
        aria-label="Job management metrics"
        className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Active Postings"
          value={`${activeJobsCount} Active`}
          detail={`${allJobs.length} total postings`}
          badge={canPublish ? "Verified" : "Draft Mode"}
          Icon={BriefcaseBusiness}
          tone="brand"
        />
        <MetricCard
          label="Total Applicants"
          value={String(totalApplicantsCount)}
          detail="Across all company roles"
          badge="Live Count"
          Icon={Users}
          tone="neutral"
        />
        <MetricCard
          label="Weights Configured"
          value={`${configuredCount} / ${allJobs.length}`}
          detail="Jobs with skill requirements"
          badge="Deterministic"
          Icon={Calculator}
          tone="success"
        />
        <MetricCard
          label="Company Accreditation"
          value={company?.verificationStatus ?? "UNLINKED"}
          detail={company?.name || "Create company profile"}
          badge={canPublish ? "Cleared" : "Restricted"}
          Icon={ShieldCheck}
          tone="warning"
        />
      </section>

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          Could not load company job postings. Make sure your recruiter account
          is linked to a company profile.
        </div>
      )}

      {publishError?.isQuota ? (
        <JobQuotaAlert
          variant="error"
          message={publishError.message}
          onDismiss={() => setPublishError(null)}
        />
      ) : publishError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-500/40 dark:bg-red-950/35 dark:text-red-100"
        >
          {publishError.message}
        </div>
      ) : quotaState.isExhausted && quotaState.summaryMessage ? (
        <JobQuotaAlert
          variant="warning"
          message={quotaState.summaryMessage}
        />
      ) : null}

      <section
        className={`${panelClass} space-y-4`}
        data-tour="recruiter-jobs-controls"
      >
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div
            aria-label="Filter jobs by status"
            className="flex min-w-0 gap-1 overflow-x-auto pb-1"
            role="tablist"
          >
            {STATUS_FILTERS.map(({ label, value }) => (
              <button
                aria-selected={statusFilter === value}
                className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors ${
                  statusFilter === value
                    ? "bg-[#F97316] text-[#18181B]"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
                key={value}
                onClick={() => setStatusFilter(value)}
                role="tab"
                type="button"
              >
                {label}
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-xs ${
                    statusFilter === value
                      ? "bg-black/10"
                      : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {countForStatus(value)}
                </span>
              </button>
            ))}
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:w-auto">
            <select
              aria-label="Filter by level"
              className={inputClass}
              onChange={(e) => setLevelFilter(e.target.value)}
              value={levelFilter}
            >
              <option value="ALL">All Levels</option>
              <option value="ENTRY">Entry</option>
              <option value="MID">Mid</option>
              <option value="SENIOR">Senior</option>
              <option value="STAFF">Staff</option>
            </select>
            <select
              aria-label="Sort jobs"
              className={inputClass}
              onChange={(e) => setSort(e.target.value as JobSort)}
              value={sort}
            >
              <option value="LATEST">Latest First</option>
              <option value="OLDEST">Oldest First</option>
            </select>
          </div>
        </div>

        <div className="min-w-0 overflow-hidden rounded-lg border border-border">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-secondary/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3">Job Title</th>
                  <th className="px-4 py-3">Skill Requirements</th>
                  <th className="px-4 py-3">Applicants</th>
                  <th className="px-4 py-3">Status &amp; Deadline</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center">
                      <LoaderCircle className="mx-auto size-5 animate-spin text-[#F97316]" />
                    </td>
                  </tr>
                ) : filteredJobs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-muted-foreground"
                    >
                      No job postings found. Create a job opening to get
                      started.
                    </td>
                  </tr>
                ) : (
                  filteredJobs.map((job: JobItem, index: number) => {
                    const isExpired =
                      job.status === "ACTIVE" &&
                      isClosingDateExpired(job.closesAt);
                    const showUnverifiedHint =
                      !canPublish &&
                      (job.status === "ACTIVE" ||
                        job.status === "DRAFT" ||
                        job.status === "PENDING_VERIFICATION");

                    return (
                    <tr key={job.id} className="hover:bg-secondary/30">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-foreground">
                          {job.title}
                        </p>
                        <p className="mt-0.5 text-muted-foreground">
                          {[
                            job.experienceLevel,
                            job.workArrangement,
                            job.location,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Metadata unset"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        {job.requirements.length === 0 ? (
                          <span className="text-amber-600 dark:text-amber-400">
                            No skills configured
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {job.requirements.slice(0, 3).map((req) => (
                              <span
                                key={req.id}
                                className="rounded border border-border bg-secondary/50 px-2 py-0.5 font-mono"
                              >
                                {req.skill.name} {req.weight}%
                              </span>
                            ))}
                            {job.requirements.length > 3 && (
                              <span className="text-muted-foreground">
                                +{job.requirements.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold">
                        <Link
                          href={`/recruiter/jobs/${job.id}/applicants`}
                          className="text-[#F97316] hover:underline"
                        >
                          {job._count.applications} applicants
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 font-medium ${
                              STATUS_STYLES[job.status]
                            }`}
                          >
                            {job.status}
                          </span>
                          {isExpired && (
                            <span className="inline-flex rounded border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                              EXPIRED
                            </span>
                          )}
                        </div>
                        {isExpired && (
                          <p className="mt-1 font-medium text-rose-700 dark:text-rose-300">
                            Hidden from candidates · Deadline passed
                          </p>
                        )}
                        {job.status === "DRAFT" && (
                          <p className="mt-1 font-medium text-amber-800 dark:text-amber-300">
                            Hidden from candidates · Draft
                          </p>
                        )}
                        {job.status === "PENDING_VERIFICATION" && (
                          <p className="mt-1 font-medium text-amber-800 dark:text-amber-300">
                            Hidden from candidates · Pending verification
                          </p>
                        )}
                        {showUnverifiedHint && (
                          <p className="mt-1 font-medium text-amber-800 dark:text-amber-300">
                            Hidden · Company unverified
                          </p>
                        )}
                        {job.closesAt && (
                          <p className="mt-1 text-muted-foreground">
                            Closes{" "}
                            {new Date(job.closesAt).toLocaleDateString()}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div
                          className="flex items-center justify-end gap-1.5"
                          data-tour={
                            index === 0 ? "recruiter-job-row-actions" : undefined
                          }
                        >
                          {job.status === "DRAFT" && (
                            <button
                              type="button"
                              disabled={isUpdating || !canPublish}
                              title={
                                canPublish
                                  ? "Publish job"
                                  : "Company verification required"
                              }
                              onClick={() => {
                                setPublishError(null);
                                updateJob(
                                  {
                                    jobId: job.id,
                                    payload: { status: "ACTIVE" },
                                  },
                                  {
                                    onError: (error: unknown) => {
                                      const isQuota =
                                        isJobQuotaExceededError(error);
                                      setPublishError({
                                        isQuota,
                                        message: isQuota
                                          ? formatJobQuotaErrorMessage(error)
                                          : getApiErrorMessage(
                                              error,
                                              "Could not publish job opening.",
                                            ),
                                      });
                                    },
                                  },
                                );
                              }}
                              className={quietButtonClass}
                            >
                              <CheckCircle2 className="size-3.5" />
                              Publish
                            </button>
                          )}
                          <Link
                            href={`/recruiter/jobs/${job.id}/edit`}
                            className={quietButtonClass}
                          >
                            <SlidersHorizontal className="size-3.5" />
                            Edit
                          </Link>
                          <Link
                            href={`/recruiter/jobs/${job.id}/pipeline`}
                            className={quietButtonClass}
                          >
                            Pipeline
                          </Link>
                          {job.status !== "ARCHIVED" && (
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => deleteOrArchiveJob(job.id)}
                              title={
                                job.status === "DRAFT" &&
                                job._count.applications === 0
                                  ? "Delete draft"
                                  : "Archive job"
                              }
                              className={quietButtonClass}
                            >
                              {job.status === "DRAFT" &&
                              job._count.applications === 0 ? (
                                <Trash2 className="size-3.5 text-red-500" />
                              ) : (
                                <Archive className="size-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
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
  tone: "brand" | "neutral" | "warning" | "success";
}) {
  const iconTone = {
    brand: "text-[#D4621A]",
    neutral: "text-muted-foreground",
    warning: "text-amber-600 dark:text-amber-400",
    success: "text-emerald-600 dark:text-emerald-400",
  }[tone];

  return (
    <article className="flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-4 dark:border-[#25252A] dark:bg-[#151518]">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-1 font-mono text-xl font-bold text-foreground">
            {value}
          </p>
        </div>
        <Icon aria-hidden="true" className={`size-5 shrink-0 ${iconTone}`} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
        <span className="truncate text-muted-foreground">{detail}</span>
        <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 font-mono text-muted-foreground">
          {badge}
        </span>
      </div>
    </article>
  );
}
