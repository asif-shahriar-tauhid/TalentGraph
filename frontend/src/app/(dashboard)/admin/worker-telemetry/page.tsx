"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Clock3,
  Code2,
  Database,
  FileSearch,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Zap,
} from "lucide-react";
import {
  useAdminBackgroundJobs,
  useRetryBackgroundJob,
  useSystemHealth,
} from "@/hooks";
import type { BackgroundJobItem, BackgroundJobStatus } from "@/types";

type StatusTab = BackgroundJobStatus | "ALL";

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function jobStatusBadge(status: BackgroundJobStatus): string {
  if (status === "COMPLETED") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  if (status === "FAILED") {
    return "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
  }
  if (status === "PROCESSING") {
    return "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300";
  }
  return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
}

function componentStatusBadge(status?: "up" | "down" | "unconfigured"): string {
  if (status === "up") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  if (status === "down") {
    return "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
  }
  return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
}

export default function WorkerTelemetryPage() {
  const [statusTab, setStatusTab] = useState<StatusTab>("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const jobsQuery = useAdminBackgroundJobs({
    status: statusTab === "ALL" ? undefined : statusTab,
    page,
    limit: 20,
  });
  const healthQuery = useSystemHealth();
  const retryMutation = useRetryBackgroundJob();

  const jobs = useMemo(
    () => jobsQuery.data?.data?.jobs ?? [],
    [jobsQuery.data?.data?.jobs],
  );
  const telemetry = jobsQuery.data?.data?.telemetry;
  const meta = jobsQuery.data?.meta;
  const totalPages = meta?.totalPages ?? 1;

  const health = healthQuery.data?.data;

  const filteredJobs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter((job) => {
      const type = job.type.toLowerCase();
      const corr = (job.correlationId ?? "").toLowerCase();
      const err = (job.errorSummary ?? "").toLowerCase();
      return (
        type.includes(q) ||
        corr.includes(q) ||
        err.includes(q) ||
        job.id.toLowerCase().includes(q)
      );
    });
  }, [jobs, searchTerm]);

  const selectedJob: BackgroundJobItem | null = useMemo(() => {
    if (selectedJobId) {
      const match = filteredJobs.find((job) => job.id === selectedJobId);
      if (match) return match;
    }
    return filteredJobs[0] ?? null;
  }, [filteredJobs, selectedJobId]);

  const refreshAll = () => {
    void jobsQuery.refetch();
    void healthQuery.refetch();
  };

  const exportJobsCsv = () => {
    const rows = [
      [
        "Job ID",
        "Type",
        "Status",
        "Retries",
        "Correlation ID",
        "Error Summary",
        "Updated At",
      ],
      ...filteredJobs.map((job) => [
        job.id,
        job.type,
        job.status,
        String(job.retryCount),
        job.correlationId ?? "",
        job.errorSummary ?? "",
        job.updatedAt,
      ]),
    ];
    const csv = rows
      .map((row) =>
        row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `talentgraph-background-jobs-${statusTab.toLowerCase()}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const counts = telemetry?.counts ?? {
    PENDING: 0,
    PROCESSING: 0,
    COMPLETED: 0,
    FAILED: 0,
  };

  const metrics = [
    {
      label: "Total tracked jobs",
      value: String(telemetry?.total ?? 0),
      detail: `${counts.COMPLETED} completed overall`,
      icon: Database,
    },
    {
      label: "Active & queued",
      value: String(counts.PENDING + counts.PROCESSING),
      detail: `${counts.PROCESSING} processing · ${counts.PENDING} pending`,
      icon: Zap,
    },
    {
      label: "Failed jobs",
      value: String(counts.FAILED),
      detail: `${(telemetry?.failureRatePercent ?? 0).toFixed(1)}% failure rate`,
      icon: AlertTriangle,
    },
    {
      label: "System health",
      value: (health?.status ?? "checking").toUpperCase(),
      detail: `Redis: ${health?.components.redis.status ?? "unknown"} (${
        health?.components.redis.latencyMs ?? "—"
      }ms)`,
      icon: Server,
    },
  ];

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip font-sans text-[#090D16] dark:text-[#D4D4D8]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-white/[0.08]">
        <div>
          <div className="mb-1 flex items-center gap-2 font-mono text-xs tracking-wider text-slate-500 dark:text-[#71717A]">
            <span>ADMIN</span>
            <span>/</span>
            <span className="font-semibold text-[#D4621A]">
              WORKER TELEMETRY
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
            Background Ingestion &amp; System Health
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            aria-label="Refresh worker telemetry"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={refreshAll}
            title="Refresh telemetry"
            type="button"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-4 ${
                jobsQuery.isFetching || healthQuery.isFetching
                  ? "animate-spin"
                  : ""
              }`}
            />
          </button>
          <button
            aria-label="Export worker jobs CSV"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={exportJobsCsv}
            title="Export worker jobs CSV"
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] min-w-0 flex-1 flex-col gap-5">
        <section
          aria-label="Worker telemetry metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          {metrics.map(({ label, value, detail, icon: Icon }) => (
            <article
              className="flex min-h-32 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]"
              key={label}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-zinc-600 dark:text-[#A1A1AA]">
                  {label}
                </p>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24]">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
              </div>
              <p className="my-2 font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                {value}
              </p>
              <p className="border-t border-zinc-200 pt-3 text-xs text-[#71717A] dark:border-[#222227]">
                {detail}
              </p>
            </article>
          ))}
        </section>

        <section
          aria-label="Background jobs"
          className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#121417]"
        >
          <div className="flex flex-col gap-3 border-b border-zinc-200 p-3 dark:border-[#222227] lg:flex-row lg:items-center lg:justify-between lg:p-4">
            <div
              aria-label="Filter background jobs"
              className="flex max-w-full gap-2 overflow-x-auto pb-1 lg:pb-0"
              role="tablist"
            >
              {(
                [
                  { id: "ALL", label: "All jobs", count: telemetry?.total ?? 0 },
                  { id: "PENDING", label: "Pending", count: counts.PENDING },
                  {
                    id: "PROCESSING",
                    label: "Processing",
                    count: counts.PROCESSING,
                  },
                  {
                    id: "COMPLETED",
                    label: "Completed",
                    count: counts.COMPLETED,
                  },
                  { id: "FAILED", label: "Failed", count: counts.FAILED },
                ] as const
              ).map(({ id, label, count }) => (
                <button
                  aria-selected={statusTab === id}
                  className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    statusTab === id
                      ? "bg-[#D4621A] font-semibold text-[#18181B] shadow-sm"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
                  }`}
                  key={id}
                  onClick={() => {
                    setStatusTab(id);
                    setPage(1);
                  }}
                  role="tab"
                  type="button"
                >
                  {label}
                  <span className="ml-1.5 font-mono text-xs opacity-75">
                    {count}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
              <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
                <span className="sr-only">Search background jobs</span>
                <Search
                  aria-hidden="true"
                  className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#71717A]"
                />
                <input
                  className="h-9 w-full rounded-lg border border-slate-200 bg-zinc-50 py-2 pl-8 pr-3 text-xs text-zinc-950 outline-none placeholder:text-[#71717A] focus:border-[#D4621A] dark:border-white/[0.08] dark:bg-[#161619] dark:text-white"
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Search type, ID, or error"
                  type="search"
                  value={searchTerm}
                />
              </label>
              <button
                className="h-9 rounded-lg border border-slate-200 bg-zinc-50 px-3 text-xs text-zinc-600 hover:text-zinc-950 dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:text-white"
                onClick={() => {
                  setStatusTab("ALL");
                  setSearchTerm("");
                  setPage(1);
                }}
                type="button"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="w-full min-w-0 overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead className="bg-white/70 font-mono text-xs uppercase tracking-wider text-[#71717A] dark:bg-[#121215]/70">
                <tr className="border-b border-zinc-200 dark:border-[#222227]">
                  <th className="px-4 py-3 font-medium">Job ID &amp; Type</th>
                  <th className="px-4 py-3 font-medium">Correlation ID</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Retries</th>
                  <th className="px-4 py-3 font-medium">Error Summary</th>
                  <th className="px-4 py-3 font-medium">Updated</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#222227]">
                {jobsQuery.isLoading ? (
                  <tr>
                    <td
                      className="px-4 py-12 text-center text-xs text-[#71717A]"
                      colSpan={7}
                    >
                      Loading background ingestion jobs...
                    </td>
                  </tr>
                ) : jobsQuery.isError ? (
                  <tr>
                    <td
                      className="px-4 py-12 text-center text-xs text-rose-700 dark:text-rose-300"
                      colSpan={7}
                    >
                      Could not load background jobs from admin API.
                    </td>
                  </tr>
                ) : filteredJobs.length === 0 ? (
                  <tr>
                    <td className="px-4 py-16 text-center" colSpan={7}>
                      <div className="mx-auto flex max-w-md flex-col items-center">
                        <span className="mb-3 flex size-11 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-600 dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-[#A1A1AA]">
                          <Database aria-hidden="true" className="size-5" />
                        </span>
                        <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                          {jobs.length === 0
                            ? "No background jobs found"
                            : "No jobs match your search filter"}
                        </h2>
                        <p className="mt-1 text-xs leading-5 text-[#71717A]">
                          {jobs.length === 0
                            ? "CV parsing, GitHub ingestion, and JD parsing tasks will appear here once dispatched."
                            : "Try another search query or reset filters."}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredJobs.map((job) => (
                    <tr
                      aria-selected={selectedJob?.id === job.id}
                      className={`cursor-pointer transition-colors hover:bg-slate-100 dark:hover:bg-[#1A1A1E] ${
                        selectedJob?.id === job.id
                          ? "border-l-2 border-l-[#D4621A] bg-orange-50/50 dark:bg-[#1A1A1E]"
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
                        <span className="block font-mono font-semibold text-zinc-950 dark:text-white">
                          {job.type}
                        </span>
                        <span className="font-mono text-[11px] text-[#71717A]">
                          {job.id.slice(0, 12)}…
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                        {job.correlationId ?? "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${jobStatusBadge(
                            job.status,
                          )}`}
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-zinc-950 dark:text-white">
                        {job.retryCount}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3.5 text-zinc-600 dark:text-[#A1A1AA]">
                        {job.errorSummary ?? "—"}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-zinc-600 dark:text-[#A1A1AA]">
                        {formatDateTime(job.updatedAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {job.status === "FAILED" && (
                            <button
                              aria-label={`Retry failed job ${job.id}`}
                              className="inline-flex h-8 items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                              disabled={retryMutation.isPending}
                              onClick={(event) => {
                                event.stopPropagation();
                                retryMutation.mutate(job.id);
                              }}
                              type="button"
                            >
                              <Play aria-hidden="true" className="size-3" />
                              Retry
                            </button>
                          )}
                          <button
                            aria-label={`Inspect job ${job.id}`}
                            className="inline-flex size-8 items-center justify-center rounded border border-zinc-200 bg-white text-zinc-950 hover:border-[#D4621A] dark:border-[#2B2B32] dark:bg-[#1F1F24] dark:text-white"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedJobId(job.id);
                            }}
                            type="button"
                          >
                            <FileSearch aria-hidden="true" className="size-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-2 border-t border-zinc-200 bg-white/30 px-4 py-3 font-mono text-xs text-[#71717A] dark:border-[#222227] dark:bg-[#121215]/30 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Showing {filteredJobs.length} of {meta?.total ?? jobs.length} jobs
            </span>
            {totalPages > 1 ? (
              <div className="flex items-center gap-2">
                <button
                  className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-50 dark:border-white/[0.08]"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  type="button"
                >
                  Previous
                </button>
                <span>
                  Page {page} / {totalPages}
                </span>
                <button
                  className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-50 dark:border-white/[0.08]"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  type="button"
                >
                  Next
                </button>
              </div>
            ) : (
              <span>
                System health last checked: {formatDateTime(health?.timestamp)}
              </span>
            )}
          </div>
        </section>

        <section
          aria-label="Job and infrastructure inspector"
          className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-3"
        >
          <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2.5 dark:border-[#222227]">
                <div className="flex items-center gap-2">
                  <Database aria-hidden="true" className="size-4 text-[#D4621A]" />
                  <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Selected Job Dossier
                  </h2>
                </div>
                {selectedJob && (
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${jobStatusBadge(
                      selectedJob.status,
                    )}`}
                  >
                    {selectedJob.status}
                  </span>
                )}
              </div>
              <dl className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#71717A]">Job ID</dt>
                  <dd className="break-all text-right font-mono text-zinc-800 dark:text-[#D4D4D8]">
                    {selectedJob?.id ?? "Awaiting selection"}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#71717A]">Type</dt>
                  <dd className="text-right font-mono text-zinc-800 dark:text-[#D4D4D8]">
                    {selectedJob?.type ?? "—"}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#71717A]">Correlation ID</dt>
                  <dd className="break-all text-right font-mono text-zinc-800 dark:text-[#D4D4D8]">
                    {selectedJob?.correlationId ?? "—"}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#71717A]">Created At</dt>
                  <dd className="text-right font-mono text-zinc-800 dark:text-[#D4D4D8]">
                    {formatDateTime(selectedJob?.createdAt)}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#71717A]">Retry Count</dt>
                  <dd className="text-right font-mono text-zinc-800 dark:text-[#D4D4D8]">
                    {selectedJob ? selectedJob.retryCount : "—"}
                  </dd>
                </div>
              </dl>
              <div className="rounded-lg border border-slate-200 bg-zinc-100 p-3 dark:border-white/[0.08] dark:bg-[#17171B]">
                <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#D4621A]">
                  <ShieldCheck aria-hidden="true" className="size-3.5" />
                  Ingestion Rule Guarantee
                </h3>
                <p className="text-xs leading-4 text-zinc-600 dark:text-[#A1A1AA]">
                  Workers run isolated CV/GitHub/JD tasks with idempotent job
                  tracking; only jobs in <span className="font-mono">FAILED</span>{" "}
                  state may be re-queued via admin retry.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-zinc-200 pt-3 font-mono text-[10px] text-[#71717A] dark:border-[#222227]">
              <span className="flex items-center gap-1">
                <CheckCircle2
                  aria-hidden="true"
                  className={`size-3 ${
                    selectedJob ? "text-emerald-600 dark:text-[#4ADE80]" : "text-[#71717A]"
                  }`}
                />
                {selectedJob ? "Record inspected" : "Awaiting selection"}
              </span>
              <span>GET /admin/jobs/background</span>
            </div>
          </section>

          <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2.5 dark:border-[#222227]">
              <div className="flex items-center gap-2">
                <Activity aria-hidden="true" className="size-4 text-[#D4621A]" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Component Health Probes
                </h2>
              </div>
              <span className="font-mono text-[10px] text-[#71717A]">
                GET /admin/system/health
              </span>
            </div>
            <div className="space-y-2.5">
              {(
                [
                  ["PostgreSQL Database", health?.components.database],
                  ["Redis / Queue Store", health?.components.redis],
                  ["Cloudinary Storage", health?.components.cloudinary],
                  ["SMTP Mail Service", health?.components.smtp],
                ] as const
              ).map(([label, component]) => (
                <div
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2.5 text-xs dark:border-white/[0.08] dark:bg-[#16181D]"
                  key={label}
                >
                  <div>
                    <p className="font-medium text-[#090D16] dark:text-white">
                      {label}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                      {typeof component?.latencyMs === "number"
                        ? `${component.latencyMs}ms latency`
                        : component?.error ?? "Checked"}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${componentStatusBadge(
                      component?.status,
                    )}`}
                  >
                    {component?.status ?? "unknown"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#121417]">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-[#222227]">
                <div className="flex items-center gap-2">
                  <Code2 aria-hidden="true" className="size-4 text-[#D4621A]" />
                  <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                    Job Error &amp; Safe Retry
                  </h2>
                </div>
                <span className="font-mono text-[10px] text-slate-600 dark:text-[#A1A1AA]">
                  POST /retry
                </span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 font-mono text-xs text-slate-700 dark:border-white/[0.08] dark:bg-[#16181D] dark:text-zinc-300">
                <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500 dark:text-zinc-400">
                  Error Summary
                </p>
                <p className="whitespace-pre-wrap break-words">
                  {selectedJob?.errorSummary ||
                    (selectedJob
                      ? "No error recorded on this job."
                      : "Select a job row to inspect its status and error trace.")}
                </p>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Queue pause and DLQ flush controls are omitted because those
                low-level BullMQ mutations are not exposed by the backend admin
                API yet.
              </p>
            </div>
            <button
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#D4621A] px-3 text-center text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#B94F0B] disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-[#E47735]"
              disabled={
                !selectedJob ||
                selectedJob.status !== "FAILED" ||
                retryMutation.isPending
              }
              onClick={() => {
                if (selectedJob && selectedJob.status === "FAILED") {
                  retryMutation.mutate(selectedJob.id);
                }
              }}
              type="button"
            >
              <Play aria-hidden="true" className="size-3.5" />
              {retryMutation.isPending
                ? "Re-Queueing Job..."
                : selectedJob?.status === "FAILED"
                  ? "Retry Failed Background Job"
                  : "Select a FAILED job to retry"}
            </button>
          </section>
        </section>
      </div>

      <footer className="mt-auto flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-[#71717A] sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-2">
          <Clock3 aria-hidden="true" className="size-3.5" />
          TalentGraph governance shell · Live worker tracking
        </span>
        <span className="flex items-center gap-1.5">
          <Code2 aria-hidden="true" className="size-3.5" />
          Back-end job recovery synced
        </span>
      </footer>
    </div>
  );
}
