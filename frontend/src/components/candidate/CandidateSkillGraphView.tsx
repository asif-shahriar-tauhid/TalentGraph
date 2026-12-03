"use client";

import {
  Activity,
  AlertCircle,
  BrainCircuit,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Code2,
  Cpu,
  FileUp,
  GitBranch,
  GitFork,
  Lightbulb,
  LoaderCircle,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  Target,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useGithubSyncStatus, useSyncGithubRepos } from "@/hooks";
import { useAuth } from "@/providers/authProvider";

const skillAxes = [
  "Go Concurrency",
  "Distributed Consensus",
  "Network & gRPC",
  "System Memory Safety",
  "DB & KV Engines",
  "Linux Kernel & eBPF",
] as const;

const evidenceFilters = [
  "All Verified Skills",
  "Languages & Runtimes",
  "Distributed Systems",
  "OS & Low-Level",
  "Databases & Storage",
] as const;

type EvidenceFilter = (typeof evidenceFilters)[number];

const evidenceFilterStyles: Record<
  EvidenceFilter,
  { icon: LucideIcon; iconClassName: string; countClassName: string }
> = {
  "All Verified Skills": {
    icon: Radar,
    iconClassName: "text-orange-600 dark:text-orange-400",
    countClassName: "bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300",
  },
  "Languages & Runtimes": {
    icon: Code2,
    iconClassName: "text-sky-600 dark:text-sky-400",
    countClassName: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  },
  "Distributed Systems": {
    icon: GitFork,
    iconClassName: "text-emerald-700 dark:text-emerald-400",
    countClassName: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  },
  "OS & Low-Level": {
    icon: Activity,
    iconClassName: "text-amber-700 dark:text-amber-400",
    countClassName: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  },
  "Databases & Storage": {
    icon: Cpu,
    iconClassName: "text-indigo-700 dark:text-indigo-400",
    countClassName: "bg-indigo-100 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300",
  },
};

const roleOptions = [
  "Backend Engineer",
  "Systems Engineer",
  "Platform Engineer",
  "Distributed Systems Engineer",
] as const;

