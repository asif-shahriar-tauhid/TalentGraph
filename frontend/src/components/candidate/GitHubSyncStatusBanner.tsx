"use client";

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
} from "lucide-react";
import type { GitHubSyncActiveJob } from "@/types";

interface GitHubSyncStatusBannerProps {
  activeJob?: GitHubSyncActiveJob | null;
  className?: string;
}

function WarningsCallout({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;

  return (
    <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <div className="flex items-start gap-2">
        <AlertTriangle
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400"
        />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold">Sync warnings</p>
          <ul className="list-disc space-y-1 pl-4">
            {warnings.map((warning, idx) => (
              <li key={`${idx}-${warning}`} className="break-words leading-relaxed">
                {warning}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function GitHubSyncStatusBanner({
  activeJob,
  className = "",
}: GitHubSyncStatusBannerProps) {
  if (!activeJob) return null;

  const { status, progress, summary, errorSummary } = activeJob;

  if (status === "PENDING" || status === "PROCESSING") {
    const totalRepos = progress?.totalRepos ?? 0;
    const completedRepos = progress?.completedRepos ?? 0;
    const cachedRepos = progress?.cachedRepos ?? 0;
    const warnings = progress?.warnings ?? [];
    const progressPct =
      totalRepos > 0
        ? Math.min(100, Math.max(4, Math.round((completedRepos / totalRepos) * 100)))
        : 8;

    return (
      <div
        role="status"
        aria-live="polite"
        className={`min-w-0 rounded-xl border border-orange-300/80 bg-orange-50/70 p-4 text-[#090D16] dark:border-orange-500/30 dark:bg-[#121417] dark:text-white ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <LoaderCircle
              aria-hidden="true"
              className="size-4 shrink-0 animate-spin text-[#E85D04] dark:text-[#F97316]"
            />
            <p className="min-w-0 break-words text-sm font-semibold">
              {progress?.stage ||
                (status === "PENDING"
                  ? "Queued for repository analysis"
                  : "Analyzing selected repositories")}
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-orange-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-[#B94F0B] dark:border-orange-500/30 dark:bg-[#0B0C0E] dark:text-orange-300">
            {status === "PENDING" ? "Queued" : "In Progress"}
          </span>
        </div>

        {progress && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-zinc-300">
              <span className="font-mono font-semibold tabular-nums">
                {completedRepos} / {totalRepos} repositories
                {cachedRepos > 0 ? ` · ${cachedRepos} cached` : ""}
              </span>
              {progress.currentRepo && (
                <span className="min-w-0 break-all rounded bg-white/80 px-2 py-0.5 font-mono text-xs text-slate-800 dark:bg-[#0B0C0E] dark:text-zinc-200">
                  Analyzing: {progress.currentRepo}
                </span>
              )}
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-orange-200/70 dark:bg-white/10"
              role="progressbar"
              aria-label="GitHub repository sync progress"
              aria-valuemin={0}
              aria-valuemax={Math.max(1, totalRepos)}
              aria-valuenow={completedRepos}
            >
              <div
                className="h-full rounded-full bg-[#E85D04] transition-all duration-300 dark:bg-[#F97316]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        <WarningsCallout warnings={warnings} />
      </div>
    );
  }

  if (status === "FAILED") {
    return (
      <div
        role="alert"
        className={`min-w-0 rounded-xl border border-red-300 bg-red-50 p-4 text-red-950 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200 ${className}`}
      >
        <div className="flex items-start gap-2.5">
          <AlertCircle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-red-700 dark:text-red-400"
          />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-semibold">GitHub sync failed</p>
            <p className="break-words text-xs leading-relaxed">
              {errorSummary ||
                "An unexpected error occurred during GitHub synchronization."}
            </p>
            <p className="text-xs font-medium text-red-800 dark:text-red-300">
              Failed syncs do not consume your monthly sync quota.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (status === "COMPLETED" && summary) {
    return (
      <div
        role="status"
        className={`min-w-0 rounded-xl border border-emerald-300 bg-emerald-50/80 p-3.5 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 ${className}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-emerald-700 dark:text-emerald-400"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Last GitHub sync completed</p>
              <p className="mt-0.5 text-xs tabular-nums">
                {summary.verifiedSkillsCount} verified skills ·{" "}
                {summary.reposAnalyzed} repos analyzed
                {summary.reposFromCache > 0
                  ? ` · ${summary.reposFromCache} from cache`
                  : ""}
              </p>
            </div>
          </div>
          {summary.completedAt && (
            <span className="text-xs text-emerald-800 dark:text-emerald-300">
              {new Date(summary.completedAt).toLocaleString()}
            </span>
          )}
        </div>
        <WarningsCallout warnings={summary.warnings ?? []} />
      </div>
    );
  }

  return null;
}
