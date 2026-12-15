"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowDownToLine,
  BadgeCheck,
  ChevronRight,
  CircleHelp,
  Database,
  FileText,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Users,
  Zap,
} from "lucide-react";
import {
  useAdminBackgroundJobs,
  useAdminCompanyVerifications,
  useAdminIntegrityAudits,
  useGetAllUsers,
  useSystemHealth,
} from "@/hooks";

function formatUptime(seconds?: number): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return "—";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function healthStatusBadge(status?: "up" | "down" | "unconfigured") {
  if (status === "up") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  if (status === "down") {
    return "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";
  }
  return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
}

function overallHealthBadge(status?: "ok" | "degraded" | "unhealthy") {
  if (status === "ok") {
    return {
      label: "All systems operational",
      cls: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
    };
  }
  if (status === "degraded") {
    return {
      label: "System degraded",
      cls: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
    };
  }
  if (status === "unhealthy") {
    return {
      label: "System unhealthy",
      cls: "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
    };
  }
  return {
    label: "Checking health",
    cls: "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300",
  };
}

export default function AdminOverviewPage() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const healthQuery = useSystemHealth();
  const verificationsQuery = useAdminCompanyVerifications({
    status: "PENDING",
    limit: 5,
  });
  const auditsQuery = useAdminIntegrityAudits({
    verdict: "PENDING",
    limit: 5,
  });
  const jobsQuery = useAdminBackgroundJobs({ limit: 10 });
  const usersQuery = useGetAllUsers({ limit: 1 });

  const health = healthQuery.data?.data;
  const pendingCompanies = useMemo(
    () => verificationsQuery.data?.data ?? [],
    [verificationsQuery.data?.data],
  );
  const pendingCompaniesTotal =
    verificationsQuery.data?.meta?.total ?? pendingCompanies.length;

  const pendingAudits = useMemo(
    () => auditsQuery.data?.data?.audits ?? [],
    [auditsQuery.data?.data?.audits],
  );
  const pendingAuditsTotal =
    auditsQuery.data?.meta?.total ?? pendingAudits.length;
  const bannedCandidatesCount =
    auditsQuery.data?.data?.summary?.bannedCandidatesCount ?? 0;

  const jobs = useMemo(
    () => jobsQuery.data?.data?.jobs ?? [],
    [jobsQuery.data?.data?.jobs],
  );
  const telemetry = jobsQuery.data?.data?.telemetry;
  const activeJobsCount =
    (telemetry?.counts.PENDING ?? 0) + (telemetry?.counts.PROCESSING ?? 0);
  const failedJobsCount = telemetry?.counts.FAILED ?? 0;
  const completedJobsCount = telemetry?.counts.COMPLETED ?? 0;
  const totalJobsCount = telemetry?.total ?? jobs.length;
  const failureRatePercent = telemetry?.failureRatePercent ?? 0;

  const usersTotal = usersQuery.data?.meta?.total ?? 0;

  const queueComposition = useMemo(() => {
    const queuedAndFailedJobs = activeJobsCount + failedJobsCount;
    const totalOpen =
      pendingCompaniesTotal + pendingAuditsTotal + queuedAndFailedJobs;
    const items = [
      {
        label: "Company verification",
        count: pendingCompaniesTotal,
        color: "bg-[#E56218]",
        percent:
          totalOpen > 0
            ? Math.round((pendingCompaniesTotal / totalOpen) * 100)
            : 0,
      },
      {
        label: "Integrity audits",
        count: pendingAuditsTotal,
        color: "bg-rose-500",
        percent:
          totalOpen > 0
            ? Math.round((pendingAuditsTotal / totalOpen) * 100)
            : 0,
      },
      {
        label: "Queued & failed jobs",
        count: queuedAndFailedJobs,
        color: "bg-amber-500",
        percent:
          totalOpen > 0
            ? Math.round((queuedAndFailedJobs / totalOpen) * 100)
            : 0,
      },
    ];
    return { totalOpen, items };
  }, [
    activeJobsCount,
    failedJobsCount,
    pendingAuditsTotal,
    pendingCompaniesTotal,
  ]);

  const activityFeed = useMemo(() => {
    const entries: Array<{
      id: string;
      title: string;
      subtitle: string;
      time: string;
      sortTs: number;
      href: string;
      tone: "warning" | "danger" | "success";
      icon: typeof FileText;
    }> = [];

    for (const company of pendingCompanies) {
      entries.push({
        id: `company-${company.id}`,
        title: `Company verification pending: ${company.name}`,
        subtitle: `${company._count.recruiters} recruiter(s) · ${company.verificationStatus}`,
        time: formatDateTime(company.updatedAt || company.createdAt),
        sortTs: new Date(company.updatedAt || company.createdAt).getTime() || 0,
        href: "/admin/company-verification",
        tone: "warning",
        icon: FileText,
      });
    }

    for (const audit of pendingAudits) {
      entries.push({
        id: `audit-${audit.id}`,
        title: `Integrity audit: ${audit.application.candidate.name}`,
        subtitle: `${audit.application.job.title} · ${audit._count.integrityFlags} flag(s)`,
        time: formatDateTime(audit.completedAt || audit.startedAt),
        sortTs:
          new Date(audit.completedAt || audit.startedAt).getTime() || 0,
        href: "/admin/integrity-cases",
        tone: audit._count.integrityFlags > 0 ? "danger" : "warning",
        icon: ShieldAlert,
      });
    }

    for (const job of jobs.slice(0, 6)) {
      entries.push({
        id: `job-${job.id}`,
        title: `Worker job ${job.type} (${job.status})`,
        subtitle: job.errorSummary
          ? job.errorSummary
          : `Retries: ${job.retryCount} · Ref ${job.id.slice(0, 8)}`,
        time: formatDateTime(job.updatedAt || job.createdAt),
        sortTs: new Date(job.updatedAt || job.createdAt).getTime() || 0,
        href: "/admin/worker-telemetry",
        tone:
          job.status === "FAILED"
            ? "danger"
            : job.status === "COMPLETED"
              ? "success"
              : "warning",
        icon: Zap,
      });
    }

    return entries.sort((a, b) => b.sortTs - a.sortTs);
  }, [jobs, pendingAudits, pendingCompanies]);

  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return activityFeed.slice(0, 8);
    return activityFeed
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [activityFeed, searchTerm]);

  const refreshAll = () => {
    void healthQuery.refetch();
    void verificationsQuery.refetch();
    void auditsQuery.refetch();
    void jobsQuery.refetch();
    void usersQuery.refetch();
  };

  const exportOverviewCsv = () => {
    const rows = [
      ["Type", "Title", "Detail", "Time"],
      ...activityFeed.map((entry) => [
        entry.id.split("-")[0] ?? "event",
        entry.title,
        entry.subtitle,
        entry.time,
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
    link.download = "talentgraph-admin-governance-overview.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const healthBadge = overallHealthBadge(health?.status);
  const isRefreshing =
    healthQuery.isFetching ||
    verificationsQuery.isFetching ||
    auditsQuery.isFetching ||
    jobsQuery.isFetching;

  return (
    <div className="min-w-0 w-full space-y-6 overflow-x-clip font-sans text-[#090D16] dark:text-[#D4D4D8]">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-white/[0.08]">
        <div>
          <div className="mb-1 flex items-center gap-2 font-mono text-xs tracking-wider text-slate-500 dark:text-[#71717A]">
            <span>ADMIN</span>
            <span>/</span>
            <span className="font-semibold text-[#D4621A]">OVERVIEW</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
            Operational governance
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {searchOpen && (
            <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 dark:border-white/[0.08] dark:bg-[#161619]">
              <Search
                aria-hidden="true"
                className="size-4 text-slate-500 dark:text-[#71717A]"
              />
              <input
                autoFocus
                className="w-40 bg-transparent text-xs text-[#090D16] outline-none placeholder:text-slate-500 dark:text-white dark:placeholder:text-[#71717A] sm:w-52"
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search queue activity"
                value={searchTerm}
              />
            </label>
          )}
          <button
            aria-label={searchOpen ? "Close queue search" : "Search queue activity"}
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={() => {
              setSearchOpen((open) => !open);
              setSearchTerm("");
            }}
            type="button"
          >
            <Search aria-hidden="true" className="size-4" />
          </button>
          <button
            aria-label="Refresh governance telemetry"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={refreshAll}
            title="Refresh telemetry"
            type="button"
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-4 ${isRefreshing ? "animate-spin" : ""}`}
            />
          </button>
          <button
            aria-label="Export operational overview CSV"
            className="flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-[#090D16] dark:border-white/[0.08] dark:bg-[#161619] dark:text-[#A1A1AA] dark:hover:bg-[#202024] dark:hover:text-white"
            onClick={exportOverviewCsv}
            title="Export CSV"
            type="button"
          >
            <ArrowDownToLine aria-hidden="true" className="size-4" />
          </button>
        </div>
      </header>

      <section
        aria-label="Operational metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {[
          {
            label: "Company verification",
            value: String(pendingCompaniesTotal),
            detail:
              pendingCompaniesTotal === 0
                ? "No pending approvals"
                : "Pending triage dossiers",
            status:
              pendingCompaniesTotal > 0 ? "Action needed" : "Queue empty",
            href: "/admin/company-verification",
            icon: FileText,
            statusClass:
              pendingCompaniesTotal > 0
                ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                : "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300",
          },
          {
            label: "Integrity audits",
            value: String(pendingAuditsTotal),
            detail: `${bannedCandidatesCount} banned candidate${
              bannedCandidatesCount === 1 ? "" : "s"
            }`,
            status:
              pendingAuditsTotal > 0 ? "Pending review" : "No pending cases",
            href: "/admin/integrity-cases",
            icon: ShieldAlert,
            statusClass:
              pendingAuditsTotal > 0
                ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                : "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300",
          },
          {
            label: "Background ingestion",
            value: String(totalJobsCount),
            detail: `${activeJobsCount} active / ${failedJobsCount} failed`,
            status:
              failedJobsCount > 0
                ? `${failureRatePercent.toFixed(1)}% fail`
                : activeJobsCount > 0
                  ? "Processing"
                  : "Healthy",
            href: "/admin/worker-telemetry",
            icon: Zap,
            statusClass:
              failedJobsCount > 0
                ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                : "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
          },
          {
            label: "Platform accounts",
            value: String(usersTotal),
            detail: "Registered user directory",
            status: healthQuery.isError ? "Health error" : "Live directory",
            href: "/admin/user-directory",
            icon: Users,
            statusClass:
              "border-slate-200 bg-slate-100 text-slate-700 dark:border-[#3A3A40] dark:bg-[#202024] dark:text-zinc-300",
          },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <Link
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#F97316]/60 dark:border-white/[0.08] dark:bg-[#121417]"
              href={metric.href}
              key={metric.label}
            >
              <div className="flex items-start justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                  {metric.label}
                </span>
                <div className="flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] text-slate-600 dark:border-white/[0.08] dark:bg-[#1F1F24] dark:text-zinc-400">
                  <Icon aria-hidden="true" className="size-3.5" />
                </div>
              </div>
              <div className="my-2 text-2xl font-bold tracking-tight text-[#090D16] dark:text-white">
                {metric.value}
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-white/[0.08]">
                <span className="truncate text-xs text-slate-600 dark:text-zinc-400">
                  {metric.detail}
                </span>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${metric.statusClass}`}
                >
                  {metric.status}
                </span>
              </div>
            </Link>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417] xl:col-span-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-[#090D16] dark:text-white">
                  Infrastructure &amp; Service Health
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                  Live probe from <span className="font-mono">GET /admin/system/health</span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                  Uptime: {formatUptime(health?.uptimeSeconds)}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${healthBadge.cls}`}
                >
                  <Server aria-hidden="true" className="size-3.5" />
                  {healthBadge.label}
                </span>
              </div>
            </div>

            {healthQuery.isLoading ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    className="h-24 animate-pulse rounded-lg border border-slate-200 bg-[#F8FAFC] dark:border-white/[0.08] dark:bg-[#17181C]"
                    key={idx}
                  />
                ))}
              </div>
            ) : healthQuery.isError ? (
              <div className="rounded-lg border border-rose-300 bg-rose-50 p-4 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                Could not load system health probe from backend.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ["Database", health?.components.database],
                    ["Redis", health?.components.redis],
                    ["Cloudinary", health?.components.cloudinary],
                    ["SMTP Mailer", health?.components.smtp],
                  ] as const
                ).map(([label, component]) => (
                  <div
                    className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3.5 dark:border-white/[0.08] dark:bg-[#16181D]"
                    key={label}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#090D16] dark:text-white">
                        {label}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${healthStatusBadge(
                          component?.status,
                        )}`}
                      >
                        {component?.status ?? "unknown"}
                      </span>
                    </div>
                    <p className="mt-2 font-mono text-xs text-slate-600 dark:text-zinc-400">
                      {typeof component?.latencyMs === "number"
                        ? `${component.latencyMs}ms latency`
                        : component?.error || "Status reported"}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-lg border border-dashed border-slate-200 bg-[#F8FAFC] p-4 dark:border-white/[0.08] dark:bg-[#16181D]">
              <div className="flex items-start gap-2.5">
                <Activity
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-[#D4621A]"
                />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-[#090D16] dark:text-white">
                    Historical daily throughput chart unavailable
                  </p>
                  <p className="text-slate-600 dark:text-zinc-400">
                    The backend API provides live queue totals and worker job
                    records rather than aggregated daily time-series buckets.
                    Live queue counts are shown on the right and across the
                    governance tabs.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 text-xs text-slate-600 dark:border-[#222227] dark:text-zinc-400">
            <span>Last health check: {formatDateTime(health?.timestamp)}</span>
            <Link
              className="font-medium text-[#D4621A] hover:underline"
              href="/admin/worker-telemetry"
            >
              Inspect worker telemetry →
            </Link>
          </div>
        </article>

        <article className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417] xl:col-span-4">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white">
              Queue composition
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              Open work across active operational queues
            </p>
          </div>
          <div
            aria-label="Queue distribution"
            className="mt-6 flex h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-[#25252A]"
            role="img"
          >
            {queueComposition.items.map((queue) => (
              <span
                className={queue.color}
                key={queue.label}
                style={{ width: `${queue.percent}%` }}
                title={`${queue.label}: ${queue.count} (${queue.percent}%)`}
              />
            ))}
          </div>
          <div className="my-auto space-y-4 py-5">
            {queueComposition.totalOpen === 0 ? (
              <p className="py-5 text-center text-xs text-zinc-600 dark:text-zinc-400">
                No open queue items (0%)
              </p>
            ) : (
              queueComposition.items.map((queue) => (
                <div
                  className="flex items-center justify-between text-xs"
                  key={queue.label}
                >
                  <span className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300">
                    <span className={`size-2 rounded-full ${queue.color}`} />
                    {queue.label}
                  </span>
                  <span className="font-mono text-[13px] text-zinc-600 dark:text-zinc-400">
                    {queue.count} ({queue.percent}%)
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="border-t border-slate-200 pt-3 text-xs text-slate-500 dark:border-[#222227] dark:text-zinc-400">
            Total open items: <span className="font-mono font-semibold text-[#090D16] dark:text-white">{queueComposition.totalOpen}</span>
          </div>
        </article>
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417] xl:col-span-7">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white">
                  Worker telemetry snapshot
                </h2>
                <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Background ingestion job totals from PostgreSQL tracking
                </p>
              </div>
              <Link
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#090D16] hover:border-[#F97316] dark:border-white/[0.08] dark:bg-[#1A1C22] dark:text-white"
                href="/admin/worker-telemetry"
              >
                <Database aria-hidden="true" className="size-3.5 text-[#D4621A]" />
                Manage jobs
              </Link>
            </div>
            <div className="mt-5 mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { value: String(activeJobsCount), label: "Pending / Active" },
                { value: String(completedJobsCount), label: "Completed" },
                { value: String(failedJobsCount), label: "Failed jobs" },
                {
                  value: `${failureRatePercent.toFixed(1)}%`,
                  label: "Failure rate",
                },
              ].map((metric) => (
                <div key={metric.label}>
                  <div className="font-mono text-2xl font-bold tracking-tight text-zinc-950 dark:text-white">
                    {metric.value}
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                    {metric.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="border-t border-zinc-200 pt-4 dark:border-[#222227]">
            {jobs.length === 0 ? (
              <p className="py-3 text-xs text-zinc-600 dark:text-zinc-400">
                No background jobs recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {jobs.slice(0, 4).map((job) => (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs dark:border-white/[0.06] dark:bg-[#16181D]"
                    key={job.id}
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-[#090D16] dark:text-white">
                        {job.type}
                      </span>
                      <span className="ml-2 text-slate-500 dark:text-zinc-400">
                        {job.errorSummary
                          ? job.errorSummary
                          : `Retries: ${job.retryCount}`}
                      </span>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        job.status === "FAILED"
                          ? "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                          : job.status === "COMPLETED"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                            : "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </article>

        <article
          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#121417] xl:col-span-5"
          id="audit-events"
        >
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white">
              Recent queue &amp; audit activity
            </h2>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              Latest verification dossiers, integrity audits, and worker jobs
            </p>
          </div>
          <div className="my-3 space-y-2">
            {activityFeed.length === 0 ? (
              <p className="py-5 text-center text-xs text-zinc-500">
                No recent governance or worker events recorded yet.
              </p>
            ) : filteredEvents.length > 0 ? (
              filteredEvents.map((event) => {
                const Icon = event.icon;
                const toneClasses = {
                  success:
                    "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#1A3D2C] dark:bg-[#13281E] dark:text-emerald-400",
                  danger:
                    "border-rose-300 bg-rose-50 text-rose-800 dark:border-[#482026] dark:bg-[#2E181D] dark:text-rose-400",
                  warning:
                    "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#442B1A] dark:bg-[#2B1D14] dark:text-[#E5933A]",
                }[event.tone];
                return (
                  <Link
                    className="group flex items-center justify-between gap-2 rounded-lg p-2 transition hover:bg-slate-50 dark:hover:bg-[#1a1a1e]"
                    href={event.href}
                    key={event.id}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full border ${toneClasses}`}
                      >
                        <Icon aria-hidden="true" className="size-3.5" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-zinc-950 transition group-hover:text-[#B94F0B] dark:text-white dark:group-hover:text-[#E5933A]">
                          {event.title}
                        </div>
                        <div className="truncate text-xs text-zinc-500">
                          {event.subtitle} · {event.time}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-zinc-500 transition group-hover:text-zinc-800 dark:group-hover:text-zinc-300"
                    />
                  </Link>
                );
              })
            ) : (
              <p className="py-5 text-center text-xs text-zinc-500">
                No activity items match “{searchTerm}”.
              </p>
            )}
          </div>
        </article>
      </section>

      <footer className="flex flex-col items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-white/[0.08] dark:text-zinc-500 sm:flex-row">
        <div className="flex items-center gap-1.5">
          <span>TalentGraph governance shell</span>
          <span>•</span>
          <span>Live admin API telemetry</span>
        </div>
        <div className="flex items-center gap-2">
          <CircleHelp aria-hidden="true" className="size-3.5" />
          <span>Need help? Contact platform security</span>
          <BadgeCheck aria-hidden="true" className="ml-1 size-3.5" />
        </div>
      </footer>
    </div>
  );
}
