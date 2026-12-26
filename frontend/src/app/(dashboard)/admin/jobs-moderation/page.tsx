'use client';

import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  Ban,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  FileCheck2,
  FileSearch,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useAdminJobs, useModerateAdminJob } from "@/hooks";
import { downloadCsv } from "@/lib/csv";
import type {
  AdminJobModerationItem,
  JobComplianceFlag,
  JobModerationAction,
} from "@/types";

type ModerationTab = "all" | "flagged" | "unverified" | "archived";
type CheckFilter = "all" | JobComplianceFlag;

const checkOptions: { value: CheckFilter; label: string }[] = [
  { value: "all", label: "All Checks" },
  { value: "INVALID_WEIGHTS", label: "Weight Calibration Issues" },
  { value: "UNVERIFIED_COMPANY", label: "Unverified Company" },
  { value: "EXTERNAL_LINKS", label: "External Links Detected" },
];

const moderationTabs: { id: ModerationTab; label: string }[] = [
  { id: "all", label: "All Postings" },
  { id: "flagged", label: "Compliance Flags" },
  { id: "unverified", label: "Unverified Co." },
  { id: "archived", label: "Closed / Archived" },
];

const FLAG_LABELS: Record<JobComplianceFlag, string> = {
  UNVERIFIED_COMPANY: "Unverified company",
  INVALID_WEIGHTS: "Weights != 100%",
  EXTERNAL_LINKS: "External links",
};

const statusBadgeClass = (status: AdminJobModerationItem["status"]) => {
  switch (status) {
    case "ACTIVE":
      return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300";
    case "ARCHIVED":
    case "CLOSED":
      return "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300";
    case "PENDING_VERIFICATION":
      return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300";
    default:
      return "border-slate-300 bg-slate-100 text-slate-800 dark:border-white/15 dark:bg-white/[0.06] dark:text-zinc-300";
  }
};

const formatDateTime = (iso?: string | null) => {
  if (!iso) return "Not set";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Invalid date";
  return parsed.toLocaleString("en-BD", { timeZone: "Asia/Dhaka" });
};

