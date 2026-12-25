"use client";

import {
  AlertCircle,
  AlertTriangle,
  Award,
  BookOpen,
  BrainCircuit,
  ChartNoAxesColumn,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Code2,
  Cpu,
  ExternalLink,
  FileUp,
  GitBranch,
  GitFork,
  Layers,
  Lightbulb,
  LoaderCircle,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  useCandidateSkillEvidence,
  useCandidateSkillGraph,
  useGithubSyncStatus,
  usePublicJobs,
  useSkillGapsForJob,
  useSyncGithubRepos,
} from "@/hooks";
import { useAuth } from "@/providers/authProvider";
import type {
  SkillDossier,
  SkillGraphNode,
  SkillPercentileResult,
} from "@/types";
import { GitHubSyncStatusBanner } from "./GitHubSyncStatusBanner";

const cardClassName =
  "min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/[0.08] dark:bg-[#121417]";
const secondaryButtonClassName =
  "gap-2 border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-white/15 dark:bg-[#121417] dark:text-slate-100 dark:hover:bg-[#1b1e22]";

function getPolygonPoints(scores: number[], maxRadius = 82) {
  const centerX = 120;
  const centerY = 110;
  const count = scores.length;
  return scores
    .map((score, index) => {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
      const radius = maxRadius * Math.max(0.05, Math.min(1, score / 100));
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

function getGridPolygon(count: number, scale: number) {
  const centerX = 120;
  const centerY = 110;
  const radius = 82 * scale;
  return Array.from({ length: count })
    .map((_, index) => {
      const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

function SkillRadarChart({ nodes }: { nodes: SkillGraphNode[] }) {
  const axisCount = Math.max(3, Math.min(6, nodes.length || 6));
  const chartNodes = nodes.slice(0, axisCount);
  const hasData = chartNodes.length >= 3;
  const scores = hasData
    ? chartNodes.map((n) => n.overallScore)
    : Array.from({ length: axisCount }, () => 0);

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
        <title id="radar-chart-title">
          {hasData ? "Verified skill competency radar" : "Uninitialized skill radar"}
        </title>
        <desc id="radar-chart-description">
          {hasData
            ? `Radar chart showing top ${chartNodes.length} verified competencies.`
            : "The chart is empty until at least 3 verified skills are extracted."}
        </desc>
        {[0.2, 0.4, 0.6, 0.8, 1].map((scale) => (
          <polygon
            key={scale}
            points={getGridPolygon(axisCount, scale)}
            fill="none"
            className="stroke-slate-300 dark:stroke-[#3F3F46]"
            strokeWidth="1"
          />
        ))}
        {Array.from({ length: axisCount }).map((_, index) => {
          const angle = -Math.PI / 2 + (index * Math.PI * 2) / axisCount;
          const endX = 120 + Math.cos(angle) * 82;
          const endY = 110 + Math.sin(angle) * 82;

          return (
            <line
              key={index}
              x1="120"
              y1="110"
              x2={endX}
              y2={endY}
              className="stroke-slate-300 dark:stroke-[#3F3F46]"
              strokeWidth="1"
            />
          );
        })}
        {hasData ? (
          <>
            <polygon
              points={getPolygonPoints(scores)}
              className="fill-[#F97316]/25 stroke-[#F97316]"
              strokeWidth="2"
            />
            {scores.map((score, index) => {
              const angle = -Math.PI / 2 + (index * Math.PI * 2) / axisCount;
              const radius = 82 * Math.max(0.05, Math.min(1, score / 100));
              const cx = 120 + Math.cos(angle) * radius;
              const cy = 110 + Math.sin(angle) * radius;
              return (
                <circle
                  key={chartNodes[index]?.skillId ?? index}
                  cx={cx}
                  cy={cy}
                  r="3.5"
                  className="fill-[#F97316]"
                />
              );
            })}
          </>
        ) : (
          <circle cx="120" cy="110" r="3.5" className="fill-orange-500" />
        )}
      </svg>
    </div>
  );
}

function formatPercentileBadge(percentile: SkillPercentileResult): string {
  if (percentile.badge) return percentile.badge;
  if (percentile.isAvailable && percentile.percentile !== null) {
    return `Ahead of ${percentile.percentile}% of peers`;
  }
  return "Verified · Building peer pool";
}

function toFifteenScale(rawScore: number): number {
  const safe = Number.isFinite(rawScore) ? rawScore : 0;
  const clamped = Math.min(10, Math.max(0, safe));
  return Math.round(clamped * 1.5 * 10) / 10;
}

function formatScaledScore(scaledScore: number): string {
  return Number.isInteger(scaledScore)
    ? String(scaledScore)
    : scaledScore.toFixed(1);
}

function SkillDossierPanel({
  dossier,
  scoredByModel,
  isFallbackScored,
  lastSyncedAt,
}: {
  dossier: SkillDossier;
  scoredByModel?: string | null;
  isFallbackScored?: boolean;
  lastSyncedAt?: string | null;
}) {
  const rubricItems = [
    { label: "Code Quality", value: dossier.rubricBreakdown.codeQuality },
    {
      label: "Logical Problem Solving",
      value: dossier.rubricBreakdown.logicalProblemSolving,
    },
    { label: "Topic Depth", value: dossier.rubricBreakdown.topicDepth },
    {
      label: "Engineering Rigor",
      value: dossier.rubricBreakdown.engineeringRigor,
    },
    {
      label: "Architecture & Creativity",
      value: dossier.rubricBreakdown.architectureCreativity,
    },
  ];

  const gitMetricItems = [
    {
      label: "Authored Substance",
      value: dossier.gitMetricsBreakdown.authoredSubstance,
    },
    {
      label: "Iterative Depth",
      value: dossier.gitMetricsBreakdown.iterativeDepth,
    },
    {
      label: "Verified Concept Breadth",
      value: dossier.gitMetricsBreakdown.verifiedConceptBreadth,
    },
    { label: "Recency", value: dossier.gitMetricsBreakdown.recency },
  ];

  const insights = [
    {
      title: "Quality Summary",
      text: dossier.qualitySummary,
      icon: Award,
    },
    {
      title: "Architectural Thinking",
      text: dossier.architecturalThinking,
      icon: Layers,
    },
    {
      title: "Logical Depth",
      text: dossier.logicalDepth,
      icon: Cpu,
    },
    {
      title: "Creativity Highlights",
      text: dossier.creativityHighlights,
      icon: Sparkles,
    },
  ].filter((item) => Boolean(item.text?.trim()));

  const normalizedModel = scoredByModel?.trim().toLowerCase() ?? "";
  const hasLlmModel =
    normalizedModel.length > 0 &&
    normalizedModel !== "none" &&
    normalizedModel !== "deterministic";
  const showDeterministicFallbackBadge =
    dossier.usedDeterministicFallback === true ||
    (Boolean(isFallbackScored) && !hasLlmModel);

  return (
    <div className="min-w-0 space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#0B0C0E]">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[#090D16] dark:text-white">
              Evidence Dossier
            </h3>
            {dossier.rubricVersion && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700 dark:bg-[#121417] dark:text-zinc-300">
                {dossier.rubricVersion}
              </span>
            )}
            {showDeterministicFallbackBadge && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-300">
                <AlertTriangle aria-hidden="true" className="size-3" />
                Deterministic fallback score
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
            {dossier.repoCount} {dossier.repoCount === 1 ? "repo" : "repos"} ·{" "}
            {dossier.verifiedEvidenceCount} verified prooflines
            {lastSyncedAt
              ? ` · Synced ${new Date(lastSyncedAt).toLocaleDateString()}`
              : ""}
            {scoredByModel ? ` · Model: ${scoredByModel}` : ""}
          </p>
        </div>
        <span className="shrink-0 rounded-md border border-orange-300 bg-orange-50 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[#B94F0B] dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300">
          Final: {Math.round(dossier.finalScore)} / 100
        </span>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-3">
        <div className="min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#121417]">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
              Rubric Breakdown
            </span>
            <span className="font-mono text-xs font-bold tabular-nums text-[#E85D04] dark:text-[#F97316]">
              {Math.round(dossier.rubricScore)} / 75
            </span>
          </div>
          <ul className="space-y-2">
            {rubricItems.map((item) => {
              const scaled = toFifteenScale(item.value);
              const pct = Math.min(100, Math.max(0, (scaled / 15) * 100));
              return (
                <li key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate text-slate-600 dark:text-zinc-400">
                      {item.label}
                    </span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                      {formatScaledScore(scaled)} / 15
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#E85D04] dark:bg-[#F97316]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#121417]">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
              Git Metrics
            </span>
            <span className="font-mono text-xs font-bold tabular-nums text-[#E85D04] dark:text-[#F97316]">
              {Math.round(dossier.gitMetricsBreakdown.total)} / 25
            </span>
          </div>
          <ul className="space-y-2">
            {gitMetricItems.map((metric) => (
              <li
                key={metric.label}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="min-w-0 truncate text-slate-600 dark:text-zinc-400">
                  {metric.label}
                </span>
                <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                  {Number(metric.value.toFixed(1))}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex min-w-0 flex-col justify-between rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#121417]">
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-800 dark:text-zinc-200">
              Score Composition
            </span>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600 dark:text-zinc-400">
                Multi-Repo Bonus
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 font-mono font-bold tabular-nums text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300">
                +{Number(dossier.multiRepoBonus.toFixed(1))} (max +8)
              </span>
            </div>
          </div>
          <div className="mt-4 border-t border-slate-200 pt-3 dark:border-white/10">
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              Final Verified Score
            </p>
            <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-[#E85D04] dark:text-[#F97316]">
              {Math.round(dossier.finalScore)} / 100
            </p>
          </div>
        </div>
      </div>

      {insights.length > 0 && (
        <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
          {insights.map((insight) => {
            const Icon = insight.icon;
            return (
              <div
                key={insight.title}
                className="min-w-0 rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 dark:border-white/[0.08] dark:bg-[#121417]"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#090D16] dark:text-slate-100">
                  <Icon
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-[#E85D04] dark:text-[#F97316]"
                  />
                  <span>{insight.title}</span>
                </div>
                <p className="mt-1.5 break-words text-xs leading-relaxed text-slate-700 dark:text-zinc-300">
                  {insight.text}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {dossier.demonstratedConcepts.length > 0 && (
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
            Demonstrated Concepts
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {dossier.demonstratedConcepts.map((concept) => (
              <span
                key={concept}
                className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-xs font-medium text-slate-800 dark:border-white/10 dark:bg-[#121417] dark:text-zinc-200"
              >
                {concept}
              </span>
            ))}
          </div>
        </div>
      )}

      {dossier.limitations.length > 0 && (
        <div className="min-w-0 rounded-lg border border-amber-300/80 bg-amber-50/70 p-3 text-xs text-amber-950 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400"
            />
            <div className="min-w-0">
              <p className="font-semibold">Evidence Limitations</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {dossier.limitations.map((limitation, idx) => (
                  <li
                    key={`${idx}-${limitation}`}
                    className="break-words leading-relaxed"
                  >
                    {limitation}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {dossier.topPermalinks.length > 0 && (
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
            Verified GitHub Permalinks
          </p>
          <ul className="mt-2 space-y-2">
            {dossier.topPermalinks.map((link, idx) => (
              <li
                key={`${link.permalink}-${idx}`}
                className="flex min-w-0 flex-col gap-1.5 rounded-lg border border-slate-200 bg-[#F8FAFC] p-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.08] dark:bg-[#121417]"
              >
                <div className="min-w-0">
                  <p className="break-words text-xs font-semibold text-[#090D16] dark:text-slate-100">
                    {link.title}
                  </p>
                  <p className="mt-0.5 break-all font-mono text-xs text-slate-600 dark:text-zinc-400">
                    {link.repoName} · {link.filePath}:L{link.startLine}-L
                    {link.endLine}
                  </p>
                </div>
                <a
                  href={link.permalink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 self-start text-xs font-semibold text-[#B94F0B] hover:underline sm:self-center dark:text-orange-300"
                >
                  Open permalink
                  <ExternalLink aria-hidden="true" className="size-3" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function SkillEvidenceDrawer({ skillId }: { skillId: string }) {
  const { data, isLoading, isError } = useCandidateSkillEvidence(skillId);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-slate-600 dark:text-zinc-400">
        <LoaderCircle className="size-4 animate-spin text-[#F97316]" />
        Loading provenance evidence...
      </div>
    );
  }

  if (isError || !data?.data) {
    return (
      <p className="text-xs text-red-700 dark:text-red-300">
        Could not load evidence details for this skill.
      </p>
    );
  }

  const {
    dossier,
    evidence: evidenceItems,
    isFallbackScored,
    lastSyncedAt,
    scoredByModel,
  } = data.data;

  if (!dossier && evidenceItems.length === 0) {
    return (
      <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        No verified prooflines are recorded for this skill yet. Connect
        repositories or upload a CV to extract evidence.
      </p>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      {dossier && (
        <SkillDossierPanel
          dossier={dossier}
          isFallbackScored={isFallbackScored}
          lastSyncedAt={lastSyncedAt}
          scoredByModel={scoredByModel}
        />
      )}

      {evidenceItems.length > 0 && (
        <div className="min-w-0 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-200">
            <BookOpen
              aria-hidden="true"
              className="size-3.5 text-[#E85D04] dark:text-[#F97316]"
            />
            <span>Supporting Evidence Items ({evidenceItems.length})</span>
          </div>
          <ul className="space-y-2.5">
            {evidenceItems.map((ev) => (
              <li
                key={ev.id}
                className="rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0B0C0E]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 dark:bg-[#121417] dark:text-zinc-200">
                    {ev.type.replaceAll("_", " ")}
                  </span>
                  <span className="font-mono text-xs font-bold text-[#E85D04] dark:text-[#F97316]">
                    Score: {Math.round(ev.extractedScore)} / 100
                  </span>
                </div>
                <p className="mt-2 break-words text-xs leading-relaxed text-slate-700 dark:text-zinc-300">
                  {ev.description || "Evidence extracted"}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  <span>{new Date(ev.createdAt).toLocaleDateString()}</span>
                  {ev.sourceUrl && (
                    <a
                      href={ev.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#B94F0B] hover:underline dark:text-orange-300"
                    >
                      Inspect source
                      <ExternalLink aria-hidden="true" className="size-3" />
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function CandidateSkillGraphView() {
  const { user } = useAuth();
  const {
    data: skillGraphRes,
    isLoading: isGraphLoading,
    isError: isGraphError,
  } = useCandidateSkillGraph(Boolean(user));
  const {
    data: syncStatus,
    isError: isSyncStatusError,
    isLoading: isSyncStatusLoading,
  } = useGithubSyncStatus(Boolean(user));
  const { mutate: triggerSync, isPending: isSyncPending } =
    useSyncGithubRepos();

  const { data: publicJobsRes } = usePublicJobs({ limit: 25 }, Boolean(user));
  const [selectedJobId, setSelectedJobId] = useState("");
  const { data: jobGapsRes, isLoading: isGapsLoading } = useSkillGapsForJob(
    selectedJobId || null,
    Boolean(user && selectedJobId),
  );

  const [selectedCategory, setSelectedCategory] = useState("All Verified Skills");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOrder, setSortOrder] = useState<"relevance" | "name">("relevance");
  const [isEmptyStateExpanded, setIsEmptyStateExpanded] = useState(false);
  const [expandedSkillId, setExpandedSkillId] = useState<string | null>(null);
  const [analysisMessage, setAnalysisMessage] = useState("");

  useEffect(() => {
    const scrollToMatrix = () => {
      if (window.location.hash !== "#evidence-matrix") return;
      requestAnimationFrame(() => {
        document
          .getElementById("evidence-matrix")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    };

    scrollToMatrix();
    window.addEventListener("hashchange", scrollToMatrix);
    return () => window.removeEventListener("hashchange", scrollToMatrix);
  }, [isGraphLoading]);

  const graph = skillGraphRes?.data;
  const nodes = useMemo(() => graph?.nodes ?? [], [graph?.nodes]);
  const quotaRemaining = syncStatus?.data?.quotaDetails?.remaining ?? 0;
  const activeSyncJob = syncStatus?.data?.activeJob;
  const isSyncActive =
    activeSyncJob?.status === "PENDING" ||
    activeSyncJob?.status === "PROCESSING";
  const canStartSync =
    !isSyncStatusLoading &&
    !isSyncStatusError &&
    quotaRemaining > 0 &&
    !isSyncPending &&
    !isSyncActive;

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(nodes.map((node) => node.category).filter(Boolean)),
    );
    return ["All Verified Skills", ...unique];
  }, [nodes]);

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return nodes
      .filter(
        (node) =>
          selectedCategory === "All Verified Skills" ||
          node.category === selectedCategory,
      )
      .filter(
        (node) =>
          !q ||
          node.name.toLowerCase().includes(q) ||
          node.category.toLowerCase().includes(q) ||
          node.aliases.some((alias) => alias.toLowerCase().includes(q)),
      )
      .sort((a, b) =>
        sortOrder === "name"
          ? a.name.localeCompare(b.name)
          : b.overallScore - a.overallScore,
      );
  }, [nodes, selectedCategory, searchQuery, sortOrder]);

  const publicJobs = publicJobsRes?.data ?? [];
  const gapData = jobGapsRes?.data;
  const evidenceCoveragePct =
    gapData && gapData.summary.totalRequirements > 0
      ? Math.round(
          ((gapData.summary.totalRequirements -
            gapData.summary.missingEvidenceCount) /
            gapData.summary.totalRequirements) *
            100,
        )
      : 0;
  const verifiedRequirementsCount = gapData
    ? gapData.summary.totalRequirements - gapData.summary.missingEvidenceCount
    : 0;
  const totalGapWeight =
    gapData?.gaps.reduce((sum, g) => sum + g.weight, 0) ?? 0;
  const weightedSkillScorePct =
    gapData && totalGapWeight > 0
      ? Math.round(
          gapData.gaps.reduce(
            (sum, g) => sum + (g.isVerified ? g.candidateScore : 0) * g.weight,
            0,
          ) / totalGapWeight,
        )
      : 0;

  const handleAnalyze = () => {
    setAnalysisMessage("");
    if (!canStartSync) {
      setAnalysisMessage(
        isSyncStatusError
          ? "GitHub sync status could not be loaded. Try again shortly."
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
          "Proofline analysis has been queued. Your SkillGraph will update when processing completes.",
        );
      },
    });
  };

  return (
    <div className="min-w-0 space-y-4 overflow-x-clip sm:space-y-5">
      <header className="flex min-w-0 flex-col gap-4 border-b border-slate-200 pb-4 dark:border-white/[0.08] sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            Candidate / SkillGraph
          </p>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-[#090D16] dark:text-white sm:text-2xl">
              Candidate SkillGraph
            </h1>
            <span
              className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold ${
                (graph?.verifiedSkillsCount ?? 0) > 0
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                  : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
              }`}
            >
              <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
              <span>
                {(graph?.verifiedSkillsCount ?? 0) > 0
                  ? `${graph?.verifiedSkillsCount} verified skills`
                  : "No verified skills yet"}
              </span>
            </span>
          </div>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
            Review evidence-backed skills and source prooflines extracted from
            your CV, connected GitHub repositories, and assessments.
          </p>
        </div>
        <div
          className="flex min-w-0 flex-wrap gap-2 sm:shrink-0"
          data-tour="candidate-skillgraph-actions"
        >
          <Button
            type="button"
            onClick={handleAnalyze}
            disabled={isSyncPending || isSyncActive}
            className="gap-2 bg-[#F97316] text-xs font-semibold text-zinc-950 hover:bg-[#E85D04] disabled:opacity-60 dark:text-[#18181B]"
          >
            {isSyncPending || isSyncActive ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <BrainCircuit aria-hidden="true" className="size-4" />
            )}
            {isSyncPending
              ? "Queuing..."
              : isSyncActive
                ? "Syncing..."
                : "Analyze Prooflines"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => triggerSync()}
            disabled={isSyncPending || isSyncActive || quotaRemaining <= 0}
            className={secondaryButtonClassName}
          >
            <RefreshCw
              aria-hidden="true"
              className={`size-4 text-orange-600 dark:text-orange-400 ${
                isSyncActive ? "animate-spin" : ""
              }`}
            />
            {isSyncActive ? "Sync in progress..." : "Sync Repository"}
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
      <GitHubSyncStatusBanner activeJob={activeSyncJob} />
      {isGraphError && (
        <p
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
        >
          Could not load your SkillGraph from the backend.
        </p>
      )}

      <section
        aria-label="Skill overview and job comparison"
        className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12"
        data-tour="candidate-skillgraph-radar"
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
                Top demonstrated competencies scored from verified evidence.
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-300">
              {nodes.length > 0
                ? `${graph?.verifiedSkillsCount ?? 0} verified / ${nodes.length} total`
                : "Not yet analyzed"}
            </span>
          </div>

          <div className="mt-4 grid min-w-0 grid-cols-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            <SkillRadarChart nodes={nodes.filter((n) => n.isVerified)} />
            {isGraphLoading ? (
              <p className="text-xs text-slate-600 dark:text-zinc-400">
                Loading competency axes...
              </p>
            ) : nodes.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                No verified competencies extracted yet. Upload a CV or sync
                repositories in your profile.
              </p>
            ) : (
              <ul className="grid min-w-0 grid-cols-1 gap-2">
                {nodes.slice(0, 6).map((node) => (
                  <li
                    key={node.skillId}
                    className="flex min-w-0 items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-2 dark:bg-[#0B0C0E]"
                  >
                    <span className="min-w-0 truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                      {node.name}
                    </span>
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {node.isVerified
                        ? `${Math.round(node.overallScore)} / 100`
                        : "-- / 100"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </article>

        <article className={`${cardClassName} flex flex-col lg:col-span-5`}>
          <div className="flex items-center gap-2">
            <ChartNoAxesColumn
              aria-hidden="true"
              className="size-5 shrink-0 text-sky-500"
            />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Compare Against a Live Job
            </h2>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Select an active verified opening to run skill gap &amp; anonymized
            percentile analysis.
          </p>

          <label
            htmlFor="skillgraph-job-select"
            className="mt-4 text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Active job opening
          </label>
          <select
            id="skillgraph-job-select"
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="mt-1.5 min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus-visible:border-orange-600 focus-visible:ring-2 focus-visible:ring-orange-500/30 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-slate-100"
          >
            <option value="">
              {publicJobs.length === 0
                ? "No active verified jobs available"
                : "Select an active job to compare..."}
            </option>
            {publicJobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title} — {job.company.name}
              </option>
            ))}
          </select>

          <div className="mt-5 space-y-4">
            {[
              { label: "Evidence coverage", value: evidenceCoveragePct },
              { label: "Weighted skill score", value: weightedSkillScorePct },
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
                    {selectedJobId ? `${item.value}%` : "--"}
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
                  <div
                    className="h-full rounded-full bg-orange-600 transition-all dark:bg-orange-400"
                    style={{ width: `${selectedJobId ? item.value : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="mt-auto pt-5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
            {isGapsLoading
              ? "Computing skill gap analysis..."
              : gapData
                ? `${verifiedRequirementsCount} of ${gapData.summary.totalRequirements} role skills backed by verified evidence for ${gapData.job.title} at ${gapData.job.companyName}.`
                : "Select a live job above to view skill gaps and anonymized percentiles."}
          </p>
        </article>
      </section>

      <section
        id="evidence-matrix"
        aria-labelledby="evidence-matrix-title"
        className={`${cardClassName} scroll-mt-20`}
        data-tour="candidate-skillgraph-matrix"
      >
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
              Expand any skill below to inspect its underlying evidence items
              and provenance links.
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
            <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
              <span className="sr-only">Search skills</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search skills..."
                className="min-h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus-visible:border-orange-600 focus-visible:ring-2 focus-visible:ring-orange-500/30 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-slate-100 dark:placeholder:text-zinc-500"
              />
            </label>
            <label className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-xs font-medium text-slate-700 dark:text-slate-300">
                Sort
              </span>
              <select
                aria-label="Sort skills"
                value={sortOrder}
                onChange={(e) =>
                  setSortOrder(e.target.value as "relevance" | "name")
                }
                className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 outline-none focus-visible:border-orange-600 focus-visible:ring-2 focus-visible:ring-orange-500/30 dark:border-white/15 dark:bg-[#0B0C0E] dark:text-slate-100 sm:flex-none"
              >
                <option value="relevance">Highest Score</option>
                <option value="name">Skill Name</option>
              </select>
            </label>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter skills by category"
          className="-mx-1 mt-4 flex min-w-0 gap-2 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]"
        >
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat;
            const count =
              cat === "All Verified Skills"
                ? nodes.length
                : nodes.filter((n) => n.category === cat).length;

            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedCategory(cat)}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${
                  isSelected
                    ? "border-orange-500 bg-orange-500 text-zinc-950 dark:text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-300 dark:hover:bg-[#1b1e22]"
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-xs leading-none ${
                    isSelected
                      ? "bg-white/20 text-zinc-950 dark:text-white"
                      : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {filteredNodes.length === 0 ? (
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
              {searchQuery.trim()
                ? "No skills match your search"
                : "No AST prooflines yet"}
            </h3>
            <p className="mx-auto mt-1.5 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
              {searchQuery.trim()
                ? `No skills matched “${searchQuery.trim()}”.`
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
            <div className="mx-auto mt-5 max-w-xl border-t border-slate-200 pt-3 text-left dark:border-white/10">
              <button
                type="button"
                aria-expanded={isEmptyStateExpanded}
                onClick={() => setIsEmptyStateExpanded((v) => !v)}
                className="flex min-h-9 w-full items-center justify-between gap-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                  CV. Source details appear only after analysis produces
                  verifiable evidence.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {filteredNodes.map((node) => {
              const isExpanded = expandedSkillId === node.skillId;
              return (
                <article
                  key={node.skillId}
                  className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/[0.08] dark:bg-[#0B0C0E]"
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedSkillId(isExpanded ? null : node.skillId)
                    }
                    className="flex w-full min-w-0 flex-col gap-3 p-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#16191D] sm:flex-row sm:items-center sm:justify-between sm:p-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {node.name}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-white/10 dark:text-zinc-300">
                          {node.category}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            node.isVerified
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                              : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {node.isVerified ? "Verified" : "Unverified"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                        {node.evidenceCount} total evidence ·{" "}
                        {node.evidenceBreakdown.GITHUB_REPO} GitHub ·{" "}
                        {node.evidenceBreakdown.CV_PARSED} CV ·{" "}
                        {node.evidenceBreakdown.ASSESSMENT_RESULT} Assessment
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                      <span className="font-mono text-lg font-bold tabular-nums text-[#E85D04] dark:text-[#F97316]">
                        {node.isVerified
                          ? `${Math.round(node.overallScore)} / 100`
                          : "-- / 100"}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="size-5 text-slate-500" />
                      ) : (
                        <ChevronDown className="size-5 text-slate-500" />
                      )}
                    </div>
                  </button>
                  {isExpanded && (
                    <div className="border-t border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#121417]">
                      <SkillEvidenceDrawer skillId={node.skillId} />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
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
                Job Skill Gap &amp; Evidence Roadmap
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                Grounded recommendations and anonymized cohort percentiles for
                the selected job opening.
              </p>
            </div>
          </div>
          <span className="inline-flex min-h-8 max-w-full items-center self-start rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-[#0B0C0E] dark:text-slate-300 sm:self-center">
            Target: {gapData ? gapData.job.title : "No Job Selected"}
          </span>
        </div>

        {gapData && gapData.gaps.length > 0 ? (
          <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
            {gapData.gaps.map((gap) => (
              <article
                key={gap.skillId}
                className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#0B0C0E]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    {gap.isVerified ? (
                      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                    ) : (
                      <TrendingUp className="mt-0.5 size-4 shrink-0 text-amber-500" />
                    )}
                    <h3 className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {gap.skillName} ({gap.weight}% weight)
                    </h3>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      gap.isVerified
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                    }`}
                  >
                    {gap.isVerified
                      ? "Verified Evidence"
                      : "No Verified Evidence"}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
                  <span>
                    {gap.isVerified
                      ? `Verified Score: ${Math.round(gap.candidateScore)} / 100`
                      : "Verified Score: --"}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                      gap.percentile.isAvailable
                        ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "bg-slate-200 text-slate-800 dark:bg-white/10 dark:text-zinc-300"
                    }`}
                  >
                    {formatPercentileBadge(gap.percentile)}
                  </span>
                </div>
                <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#141414]">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Recommendation:
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                    {gap.recommendation}
                  </p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 dark:border-white/15 dark:bg-[#0B0C0E]">
            <div className="flex items-start gap-2.5">
              <Target className="mt-0.5 size-4 shrink-0 text-sky-500" />
              <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                Choose an active job opening in the comparison selector above to
                inspect requirement-by-requirement gaps and anonymized cohort
                percentiles.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                document.getElementById("skillgraph-job-select")?.focus()
              }
              className={secondaryButtonClassName}
            >
              Select job
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