const skillDomains: Array<{
  title: string;
  badge: string;
  subtitle: string;
  icon: LucideIcon;
  iconClassName: string;
  articleClassName: string;
  badgeClassName: string;
}> = [
  {
    title: "Distributed Consensus & Raft Protocol",
    badge: "Unverified",
    subtitle:
      "No connected repositories yet • Log replication, dynamic leader election & state machines",
    icon: GitFork,
    iconClassName:
      "border-sky-500/30 bg-sky-500/15 text-sky-600 dark:text-sky-400",
    articleClassName: "border-slate-200 dark:border-white/[0.08]",
    badgeClassName:
      "border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  },
  {
    title: "Linux Kernel & eBPF Telemetry",
    badge: "Awaiting Evidence",
    subtitle:
      "Connect repository traces or CV claims to evaluate kernel telemetry",
    icon: Activity,
    iconClassName:
      "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400",
    articleClassName:
      "border-amber-500/40 border-l-4 dark:border-amber-500/40",
    badgeClassName:
      "border border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-400",
  },
  {
    title: "System Memory Safety & Garbage Collection Tuning",
    badge: "Unverified",
    subtitle:
      "No escape analysis benchmarks or memory profiling evidence linked yet",
    icon: Cpu,
    iconClassName:
      "border-emerald-500/30 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    articleClassName: "border-slate-200 dark:border-white/[0.08]",
    badgeClassName:
      "border border-blue-500/30 bg-blue-500/15 text-blue-700 dark:text-blue-400",
  },
];

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/[0.08] dark:bg-[#121417]";

const secondaryButtonClassName =
  "gap-2 border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-white/15 dark:bg-[#121417] dark:text-slate-100 dark:hover:bg-[#1b1e22]";

function getRadarPoints(scale: number) {
  const centerX = 120;
  const centerY = 110;
  const radius = 82 * scale;

  return skillAxes
    .map((_, index) => {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / skillAxes.length;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

function RadarChart() {
  return (
    <div className="relative mx-auto w-full max-w-[340px]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(249,115,22,0.12),transparent_65%)]"
      />
      <svg
        viewBox="0 0 240 220"
        className="relative h-auto w-full"
        role="img"
        aria-labelledby="radar-chart-title radar-chart-description"
      >
        <title id="radar-chart-title">Uninitialized six-axis skill radar</title>
        <desc id="radar-chart-description">
          The chart is an empty six-axis grid. Skill scores will appear after
          evidence is analyzed.
        </desc>
        {[0.2, 0.4, 0.6, 0.8, 1].map((scale) => (
          <polygon
            key={scale}
            points={getRadarPoints(scale)}
            fill="none"
            className="stroke-slate-300 dark:stroke-[#3F3F46]"
            strokeWidth="1"
          />
        ))}
        {skillAxes.map((axis, index) => {
          const angle = -Math.PI / 2 + (index * Math.PI * 2) / skillAxes.length;
          const endX = 120 + Math.cos(angle) * 82;
          const endY = 110 + Math.sin(angle) * 82;

          return (
            <line
              key={axis}
              x1="120"
              y1="110"
              x2={endX}
              y2={endY}
              className="stroke-slate-300 dark:stroke-[#3F3F46]"
              strokeWidth="1"
            />
          );
        })}
        <circle
          cx="120"
          cy="110"
          r="3.5"
          className="fill-orange-500"
        />
      </svg>
    </div>
  );
}

export function CandidateSkillGraphView() {
  const { user } = useAuth();
  const {
    data: syncStatus,
    isError: isSyncStatusError,
    isLoading: isSyncStatusLoading,
  } = useGithubSyncStatus(Boolean(user));
  const {
    mutate: triggerSync,
    isPending: isSyncPending,
  } = useSyncGithubRepos();

  const [selectedRole, setSelectedRole] = useState("");
  const [selectedFilter, setSelectedFilter] =
    useState<EvidenceFilter>("All Verified Skills");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState("relevance");
  const [isEmptyStateExpanded, setIsEmptyStateExpanded] = useState(false);
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null);
  const [analysisMessage, setAnalysisMessage] = useState("");

  const quotaRemaining = syncStatus?.data?.quotaDetails?.remaining ?? 0;
  const canStartSync =
    !isSyncStatusLoading &&
    !isSyncStatusError &&
    quotaRemaining > 0 &&
    !isSyncPending;

  const visibleEvidence = useMemo(
    () =>
      [] as Array<{
        name: string;
        category: EvidenceFilter;
      }>,
    [],
  );
  const filteredEvidence = visibleEvidence
    .filter(
      (item) =>
        selectedFilter === "All Verified Skills" ||
        item.category === selectedFilter,
    )
    .filter((item) =>
      item.name.toLowerCase().includes(searchQuery.trim().toLowerCase()),
    )
    .sort((first, second) =>
      sortOrder === "name"
        ? first.name.localeCompare(second.name)
        : 0,
    );

  const handleAnalyze = () => {
    setAnalysisMessage("");
    if (!canStartSync) {
      setAnalysisMessage(
        isSyncStatusError
          ? "GitHub sync status could not be loaded. Try again shortly or manage your repositories in your profile."
          : isSyncStatusLoading
            ? "Checking your repository sync availability..."
            : quotaRemaining <= 0
              ? "Your GitHub sync quota is used for this month. You can still upload a CV from your profile."
              : "A repository sync is already in progress.",
      );
      return;
    }

    triggerSync(undefined, {
      onSuccess: () => {
        setAnalysisMessage(
          "Proofline analysis has been queued. Your SkillGraph will update when processing is complete.",
        );
      },
    });
  };

  return (
    <div className="min-w-0 space-y-4 overflow-x-clip sm:space-y-5">
      <header className="flex min-w-0 flex-col gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            Candidate / SkillGraph
          </p>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
              Candidate SkillGraph
            </h1>
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
              <span>No repositories synced yet</span>
            </span>
          </div>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
            Review evidence-backed skills and source prooflines. No skill
            evidence is available until your sources are connected and analyzed.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap gap-2 sm:shrink-0">
          <Button
            type="button"
            onClick={handleAnalyze}
            disabled={isSyncPending}
            className="gap-2 bg-[#F97316] text-xs font-semibold text-zinc-950 hover:bg-[#E85D04] disabled:opacity-60 dark:text-[#18181B]"
          >
            {isSyncPending ? (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            ) : (
              <BrainCircuit aria-hidden="true" className="size-4" />
            )}
            {isSyncPending ? "Analyzing..." : "Analyze Prooflines"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => triggerSync()}
            disabled={isSyncPending}
            className={secondaryButtonClassName}
          >
            <RefreshCw
              aria-hidden="true"
              className="size-4 text-orange-600 dark:text-orange-400"
            />
            Sync Repository
          </Button>
        </div>
      </header>

      {analysisMessage && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:border-white/10 dark:bg-[#14171a] dark:text-slate-200"
        >
          {analysisMessage}
        </p>
      )}
      {isSyncStatusError && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          GitHub sync availability could not be loaded. Repository sync is
          unavailable until the status can be confirmed.
        </p>
      )}

      <section
        aria-label="Skill overview and job comparison"
        className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12"
      >
        <article className={`${cardClassName} lg:col-span-7`}>
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Radar
                  aria-hidden="true"
                  className="size-5 shrink-0 text-orange-500"
                />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Normalized Competency Radar
                </h2>
              </div>
              <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
                Six core systems engineering dimensions, scored from verified
                evidence.
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-300">
              Not yet analyzed
            </span>
          </div>

          <div className="mt-4 grid min-w-0 grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            <RadarChart />
            <ul className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-1">
              {skillAxes.map((axis) => (
                <li
                  key={axis}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-2 dark:bg-[#0B0C0E]"
                >
                  <span className="min-w-0 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {axis}
                  </span>
                  <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    -- / 100
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-3 border-t border-slate-200 pt-3 text-xs leading-relaxed text-slate-600 dark:border-white/10 dark:text-zinc-400">
            Scores are uninitialized, not zero: no connected evidence has been
            analyzed yet.
          </p>
        </article>

        <article className={`${cardClassName} flex flex-col lg:col-span-5`}>
          <div className="flex items-center gap-2">
            <ChartNoAxesColumn
              aria-hidden="true"
              className="size-5 shrink-0 text-sky-500"
            />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Compare for a Job
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Select a role to see evidence coverage when role requirements and
            your SkillGraph are available.
          </p>

          <label
            htmlFor="skillgraph-role"
            className="mt-4 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Target role
          </label>
          <select
            id="skillgraph-role"
            value={selectedRole}
            onChange={(event) => setSelectedRole(event.target.value)}
            className="mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus-visible:border-orange-600 focus-visible:ring-2 focus-visible:ring-orange-500/30 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-slate-100"
          >
            <option value="">Select a target role to compare...</option>
            {roleOptions.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>

          <div className="mt-5 space-y-4">
            {[
              { label: "Evidence coverage", value: 0 },
              { label: "Role requirement match", value: 0 },
            ].map((item) => (
              <div key={item.label}>
                <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                  <span
                    className={
                      item.label === "Evidence coverage"
                        ? "text-sky-700 dark:text-sky-400"
                        : "text-emerald-700 dark:text-emerald-400"
                    }
                  >
                    {item.label}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {item.value}%
                  </span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
                  role="progressbar"
                  aria-label={item.label}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={item.value}
                >
                  <div                   className="h-full w-0 rounded-full bg-orange-600 dark:bg-orange-400" />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-auto pt-5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
            {selectedRole
              ? `Comparison data for ${selectedRole} will appear when evidence and role requirements are linked.`
              : "Percentile comparison is unavailable until you select a role and evidence is linked."}
          </p>
        </article>
      </section>

      <section aria-labelledby="evidence-matrix-title" className={cardClassName}>
        <div className="flex min-w-0 flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <GitFork
                aria-hidden="true"
                className="size-5 shrink-0 text-orange-500"
              />
              <h2
                id="evidence-matrix-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Evidence Matrix &amp; AST Prooflines
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Every verified skill should trace back to a source you can review.
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
            <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
              <span className="sr-only">Search skills or prooflines</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search skills or prooflines"
                className="min-h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus-visible:border-orange-600 focus-visible:ring-2 focus-visible:ring-orange-500/30 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-slate-100 dark:placeholder:text-zinc-500"
              />
            </label>
            <label className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-xs font-medium text-slate-700 dark:text-slate-300">
                Sort
              </span>
              <select
                aria-label="Sort evidence"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 outline-none focus-visible:border-orange-600 focus-visible:ring-2 focus-visible:ring-orange-500/30 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-slate-100 sm:flex-none"
              >
                <option value="relevance">Relevance</option>
                <option value="name">Skill name</option>
              </select>
            </label>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter evidence by category"
          className="-mx-1 mt-4 flex min-w-0 gap-2 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]"
        >
          {evidenceFilters.map((filter) => {
            const { icon: Icon, iconClassName, countClassName } =
              evidenceFilterStyles[filter];
            const isSelected = selectedFilter === filter;

            return (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedFilter(filter)}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                  isSelected
                    ? "border-orange-500 bg-orange-500 text-zinc-950 dark:text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-300 dark:hover:bg-[#1b1e22]"
                }`}
              >
                <Icon
                  aria-hidden="true"
                  className={`size-3.5 shrink-0 ${
                    isSelected ? "text-zinc-950 dark:text-white" : iconClassName
                  }`}
                />
                <span>{filter}</span>
                <span
                  className={`rounded px-1 py-0.5 text-[10px] leading-none ${
                    isSelected ? "bg-white/15 text-zinc-950 dark:text-white" : countClassName
                  }`}
                >
                  0
                </span>
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          className="mt-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/80 px-4 py-8 text-center dark:border-white/15 dark:bg-[#0B0C0E]/70 sm:px-6"
        >
          <span className="mx-auto flex size-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-[#14171a] dark:text-slate-300">
            {searchQuery ? (
              <Search aria-hidden="true" className="size-5" />
            ) : (
              <Code2 aria-hidden="true" className="size-5" />
            )}
          </span>
          <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">
            {filteredEvidence.length === 0 && searchQuery.trim()
              ? "No prooflines match your search"
              : "No AST prooflines yet"}
          </h3>
          <p className="mx-auto mt-1.5 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
            {searchQuery.trim()
              ? `There are no verified skills matching “${searchQuery.trim()}” in ${selectedFilter.toLowerCase()}.`
              : "Connect GitHub repositories or upload a CV in your profile to generate evidence-backed skill prooflines."}
          </p>
          {!searchQuery.trim() && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button
                render={<Link href="/candidate/profile" />}
                nativeButton={false}
                size="sm"
                className="gap-2 bg-[#F97316] text-xs font-semibold text-zinc-950 hover:bg-[#E85D04] dark:text-[#18181B]"
              >
                <GitBranch aria-hidden="true" className="size-4" />
                Connect repositories
              </Button>
              <Button
                render={<Link href="/candidate/profile" />}
                nativeButton={false}
                size="sm"
                variant="outline"
                className={secondaryButtonClassName}
              >
                <FileUp aria-hidden="true" className="size-4" />
                Upload a CV
              </Button>
            </div>
          )}
          {searchQuery.trim() && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSearchQuery("")}
              className={`mt-4 ${secondaryButtonClassName}`}
            >
              Clear search
            </Button>
          )}
          <div className="mx-auto mt-5 max-w-xl border-t border-slate-200 pt-3 text-left dark:border-white/10">
            <button
              type="button"
              aria-expanded={isEmptyStateExpanded}
              onClick={() =>
                setIsEmptyStateExpanded((isExpanded) => !isExpanded)
              }
              className="flex min-h-9 w-full items-center justify-between gap-3 text-left text-xs font-semibold text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-slate-300"
            >
              <span className="inline-flex items-center gap-2">
                <CircleHelp aria-hidden="true" className="size-4" />
                How are prooflines generated?
              </span>
              {isEmptyStateExpanded ? (
                <ChevronUp aria-hidden="true" className="size-4" />
              ) : (
                <ChevronDown aria-hidden="true" className="size-4" />
              )}
            </button>
            {isEmptyStateExpanded && (
              <p className="pt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                SkillGraph prooflines are created from connected source
                material, such as selected GitHub repositories and an uploaded
                CV. Source details appear only after analysis has produced
                verifiable evidence.
              </p>
            )}
          </div>
          <p className="sr-only" aria-live="polite">
            {filteredEvidence.length} evidence items shown. Sort order:{" "}
            {sortOrder}.
          </p>
        </div>
      </section>

      <section
        aria-label="Skill domain details"
        className="space-y-3"
      >
        {skillDomains.map((domain) => {
          const Icon = domain.icon;
          const isExpanded = expandedSkill === domain.title;
          const panelId = `skill-domain-${domain.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")}`;

          return (
            <article
              key={domain.title}
              className={`min-w-0 overflow-hidden rounded-xl border bg-white shadow-sm dark:bg-[#121417] ${domain.articleClassName}`}
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={panelId}
                onClick={() =>
                  setExpandedSkill(isExpanded ? null : domain.title)
                }
                className="flex min-h-20 w-full min-w-0 flex-col gap-3 p-3 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500 dark:hover:bg-[#191c20] sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-4"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex size-10 shrink-0 items-center justify-center rounded-lg border ${domain.iconClassName}`}
                  >
                    <Icon aria-hidden="true" className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {domain.title}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${domain.badgeClassName}`}
                      >
                        {domain.badge}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                      {domain.subtitle}
                    </span>
                  </span>
                </span>
                <span className="flex shrink-0 items-center justify-between gap-4 pl-[52px] sm:justify-end sm:pl-0">
                  <span className="whitespace-nowrap text-right">
                    <span className="font-mono text-lg font-bold tabular-nums text-slate-800 dark:text-slate-200">
                      --
                    </span>
                    <span className="font-mono text-xs text-slate-600 dark:text-zinc-400">
                      {" "}
                      / 100
                    </span>
                  </span>
                  {isExpanded ? (
                    <ChevronUp
                      aria-hidden="true"
                      className="size-5 text-slate-600 dark:text-zinc-400"
                    />
                  ) : (
                    <ChevronDown
                      aria-hidden="true"
                      className="size-5 text-slate-600 dark:text-zinc-400"
                    />
                  )}
                </span>
              </button>
              {isExpanded && (
                <div
                  id={panelId}
                  className="border-t border-slate-200 bg-slate-50 px-4 py-4 dark:border-white/10 dark:bg-[#0B0C0E]"
                >
                  <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                    No verified prooflines are available for this domain yet.
                    Connect repositories or upload a CV to evaluate it from
                    evidence.
                  </p>
                  <Link
                    href="/candidate/profile"
                    className="mt-3 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-orange-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-orange-300"
                  >
                    <GitBranch aria-hidden="true" className="size-4" />
                    Connect evidence sources
                  </Link>
                </div>
              )}
            </article>
          );
        })}
      </section>

      <section
        aria-labelledby="improvement-roadmap-title"
        className={`${cardClassName} space-y-4 sm:p-5`}
      >
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-600 dark:text-orange-400">
              <Lightbulb aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
            <h2
              id="improvement-roadmap-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Evidence-Grounded Skill Improvement Roadmap
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              Powered by RAG analysis on your connected code ASTs and active
              role requirements
            </p>
            </div>
          </div>
          <span className="inline-flex min-h-8 max-w-full items-center self-start rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-300 sm:self-center">
            Target: {selectedRole || "No Role Selected"}
          </span>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
          <article className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#0B0C0E]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <TrendingUp
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-amber-500"
                />
                <h3 className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                  Connect Evidence for Kernel &amp; Telemetry Gap Analysis
                </h3>
              </div>
              <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                Awaiting evidence
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              Personalized analysis will be available after source evidence is
              connected and verified.
            </p>
            <div
              role="status"
              aria-label="Evidence score unavailable until evidence is connected"
              className="mt-3 flex items-baseline justify-between gap-2 text-xs"
            >
              <span className="text-slate-600 dark:text-zinc-400">
                Evidence score
              </span>
              <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                --
              </span>
            </div>
            <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#141414]">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Concrete Next Action:
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                Connect a GitHub repository or upload a CV in your profile to
                establish evidence for kernel and telemetry skills.
              </p>
              <Button
                render={<Link href="/candidate/profile" />}
                nativeButton={false}
                size="sm"
                variant="outline"
                className={`mt-3 ${secondaryButtonClassName} text-orange-600 hover:text-orange-500 dark:text-orange-400 dark:hover:text-orange-300`}
              >
                <GitBranch aria-hidden="true" className="size-4" />
                Connect evidence
              </Button>
            </div>
          </article>

          <article className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#0B0C0E]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <Target
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-sky-500"
                />
                <h3 className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                  Link Target Role to Unlock AST Improvement Actions
                </h3>
              </div>
              <span className="shrink-0 rounded-full bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-700 dark:text-sky-400">
                {selectedRole ? "Role selected" : "Role not selected"}
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              Role-specific recommendations will appear when a target role and
              your verified evidence are linked.
            </p>
            <div
              role="status"
              aria-label="Role match unavailable until a role and evidence are linked"
              className="mt-3 flex items-baseline justify-between gap-2 text-xs"
            >
              <span className="text-slate-600 dark:text-zinc-400">
                Role match
              </span>
              <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                --
              </span>
            </div>
            <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#141414]">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Concrete Next Action:
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                Choose a target role in Compare for a Job to link its
                requirements to your evidence.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  document.getElementById("skillgraph-role")?.focus()
                }
                className={`mt-3 ${secondaryButtonClassName} text-sky-600 hover:text-sky-500 dark:text-sky-400 dark:hover:text-sky-300`}
              >
                <ChartNoAxesColumn aria-hidden="true" className="size-4" />
                Choose target role
              </Button>
            </div>
          </article>
        </div>
        <div className="flex min-w-0 items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0B0C0E]">
          <ShieldCheck
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-slate-600 dark:text-slate-300"
          />
          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            Suggestions are grounded strictly in your connected evidence and job
            requirements. TalentGraph never promises employment outcomes or
            sells score upgrades.
          </p>
        </div>
      </section>

      <footer className="flex min-w-0 flex-col items-center justify-between gap-2 px-1 py-2 text-center text-xs text-slate-600 dark:text-zinc-400 sm:flex-row sm:text-left">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-emerald-500"
          />
          <span>TalentGraph Evidence Engine • AST Proofline v2.4</span>
        </div>
        <p className="max-w-2xl leading-relaxed sm:text-right">
          Applications reuse cached repository evidence with zero sync quota
          drain
        </p>
      </footer>
    </div>
  );
}