export default function JobsModerationPage() {
  const [activeTab, setActiveTab] = useState<ModerationTab>("all");
  const [checkFilter, setCheckFilter] = useState<CheckFilter>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [auditJustification, setAuditJustification] = useState("");
  const [pendingAction, setPendingAction] = useState<JobModerationAction | null>(
    null,
  );
  const searchInputRef = useRef<HTMLInputElement>(null);

  const jobsQuery = useAdminJobs({ limit: 100 });
  const moderateMutation = useModerateAdminJob();

  const jobs = useMemo(
    () => jobsQuery.data?.data?.jobs ?? [],
    [jobsQuery.data?.data?.jobs],
  );
  const summary = jobsQuery.data?.data?.summary;

  const selectedJob = useMemo(
    () => jobs.find((job) => job.id === selectedJobId) ?? null,
    [jobs, selectedJobId],
  );

  const tabCounts = useMemo(
    () => ({
      all: jobs.length,
      flagged: jobs.filter((job) => job.compliance.flags.length > 0).length,
      unverified: jobs.filter((job) => !job.compliance.companyVerified).length,
      archived: jobs.filter(
        (job) => job.status === "CLOSED" || job.status === "ARCHIVED",
      ).length,
    }),
    [jobs],
  );

  const filteredJobs = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return jobs.filter((job) => {
      const matchesTab =
        activeTab === "all" ||
        (activeTab === "flagged" && job.compliance.flags.length > 0) ||
        (activeTab === "unverified" && !job.compliance.companyVerified) ||
        (activeTab === "archived" &&
          (job.status === "CLOSED" || job.status === "ARCHIVED"));
      const matchesCheck =
        checkFilter === "all" || job.compliance.flags.includes(checkFilter);
      const matchesSearch =
        query.length === 0 ||
        `${job.id} ${job.title} ${job.company.name} ${job.recruiter.name} ${job.recruiter.user.email} ${job.status}`
          .toLowerCase()
          .includes(query);

      return matchesTab && matchesCheck && matchesSearch;
    });
  }, [activeTab, checkFilter, jobs, searchTerm]);

  const downloadQueue = () => {
    const rows = [
      [
        "Job ID",
        "Job title",
        "Company",
        "Verification",
        "Posted by",
        "Email",
        "Compliance flags",
        "Weight sum",
        "Applications",
        "Status",
      ],
      ...filteredJobs.map((job) => [
        job.id,
        job.title,
        job.company.name,
        job.company.verificationStatus,
        job.recruiter.name,
        job.recruiter.user.email,
        job.compliance.flags.map((f) => FLAG_LABELS[f]).join("; ") || "None",
        String(job.compliance.weightSum),
        String(job._count.applications),
        job.status,
      ]),
    ];
    downloadCsv("talentgraph-moderation-queue.csv", rows);
  };

  const resetFilters = () => {
    setActiveTab("all");
    setCheckFilter("all");
    setSearchTerm("");
  };

  const handleModerate = (action: JobModerationAction) => {
    if (!selectedJob) return;
    const reason = auditJustification.trim();
    if (reason.length < 5) return;

    setPendingAction(action);
    moderateMutation.mutate(
      { jobId: selectedJob.id, payload: { action, reason } },
      {
        onSuccess: () => {
          setAuditJustification("");
        },
        onSettled: () => {
          setPendingAction(null);
        },
      },
    );
  };

  const metrics = [
    {
      label: "Total Open Postings",
      value: String(summary?.activeJobs ?? 0),
      detail: `${summary?.totalJobs ?? jobs.length} total job postings`,
      icon: BriefcaseBusiness,
      iconClass: "text-emerald-700 dark:text-emerald-400",
    },
    {
      label: "Flagged for Review",
      value: String(tabCounts.flagged),
      detail:
        tabCounts.flagged > 0
          ? "Automated compliance flags detected"
          : "No compliance flags on loaded postings",
      icon: AlertTriangle,
      iconClass: "text-amber-800 dark:text-[#E5933A]",
    },
    {
      label: "Unverified Company Drafts",
      value: String(summary?.unverifiedCompanyDrafts ?? 0),
      detail: "Drafts awaiting company verification",
      icon: Building2,
      iconClass: "text-zinc-600 dark:text-[#A1A1AA]",
    },
    {
      label: "Closed / Archived",
      value: String(summary?.archivedOrClosed ?? 0),
      detail: "Suspended, archived, or closed roles",
      icon: Activity,
      iconClass: "text-zinc-600 dark:text-[#A1A1AA]",
    },
  ];

  const canApproveSelected = Boolean(
    selectedJob &&
      selectedJob.compliance.companyVerified &&
      selectedJob._count.requirements > 0,
  );
  const reasonReady = auditJustification.trim().length >= 5;

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip text-[#090D16] dark:text-[#D4D4D8]">
      <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-white/[0.08] xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-[#71717A]">
            <span>Admin</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-[#D4621A]">Jobs Moderation</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
            Job Postings &amp; Content Moderation
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            aria-label="Refresh jobs queue"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] disabled:opacity-50 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            disabled={jobsQuery.isFetching}
            onClick={() => void jobsQuery.refetch()}
            title="Refresh jobs"
            type="button"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-4 ${jobsQuery.isFetching ? "animate-spin" : ""}`}
            />
          </button>
          <button
            aria-label="Focus moderation search"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={() => searchInputRef.current?.focus()}
            title="Quick search"
            type="button"
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
          <button
            aria-label="Download moderation queue CSV"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={downloadQueue}
            title="Download moderation queue"
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-1 flex-col gap-6">
        {jobsQuery.isError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
          >
            <span>Could not load job postings for moderation. Please retry.</span>
            <button
              className="rounded-md border border-rose-300 bg-white px-2.5 py-1 font-medium text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-[#1A1214] dark:text-rose-200"
              onClick={() => void jobsQuery.refetch()}
              type="button"
            >
              Retry
            </button>
          </div>
        )}

        <section
          aria-label="Moderation metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {metrics.map(({ label, value, detail, icon: Icon, iconClass }) => (
            <article
              className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]"
              key={label}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-zinc-600 dark:text-[#A1A1AA]">{label}</p>
                  <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                    {jobsQuery.isLoading ? "—" : value}
                  </p>
                </div>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                  <Icon aria-hidden="true" className={`size-4 ${iconClass}`} />
                </span>
              </div>
              <p className="mt-3 border-t border-zinc-200 pt-3 text-xs text-[#71717A] dark:border-[#222227]">
                {detail}
              </p>
            </article>
          ))}
        </section>

        <section aria-label="Moderation queue" className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-white/[0.08] dark:bg-[#121417] xl:flex-row xl:items-center xl:justify-between">
            <div
              aria-label="Filter moderation queue"
              className="flex max-w-full flex-wrap items-center gap-1"
              role="tablist"
            >
              {moderationTabs.map(({ id, label }) => (
                <button
                  aria-selected={activeTab === id}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    activeTab === id
                      ? "border border-zinc-200 bg-slate-100 text-zinc-950 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-white"
                      : "text-zinc-600 hover:bg-slate-50 hover:text-zinc-950 dark:text-[#A1A1AA] dark:hover:bg-[#1A1A1E] dark:hover:text-white"
                  }`}
                  key={id}
                  onClick={() => setActiveTab(id)}
                  role="tab"
                  type="button"
                >
                  {label}
                  <span className="ml-1 font-mono text-xs text-slate-500 dark:text-[#71717A]">
                    {tabCounts[id]}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
                <Search
                  aria-hidden="true"
                  className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#71717A]"
                />
                <input
                  aria-label="Search moderation queue"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] py-2 pl-8 pr-3 text-xs text-zinc-950 outline-none placeholder:text-[#71717A] focus:border-[#D4621A] focus:ring-1 focus:ring-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search jobs or entities"
                  ref={searchInputRef}
                  type="search"
                  value={searchTerm}
                />
              </label>
              <label className="relative sm:w-52">
                <span className="sr-only">Filter by compliance check</span>
                <select
                  className="h-9 w-full appearance-none rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 pr-8 text-xs text-zinc-700 outline-none focus:border-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#D4D4D8]"
                  onChange={(event) =>
                    setCheckFilter(event.target.value as CheckFilter)
                  }
                  value={checkFilter}
                >
                  {checkOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#71717A]"
                />
              </label>
              <button
                className="h-9 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 text-xs text-zinc-600 transition-colors hover:bg-slate-100 hover:text-zinc-950 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
                onClick={resetFilters}
                type="button"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="w-full min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                <thead className="bg-[#F8FAFC] text-xs uppercase tracking-wider text-[#71717A] dark:bg-[#121215]">
                  <tr className="border-b border-zinc-200 dark:border-[#222227]">
                    <th className="px-4 py-3 font-semibold">Job Details &amp; Entity</th>
                    <th className="px-3 py-3 font-semibold">Posted By &amp; Auth</th>
                    <th className="px-3 py-3 font-semibold">Compliance Checks</th>
                    <th className="px-3 py-3 font-semibold">Status &amp; Pool</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#222227]">
                  {jobsQuery.isLoading ? (
                    <tr>
                      <td className="px-4 py-14 text-center" colSpan={5}>
                        <div className="flex flex-col items-center gap-2 text-xs text-slate-600 dark:text-[#A1A1AA]">
                          <Loader2 aria-hidden="true" className="size-5 animate-spin text-[#D4621A]" />
                          <span>Loading job postings...</span>
                        </div>
                      </td>
                    </tr>
                  ) : filteredJobs.length === 0 ? (
                    <tr>
                      <td className="px-4 py-14 text-center" colSpan={5}>
                        <div className="mx-auto flex max-w-md flex-col items-center">
                          <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 bg-[#F8FAFC] text-zinc-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]">
                            <FileSearch aria-hidden="true" className="size-5" />
                          </span>
                          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                            {jobs.length === 0
                              ? "No job postings found"
                              : "No postings match these filters"}
                          </h2>
                          <p className="mt-1 text-xs leading-5 text-[#71717A]">
                            {jobs.length === 0
                              ? "Created job postings across companies will appear here for review."
                              : "Try a different search or reset your filters."}
                          </p>
                          {jobs.length > 0 && (
                            <button
                              className="mt-3 text-xs font-medium text-[#D4621A] hover:text-[#E47735]"
                              onClick={resetFilters}
                              type="button"
                            >
                              Clear filters
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredJobs.map((job) => (
                      <tr
                        aria-selected={selectedJob?.id === job.id}
                        className={`cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#1A1A1E] ${
                          selectedJob?.id === job.id
                            ? "border-l-2 border-l-[#D4621A] bg-orange-50/50 dark:bg-[#1B1B1F]"
                            : ""
                        }`}
                        key={job.id}
                        onClick={() => setSelectedJobId(job.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedJobId(job.id);
                          }
                        }}
                        tabIndex={0}
                      >
                        <td className="px-4 py-3.5">
                          <span className="block font-medium text-zinc-950 dark:text-white">
                            {job.title}
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-600 dark:text-[#A1A1AA]">
                            <Building2 aria-hidden="true" className="size-3.5 text-[#71717A]" />
                            <span>{job.company.name}</span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                job.compliance.companyVerified
                                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                                  : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                              }`}
                            >
                              {job.company.verificationStatus}
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-3.5">
                          <span className="block text-zinc-700 dark:text-[#D4D4D8]">
                            {job.recruiter.name}
                          </span>
                          <span className="mt-1 block break-all font-mono text-xs text-[#71717A]">
                            {job.recruiter.user.email}
                          </span>
                        </td>
                        <td className="px-3 py-3.5">
                          {job.compliance.flags.length === 0 ? (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                              <CheckCircle2 aria-hidden="true" className="size-3" />
                              No automated flags
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {job.compliance.flags.map((flag) => (
                                <span
                                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                                  key={flag}
                                >
                                  <AlertTriangle aria-hidden="true" className="size-3" />
                                  {FLAG_LABELS[flag]}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${statusBadgeClass(job.status)}`}
                          >
                            {job.status}
                          </span>
                          <span className="mt-1 block text-xs text-zinc-600 dark:text-[#A1A1AA]">
                            {job._count.applications} applicant
                            {job._count.applications === 1 ? "" : "s"} ·{" "}
                            {job._count.requirements} skill
                            {job._count.requirements === 1 ? "" : "s"}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <button
                            aria-label={`Inspect ${job.title}`}
                            className="inline-flex size-8 items-center justify-center rounded border border-zinc-200 bg-white text-zinc-950 hover:border-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-white"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedJobId(job.id);
                            }}
                            type="button"
                          >
                            <FileSearch aria-hidden="true" className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-2 border-t border-zinc-200 px-4 py-3 text-xs text-[#71717A] dark:border-[#222227] sm:flex-row sm:items-center sm:justify-between">
              <span>
                Showing {filteredJobs.length} of {jobs.length} postings
                {typeof summary?.totalJobs === "number" &&
                summary.totalJobs > jobs.length
                  ? ` (${summary.totalJobs} total in database)`
                  : ""}
              </span>
              <span className="font-mono">Live Job &amp; Compliance Governance</span>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="job-inspector-heading"
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417] sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-3 dark:border-[#222227]">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-[#D4621A]" />
              <h2
                className="font-mono text-xs font-semibold uppercase tracking-wider text-[#D4621A]"
                id="job-inspector-heading"
              >
                Job Inspector
              </h2>
            </div>
            {selectedJob && (
              <button
                aria-label="Clear selected posting"
                className="rounded p-1 text-[#71717A] hover:bg-zinc-100 hover:text-zinc-950 dark:hover:bg-[#202024] dark:hover:text-white"
                onClick={() => {
                  setSelectedJobId(null);
                  setAuditJustification("");
                }}
                type="button"
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  ×
                </span>
              </button>
            )}
          </div>

          {!selectedJob && (
            <div className="flex min-h-32 flex-col items-center justify-center px-4 text-center">
              <span className="mb-3 flex size-10 items-center justify-center rounded-full border border-zinc-200 bg-[#F8FAFC] text-[#71717A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                <Search aria-hidden="true" className="size-4" />
              </span>
              <p className="max-w-2xl text-sm text-zinc-600 dark:text-[#A1A1AA]">
                Select a job posting from the queue above to review compliance
                checks and record a moderation decision.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 pt-4 xl:grid-cols-3">
            <div className="space-y-4">
              <section className="rounded-lg border border-zinc-200 bg-[#F8FAFC] p-3 dark:border-[#222227] dark:bg-[#121215]">
                <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                  <FileText aria-hidden="true" className="size-3.5" />
                  Preview Posting
                </h3>
                {selectedJob ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                        {selectedJob.title}
                      </p>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${statusBadgeClass(selectedJob.status)}`}
                      >
                        {selectedJob.status}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-[#A1A1AA]">
                      {selectedJob.company.name}
                      {selectedJob.location ? ` · ${selectedJob.location}` : ""}
                      {selectedJob.workArrangement
                        ? ` · ${selectedJob.workArrangement}`
                        : ""}
                    </p>
                    <p className="max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-5 text-zinc-700 dark:text-[#A1A1AA]">
                      {selectedJob.description || "No posting description provided."}
                    </p>
                    {selectedJob.eligibilityNotes && (
                      <div className="rounded border border-zinc-200 bg-white p-2 text-xs text-zinc-700 dark:border-[#2B2B32] dark:bg-[#161619] dark:text-[#D4D4D8]">
                        <span className="font-semibold">Eligibility: </span>
                        {selectedJob.eligibilityNotes}
                      </div>
                    )}
                    {selectedJob.requirements.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {selectedJob.requirements.map((req) => (
                          <span
                            className="rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-800 dark:border-white/10 dark:bg-[#17171B] dark:text-zinc-200"
                            key={`${req.skill.name}-${req.weight}`}
                          >
                            {req.skill.name} · {req.weight}% (min {req.minThreshold})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-[#71717A]">
                    Posting preview will be available after selecting a queue item.
                  </p>
                )}
              </section>
              <section className="rounded-lg border border-zinc-200 bg-[#F8FAFC] p-3 dark:border-[#222227] dark:bg-[#121215]">
                <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                  <Activity aria-hidden="true" className="size-3.5" />
                  Posting Activity
                </h3>
                {selectedJob ? (
                  <dl className="space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#71717A]">Created</dt>
                      <dd className="font-mono text-zinc-900 dark:text-zinc-200">
                        {formatDateTime(selectedJob.createdAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#71717A]">Last Updated</dt>
                      <dd className="font-mono text-zinc-900 dark:text-zinc-200">
                        {formatDateTime(selectedJob.updatedAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#71717A]">Closes At</dt>
                      <dd className="font-mono text-zinc-900 dark:text-zinc-200">
                        {formatDateTime(selectedJob.closesAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#71717A]">Applications</dt>
                      <dd className="font-mono text-zinc-900 dark:text-zinc-200">
                        {selectedJob._count.applications}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-xs text-[#71717A]">
                    Activity timestamps will appear when a posting is selected.
                  </p>
                )}
              </section>
            </div>

            <div className="space-y-4 xl:col-span-2">
              <section className="rounded-lg border border-zinc-200 bg-[#F8FAFC] p-3 dark:border-[#222227] dark:bg-[#121215]">
                <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                  <FileCheck2 aria-hidden="true" className="size-3.5" />
                  Automated Compliance Checks
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    {
                      label: "Company verification",
                      icon: Building2,
                      passed: selectedJob?.compliance.companyVerified,
                      statusText: selectedJob
                        ? selectedJob.compliance.companyVerified
                          ? "Verified"
                          : selectedJob.company.verificationStatus
                        : "Awaiting posting",
                    },
                    {
                      label: "Skill weights sum",
                      icon: FileCheck2,
                      passed: selectedJob?.compliance.weightsValid,
                      statusText: selectedJob
                        ? `${selectedJob.compliance.weightSum}% (${selectedJob._count.requirements} skills)`
                        : "Awaiting posting",
                    },
                    {
                      label: "External links scan",
                      icon: Code2,
                      passed: selectedJob
                        ? !selectedJob.compliance.hasExternalLinks
                        : undefined,
                      statusText: selectedJob
                        ? selectedJob.compliance.hasExternalLinks
                          ? "Links detected"
                          : "Clean"
                        : "Awaiting posting",
                    },
                    {
                      label: "Application deadline",
                      icon: CalendarClock,
                      passed: selectedJob?.compliance.deadlineOpen,
                      statusText: selectedJob
                        ? selectedJob.compliance.deadlineOpen
                          ? selectedJob.closesAt
                            ? "Open"
                            : "No deadline"
                          : "Expired"
                        : "Awaiting posting",
                    },
                  ].map(({ label, icon: Icon, passed, statusText }) => (
                    <div
                      className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white p-3 dark:border-[#222227] dark:bg-[#17171B]"
                      key={label}
                    >
                      <Icon
                        aria-hidden="true"
                        className="size-4 shrink-0 text-[#71717A]"
                      />
                      <span className="text-xs text-zinc-700 dark:text-[#A1A1AA]">
                        {label}
                      </span>
                      <span
                        className={`ml-auto text-xs font-medium ${
                          passed === undefined
                            ? "text-[#71717A]"
                            : passed
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        {statusText}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-lg border border-zinc-200 bg-[#F8FAFC] p-3 dark:border-[#222227] dark:bg-[#121215]">
                <label
                  className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#71717A]"
                  htmlFor="audit-justification"
                >
                  Audit Trail Justification (min 5 characters)
                </label>
                <textarea
                  className="min-h-24 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-xs text-zinc-950 outline-none placeholder:text-[#71717A] focus:border-[#D4621A] disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                  disabled={!selectedJob || moderateMutation.isPending}
                  id="audit-justification"
                  onChange={(event) => setAuditJustification(event.target.value)}
                  placeholder="Enter the rationale sent to the recruiter with this moderation decision..."
                  value={auditJustification}
                />
                {selectedJob && !canApproveSelected && (
                  <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">
                    Approve &amp; Publish is disabled until the company is verified
                    and the job has at least one skill requirement.
                  </p>
                )}
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                  <button
                    className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#34343B] dark:bg-[#161619] dark:text-[#D4D4D8] dark:hover:bg-[#202024]"
                    disabled={
                      !selectedJob || !reasonReady || moderateMutation.isPending
                    }
                    onClick={() => handleModerate("REQUEST_REVISION")}
                    type="button"
                  >
                    {pendingAction === "REQUEST_REVISION" ? (
                      <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                    ) : (
                      <FileCheck2 aria-hidden="true" className="size-3.5" />
                    )}
                    Request Revision
                  </button>
                  <button
                    className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 text-xs font-medium text-rose-800 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#482026] dark:bg-[#2E181D] dark:text-[#F87171] dark:hover:bg-[#3A1D23]"
                    disabled={
                      !selectedJob || !reasonReady || moderateMutation.isPending
                    }
                    onClick={() => handleModerate("SUSPEND")}
                    type="button"
                  >
                    {pendingAction === "SUSPEND" ? (
                      <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                    ) : (
                      <Ban aria-hidden="true" className="size-3.5" />
                    )}
                    Suspend Posting
                  </button>
                  <button
                    className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-[#D4621A] px-3 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#B94F0B] disabled:cursor-not-allowed disabled:opacity-60 dark:hover:bg-[#E47735]"
                    disabled={
                      !selectedJob ||
                      !reasonReady ||
                      !canApproveSelected ||
                      moderateMutation.isPending
                    }
                    onClick={() => handleModerate("APPROVE")}
                    type="button"
                  >
                    {pendingAction === "APPROVE" ? (
                      <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                    ) : (
                      <Check aria-hidden="true" className="size-3.5" />
                    )}
                    Approve &amp; Publish
                  </button>
                </div>
              </section>
            </div>
          </div>
        </section>
      </div>

      <footer className="mt-auto flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          TalentGraph moderation workspace
        </span>
        <span className="flex items-center gap-1.5">
          <ShieldCheck aria-hidden="true" className="size-3.5" />
          Need help? Contact platform security
        </span>
      </footer>
    </div>
  );
}
